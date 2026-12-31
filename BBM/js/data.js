/*
 * שכבת הנתונים של אזור הנכסים.
 * כל הלוגיקה העסקית (קשרים, חישובי שטח, סינון) נמצאת כאן ולא במסכים.
 * שני מקורות אפשריים:
 *   demo – נתוני דוגמה בזיכרון (כש-config.js ריק). שינויים נמחקים ברענון.
 *   live – Supabase. דורש כניסת משתמש.
 */
(function () {
  const TABLES = ['complexes', 'parcels', 'holders', 'assets', 'asset_parcels', 'asset_holdings',
    'considerations', 'consideration_assets', 'consideration_surveys', 'asset_notes', 'asset_processes', 'asset_contacts', 'process_comments', 'asset_contracts', 'contract_fee_changes'];
  let users = [];   // משתמשי המערכת המאושרים (מזהה ושם) – לבחירת אחראי לתהליך

  // תהליכים בנכס: סוגים וסטטוסים (קוד יציב + כיתוב). סוג שאינו ברשימה מוצג כמו שהוא.
  // סוגי תהליך לבחירה. בכוונה רשימה קצרה: מוסיפים סוג רק כשברור שצריך אותו. בלי סוג = "תהליך כללי".
  const PROCESS_TYPES = [['general', 'תהליך כללי'], ['legal_trespass', 'טיפול משפטי']];
  // סוגים מהרשימה הישנה – רק כדי להציג נכון תהליכים שכבר נפתחו
  const PROCESS_TYPES_OLD = [['expropriation_5_7', 'פרסום הפקעה (סעיפים 5 ו-7)'], ['allocation', 'הקצאה'], ['contract', 'חידוש חוזה / הסדרת שימוש'], ['eviction', 'פינוי'],
    ['demolition', 'הריסה'], ['registration', 'רישום זכויות'], ['survey', 'ביקורת / בירור מצב'], ['renovation', 'שיפוץ / התאמה'], ['other', 'אחר']];
  const PROCESS_STATUS = [['active', 'פעיל'], ['pending', 'ממתין'], ['closed', 'נסגר']];
  const processTypeLabel = c => (PROCESS_TYPES.concat(PROCESS_TYPES_OLD).find(t => t[0] === c) || [c, c || 'תהליך כללי'])[1];
  const processStatusLabel = c => (PROCESS_STATUS.find(t => t[0] === c) || [c, c])[1];

  const cfg = window.BBM_CONFIG || {};
  // ?demo=1 מפעיל מצב הדגמה בלשונית הנוכחית, ?demo=0 מבטל
  const demoParam = new URLSearchParams(location.search).get('demo');
  try {
    if (demoParam === '1') sessionStorage.setItem('bbm_force_demo', '1');
    if (demoParam === '0') sessionStorage.removeItem('bbm_force_demo');
  } catch (e) { /* לא חובה */ }
  let forceDemo = false;
  try { forceDemo = sessionStorage.getItem('bbm_force_demo') === '1'; } catch (e) { forceDemo = demoParam === '1'; }
  const mode = !forceDemo && cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY ? 'live' : 'demo';
  let sb = null;
  if (mode === 'live') sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);

  const db = {};          // מטמון של כל הטבלאות
  let lookups = {};       // list_name -> [{code,label,parent_code}]
  let loaded = false;

  const DEMO_KEY = 'bbm_demo_v1';
  const persistDemo = () => { try { sessionStorage.setItem(DEMO_KEY, JSON.stringify(db)); } catch (e) { /* לא חובה */ } };
  const resetDemo = () => { try { sessionStorage.removeItem(DEMO_KEY); } catch (e) { /* לא חובה */ } location.reload(); };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now() + Math.random());
  const now = () => new Date().toISOString();

  // ---------- טעינה ----------
  function lookupsFromJs() {
    const out = {};
    for (const [list, items] of Object.entries(window.BBM_LOOKUPS))
      out[list] = items.map(([code, label, parent_code], i) => ({ code, label, parent_code: parent_code || null, sort_order: i }));
    return out;
  }

  async function fetchAll(table) {
    const rows = []; const page = 1000;
    for (let from = 0; ; from += page) {
      const { data, error } = await sb.from(table).select('*').range(from, from + page - 1);
      if (error) throw error;
      rows.push(...data);
      if (data.length < page) return rows;
    }
  }

  async function init() {
    if (loaded) return;
    if (mode === 'demo') {
      users = [{ id: 'demo', name: 'משתמש הדגמה' }, { id: 'demo2', name: 'עובד לדוגמה' }];
      // במצב הדגמה שינויים נשמרים בלשונית הנוכחית בלבד, כדי שאפשר יהיה לעבור בין דפים
      let saved = null;
      try { saved = JSON.parse(sessionStorage.getItem(DEMO_KEY) || 'null'); } catch (e) { saved = null; }
      if (saved) { for (const t of TABLES) db[t] = saved[t] || []; lookups = lookupsFromJs(); loaded = true; return; }
      const d = JSON.parse(JSON.stringify(window.BBM_DEMO));
      d.asset_parcels = d.asset_parcels.map(([asset_id, parcel_id]) => ({ asset_id, parcel_id }));
      d.consideration_assets = d.consideration_assets.map(([consideration_id, asset_id, role]) => ({ consideration_id, asset_id, role }));
      d.assets.forEach(a => { a.created_at = a.updated_at = '2026-11-05T08:00:00Z'; });
      for (const t of TABLES) db[t] = d[t] || [];
      lookups = lookupsFromJs();
    } else {
      const ua = await sb.rpc('list_assignees'); users = ua.error ? [] : (ua.data || []);
      const results = await Promise.all(TABLES.map(fetchAll));
      TABLES.forEach((t, i) => { db[t] = results[i]; });
      const lv = await fetchAll('lookup_values');
      lookups = lookupsFromJs();
      if (lv.length) {
        lookups = {};
        lv.filter(r => r.active).sort((a, b) => a.sort_order - b.sort_order)
          .forEach(r => (lookups[r.list_name] = lookups[r.list_name] || []).push(r));
      }
    }
    loaded = true;
  }

  // ---------- כתיבה ----------
  async function write(table, row, keys) {
    if (mode === 'demo') {
      const list = db[table];
      const match = r => keys.every(k => r[k] === row[k]);
      const i = list.findIndex(match);
      if (i >= 0) list[i] = { ...list[i], ...row }; else list.push(row);
      persistDemo();
      return row;
    }
    const { data, error } = await sb.from(table).upsert(row, { onConflict: keys.join(',') }).select().single();
    if (error) throw error;
    const list = db[table];
    const i = list.findIndex(r => keys.every(k => r[k] === data[k]));
    if (i >= 0) list[i] = data; else list.push(data);
    return data;
  }

  async function remove(table, where) {
    const keys = Object.keys(where);
    if (mode === 'live') {
      let q = sb.from(table).delete();
      keys.forEach(k => { q = q.eq(k, where[k]); });
      const { error } = await q; if (error) throw error;
    }
    db[table] = db[table].filter(r => !keys.every(k => r[k] === where[k]));
    if (mode === 'demo') persistDemo();
  }

  // ---------- רשימות ----------
  const label = (list, code) => {
    if (code == null || code === '') return '';
    const item = (lookups[list] || []).find(x => x.code === code);
    return item ? item.label : code;
  };
  const options = (list, parent) => (lookups[list] || []).filter(x => parent === undefined || x.parent_code === parent);

  // ---------- קריאה וקשרים ----------
  const byId = (table, id) => db[table].find(r => r.id === id) || null;
  const activeAssets = () => db.assets.filter(a => !a.deleted_at);

  function parcelText(p) { return p ? `${p.gush}/${p.helka}${p.sub_helka ? '/' + p.sub_helka : ''}` : ''; }

  // שם לתצוגה (הוחלט 18.11): הכותרת = "שם / תיאור" של הנכס + הכתובת מהמיקום, כמו שם התיקייה במחשב.
  // היררכיה: (1) שם / תיאור שהוזן (2) שימוש מפורט (3) רק הכתובת. מחושב בכל טעינה, כך ששם שנוסף מחליף מיד את השימוש.
  // שם אוטומטי ישן מהייבוא ("שטח ציבורי – כתובת") נחשב ריק (השמות האלה נוקו מהמסד ב-18.11).
  const isAutoName = name => /^שטח ציבורי\s*[–-]/.test(name || '');
  function displayName(a) {
    const name = (a.name || '').trim();
    const where = [[a.street, a.house_number].filter(Boolean).join(' '), a.address_note ? `(${a.address_note})` : ''].filter(Boolean).join(' ');
    const known = v => v && v !== 'unknown' && v !== 'no_use';
    const base = name && !isAutoName(name) ? name
      : (known(a.use_detail) && label('use_detail', a.use_detail)) || '';
    if (!base) return where;                                    // אין שם ואין שימוש מפורט: רק הכתובת
    if (!where || (a.street && base.includes(a.street))) return base;  // לא מוסיפים כתובת שכבר כתובה בשם
    return `${base} – ${where}`;
  }

  // תהליך עם שרשור ההערות שלו. waiting_me = הכדור אצלי: אני פתחתי או אני האחראי, וההערה האחרונה נכתבה בידי מישהו אחר
  const meId = () => (window.BBM.me && window.BBM.me.id) || 'demo';
  function processView(p) {
    const comments = (db.process_comments || []).filter(c => c.process_id === p.id).sort((x, y) => (x.created_at || '').localeCompare(y.created_at || ''));
    const last = comments[comments.length - 1] || null, me = meId();
    // שרשורים: הערה ראשית + התגובות אליה. הערה שסומנה "בוצע" יורדת לרשימת "בוצע"
    const threads = comments.filter(c => !c.parent_id).map(c => {
      const replies = comments.filter(r => r.parent_id === c.id), tail = replies[replies.length - 1] || c;
      // "ממתין לי": ההודעה האחרונה בשרשור ממוענת אליי (בהערות ישנות בלי נמען – נכתבה בידי מישהו אחר ואני צד בתהליך)
      const waiting = !c.done_at && tail.created_by !== me && (tail.to_id ? tail.to_id === me : (p.opened_by === me || p.assignee_id === me));
      return { ...c, replies, tail, waiting_me: waiting };
    });
    const open_threads = threads.filter(t => !t.done_at), done_threads = threads.filter(t => t.done_at);
    const waiting_me = p.status !== 'closed' && (open_threads.some(t => t.waiting_me) || (!comments.length && p.assignee_id === me && p.opened_by !== me));
    return { ...p, comments, threads, open_threads, done_threads, last_comment: last, waiting_me, last_activity: (last && last.created_at) || p.status_at || p.opened_at };
  }
  // ---------- חוזים ----------
  // מצב חוזה: ended = הסתיים מוקדם / בוטל; none = אין תאריכים בכלל (אין חוזה חתום); open = בלי תאריך סיום;
  // expired = פג; soon = יפוג בתוך 45 יום; valid = בתוקף
  const CONTRACT_STATUS = { valid: ['בתוקף', 'ok'], soon: ['עומד לפוג', 'warn'], expired: ['פג תוקף', 'bad'], none: ['אין חוזה', 'bad'], open: ['בלי תאריך סיום', 'info'], ended: ['הסתיים', ''] };
  // סוגי חוזה. כרגע סוג אחד; סוג נוסף (למשל חוזה שבו העירייה שוכרת, חוזה הקצאה) מוסיפים כאן.
  const CONTRACT_KINDS = [['lease_out', 'השכרה (העירייה משכירה)']];
  const contractKindLabel = k => (CONTRACT_KINDS.find(x => x[0] === k) || [k, k || CONTRACT_KINDS[0][1]])[1];
  function contractState(c) {
    const today = now().slice(0, 10);
    if (c.terminated_date && c.terminated_date <= today) return 'ended';
    if (!c.end_date) return c.start_date || c.signed_date ? 'open' : 'none';
    const days = Math.round((new Date(c.end_date) - new Date(today)) / 86400000);
    return days < 0 ? 'expired' : days <= 45 ? 'soon' : 'valid';
  }
  const contractView = c => ({ ...c, holder: c.holder_id ? byId('holders', c.holder_id) : null, status: contractState(c),
    fee_changes: (db.contract_fee_changes || []).filter(f => f.contract_id === c.id).sort((x, y) => (y.effective_date || y.created_at || '').localeCompare(x.effective_date || x.created_at || '')) });
  // שמירת חוזה. אם דמי השימוש השתנו בחוזה קיים – השינוי נרשם בהיסטוריה (ממתי ולמה).
  async function saveContract(row, feeChange) {
    const prev = row.id ? byId('asset_contracts', row.id) : null;
    const r = { ...row, id: row.id || uid() };
    for (const k of Object.keys(r)) if (r[k] === '') r[k] = null;
    if (mode === 'demo' && !prev) { r.created_by_name = demoStamp(); r.created_at = now(); }
    const saved = await write('asset_contracts', r, ['id']);
    const num = v => v == null || v === '' ? null : Number(v);
    if (prev && num(prev.monthly_fee) !== num(saved.monthly_fee))
      await insertRow('contract_fee_changes', { contract_id: saved.id, effective_date: (feeChange && feeChange.effective_date) || now().slice(0, 10), old_fee: num(prev.monthly_fee), new_fee: num(saved.monthly_fee), note: (feeChange && feeChange.note) || null },
        { created_by_name: demoStamp(), created_at: now() });
    return saved;
  }
  async function deleteContract(id) { await remove('asset_contracts', { id }); db.contract_fee_changes = (db.contract_fee_changes || []).filter(f => f.contract_id !== id); }
  const contractTypes = () => [...new Set((db.asset_contracts || []).map(c => (c.contract_type || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'he'));

  const REQUIRED_FIELDS = [['record_status', 'קיים / עתידי'], ['physical_type', 'סוג פיזי'], ['street', 'כתובת'], ['parcels', 'גוש וחלקה'],
    ['use_domain', 'תחום שימוש ראשי'], ['holding_purpose', 'מטרת החזקה']];
  const requiredLabel = k => (REQUIRED_FIELDS.find(x => x[0] === k) || [k, k])[1];
  function enrichAsset(a) {
    const parcels = db.asset_parcels.filter(x => x.asset_id === a.id).map(x => byId('parcels', x.parcel_id)).filter(Boolean);
    const holdings = db.asset_holdings.filter(h => h.asset_id === a.id)
      .map(h => ({ ...h, holder: byId('holders', h.holder_id) }));
    const today = now().slice(0, 10);
    holdings.sort((x, y) => (y.start_date || y.created_at || '').localeCompare(x.start_date || x.created_at || ''));
    // מחזיק נוכחי: החזקה בלי תאריך סיום, או שתאריך הסיום עוד לא הגיע
    const current = holdings.find(h => !h.end_date || h.end_date > today) || null;
    // מצב החוזה של המחזיק הנוכחי: בתוקף / עומד לפוג (45 יום) / פג / אין חוזה
    const contractStatus = h => {
      if (!h) return '';
      if (!h.contract_end) return h.agreement_status === 'none' ? 'none' : '';
      const days = Math.round((new Date(h.contract_end) - new Date(today)) / 86400000);
      return days < 0 ? 'expired' : days <= 45 ? 'soon' : 'valid';
    };
    // חוזים: הנוכחי הוא החוזה האחרון שלא הסתיים מוקדם. מצב החוזה ודמי השימוש נלקחים ממנו;
    // לנכס בלי חוזה נשאר החישוב הישן לפי ההחזקה.
    const contracts = (db.asset_contracts || []).filter(c => c.asset_id === a.id).map(contractView)
      .sort((x, y) => (y.end_date || '9999').localeCompare(x.end_date || '9999') || (y.created_at || '').localeCompare(x.created_at || ''));
    const curC = contracts.find(c => c.status !== 'ended') || null;
    const links = db.consideration_assets.filter(x => x.asset_id === a.id);
    const considerations = links.map(l => ({ role: l.role, ...byId('considerations', l.consideration_id) })).filter(c => c.id);
    return {
      ...a,
      address: [a.street, a.house_number].filter(Boolean).join(' '),
      title: displayName(a),
      parcels,
      parcels_text: parcels.map(parcelText).join(', '),
      parent: a.parent_asset_id ? byId('assets', a.parent_asset_id) : null,
      children: activeAssets().filter(c => c.parent_asset_id === a.id),
      complex: a.complex_id ? byId('complexes', a.complex_id) : null,
      holdings, current_holding: current,
      // אנשי קשר שמשויכים לנכס בלי להחזיק בו (יזם, עורך דין וכד')
      contacts: (db.asset_contacts || []).filter(x => x.asset_id === a.id).map(x => ({ ...x, holder: byId('holders', x.holder_id) })).filter(x => x.holder),
      past_holdings: holdings.filter(h => h !== current),
      contracts, current_contract: curC, past_contracts: contracts.filter(c => c !== curC),
      contract_status: contracts.length ? (curC ? curC.status : 'ended') : contractStatus(current),
      monthly_fee: curC ? curC.monthly_fee : contracts.length ? null : (current ? current.monthly_fee : null),
      contract_end: curC ? curC.end_date : contracts.length ? null : (current ? current.contract_end : null),
      tenant_name: curC && curC.holder ? curC.holder.name : '',
      is_rented: contracts.length > 0 || a.holding_purpose === 'income' || !!a.managed_by,
      holder_name: current && current.holder ? current.holder.name : '',
      // ביקורות שנרשמו ישירות לנכס (לא דרך תמורה)
      asset_surveys: (db.consideration_surveys || []).filter(s => s.asset_id === a.id),
      asset_notes: (db.asset_notes || []).filter(n => n.asset_id === a.id).sort((x, y) => (y.created_at || '').localeCompare(x.created_at || '')),
      processes: (db.asset_processes || []).filter(p => p.asset_id === a.id).sort((x, y) => (y.opened_at || '').localeCompare(x.opened_at || '')).map(processView),
      active_processes: (db.asset_processes || []).filter(p => p.asset_id === a.id && p.status === 'active'),
      open_processes: (db.asset_processes || []).filter(p => p.asset_id === a.id && p.status !== 'closed'),
      considerations,
      consideration_stage: considerations[0] ? considerations[0].stage : '',
      is_commercial: a.use_domain === 'commerce' || a.holding_purpose === 'income',
      // שדות החובה של פתיחת נכס (ראו guide-new-asset.html) שחסרים בנכס. "לא ידוע" נחשב מולא; בקרקע הרחוב אינו חובה
      missing_required: REQUIRED_FIELDS.filter(([k]) => k === 'parcels' ? !parcels.some(p => p && p.gush && p.helka)
        : k === 'street' ? a.physical_type !== 'land' && !String(a.street || '').trim() : !String(a[k] || '').trim()).map(([k]) => k)
    };
  }

  // ---------- חיפוש כללי: נכסים, מעקב חתימות, אנשי קשר ותהליכים ----------
  // התאמה מדויקת (כל מילות החיפוש מופיעות), ואם לא – "כתיב דומה": אותה בדיקה בלי האותיות א/ה/ו/י,
  // כדי ש"מוהליבר" ימצא גם "מואליבר". מחזיר 2 = מדויק, 1 = כתיב דומה, 0 = לא נמצא.
  const sNorm = x => String(x == null ? '' : x).toLowerCase().replace(/["'״׳\-–.,/]/g, ' ').replace(/\s+/g, ' ').trim();
  const sLoose = x => x.replace(/[אהוי]/g, '');
  function matcher(q) {
    const w = sNorm(q).split(' ').filter(Boolean), wl = w.map(sLoose);
    return hay => { if (!w.length) return 0; const h = sNorm(hay);
      if (w.every(x => h.includes(x))) return 2;
      const hl = sLoose(h); return wl.every((x, i) => x.length >= 2 && !/^\d+$/.test(w[i]) ? hl.includes(x) : h.includes(w[i])) ? 1 : 0; };
  }
  let sigCache = null;
  async function loadSignatures() {
    if (sigCache) return sigCache;
    if (mode === 'demo') return (sigCache = []);
    const rows = [], page = 1000;
    for (let from = 0; ; from += page) {
      const { data: d, error } = await sb.from('signatures').select('*').order('created_at').order('id').range(from, from + page - 1);
      if (error) throw error;
      rows.push(...d); if (d.length < page) break;
    }
    return (sigCache = rows);
  }
  // ספר ההקצאות – נטען לחיפוש הכללי
  let allocCache = null;
  async function loadAllocations() {
    if (allocCache) return allocCache;
    if (mode === 'demo') return (allocCache = []);
    const rows = [], page = 1000;
    for (let from = 0; ; from += page) {
      const { data: d, error } = await sb.from('allocations').select('*').order('name').order('id').range(from, from + page - 1);
      if (error) throw error;
      rows.push(...d); if (d.length < page) break;
    }
    return (allocCache = rows);
  }
  const allocHay = r => [r.name, r.org_number, r.gush && r.helka ? `${r.gush} ${r.helka}` : r.gush, r.address, r.plan, r.map_no, r.purpose, r.notes, r.notes2].join(' ');
  const SIG_KINDS = { form4: 'טופסי 4', condo_plan: 'תשריטי בית משותף', expropriation: 'רישום הפקעות', tatzar: 'תצ"רים' };
  const sigHay = r => [r.gush && r.helka ? `${r.gush} ${r.helka}` : r.gush, r.address, r.request_number, r.essence, r.notes, ...Object.values(r.extra || {})].join(' ');
  const assetHay = a => [a.asset_number, a.title, a.name, a.address, a.neighborhood, a.holder_name, a.institution_name, a.institution_code,
    ...a.parcels.map(p => `${p.gush} ${p.helka}`), ...a.considerations.map(c => `${c.developer || ''} ${c.request_number || ''} ${c.project_name || ''}`),
    ...(a.contacts || []).map(c => c.holder.name)].join(' ');
  // sigs: רשומות מעקב החתימות (מ-loadSignatures). כל תוצאה מקבלת m = 2 (מדויק) או 1 (כתיב דומה)
  function searchAll(q, sigs = [], allocs = []) {
    const m = matcher(q), pick = (arr, hay) => arr.map(x => ({ x, m: m(hay(x)) })).filter(r => r.m).sort((a, b) => b.m - a.m);
    return {
      assets: pick(listAssets(), assetHay),
      signatures: pick(sigs, sigHay),
      allocations: pick(allocs, allocHay),
      contacts: pick(db.holders, h => [h.name, label('holder_type', h.holder_type), h.contact_name, h.phone, h.email, h.notes].join(' ')),
      processes: pick(allProcesses(), p => [processTypeLabel(p.process_type), p.description, p.assignee_name, p.asset.asset_number, p.asset.title, ...p.comments.map(c => c.body)].join(' ')),
    };
  }

  function listAssets(f = {}) {
    const text = s => (s || '').toString().toLowerCase();
    return activeAssets().map(enrichAsset).filter(a => {
      if (f.q) {
        const hay = text([a.asset_number, a.name, a.address, a.holder_name, a.parcels_text, a.institution_name, a.institution_code, a.neighborhood].join(' '));
        if (!hay.includes(text(f.q))) return false;
      }
      if (f.gush && !a.parcels.some(p => p.gush === f.gush.trim() && (!f.helka || p.helka === f.helka.trim()))) return false;
      for (const k of ['physical_type', 'record_status', 'right_source', 'holding_purpose', 'use_domain', 'operational_status', 'complex_id'])
        if (f[k] && a[k] !== f[k]) return false;
      if (f.consideration_stage && a.consideration_stage !== f.consideration_stage) return false;
      if (f.process === 'active' && !a.active_processes.length) return false;
      if (f.process === 'open' && !a.open_processes.length) return false;
      if (f.process_type && !a.open_processes.some(p => p.process_type === f.process_type)) return false;
      // שטח בנוי מ־ / עד (נכס בלי שטח רשום לא עובר סינון שטח)
      if (f.area_min !== undefined && f.area_min !== '' && !(a.area_built != null && +a.area_built >= +f.area_min)) return false;
      if (f.area_max !== undefined && f.area_max !== '' && !(a.area_built != null && +a.area_built <= +f.area_max)) return false;
      // חוזים: לפי סוג החוזה הנוכחי ולפי מצבו. "nocontract" = נכס מושכר (מניב / מנוהל) שעוד לא נרשם לו חוזה
      if (f.missing === 'any' && !a.missing_required.length) return false;
      if (f.missing && f.missing !== 'any' && !a.missing_required.includes(f.missing)) return false;
      if (f.contract_kind && !(a.current_contract && a.current_contract.contract_kind === f.contract_kind)) return false;
      if (f.contract_status === 'any' && !a.contracts.length) return false;
      if (f.contract_status === 'nocontract' && !(a.is_rented && !a.contracts.length)) return false;
      if (f.contract_status && !['any', 'nocontract'].includes(f.contract_status) && !(a.contracts.length && a.contract_status === f.contract_status)) return false;
      if (f.holder_id && !(a.current_holding && a.current_holding.holder_id === f.holder_id)) return false;
      if (f.occupancy === 'vacant' && !['vacant', 'unused'].includes(a.operational_status)) return false;
      if (f.occupancy === 'in_use' && ['vacant', 'unused', 'unknown', undefined, null, ''].includes(a.operational_status)) return false;
      return true;
    }).sort((x, y) => String(x.asset_number).localeCompare(String(y.asset_number), 'he', { numeric: true }));
  }

  function getAsset(id) { const a = byId('assets', id); return a ? enrichAsset(a) : null; }

  // כל הצאצאים של נכס (למניעת לולאה: נכס לא יכול להיות אב של אביו)
  function descendants(id, acc = new Set()) {
    activeAssets().filter(a => a.parent_asset_id === id).forEach(c => { if (!acc.has(c.id)) { acc.add(c.id); descendants(c.id, acc); } });
    return acc;
  }

  // ---------- שמירת נכס ----------
  async function findOrCreateParcel({ gush, helka, sub_helka }) {
    gush = String(gush).trim(); helka = String(helka).trim(); sub_helka = String(sub_helka || '').trim();
    const existing = db.parcels.find(p => p.gush === gush && p.helka === helka && (p.sub_helka || '') === sub_helka);
    if (existing) return existing;
    return write('parcels', { id: uid(), gush, helka, sub_helka }, ['id']);
  }

  // ---------- הערות ותהליכים בנכס ----------
  // מי רשם ומתי נקבעים בצד המסד (טריגר stamp_author). במצב הדגמה – "משתמש הדגמה".
  const demoStamp = () => (window.BBM.me && (window.BBM.me.full_name || window.BBM.me.email)) || 'משתמש הדגמה';
  async function insertRow(table, row, demoExtra) {
    if (mode === 'demo') { const r = { id: uid(), ...row, ...demoExtra }; db[table].push(r); persistDemo(); return r; }
    const { data: saved, error } = await sb.from(table).insert(row).select().single();
    if (error) throw error;
    db[table].push(saved); return saved;
  }
  const addNote = (asset_id, body) => insertRow('asset_notes', { asset_id, body: String(body).trim() }, { created_by_name: demoStamp(), created_at: now() });
  const deleteNote = id => remove('asset_notes', { id });
  // ביקורת חדשה בנכס: תאריך, ממצאים והערות. מי רשם ומתי – אוטומטי.
  const addSurvey = (asset_id, { survey_date, findings, notes }) => insertRow('consideration_surveys',
    { asset_id, survey_date, findings: String(findings || '').trim() || null, notes: String(notes || '').trim() || null },
    { created_by: (window.BBM.me || {}).id || null, created_by_name: demoStamp(), created_at: now() });
  const deleteSurvey = id => remove('consideration_surveys', { id });
  const userName = id => (users.find(u => u.id === id) || {}).name || null;
  const addProcess = p => insertRow('asset_processes', { asset_id: p.asset_id, process_type: p.process_type || 'general', description: (p.description || '').trim() || null, status: p.status || 'active', assignee_id: p.assignee_id || null },
    { opened_by: 'demo', opened_by_name: demoStamp(), opened_at: now(), closed_at: p.status === 'closed' ? now() : null, assignee_name: userName(p.assignee_id) });
  async function setProcessAssignee(id, assignee_id) {
    const i = db.asset_processes.findIndex(r => r.id === id); if (i < 0) throw new Error('התהליך לא נמצא');
    if (mode === 'demo') { db.asset_processes[i] = { ...db.asset_processes[i], assignee_id: assignee_id || null, assignee_name: userName(assignee_id) }; persistDemo(); return db.asset_processes[i]; }
    const { data: saved, error } = await sb.from('asset_processes').update({ assignee_id: assignee_id || null }).eq('id', id).select().single();
    if (error) throw error;
    db.asset_processes[i] = saved; return saved;
  }
  // opt: to_id (אל מי), parent_id (תגובה להערה), done (לסמן את ההערה הראשית "בוצע" יחד עם התגובה)
  async function addProcessComment(process_id, body, opt = {}) {
    const saved = await insertRow('process_comments', { process_id, body: String(body).trim(), to_id: opt.to_id || null, parent_id: opt.parent_id || null },
      { created_by: 'demo', created_by_name: demoStamp(), created_at: now(), to_name: userName(opt.to_id), done_at: null });
    if (opt.done && opt.parent_id) await setCommentDone(opt.parent_id, true);
    return saved;
  }
  async function setCommentDone(id, done) {
    const i = db.process_comments.findIndex(r => r.id === id); if (i < 0) throw new Error('ההערה לא נמצאה');
    if (mode === 'demo') { db.process_comments[i] = { ...db.process_comments[i], done_at: done ? now() : null, done_by_name: done ? demoStamp() : null }; persistDemo(); return db.process_comments[i]; }
    const { data: saved, error } = await sb.from('process_comments').update({ done_at: done ? now() : null }).eq('id', id).select().single();
    if (error) throw error;
    db.process_comments[i] = saved; return saved;
  }
  const deleteProcessComment = id => remove('process_comments', { id });
  // כל התהליכים של נכסים פעילים, עם פרטי הנכס – לדף "תהליכים"
  const allProcesses = () => { const assets = new Map(activeAssets().map(a => [a.id, a]));
    return (db.asset_processes || []).filter(p => assets.has(p.asset_id)).map(p => { const a = assets.get(p.asset_id);
      return { ...processView(p), asset: { id: a.id, asset_number: a.asset_number, title: displayName(a), address: [a.street, a.house_number].filter(Boolean).join(' ') } }; }); };
  async function setProcessStatus(id, status) {
    const i = db.asset_processes.findIndex(r => r.id === id); if (i < 0) throw new Error('התהליך לא נמצא');
    if (mode === 'demo') { db.asset_processes[i] = { ...db.asset_processes[i], status, status_by_name: demoStamp(), status_at: now(), closed_at: status === 'closed' ? now() : null }; persistDemo(); return db.asset_processes[i]; }
    const { data: saved, error } = await sb.from('asset_processes').update({ status }).eq('id', id).select().single();
    if (error) throw error;
    db.asset_processes[i] = saved; return saved;
  }
  const deleteProcess = id => remove('asset_processes', { id });
  // שיוך איש קשר לנכס (לא החזקה)
  const linkContact = (asset_id, holder_id, role) => insertRow('asset_contacts', { asset_id, holder_id, role: role || null }, { created_by_name: demoStamp(), created_at: now() });
  const unlinkContact = id => remove('asset_contacts', { id });
  const contactLinks = () => db.asset_contacts || [];
  // הצעות לתפקיד: רשימה קבועה + כל תפקיד שכבר הוקלד במערכת
  // הרשימה נבנית רק ממה שהוקלד במערכת (ועוד "יזם" כהתחלה)
  const contactRoles = () => [...new Set(['יזם', ...contactLinks().map(l => l.role).filter(Boolean)])].sort((x, y) => x.localeCompare(y, 'he'));
  // תיאור / תפקיד של איש קשר (טקסט חופשי בעמודה holder_type; ערכי קוד ישנים מוצגים בשמם)
  const contactDescs = () => [...new Set(['יזם', ...db.holders.map(h => label('holder_type', h.holder_type)).filter(Boolean)])].sort((x, y) => x.localeCompare(y, 'he'));

  // עדכון תהליך תמורה (רק השדות שנשלחו; התהליך יכול להיות משותף לכמה נכסים)
  async function saveConsideration(row) {
    if (!row.id) throw new Error('חסר מזהה תהליך');
    if (mode === 'demo') return write('considerations', row, ['id']);
    const { id, ...patch } = row;
    const { data: saved, error } = await sb.from('considerations').update(patch).eq('id', id).select().single();
    if (error) throw error;
    const i = db.considerations.findIndex(r => r.id === id);
    if (i >= 0) db.considerations[i] = saved;
    return saved;
  }

  // מספר הנכס הבא: אחד יותר מהמספר הגבוה ביותר במערכת (כולל נכסים שבוטלו, כדי שמספר לא יחזור)
  function nextAssetNumber(list = db.assets) {
    const nums = list.map(a => String(a.asset_number || '').trim()).filter(n => /^\d+$/.test(n)).map(Number);
    return String((nums.length ? Math.max(...nums) : 10000) + 1);
  }

  async function saveAsset(asset, parcelList, opts = {}) {
    const isNew = !asset.id;
    const row = { ...asset };
    if (isNew) row.id = uid();
    // מספר אוטומטי: בודקים מול השרת ברגע השמירה, למקרה שמשתמש אחר פתח נכס בינתיים
    if (isNew && opts.autoNumber && mode === 'live') {
      const { data: fresh, error } = await sb.from('assets').select('id,asset_number');
      if (!error && fresh) {
        const known = new Set(db.assets.map(a => a.id));
        fresh.filter(a => !known.has(a.id)).forEach(a => db.assets.push(a));
        row.asset_number = nextAssetNumber();
      }
    }
    if (!row.asset_number) throw new Error('חובה למלא מספר נכס');
    const dup = db.assets.find(a => a.asset_number === row.asset_number && a.id !== row.id);
    if (dup) throw new Error('מספר הנכס כבר קיים במערכת (' + dup.asset_number + ')');
    if (row.parent_asset_id && (row.parent_asset_id === row.id || descendants(row.id).has(row.parent_asset_id)))
      throw new Error('נכס האב שנבחר הוא הנכס עצמו או אחד מנכסי המשנה שלו');
    for (const k of Object.keys(row)) if (row[k] === '') row[k] = null;
    if (mode === 'demo') { row.updated_at = now(); if (isNew) row.created_at = now(); }
    const saved = await write('assets', row, ['id']);

    if (parcelList) {
      const wanted = [];
      for (const p of parcelList.filter(p => p.gush && p.helka)) wanted.push((await findOrCreateParcel(p)).id);
      const current = db.asset_parcels.filter(x => x.asset_id === saved.id).map(x => x.parcel_id);
      for (const pid of current.filter(x => !wanted.includes(x))) await remove('asset_parcels', { asset_id: saved.id, parcel_id: pid });
      for (const pid of wanted.filter(x => !current.includes(x))) await write('asset_parcels', { asset_id: saved.id, parcel_id: pid }, ['asset_id', 'parcel_id']);
    }
    return saved;
  }

  async function softDeleteAsset(id) {
    if (activeAssets().some(a => a.parent_asset_id === id)) throw new Error('לנכס יש נכסי משנה. יש לטפל בהם קודם.');
    const a = byId('assets', id);
    return write('assets', { ...a, deleted_at: now() }, ['id']);
  }

  // ---------- מחזיקים והחזקות ----------
  async function saveHolder(h) { const row = { ...h, id: h.id || uid() }; return write('holders', row, ['id']); }
  async function saveHolding(h) { const row = { ...h, id: h.id || uid() }; for (const k of Object.keys(row)) if (row[k] === '') row[k] = null; return write('asset_holdings', row, ['id']); }
  async function deleteHolding(id) { return remove('asset_holdings', { id }); }

  // ---------- תמורות ציבוריות ----------
  function enrichConsideration(c) {
    const links = db.consideration_assets.filter(x => x.consideration_id === c.id);
    const assets = links.map(l => ({ role: l.role, ...(byId('assets', l.asset_id) || {}) })).filter(a => a.id && !a.deleted_at);
    const realized = assets.filter(a => a.role === 'realized');
    const delivered_calc = realized.length ? realized.reduce((s, a) => s + (Number(a.area_built) || 0), 0) : null;
    const surveys = db.consideration_surveys.filter(s => s.consideration_id === c.id).sort((a, b) => (b.survey_date || '').localeCompare(a.survey_date || ''));
    const holder = c.actual_holder_id ? byId('holders', c.actual_holder_id) : null;
    return { ...c, assets, realized, delivered_area: c.delivered_area_override != null ? c.delivered_area_override : delivered_calc,
      delivered_is_calc: c.delivered_area_override == null && delivered_calc != null,
      last_survey: surveys[0] || null, surveys, holder_name: holder ? holder.name : '' };
  }
  const listConsiderations = () => db.considerations.map(enrichConsideration)
    .sort((a, b) => String(a.process_number || '').localeCompare(String(b.process_number || ''), 'he', { numeric: true }));

  // ---------- ייצוא ----------
  function toCsv(rows, columns) {
    const esc = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lines = [columns.map(c => esc(c.title)).join(',')];
    rows.forEach(r => lines.push(columns.map(c => esc(c.value(r))).join(',')));
    return '﻿' + lines.join('\r\n');   // BOM כדי שאקסל יזהה עברית
  }

  window.BBM = window.BBM || {};
  window.BBM.data = {
    mode, supabase: sb, init, resetDemo, label, options, parcelText,
    listAssets, getAsset, saveAsset, softDeleteAsset, descendants,
    holders: () => db.holders.slice().sort((a, b) => a.name.localeCompare(b.name, 'he')),
    complexes: () => db.complexes.slice(),
    nextAssetNumber, saveConsideration, displayName,
    addNote, deleteNote, addSurvey, deleteSurvey, addProcess, setProcessStatus, deleteProcess, setProcessAssignee, addProcessComment, setCommentDone, deleteProcessComment, allProcesses, users: () => users, meId, linkContact, unlinkContact, contactLinks, contactRoles, contactDescs, searchAll, loadAllocations, loadSignatures, SIG_KINDS, sigHay, matcher,
    PROCESS_TYPES, PROCESS_STATUS, processTypeLabel, processStatusLabel,
    allAssetsBrief: () => activeAssets().map(a => ({ id: a.id, asset_number: a.asset_number, name: displayName(a) })),
    saveHolder, saveHolding, deleteHolding, saveContract, deleteContract, contractTypes, CONTRACT_STATUS, CONTRACT_KINDS, contractKindLabel, REQUIRED_FIELDS, requiredLabel, deleteHolder: id => remove('holders', { id }), toCsv, listConsiderations,
    _db: db
  };
})();

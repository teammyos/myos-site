(async function () {
  const { ui, data } = BBM;
  if (!(await ui.start({ base: '../', active: 'assets' }))) return;
  const esc = ui.esc, label = data.label;
  const form = document.getElementById('filters');
  const results = document.getElementById('results');

  // ---------- רשימות בחירה למסננים ----------
  form.querySelectorAll('[data-select]').forEach(span => {
    const list = span.dataset.select;
    span.outerHTML = ui.selectHtml(list, list, '', { empty: 'הכול' });
  });
  document.getElementById('holderSel').insertAdjacentHTML('beforeend',
    data.holders().map(h => `<option value="${esc(h.id)}">${esc(h.name)}</option>`).join(''));
  document.getElementById('complexSel').insertAdjacentHTML('beforeend',
    data.complexes().map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join(''));
  if (!ui.canEdit()) document.getElementById('newBtn').hidden = true;
  document.getElementById('ckSel').insertAdjacentHTML('beforeend', data.CONTRACT_KINDS.map(([v, t]) => `<option value="${v}">${t}</option>`).join(''));
  document.getElementById('missSel').insertAdjacentHTML('beforeend', '<option value="any">חסר שדה חובה כלשהו</option>' + data.REQUIRED_FIELDS.map(([k, t]) => `<option value="${k}">חסר: ${t}</option>`).join(''));
  document.getElementById('csSel').insertAdjacentHTML('beforeend', '<option value="any">יש חוזה (כל מצב)</option>' + ['valid', 'soon', 'expired', 'open', 'none', 'ended'].map(v => `<option value="${v}">${data.CONTRACT_STATUS[v][0]}${v === 'none' ? ' חתום' : ''}</option>`).join('') + '<option value="nocontract">מושכר בלי חוזה רשום</option>');
  document.getElementById('procTypeSel').insertAdjacentHTML('beforeend', data.PROCESS_TYPES.map(([v, t]) => `<option value="${v}">${t}</option>`).join(''));

  // ---------- תצוגה (כרטיסיות / טבלה) – נשמרת לכל צופה בדפדפן ----------
  let view = 'cards';
  try { view = localStorage.getItem('bbm_assets_view') || 'cards'; } catch (e) { /* אין אחסון – ברירת מחדל */ }
  function setView(v) {
    view = v;
    try { localStorage.setItem('bbm_assets_view', v); } catch (e) { /* לא חובה */ }
    document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
    render();
  }
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => setView(b.dataset.view));

  // ---------- עזרים ----------
  const known = v => v && v !== 'unknown';
  const firstCons = a => a.considerations[0] || null;
  const useText = a => (a.use_detail && label('use_detail', a.use_detail)) || (known(a.use_domain) ? label('use_domain', a.use_domain) : '');
  const placeText = a => [a.address, a.address_note ? `(${a.address_note})` : ''].filter(Boolean).join(' ');
  const yn = v => v === true ? '✓' : v === false ? '✗' : '?';
  const area = a => [a.area_built != null ? `${ui.fmtNum(a.area_built)} מ"ר` : '', a.area_yard ? `חצר ${ui.fmtNum(a.area_yard)}` : ''].filter(Boolean).join(' · ');
  const actionOf = a => a.considerations.map(c => c.required_action).filter(Boolean).join('\n');
  const STATUS_CLS = { active: 'ok', under_construction: 'info', trespass: 'bad', unused: 'warn', vacant: 'warn', third_party: 'info' };

  // ---------- היקף: הכול / תמורות / אחרים ----------
  const SCOPES = [['', 'הכול'], ['pc', 'תמורות ציבוריות'], ['other', 'נכסים אחרים']];
  const inScope = (a, s) => !s || (s === 'pc' ? a.right_source === 'public_consideration' : a.right_source !== 'public_consideration');
  const chips = document.getElementById('scopeChips');
  chips.addEventListener('click', e => {
    const pc = e.target.closest('[data-procchip]');
    if (pc) { form.elements.process.value = form.elements.process.value === 'active' ? '' : 'active'; render(); return; }
    const b = e.target.closest('[data-scope]'); if (!b) return;
    form.elements.scope.value = b.dataset.scope; render();
  });

  // ---------- קיבוץ ----------
  const STAGE_ORDER = ['future', 'construction', 'commitment', 'permit', 'form4', 'delivered', 'unknown', ''];
  const CONTRACT = { expired: 'חוזה פג', none: 'אין חוזה', soon: 'חוזה עומד לפוג', valid: 'חוזה בתוקף', open: 'חוזה בלי תאריך סיום', ended: 'החוזה הסתיים', '': 'בלי חוזה שכירות' };
  const GROUPS = {
    process: { key: a => a.active_processes.length ? 'active' : a.open_processes.length ? 'pending' : '',
      name: k => ({ active: 'יש תהליך פעיל', pending: 'תהליך ממתין', '': 'בלי תהליך פתוח' })[k], order: ['active', 'pending', ''] },
    contract: { key: a => a.contract_status || '', name: k => CONTRACT[k], order: ['expired', 'none', 'soon', 'valid', 'open', 'ended', ''] },
    // כל נכס עתידי נכנס לקבוצה אחת "עתידי" (התחייבות, היתר או בבנייה מוצגים כתגית על הכרטיסייה); נכס קיים – לפי שלב התמורה
    stage: { key: a => a.record_status === 'future' ? 'future' : a.consideration_stage || '', name: k => k === 'future' ? 'עתידי' : k ? label('consideration_stage', k) : 'ללא תהליך תמורה', order: STAGE_ORDER },
    operational_status: { key: a => a.operational_status || 'unknown', name: k => label('operational_status', k) || 'לא ידוע',
      order: ['trespass', 'unused', 'vacant', 'under_construction', 'third_party', 'active', 'renovation', 'unknown'] },
    use_domain: { key: a => a.use_domain || 'unknown', name: k => label('use_domain', k) || 'לא ידוע' },
    neighborhood: { key: a => a.neighborhood || '', name: k => k || 'ללא שכונה' },
  };

  // ---------- עמודות הטבלה והייצוא ----------
  const columns = [
    { title: 'מספר נכס', value: a => a.asset_number, cls: 'num',
      html: a => `<a href="asset.html?id=${encodeURIComponent(a.id)}">${esc(a.asset_number)}</a> <a class="folder-btn" href="bbmasset:${encodeURIComponent(a.asset_number)}" title="פתיחת תיקיית הנכס" aria-label="פתיחת תיקיית נכס ${esc(a.asset_number)}">📂</a>` },
    { title: 'כתובת', value: a => placeText(a) },
    { title: 'שכונה', value: a => a.neighborhood },
    { title: 'שימוש', value: a => useText(a) },
    { title: 'מצב תפעולי', value: a => label('operational_status', a.operational_status) },
    { title: 'שלב תמורה', value: a => label('consideration_stage', a.consideration_stage) },
    { title: 'יזם', value: a => (firstCons(a) || {}).developer },
    { title: 'גוש/חלקה', value: a => a.parcels_text, cls: 'num' },
    { title: 'שטח בנוי', value: a => a.area_built, cls: 'num' },
    { title: 'חצר', value: a => a.area_yard, cls: 'num' },
    { title: 'סמל מוסד', value: a => a.institution_code, cls: 'num' },
    { title: 'קיים/עתידי', value: a => label('record_status', a.record_status) },
    { title: 'מקור הזכות', value: a => label('right_source', a.right_source) },
    { title: 'מחזיק', value: a => a.holder_name },
    { title: 'שדות חובה חסרים', value: a => a.missing_required.map(data.requiredLabel).join(', ') },
    { title: 'סוג חוזה', value: a => a.current_contract ? data.contractKindLabel(a.current_contract.contract_kind) : '' },
    { title: 'השוכר', value: a => a.tenant_name },
    { title: 'מספר חוזה', value: a => a.current_contract ? a.current_contract.contract_no : '' },
    { title: 'דמי שימוש לחודש', value: a => a.monthly_fee, cls: 'num' },
    { title: 'מע"מ', value: a => !a.current_contract || a.current_contract.vat_applies == null ? '' : a.current_contract.vat_applies ? 'כן' : 'לא' },
    { title: 'תחילת החוזה', value: a => a.current_contract ? a.current_contract.start_date : '', cls: 'num' },
    { title: 'חוזה עד', value: a => a.contract_end || '', cls: 'num' },
    { title: 'מצב חוזה', value: a => a.contracts.length ? (data.CONTRACT_STATUS[a.contract_status] || [''])[0] : '' },
    { title: 'תהליכים פתוחים', value: a => a.open_processes.map(p => `${data.processTypeLabel(p.process_type)} (${data.processStatusLabel(p.status)})`).join('; ') },
    { title: 'פעולה נדרשת', value: a => actionOf(a) },
  ];

  // ---------- כרטיסייה ----------
  // רמז מתחת לחיפוש: כמה תוצאות יש לאותו חיפוש במקומות אחרים במערכת, עם קישור לחיפוש הכללי
  let hintSeq = 0;
  async function otherHint(q) {
    const box = document.getElementById('otherHint'), seq = ++hintSeq; q = (q || '').trim();
    if (q.length < 2) { box.hidden = true; return; }
    let sigs = []; try { sigs = await data.loadSignatures(); } catch (e) { sigs = []; }
    if (seq !== hintSeq) return;
    const r = data.searchAll(q, sigs), parts = [];
    Object.entries(data.SIG_KINDS).forEach(([k, name]) => { const n = r.signatures.filter(s => s.x.kind === k).length; if (n) parts.push(`${name} (${n})`); });
    if (r.contacts.length) parts.push(`אנשי קשר (${r.contacts.length})`);
    if (r.processes.length) parts.push(`תהליכים (${r.processes.length})`);
    box.hidden = !parts.length;
    box.innerHTML = parts.length ? `נמצא גם ב: ${parts.map(esc).join(' · ')} — <a href="${ui.withV('../search.html?q=' + encodeURIComponent(q))}">לחיפוש בכל המערכת</a>` : '';
  }
  let byStage = false;   // האם הרשימה מקובצת כרגע לפי שלב
  function card(a) {
    const c = firstCons(a);
    const st = a.operational_status;
    const kv = [
      ['גוש/חלקה', a.parcels_text],
      ['שטח', area(a)],
      ['יזם', c && c.developer ? c.developer.split('\n')[0] : ''],
      ['רישוי', c ? `היתר ${yn(c.has_permit)} · טופס 4 ${yn(c.has_form4)}` : ''],
      ['סמל מוסד', a.institution_code],
      ['מחזיק', a.holder_name],
      ['דמי שימוש', a.monthly_fee != null ? `${ui.fmtNum(a.monthly_fee)} ₪ לחודש` : ''],
      ['חוזה עד', a.contracts.length && a.contract_end ? ui.fmtDate(a.contract_end) : ''],
    ].filter(([, v]) => v);
    const act = actionOf(a);
    const href = `asset.html?id=${encodeURIComponent(a.id)}`;
    // בקיבוץ לפי שלב הקבוצה עצמה נקראת "עתידי", ולכן על הכרטיסייה מוצג השלב (התחייבות / היתר...) במקום התגית "עתידי"
    const stagePill = (a, st) => { const t = known(a.consideration_stage) ? label('consideration_stage', a.consideration_stage) : '';
      return t && t !== (known(st) ? label('operational_status', st) : '') ? `<span class="pill future">${esc(t)}</span>` : ''; };
    return `<div class="acard" data-href="${href}">
      <div class="acard-top">
        <span class="acard-id"><a class="acard-num" href="${href}">נכס ${esc(a.asset_number)}</a>
          <a class="folder-btn" href="bbmasset:${encodeURIComponent(a.asset_number)}" title="פתיחת תיקיית הנכס במחשב (עירייה)" aria-label="פתיחת תיקיית נכס ${esc(a.asset_number)}">📂</a></span>
        <span class="pills">
          ${known(st) ? `<span class="pill ${STATUS_CLS[st] || ''}">${esc(label('operational_status', st))}</span>` : ''}
          ${a.active_processes.length ? `<span class="pill warn" title="${esc(a.active_processes.map(p => data.processTypeLabel(p.process_type)).join(', '))}">תהליך פעיל${a.active_processes.length > 1 ? ' ×' + a.active_processes.length : ''}</span>` : ''}
          ${a.record_status !== 'future' ? '' : !byStage ? '<span class="pill future">עתידי</span>'
            : stagePill(a, st)}
          ${a.contract_status === 'expired' ? '<span class="pill bad">חוזה פג</span>' : a.contract_status === 'soon' ? '<span class="pill warn">חוזה עומד לפוג</span>' : a.contract_status === 'none' ? '<span class="pill bad">אין חוזה</span>' : ''}
        </span>
      </div>
      <div class="acard-title">${esc(placeText(a) || a.name || '')}${useText(a) ? ` <span class="sep">—</span> ${esc(useText(a))}` : ''}</div>
      ${kv.length ? `<dl class="acard-kv">${kv.map(([k, v]) => `<div><dt>${k}:</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
      ${act ? `<div class="acard-note">⚑ ${esc(act.split('\n')[0])}${act.includes('\n') ? ' …' : ''}</div>` : ''}
    </div>`;
  }

  // ---------- סינון ----------
  function filtersFromForm() {
    const f = {}; new FormData(form).forEach((v, k) => { if (v) f[k] = v; }); return f;
  }
  const norm = s => (s || '').toString().toLowerCase().replace(/["'״׳]/g, '');
  function filtered(f) {
    const base = data.listAssets({ ...f, q: '' });
    const q = norm(f.q).trim();
    return base.filter(a => {
      if (f.action && !actionOf(a)) return false;
      if (!q) return true;
      const c = firstCons(a) || {};
      const hay = norm([a.asset_number, a.name, a.title, a.address, a.address_note, a.neighborhood, a.institution_code, a.institution_name,
        a.parcels_text, a.holder_name, c.developer, c.request_number, a.street_code].join(' '));
      return q.split(/\s+/).every(w => hay.includes(w));
    });
  }

  let rows = [];
  function render() {
    const f = filtersFromForm();
    const all = filtered({ ...f, scope: '' });
    rows = all.filter(a => inScope(a, f.scope));
    const total = data.listAssets().length;

    chips.innerHTML = SCOPES.map(([s, t]) => `<button type="button" class="chip" data-scope="${s}" aria-pressed="${(f.scope || '') === s}">
      ${t} <span class="n">${all.filter(a => inScope(a, s)).length}</span></button>`).join('')
      + `<button type="button" class="chip chip-proc" data-procchip aria-pressed="${f.process === 'active'}">⚑ תהליך פעיל <span class="n">${data.listAssets().filter(a => a.active_processes.length).length}</span></button>`;
    otherHint(f.q);
    // כשמסננים או מקבצים לפי חוזה – מוצג גם סך דמי השימוש של הנכסים שברשימה
    const feeSum = f.contract_kind || f.contract_status || f.group === 'contract' ? rows.reduce((s, a) => s + (Number(a.monthly_fee) || 0), 0) : 0;
    document.getElementById('count').textContent = (rows.length === total ? `${total} נכסים` : `${rows.length} מתוך ${total} נכסים`) + (feeSum ? ` · סך דמי השימוש לחודש: ${ui.fmtNum(feeSum)} ₪ (לפני מע"מ)` : '');
    document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));

    if (!rows.length) { results.innerHTML = '<div class="card empty">לא נמצאו נכסים לפי החיפוש והסינון</div>'; }
    else if (view === 'table') {
      const head = '<thead><tr>' + columns.map(c => `<th scope="col">${c.title}</th>`).join('') + '</tr></thead>';
      const body = rows.map(a => `<tr data-href="asset.html?id=${encodeURIComponent(a.id)}">` + columns.map(c => `<td class="${c.cls || ''}">${c.html ? c.html(a) : esc(c.value(a) ?? '')}</td>`).join('') + '</tr>').join('');
      results.innerHTML = `<div class="table-wrap"><table class="data clickable">${head}<tbody>${body}</tbody></table></div>`;
    } else {
      const g = GROUPS[f.group];   // ברירת המחדל: ללא קיבוץ (רשימה אחת רציפה)
      byStage = g === GROUPS.stage;
      if (!g) { results.innerHTML = `<div class="cards">${rows.map(card).join('')}</div>`; }
      else {
        const map = new Map();
        rows.forEach(a => { const k = g.key(a); if (!map.has(k)) map.set(k, []); map.get(k).push(a); });
        const keys = [...map.keys()].sort((x, y) => {
          const o = g.order || [];
          const ix = o.indexOf(x), iy = o.indexOf(y);
          if (ix !== iy) return (ix < 0 ? 99 : ix) - (iy < 0 ? 99 : iy);
          return String(g.name(x)).localeCompare(String(g.name(y)), 'he');
        });
        results.innerHTML = keys.map(k => `<details class="group" open>
          <summary><span class="dot"></span>${esc(g.name(k))} <span class="n">${map.get(k).length}</span></summary>
          <div class="cards">${map.get(k).map(card).join('')}</div></details>`).join('');
      }
    }
    // שומר את הסינון בכתובת, כדי שאפשר לשתף קישור לרשימה מסוננת
    const qs = new URLSearchParams(f).toString();
    history.replaceState(null, '', '?' + qs + '&v=' + ui.VERSION);
    try { sessionStorage.setItem('bbm_list_qs', qs); } catch (e) { /* לא חובה */ }
  }

  // לחיצה בכל מקום על כרטיסייה / שורה פותחת את הנכס (חוץ מקישורים בתוכה, כמו כפתור התיקייה)
  results.addEventListener('click', e => {
    if (e.target.closest('a')) return;
    const el = e.target.closest('[data-href]');
    if (!el) return;
    if (e.ctrlKey || e.metaKey) window.open(el.dataset.href, '_blank'); else location.href = el.dataset.href;
  });

  // טעינת סינון מהכתובת
  new URLSearchParams(location.search).forEach((v, k) => {
    const el = form.elements[k]; if (!el) return;
    if (el.type === 'checkbox') el.checked = v === el.value; else el.value = v;
    if (!['q', 'scope', 'group'].includes(k)) document.getElementById('more').open = true;
  });
  form.addEventListener('input', render);
  form.addEventListener('reset', () => setTimeout(render));
  form.addEventListener('submit', e => e.preventDefault());

  document.getElementById('exportBtn').onclick = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    ui.download(`נכסים-${stamp}.csv`, data.toCsv(rows, columns));  // כל התוצאות המסוננות
  };
  render();
})();

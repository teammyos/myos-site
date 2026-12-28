/*
 * רכיבי ממשק משותפים: כותרת ותפריט, בדיקת כניסה, פונקציות עזר.
 * כל דף קורא ל-BBM.ui.start({ base, active }) ומקבל את הנתונים טעונים.
 */
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const param = name => new URLSearchParams(location.search).get(name);
  // גרסת האתר: מוצמדת לקישורים פנימיים, כדי שהדפדפן לא יציג דף ישן מהזיכרון אחרי עדכון
  const VERSION = '20261228a';
  const withV = url => url + (url.includes('?') ? '&' : '?') + 'v=' + VERSION;
  // קישור חזרה לרשימת הנכסים – עם החיפוש והסינון האחרונים
  function listUrl(base = '') {
    let qs = '';
    try { qs = sessionStorage.getItem('bbm_list_qs') || ''; } catch (e) { /* לא חובה */ }
    return withV(base + 'assets/index.html' + (qs ? '?' + qs : ''));
  }

  function header(base, active) {
    // תפריט צד (ימין), בסגנון Gmail. פריטים עם soon – מתוכננים, עוד לא נבנו.
    const items = [
      ['index.html', 'דף הבית', 'home', '🏠'],
      ['search.html', 'חיפוש כללי', 'search', '🔎'],
      ['assets/index.html', 'נכסים', 'assets', '🏢'],
      ['signatures.html', 'מעקב חתימות', 'signatures', '✍️'],
      ['allocations.html', 'הקצאות', 'allocations', '📒'],
      ['assets/dashboard.html', 'תמונת מצב', 'dashboard', '📊'],
      ['processes.html', 'תהליכים', 'processes', '⚑'],
      ['contacts.html', 'אנשי קשר', 'contacts', '👤'],
      [null, 'דוחות', 'reports', '📑'],
      ['whatsnew.html', 'מה חדש', 'whatsnew', '✨'],
      ['feedback.html', 'פניות ושיפורים', 'feedback', '💬']
    ];
    const nav = items.map(([href, text, key, ico]) => href
      ? `<a href="${withV(base + href)}"${key === active ? ' aria-current="page"' : ''}><span class="ico" aria-hidden="true">${ico}</span>${text}</a>`
      : `<span class="soon" title="מתוכנן – עוד לא נבנה"><span class="ico" aria-hidden="true">${ico}</span>${text}<small>בקרוב</small></span>`).join('');
    const demo = BBM.data.mode === 'demo'
      ? '<div class="demo-bar" role="status">מצב הדגמה: נתוני דוגמה בלבד. שינויים נשמרים רק בלשונית הזו ונמחקים כשסוגרים אותה. <button class="link" type="button" onclick="BBM.data.resetDemo()">איפוס נתוני הדוגמה</button> · <a href="?demo=0">יציאה ממצב הדגמה</a></div>' : '';
    document.body.classList.add('has-side');
    return `${demo}<header class="top"><div class="side-head"><a class="brand" href="${withV(base + 'index.html')}">BBM · ניהול נכסים</a>
      <button type="button" class="nav-toggle" aria-label="תפריט" aria-expanded="false" onclick="const h=this.closest('header');this.setAttribute('aria-expanded',h.classList.toggle('open'))">☰</button></div>
      <nav aria-label="תפריט ראשי">${nav}</nav><div class="user" id="userBox"></div></header>`;
  }

  // בדיקת גרסה: אם עלתה לאתר גרסה חדשה והדפדפן מציג דף ישן מהזיכרון – טוען מחדש פעם אחת.
  // כך משתמשים לא צריכים Ctrl+F5 אחרי עדכון. המספר ב-version.json מתעדכן יחד עם VERSION.
  async function checkVersion(base) {
    try {
      const r = await fetch(base + 'version.json?r=' + Date.now(), { cache: 'no-store' });
      const { v } = await r.json();
      if (!v || v === VERSION) return;
      const key = 'bbm_reloaded_' + v;
      if (sessionStorage.getItem(key)) return;  // כבר ניסינו – לא נכנסים ללולאה
      sessionStorage.setItem(key, '1');
      const u = new URL(location.href); u.searchParams.set('v', v);
      location.replace(u.toString());
    } catch (e) { /* בלי רשת או בלי אחסון – ממשיכים כרגיל */ }
  }

  // תזכורת גיבוי למנהל: אם עבר יותר משבוע מהגיבוי האחרון (או שלא נעשה אף פעם), מוצג פס בראש הדף.
  // הבדיקה מול המסד נעשית לכל היותר פעם בשעה (נשמרת בלשונית).
  async function backupReminder(base, active) {
    if (active === 'backup') return;
    try {
      let c = null; try { c = JSON.parse(sessionStorage.getItem('bbm_backup_check') || 'null'); } catch (e) { c = null; }
      if (!c || Date.now() - c.at > 3600000) {
        const { data: rows, error } = await BBM.data.supabase.from('backup_log').select('created_at').order('created_at', { ascending: false }).limit(1);
        if (error) return;
        c = { at: Date.now(), last: rows[0] ? rows[0].created_at : null };
        try { sessionStorage.setItem('bbm_backup_check', JSON.stringify(c)); } catch (e) { /* לא קריטי */ }
      }
      const days = c.last ? Math.floor((Date.now() - new Date(c.last)) / 86400000) : null;
      if (days !== null && days < 7) return;
      const m = document.querySelector('main'); if (!m) return;
      m.insertAdjacentHTML('afterbegin', `<div class="backup-warn" role="status">💾 ${days === null ? 'עוד לא נעשה גיבוי לנתוני המערכת.' : `הגיבוי האחרון נעשה לפני ${days} ימים.`} <a href="${withV(base + 'backup.html')}">לגיבוי עכשיו</a></div>`);
    } catch (e) { /* תזכורת בלבד – לא עוצרת את הדף */ }
  }

  // ---------- מצב עריכה אחיד לכל טופס במערכת ----------
  // watchEdit(card, { save, close }): כשהטופס מוצג הוא נצבע בצבע "עריכה"; Escape יוצא ממנו.
  // אם שונה משהו – נשאלת השאלה "לשמור את השינויים?" (שמירה / יציאה בלי לשמור / המשך עריכה).
  let editing = null;
  function askLeave(onSave, onDrop) {
    let dlg = document.getElementById('leaveDlg');
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.id = 'leaveDlg'; dlg.className = 'ask';
      dlg.innerHTML = `<h2>לשמור את השינויים?</h2><p>יש שינויים שעוד לא נשמרו.</p>
        <div class="ask-actions"><button type="button" class="primary" data-a="save">שמירה</button>
        <button type="button" data-a="drop">יציאה בלי לשמור</button><button type="button" class="link" data-a="stay">המשך עריכה</button></div>`;
      document.body.appendChild(dlg);
    }
    dlg.onclick = ev => { const a = ev.target.dataset.a; if (!a) return; dlg.close(); if (a === 'save') onSave(); else if (a === 'drop') onDrop(); };
    dlg.showModal(); dlg.querySelector('[data-a=save]').focus();
  }
  function leaveEdit() {
    const e = editing; if (!e) return;
    if (!document.contains(e.card)) { editing = null; return; }
    const done = () => { e.close(); if (editing === e && !document.contains(e.card)) editing = null; };
    if (e.dirty) askLeave(e.save, done); else done();
  }
  // cls: לטופס שמוצג תמיד ונכנס לעריכה במקום (אותם שדות הופכים לתיבות) – מצב העריכה נקבע לפי המחלקה הזו ולא לפי hidden.
  function watchEdit(card, { save, close, page = false, cls = '' }) {
    const on = () => { editing = { card, save, close, dirty: false }; card.classList.add('editing-card'); if (page) document.body.classList.add('page-editing'); };
    const off = () => { if (editing && editing.card === card) editing = null; card.classList.remove('editing-card'); };
    ['input', 'change'].forEach(t => card.addEventListener(t, e => { if (editing && editing.card === card && e.isTrusted) editing.dirty = true; }));
    const active = () => cls ? card.classList.contains(cls) : !card.hidden;
    new MutationObserver(() => { const a = active(), was = !!(editing && editing.card === card); if (a && !was) on(); else if (!a && (was || card.classList.contains('editing-card'))) off(); })
      .observe(card, { attributes: true, attributeFilter: [cls ? 'class' : 'hidden'] });
    if (active()) on();
  }
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !editing || document.querySelector('dialog[open]') || document.querySelector('.combo-pop')) return;
    e.preventDefault(); leaveEdit();
  });

  // ---------- רשימה נפתחת עם חיפוש ----------
  // כל <select>, וכל <input data-combo='["א","ב"]'> (בחירה או הקלדת ערך חדש),
  // מקבלים חלון בחירה שהשורה הראשונה בו היא חיפוש שמצמצם את הרשימה. השדה המקורי נשאר ומחזיק את הערך.
  const COMBO_MIN = 1;
  let comboPop = null;
  const closeCombo = () => { if (comboPop) { comboPop.remove(); comboPop = null; } };
  function makeCombo(el) {
    const isSel = el.tagName === 'SELECT';
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'combo-btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    const lab = el.getAttribute('aria-label'); if (lab) btn.setAttribute('aria-label', lab);
    const opts = () => isSel ? [...el.options].map(o => ({ v: o.value, t: o.textContent }))
      : (() => { try { return JSON.parse(el.dataset.combo || '[]'); } catch (e) { return []; } })().map(x => ({ v: x, t: x }));
    const sync = () => {
      const t = isSel ? ((el.selectedOptions[0] || {}).textContent || '') : el.value;
      btn.textContent = t || el.getAttribute('placeholder') || '—';
      btn.classList.toggle('ph', !el.value); btn.disabled = el.disabled;
    };
    const pick = v => { el.value = v; sync(); closeCombo();
      el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); btn.focus();
      if (editing && editing.card.contains(el)) editing.dirty = true; };
    btn.addEventListener('click', () => {
      if (comboPop) { closeCombo(); return; }
      const pop = comboPop = document.createElement('div'); pop.className = 'combo-pop';
      pop.innerHTML = `<input type="search" class="combo-q" placeholder="${isSel ? 'חיפוש ברשימה…' : 'חיפוש, או הקלדת ערך חדש…'}" aria-label="חיפוש ברשימה"><ul role="listbox"></ul>`;
      document.body.appendChild(pop);
      const r = btn.getBoundingClientRect(), w = Math.max(r.width, 220);
      pop.style.width = w + 'px'; pop.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
      const below = innerHeight - r.bottom > 260 || r.top < 260;
      if (below) pop.style.top = (r.bottom + 4) + 'px'; else pop.style.bottom = (innerHeight - r.top + 4) + 'px';
      const q = pop.querySelector('.combo-q'), ul = pop.querySelector('ul'); let rows = [], at = -1;
      const norm = x => String(x || '').toLowerCase().replace(/["'״׳]/g, '');
      const draw = () => {
        const term = norm(q.value).trim(), all = opts();
        rows = all.filter(o => !term || norm(o.t).includes(term));
        const typed = q.value.trim();
        if (!isSel) { if (typed && !all.some(o => o.v === typed)) rows.push({ v: typed, t: `＋ להוסיף: ${typed}`, add: true }); if (el.value) rows.push({ v: '', t: '✕ ניקוי השדה', add: true }); }
        at = rows.length && term ? 0 : rows.findIndex(o => o.v === el.value && !o.add);
        ul.innerHTML = rows.length ? rows.map((o, i) => `<li role="option" data-i="${i}" class="${o.add ? 'add' : ''}${i === at ? ' at' : ''}${o.v === el.value && !o.add ? ' cur' : ''}">${esc(o.t)}</li>`).join('')
          : '<li class="none">אין תוצאות</li>';
        const cur = ul.querySelector('.at'); if (cur) cur.scrollIntoView({ block: 'nearest' });
      };
      q.addEventListener('input', draw);
      q.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeCombo(); btn.focus(); }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!rows.length) return; at = (at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
          ul.querySelectorAll('li').forEach((li, i) => li.classList.toggle('at', i === at)); ul.children[at].scrollIntoView({ block: 'nearest' }); }
        else if (e.key === 'Enter') { e.preventDefault(); if (rows[at]) pick(rows[at].v); }
        else if (e.key === 'Tab') closeCombo();
      });
      ul.addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (li) pick(rows[+li.dataset.i].v); });
      draw(); q.focus();
    });
    el.classList.add('combo-src'); el.tabIndex = -1; el.after(btn);
    el.addEventListener('change', sync); el.addEventListener('focus', () => btn.focus());
    if (isSel) new MutationObserver(sync).observe(el, { childList: true });
    el._comboSync = sync; sync();
  }
  function startCombos() {
    const scan = () => document.querySelectorAll('select, input[data-combo]').forEach(el => {
      if (el._comboSync) { el._comboSync(); return; }
      if (el.hasAttribute('data-plain') || el.multiple) return;
      if (el.tagName === 'SELECT' && el.options.length < COMBO_MIN) return;
      makeCombo(el);
    });
    let t = 0; new MutationObserver(() => { clearTimeout(t); t = setTimeout(scan, 30); }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('mousedown', e => { if (comboPop && !comboPop.contains(e.target) && !e.target.closest('.combo-btn')) closeCombo(); });
    window.addEventListener('scroll', e => { if (comboPop && !comboPop.contains(e.target)) closeCombo(); }, true);
    window.addEventListener('resize', closeCombo);
    scan();
  }

  async function start({ base = '', active = '' } = {}) {
    checkVersion(base);
    document.body.insertAdjacentHTML('afterbegin', header(base, active));
    const main = document.querySelector('main');
    if (BBM.data.mode === 'live') {
      const { data } = await BBM.data.supabase.auth.getSession();
      if (!data.session) { location.href = base + 'login.html?next=' + encodeURIComponent(location.href); return false; }
      const { data: me } = await BBM.data.supabase.from('app_users').select('*').eq('id', data.session.user.id).maybeSingle();
      BBM.me = me;
      document.getElementById('userBox').innerHTML =
        `<span>${esc(data.session.user.email)}</span> <button class="link" id="logout">יציאה</button>`;
      document.getElementById('logout').onclick = async () => { await BBM.data.supabase.auth.signOut(); location.href = base + 'login.html'; };
      if (!me || !me.approved) {
        main.innerHTML = '<div class="card"><h1>ממתין לאישור מנהל</h1><p>החשבון נוצר. מנהל המערכת צריך לאשר אותו לפני שתוכל לצפות בנתונים.</p></div>';
        return false;
      }
      // קישור לניהול משתמשים – למנהלים בלבד
      if (me.role === 'admin') {
        const nav = document.querySelector('header.top nav');
        const link = (href, text, key, ico) => `<a href="${withV(base + href)}"${active === key ? ' aria-current="page"' : ''}><span class="ico" aria-hidden="true">${ico}</span>${text}</a>`;
        nav.insertAdjacentHTML('beforeend', '<div class="nav-sep">ניהול</div>' + link('users.html', 'ניהול משתמשים', 'users', '🔑') + link('import.html', 'ייבוא', 'import', '⬆️') + link('backup.html', 'גיבוי', 'backup', '💾'));
        backupReminder(base, active);
      }
    } else {
      BBM.me = { role: 'admin', approved: true };
    }
    startCombos();
    try { await BBM.data.init(); }
    catch (e) { main.innerHTML = `<div class="card error">שגיאה בטעינת הנתונים: ${esc(e.message)}</div>`; return false; }
    return true;
  }

  const canEdit = () => BBM.me && ['editor', 'admin'].includes(BBM.me.role);
  const canEditLimited = () => BBM.me && ['editor_limited', 'editor', 'admin'].includes(BBM.me.role);

  // תרגום שגיאות נפוצות של המסד לעברית, כדי שעובד לא יראה הודעה גולמית באנגלית
  const COL_HE = { physical_type: 'סוג פיזי', record_status: 'קיים / עתידי', asset_number: 'מספר נכס', name: 'שם' };
  function dbError(msg) {
    const m = String(msg || '');
    let x = /null value in column "([^"]+)"/i.exec(m);
    if (x) return `לא נשמר: חסר ערך בשדה חובה "${COL_HE[x[1]] || x[1]}". יש למלא אותו ולשמור שוב.`;
    if (/duplicate key value/i.test(m)) return 'לא נשמר: הערך הזה כבר קיים במערכת (למשל מספר שכבר בשימוש).';
    if (/row-level security|permission denied/i.test(m)) return 'לא נשמר: אין לך הרשאה לפעולה הזו.';
    if (/failed to fetch|networkerror|load failed/i.test(m)) return 'לא נשמר: אין חיבור לשרת. בדקו את החיבור לאינטרנט ונסו שוב.';
    return m;
  }

  // ---------- שדות חובה ----------
  // כל שדה עם required מקבל (ב-CSS) תווית קטנה "חובה". שדה חובה שלא מולא נצבע באדום בזמן השמירה, עד שממלאים אותו.
  function markInvalid(el) {
    el.classList.add('invalid-field');
    const lab = el.closest('label.f'); if (lab) lab.classList.add('invalid');
  }
  function clearInvalid(el) {
    if (!el.classList || !el.classList.contains('invalid-field') || !String(el.value || '').trim()) return;
    el.classList.remove('invalid-field');
    const lab = el.closest('label.f'); if (lab) lab.classList.remove('invalid');
  }
  let reqToastAt = 0;
  function requiredNotice(first) {
    if (Date.now() - reqToastAt < 1500) return; reqToastAt = Date.now();
    toast('יש שדות חובה שלא מולאו – הם מסומנים באדום', 'err');
    const sec = first.closest('details'); if (sec) sec.open = true;
    const target = first.classList.contains('combo-src') && first.nextElementSibling ? first.nextElementSibling : first;
    target.scrollIntoView({ block: 'center', behavior: 'smooth' }); try { target.focus({ preventScroll: true }); } catch (e) {}
  }
  // לטפסים שנשמרים בכפתור ולא ב-submit (כרטיס הנכס): בודק את שדות החובה שבתוך root
  function checkRequired(root) {
    const inForm = root.tagName === 'FORM';
    const bad = [...root.querySelectorAll('[required]')].filter(el => !el.disabled && (inForm || !el.closest('form')) && !String(el.value || '').trim());
    bad.forEach(markInvalid);
    if (bad.length) {   // שדה בלשונית אחרת: עוברים אליה כדי שיראו אותו
      const pn = bad[0].closest('.tabpanel[hidden]'), tb = pn && document.querySelector(`[data-tab="${pn.id.replace('panel-', '')}"]`);
      if (tb) tb.click();
      requiredNotice(bad[0]);
    }
    return !bad.length;
  }
  // טפסים רגילים: הדפדפן מודיע על שדה חובה ריק (invalid) לפני השליחה – מסמנים באדום במקום הבועה של הדפדפן
  document.addEventListener('invalid', e => {
    const el = e.target; if (!el.validity || !el.validity.valueMissing) return;
    e.preventDefault(); markInvalid(el); requiredNotice(el);
  }, true);
  ['input', 'change'].forEach(t => document.addEventListener(t, e => clearInvalid(e.target), true));

  function toast(msg, kind = 'ok') {
    if (kind === 'err') msg = dbError(msg);
    const t = document.createElement('div');
    t.className = 'toast ' + kind; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 3500);
  }

  function selectHtml(name, list, value, { parent, empty = '— בחר —', id, required = false } = {}) {
    const opts = BBM.data.options(list, parent)
      .map(o => `<option value="${esc(o.code)}"${o.code === value ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
    return `<select name="${name}" id="${id || name}"${required ? ' required' : ''}><option value="">${empty}</option>${opts}</select>`;
  }

  function download(filename, content, type = 'text/csv;charset=utf-8') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const fmtDate = d => d ? new Date(d).toLocaleDateString('he-IL') : '';
  const fmtNum = n => n == null || n === '' ? '' : Number(n).toLocaleString('he-IL');

  // תרגום הודעות שגיאה נפוצות של מערכת הכניסה לעברית
  function authError(err) {
    const m = String((err && (err.message || err.msg)) || err || '');
    if (/invalid login credentials/i.test(m)) return 'הדוא"ל או הסיסמה שגויים.';
    if (/email not confirmed/i.test(m)) return 'כתובת הדוא"ל עדיין לא אומתה. יש ללחוץ על הקישור שנשלח במייל.';
    if (/already registered|already been registered/i.test(m)) return 'כבר קיים חשבון עם כתובת הדוא"ל הזו. אפשר להיכנס, או ללחוץ "שכחתי סיסמה".';
    if (/rate limit|too many|security purposes/i.test(m)) return 'בוצעו יותר מדי ניסיונות. נא להמתין כמה דקות ולנסות שוב.';
    if (/sending|smtp|email.*(fail|error)|error.*email/i.test(m)) return 'לא הצלחנו לשלוח את המייל כרגע. נסו שוב מאוחר יותר, או פנו למנהל המערכת.';
    if (/password should be at least|weak password/i.test(m)) return 'הסיסמה קצרה או חלשה מדי. יש לבחור לפחות 8 תווים.';
    if (/same.*password|different from the old/i.test(m)) return 'הסיסמה החדשה זהה לסיסמה הקודמת. יש לבחור סיסמה אחרת.';
    if (/failed to fetch|network/i.test(m)) return 'אין חיבור לשרת. בדקו את החיבור לאינטרנט ונסו שוב.';
    return 'אירעה שגיאה: ' + m;
  }

  window.BBM.ui = { checkRequired, dbError, watchEdit, leaveEdit, start, withV, listUrl, VERSION, esc, param, toast, selectHtml, download, fmtDate, fmtNum, canEdit, canEditLimited, authError };
})();

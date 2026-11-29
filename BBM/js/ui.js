/*
 * רכיבי ממשק משותפים: כותרת ותפריט, בדיקת כניסה, פונקציות עזר.
 * כל דף קורא ל-BBM.ui.start({ base, active }) ומקבל את הנתונים טעונים.
 */
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const param = name => new URLSearchParams(location.search).get(name);
  // גרסת האתר: מוצמדת לקישורים פנימיים, כדי שהדפדפן לא יציג דף ישן מהזיכרון אחרי עדכון
  const VERSION = '20261129d';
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
      ['assets/index.html', 'נכסים', 'assets', '🏢'],
      ['signatures.html', 'מעקב חתימות', 'signatures', '✍️'],
      ['assets/dashboard.html', 'תמונת מצב', 'dashboard', '📊'],
      [null, 'תהליכים', 'processes', '⚑'],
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
        nav.insertAdjacentHTML('beforeend', '<div class="nav-sep">ניהול</div>' + link('users.html', 'ניהול משתמשים', 'users', '🔑') + link('import.html', 'ייבוא', 'import', '⬆️'));
      }
    } else {
      BBM.me = { role: 'admin', approved: true };
    }
    try { await BBM.data.init(); }
    catch (e) { main.innerHTML = `<div class="card error">שגיאה בטעינת הנתונים: ${esc(e.message)}</div>`; return false; }
    return true;
  }

  const canEdit = () => BBM.me && ['editor', 'admin'].includes(BBM.me.role);
  const canEditLimited = () => BBM.me && ['editor_limited', 'editor', 'admin'].includes(BBM.me.role);

  function toast(msg, kind = 'ok') {
    const t = document.createElement('div');
    t.className = 'toast ' + kind; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 3500);
  }

  function selectHtml(name, list, value, { parent, empty = '— בחר —', id } = {}) {
    const opts = BBM.data.options(list, parent)
      .map(o => `<option value="${esc(o.code)}"${o.code === value ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
    return `<select name="${name}" id="${id || name}"><option value="">${empty}</option>${opts}</select>`;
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

  window.BBM.ui = { start, withV, listUrl, VERSION, esc, param, toast, selectHtml, download, fmtDate, fmtNum, canEdit, canEditLimited, authError };
})();

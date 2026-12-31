// חיפוש כללי דינמי – משותף לדף הבית ולדף "חיפוש כללי". התוצאות מתעדכנות תוך כדי הקלדה.
// BBM.searchBox(form, results, { count, url, home, idle, base })
(function () {
  window.BBM.searchBox = function (form, results, o = {}) {
    const { ui, data } = BBM, esc = ui.esc, B = o.base || '';
    const setCount = t => { if (o.count) o.count.textContent = t; };
    // מעקב החתימות נטען מהשרת פעם אחת, ברקע; עד שהוא מגיע מוצגות שאר התוצאות
    let sigs = [], sigErr = '', sigLoad = null;
    let allocs = [], allocErr = '';
    const loadSigs = () => sigLoad || (sigLoad = Promise.all([
      data.loadSignatures().then(d => { sigs = d; }, e => { sigErr = e.message || String(e); }).then(() => render()),
      data.loadAllocations().then(d => { allocs = d; }, e => { allocErr = e.message || String(e); }).then(() => render())]));
  const fmtD = d => d ? new Date(d).toLocaleDateString('he-IL') : '';
  const MAX = 8;
  const loose = r => r.m === 1 ? ' <span class="pill info" title="לא נמצא בדיוק כפי שהוקלד; נמצא בכתיב דומה">כתיב דומה</span>' : '';
  const enc = encodeURIComponent;

  function section(title, icon, rows, line, moreHref) {
    if (!rows.length) return '';
    return `<details class="group" open><summary><span class="dot"></span>${icon} ${esc(title)} <span class="n">${rows.length}</span></summary>
      <div class="contacts">${rows.slice(0, MAX).map(line).join('')}</div>
      ${rows.length > MAX ? `<p class="more-link"><a href="${moreHref}">לכל ${rows.length} התוצאות ←</a></p>` : ''}</details>`;
  }
  function render() {
    const q = form.elements.q.value.trim();
    if (o.url) history.replaceState(null, '', q ? '?q=' + enc(q) + '&v=' + ui.VERSION : '?v=' + ui.VERSION);
    if (q.length < 2) { results.innerHTML = o.home ? '' : '<div class="card empty">מקלידים לפחות שני תווים</div>'; setCount(o.idle || ''); return; }
    const r = data.searchAll(q, sigs, allocs), total = r.assets.length + r.signatures.length + r.allocations.length + r.contacts.length + r.processes.length;
    setCount(total ? `${total} תוצאות לחיפוש "${q}"` : `אין תוצאות לחיפוש "${q}"`);
    const byKind = k => r.signatures.filter(s => s.x.kind === k);
    const sigLine = s => { const x = s.x, e = x.extra || {};
      const main = [x.gush ? `גוש ${x.gush}${x.helka ? ' חלקה ' + x.helka : ''}` : '', x.address, x.essence, e.plan ? 'תכנית ' + e.plan : '', e.tatzar_no ? 'תצ"ר ' + e.tatzar_no : ''].filter(Boolean).join(' · ');
      const sub = [x.sign_date ? fmtD(x.sign_date) : '', x.request_number ? 'בקשה ' + x.request_number : '', x.kind === 'form4' || x.kind === 'condo_plan' ? (x.signed ? 'נחתם' : 'לא נחתם') : '', x.notes].filter(Boolean).join(' · ');
      return `<a class="proc-row" href="${B}signatures.html?kind=${x.kind}&q=${enc(q)}"><span class="proc-main"><strong>${esc(main || '—')}</strong><span>${loose(s)}</span></span>${sub ? `<span class="proc-meta">${esc(sub)}</span>` : ''}</a>`; };
    results.innerHTML =
      section('נכסים', '🏢', r.assets, a => `<a class="proc-row" href="${B}assets/asset.html?id=${enc(a.x.id)}"><span class="proc-main"><strong>${esc(a.x.asset_number)} · ${esc(a.x.title || a.x.address || '')}</strong><span>${loose(a)}</span></span>
          <span class="proc-meta">${esc([a.x.parcels.map(p => `גוש ${p.gush} חלקה ${p.helka}`).join(', '), a.x.record_status === 'future' ? 'עתידי' : '', a.x.holder_name ? 'מחזיק: ' + a.x.holder_name : ''].filter(Boolean).join(' · '))}</span></a>`,
        `${B}assets/index.html?q=${enc(q)}`) +
      Object.entries(data.SIG_KINDS).map(([k, name]) => section('מעקב חתימות – ' + name, '✍️', byKind(k), sigLine, `${B}signatures.html?kind=${k}&q=${enc(q)}`)).join('') +
      section('הקצאות', '📒', r.allocations, a => `<a class="proc-row" href="${B}allocations.html?open=${enc(a.x.id)}"><span class="proc-main"><strong>${esc(a.x.name || '—')}</strong><span>${a.x.status === 'invalid' ? '<span class="pill bad">לא תקפה</span>' : ''}${loose(a)}</span></span>
          <span class="proc-meta">${esc([a.x.gush ? `גוש ${a.x.gush}${a.x.helka ? ' חלקה ' + a.x.helka : ''}` : '', a.x.address, a.x.purpose].filter(Boolean).join(' · '))}</span></a>`, `${B}allocations.html?q=${enc(q)}`) +
      section('אנשי קשר', '👤', r.contacts, c => `<a class="proc-row" href="${B}contacts.html?id=${enc(c.x.id)}"><span class="proc-main"><strong>${esc(c.x.name)}</strong><span>${loose(c)}</span></span>
          <span class="proc-meta">${esc([data.label('holder_type', c.x.holder_type), c.x.contact_name, c.x.phone].filter(Boolean).join(' · '))}</span></a>`, `${B}contacts.html?q=${enc(q)}`) +
      section('תהליכים', '⚑', r.processes, p => `<a class="proc-row" href="${B}assets/asset.html?id=${enc(p.x.asset.id)}#proc"><span class="proc-main"><strong>${esc(p.x.asset.asset_number)} · ${esc(p.x.asset.title || '')}</strong><span>${loose(p)}</span></span>
          <span class="proc-meta">${esc([data.processTypeLabel(p.x.process_type), data.processStatusLabel(p.x.status), p.x.description].filter(Boolean).join(' · '))}</span></a>`, B + 'processes.html') +
      (allocErr ? `<div class="card error">ספר ההקצאות לא נטען ולכן לא נכלל בחיפוש: ${esc(allocErr)}</div>` : '') +
      (sigErr ? `<div class="card error">מעקב החתימות לא נטען ולכן לא נכלל בחיפוש: ${esc(sigErr)}</div>` : '') +
      (total ? '' : '<div class="card empty">לא נמצא דבר. אפשר לנסות מילה אחת פחות, או רק את שם הרחוב.</div>');
  }
    form.addEventListener('input', () => { loadSigs(); render(); });
    form.addEventListener('focusin', loadSigs);
    if (form.elements.q.value.trim()) loadSigs();
    render();
    return { render };
  };
})();

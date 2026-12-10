/* BBM – לשונית "חוזים" בכרטיס הנכס: הצגת החוזה הנוכחי והקודמים, הוספה, חידוש ועריכה.
   החוזים הם חלק מהנכס (אין דף נפרד לנכסים מושכרים); סינון לפי חוזה נעשה ברשימת הנכסים. */
(function () {
  const { ui, data } = window.BBM, esc = ui.esc;
  const money = v => v == null || v === '' ? '' : `${ui.fmtNum(v)} ₪`;
  const vatText = c => c.vat_applies === true ? 'חל מע"מ (עוסק)' : c.vat_applies === false ? 'בלי מע"מ (מגורים)' : '';
  const pill = s => { const x = data.CONTRACT_STATUS[s]; return x ? `<span class="pill ${x[1]}">${x[0]}</span>` : ''; };
  const kv = items => `<dl class="sig-kv">${items.filter(([, v, always]) => v || always).map(([t, v]) => `<div><dt>${esc(t)}</dt><dd>${v ? esc(v) : '<span class="muted">—</span>'}</dd></div>`).join('')}</dl>`;

  function contractHtml(c, isCurrent, canEdit) {
    const h = c.holder || {};
    const meta = `${c.created_by_name ? 'נרשם על ידי ' + c.created_by_name : ''}${c.created_at ? ' · ' + new Date(c.created_at).toLocaleDateString('he-IL') : ''}`;
    return `<div class="rent-contract${isCurrent ? '' : ' past'}">
      <div class="sig-card-head"><strong>${isCurrent ? 'החוזה הנוכחי' : 'חוזה קודם'} · ${esc(data.contractKindLabel(c.contract_kind))}${c.contract_no ? ' · מס\' ' + esc(c.contract_no) : ''} ${pill(c.status)}</strong>
        ${canEdit ? `<span class="sig-card-actions"><button type="button" class="${isCurrent ? 'primary' : ''}" data-contract-edit="${esc(c.id)}">✎ עריכת החוזה</button></span>` : ''}</div>
      <h3 class="rent-h">הצדדים</h3>
      ${kv([['המשכיר', c.lessor, 1], ['באמצעות', c.via_company], ['השוכר', h.name, 1], ['ת"ז / ח"פ', h.id_number], ['החותם מטעם השוכר', c.tenant_signer], ['איש קשר', [h.contact_name, h.phone, h.email].filter(Boolean).join(' · ')]])}
      <h3 class="rent-h">החוזה</h3>
      ${kv([['סוג ההתקשרות', c.contract_type], ['תאריך חתימה', ui.fmtDate(c.signed_date)], ['תחילת החוזה', ui.fmtDate(c.start_date), 1], ['סיום החוזה', ui.fmtDate(c.end_date), 1], ['אופציה להארכה', c.option_terms], ['מטרת השימוש', c.permitted_use], ['הסתיים מוקדם / בוטל', ui.fmtDate(c.terminated_date)]])}
      <h3 class="rent-h">כספים</h3>
      ${kv([['דמי שימוש לחודש (לפני מע"מ)', money(c.monthly_fee), 1], ['מע"מ', vatText(c)], ['הצמדה', c.indexation], ['מועד ואופן התשלום', c.payment_terms], ['ערבויות ובטחונות', c.guarantees]])}
      ${c.fee_changes.length ? `<p class="sig-card-note"><span class="muted">שינויים בדמי השימוש:</span><br>${c.fee_changes.map(f => `${esc(ui.fmtDate(f.effective_date))}: ${esc(money(f.old_fee) || '—')} ← <strong>${esc(money(f.new_fee) || '—')}</strong>${f.note ? ' · ' + esc(f.note) : ''}${f.created_by_name ? ` <span class="muted">(${esc(f.created_by_name)})</span>` : ''}`).join('<br>')}</p>` : ''}
      ${c.notes ? `<p class="sig-card-note"><span class="muted">הערות:</span> ${esc(c.notes)}</p>` : ''}
      <p class="hint">${h.id ? `<a href="../contacts.html?id=${encodeURIComponent(h.id)}">לכרטיס איש הקשר של השוכר</a> · ` : ''}${esc(meta)}</p>
    </div>`;
  }

  // תוכן הלשונית. הטופס מוסתר עד שלוחצים "חוזה חדש" או "עריכת החוזה".
  function html(a, canEdit) {
    return `<section class="card"><div class="card-head"><h2>חוזים</h2>${canEdit ? `<button type="button" class="primary" id="newContractBtn">＋ ${a.contracts.length ? 'חוזה חדש / חידוש' : 'הוספת חוזה'}</button>` : ''}</div>
      ${canEdit ? '<form id="contractForm" class="sig-form inline-form" autocomplete="off" hidden></form>' : ''}
      ${a.current_contract ? contractHtml(a.current_contract, true, canEdit) : `<p class="empty">${a.contracts.length ? 'אין חוזה פעיל – כל החוזים הסתיימו.' : 'לנכס הזה עוד לא נרשם חוזה.'}</p>`}
      ${a.past_contracts.length ? `<details class="more"><summary>חוזים קודמים (${a.past_contracts.length})</summary>${a.past_contracts.map(c => contractHtml(c, false, canEdit)).join('')}</details>` : ''}
    </section>`;
  }

  function formHtml(a, c) {
    const last = a.contracts[0];   // חוזה חדש לנכס עם חוזה קודם: ממשיכים ממנו את הצדדים ואת דמי השימוש
    const v = c || { contract_kind: (last && last.contract_kind) || data.CONTRACT_KINDS[0][0], lessor: (last && last.lessor) || 'עיריית בני ברק', via_company: (last && last.via_company) || a.managed_by || '',
      holder_id: (last && last.holder_id) || (a.current_holding && a.current_holding.holder_id) || '', tenant_signer: last ? last.tenant_signer : '',
      contract_type: last ? last.contract_type : '', monthly_fee: last ? last.monthly_fee : '', vat_applies: last ? last.vat_applies : null,
      indexation: last ? last.indexation : '', payment_terms: last ? last.payment_terms : '', permitted_use: last ? last.permitted_use : '' };
    const val = k => esc(v[k] == null ? '' : v[k]);
    const txt = (k, t, o = {}) => `<label class="f${o.grow ? ' grow' : ''}">${t}<input name="${k}" value="${val(k)}"${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}${o.combo ? ` data-combo="${esc(JSON.stringify(o.combo))}"` : ''} maxlength="${o.max || 300}"></label>`;
    const date = (k, t) => `<label class="f">${t}<input type="date" name="${k}" value="${val(k)}"></label>`;
    const head = t => `<h3 class="full rent-h">${t}</h3>`;
    const isAdmin = BBM.me && BBM.me.role === 'admin';
    return `<h3 class="full">${c ? 'עריכת חוזה' : a.contracts.length ? 'חוזה חדש / חידוש' : 'חוזה חדש'}</h3>
      <label class="f">סוג החוזה<select name="contract_kind">${data.CONTRACT_KINDS.map(([k, t]) => `<option value="${k}"${k === v.contract_kind ? ' selected' : ''}>${t}</option>`).join('')}</select></label>` +
      head('הצדדים') + txt('lessor', 'המשכיר') + txt('via_company', 'באמצעות (חברת ניהול)') +
      `<label class="f grow">השוכר<select name="holder_id"><option value="">— לא נבחר —</option>${data.holders().map(h => `<option value="${esc(h.id)}"${h.id === v.holder_id ? ' selected' : ''}>${esc(h.name)}</option>`).join('')}</select></label>` +
      txt('tenant_signer', 'החותם מטעם השוכר', { ph: 'שם ותפקיד' }) +
      `<p class="full hint">השוכר נבחר מתוך אנשי הקשר. שוכר שעוד לא קיים מוסיפים קודם בדף <a href="../contacts.html" target="_blank" rel="noopener">אנשי קשר</a>; שם גם הת"ז / ח"פ, הטלפון והמייל שלו.</p>` +
      head('החוזה') + txt('contract_no', 'מספר חוזה', { max: 60 }) + txt('contract_type', 'סוג ההתקשרות', { combo: data.contractTypes(), ph: 'למשל: שכירות, בר רשות', max: 80 }) +
      date('signed_date', 'תאריך חתימה') + date('start_date', 'תחילת החוזה') + date('end_date', 'סיום החוזה') +
      txt('option_terms', 'אופציה להארכה', { grow: true, ph: 'למשל: שנתיים נוספות בהודעה של 90 יום' }) + txt('permitted_use', 'מטרת השימוש המותרת', { grow: true }) +
      head('כספים') +
      `<label class="f">דמי שימוש לחודש, לפני מע"מ (₪)<input type="number" min="0" step="any" inputmode="decimal" name="monthly_fee" value="${val('monthly_fee')}"></label>
       <label class="f">מע"מ<select name="vat_applies"><option value="">לא ידוע</option><option value="true"${v.vat_applies === true ? ' selected' : ''}>חל מע"מ (עוסק)</option><option value="false"${v.vat_applies === false ? ' selected' : ''}>בלי מע"מ (מגורים)</option></select></label>` +
      (c ? `<label class="f">אם שינית את דמי השימוש – בתוקף מ־<input type="date" name="fee_from" value="${new Date().toISOString().slice(0, 10)}"></label><label class="f grow">סיבת השינוי<input name="fee_note" maxlength="200" placeholder="למשל: עדכון שנתי, הצמדה למדד"></label>` : '') +
      txt('indexation', 'הצמדה', { ph: 'למשל: מדד המחירים לצרכן, אחת לשנה' }) + txt('payment_terms', 'מועד ואופן התשלום', { ph: 'למשל: ב-1 לחודש, הוראת קבע' }) + txt('guarantees', 'ערבויות ובטחונות', { grow: true }) +
      head('סיום והערות') + date('terminated_date', 'הסתיים מוקדם / בוטל בתאריך') +
      `<label class="f full">הערות<textarea name="notes" rows="2">${val('notes')}</textarea></label>
      <div class="full sig-actions"><button class="primary" type="submit">שמירה</button> <button type="button" data-contract-cancel>ביטול</button>
        ${c && isAdmin ? '<button type="button" class="link danger" data-contract-delete>מחיקת החוזה</button>' : ''}
        <span class="hint">${c ? '' : 'השם שלך והתאריך נרשמים אוטומטית.'}</span></div>`;
  }

  // חיבור הכפתורים והטופס. act(fn, tab, msg) מבצע, מודיע וטוען מחדש את הכרטיס באותה לשונית.
  function wire(a, root, act) {
    const form = root.querySelector('#contractForm'), nb = root.querySelector('#newContractBtn');
    if (!form) return;
    let editing = null;
    const close = () => { form.hidden = true; form.innerHTML = ''; if (nb) nb.hidden = false; editing = null; };
    const open = c => {
      editing = c || null; form.innerHTML = formHtml(a, editing); form.hidden = false; if (nb) nb.hidden = true;
      form.scrollIntoView({ block: 'start' }); const first = form.querySelector('input,select'); if (first) first.focus();
    };
    ui.watchEdit(form, { save: () => form.requestSubmit(), close });
    if (nb) nb.onclick = () => open(null);
    root.querySelectorAll('[data-contract-edit]').forEach(b => { b.onclick = () => open(a.contracts.find(c => c.id === b.dataset.contractEdit)); });
    form.addEventListener('click', e => {
      if (e.target.closest('[data-contract-cancel]')) { ui.leaveEdit(); return; }
      const del = e.target.closest('[data-contract-delete]');
      if (del && editing) {
        if (!del.dataset.sure) { del.dataset.sure = '1'; del.textContent = 'ללחוץ שוב לאישור המחיקה'; return; }
        act(() => data.deleteContract(editing.id), 'contracts', 'החוזה נמחק');
      }
    });
    form.addEventListener('submit', e => {
      e.preventDefault();
      const g = k => form.elements[k] ? form.elements[k].value.trim() : '';
      if (g('start_date') && g('end_date') && g('end_date') < g('start_date')) { ui.toast('תאריך הסיום מוקדם מתאריך התחילה.', 'err'); return; }
      const row = { asset_id: a.id, contract_kind: g('contract_kind') || data.CONTRACT_KINDS[0][0] };
      if (editing) row.id = editing.id;
      for (const k of ['lessor', 'via_company', 'holder_id', 'tenant_signer', 'contract_no', 'contract_type', 'signed_date', 'start_date', 'end_date', 'option_terms', 'permitted_use', 'indexation', 'payment_terms', 'guarantees', 'terminated_date', 'notes']) row[k] = g(k) || null;
      row.monthly_fee = g('monthly_fee') === '' ? null : Number(g('monthly_fee'));
      row.vat_applies = g('vat_applies') === 'true' ? true : g('vat_applies') === 'false' ? false : null;
      form.querySelector('button[type=submit]').disabled = true;
      act(() => data.saveContract(row, { effective_date: g('fee_from'), note: g('fee_note') }), 'contracts', 'החוזה נשמר');
    });
  }

  window.BBM.contractsTab = { html, wire };
})();

/* BBM – לשונית "חוזים" בכרטיס הנכס: הצגת החוזה הנוכחי והקודמים, הוספה, חידוש ועריכה.
   החוזים הם חלק מהנכס (אין דף נפרד לנכסים מושכרים); סינון לפי חוזה נעשה ברשימת הנכסים.
   כלל: מצב עריכה נראה כמו מצב תצוגה – אותם שדות, באותו סדר ובאותו מקום; הערך פשוט הופך לתיבה. */
(function () {
  const { ui, data } = window.BBM, esc = ui.esc;
  const money = v => v == null || v === '' ? '' : `${ui.fmtNum(v)} ₪`;
  const pill = s => { const x = data.CONTRACT_STATUS[s]; return x ? `<span class="pill ${x[1]}">${x[0]}</span>` : ''; };
  const VAT = [['', 'לא ידוע'], ['true', 'חל מע"מ (עוסק)'], ['false', 'בלי מע"מ (מגורים)']];

  // הגדרה אחת של השדות – משמשת גם לתצוגה וגם לעריכה, ולכן הן זהות.
  // type: text / date / number / select / area. ro = מוצג בלבד (נגזר מאיש הקשר). editOnly = רק בעריכת חוזה קיים.
  const SECTIONS = [
    ['הצדדים', [
      { k: 'lessor', t: 'המשכיר' }, { k: 'via_company', t: 'באמצעות (חברת ניהול)' },
      { k: 'holder_id', t: 'השוכר', type: 'select', opts: () => [['', '— לא נבחר —'], ...data.holders().map(h => [h.id, h.name])], view: c => (c.holder || {}).name },
      { k: 'tenant_signer', t: 'החותם מטעם השוכר', ph: 'שם ותפקיד' },
      { t: 'ת"ז / ח"פ השוכר', ro: true, view: c => (c.holder || {}).id_number },
      { t: 'איש קשר', ro: true, view: c => { const h = c.holder || {}; return [h.contact_name, h.phone, h.email].filter(Boolean).join(' · '); } },
    ]],
    ['החוזה', [
      { k: 'contract_kind', t: 'סוג החוזה', type: 'select', opts: () => data.CONTRACT_KINDS, view: c => data.contractKindLabel(c.contract_kind) },
      { k: 'contract_no', t: 'מספר חוזה', max: 60 },
      { k: 'contract_type', t: 'סוג ההתקשרות', combo: () => data.contractTypes(), ph: 'למשל: שכירות, בר רשות', max: 80 },
      { k: 'signed_date', t: 'תאריך חתימה', type: 'date' }, { k: 'start_date', t: 'תחילת החוזה', type: 'date' }, { k: 'end_date', t: 'סיום החוזה', type: 'date' },
      { k: 'option_terms', t: 'אופציה להארכה', ph: 'למשל: שנתיים נוספות' }, { k: 'permitted_use', t: 'מטרת השימוש המותרת' },
      { k: 'terminated_date', t: 'הסתיים מוקדם / בוטל', type: 'date' },
    ]],
    ['כספים', [
      { k: 'monthly_fee', t: 'דמי שימוש לחודש (לפני מע"מ)', type: 'number', view: c => money(c.monthly_fee) },
      { k: 'vat_applies', t: 'מע"מ', type: 'select', opts: () => VAT, val: c => c.vat_applies == null ? '' : String(c.vat_applies), view: c => c.vat_applies == null ? '' : VAT.find(x => x[0] === String(c.vat_applies))[1] },
      { k: 'fee_from', t: 'שינוי דמי השימוש בתוקף מ־', type: 'date', editOnly: true, val: () => new Date().toISOString().slice(0, 10) },
      { k: 'fee_note', t: 'סיבת השינוי בדמי השימוש', editOnly: true, ph: 'למשל: עדכון שנתי', max: 200, val: () => '' },
      { k: 'indexation', t: 'הצמדה', ph: 'למשל: מדד, אחת לשנה' }, { k: 'payment_terms', t: 'מועד ואופן התשלום', ph: 'למשל: ב-1 לחודש' }, { k: 'guarantees', t: 'ערבויות ובטחונות' },
    ]],
  ];
  const FIELDS = SECTIONS.flatMap(s => s[1]).filter(f => f.k && !f.editOnly);

  function fieldView(f, c) {
    const v = f.view ? f.view(c) : f.type === 'date' ? ui.fmtDate(c[f.k]) : c[f.k];
    return v ? esc(v) : '<span class="muted">—</span>';
  }
  function fieldInput(f, c) {
    const cur = f.val ? f.val(c) : c[f.k] == null ? '' : String(c[f.k]);
    if (f.type === 'select') return `<select name="${f.k}" aria-label="${esc(f.t)}">${f.opts().map(([v, t]) => `<option value="${esc(v)}"${String(v) === cur ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    if (f.type === 'number') return `<input type="number" min="0" step="any" inputmode="decimal" name="${f.k}" value="${esc(cur)}" aria-label="${esc(f.t)}">`;
    if (f.type === 'date') return `<input type="date" name="${f.k}" value="${esc(cur)}" aria-label="${esc(f.t)}">`;
    return `<input name="${f.k}" value="${esc(cur)}" aria-label="${esc(f.t)}"${f.ph ? ` placeholder="${esc(f.ph)}"` : ''}${f.combo ? ` data-combo="${esc(JSON.stringify(f.combo()))}"` : ''} maxlength="${f.max || 300}">`;
  }

  // גוף החוזה: אותו מבנה בתצוגה (E=false) ובעריכה (E=true). isNew = חוזה שעוד לא נשמר.
  function body(c, E, isNew) {
    return SECTIONS.map(([title, fields]) => `<h3 class="rent-h">${title}</h3>
      <dl class="sig-kv${E ? ' editing' : ''}">${fields.filter(f => !f.editOnly).map(f =>
        `<div><dt>${esc(f.t)}</dt><dd>${E && !f.ro ? fieldInput(f, c) : fieldView(f, c)}</dd></div>`).join('')}</dl>
      ${E && !isNew && fields.some(f => f.editOnly) ? `<dl class="sig-kv editing fee-change">${fields.filter(f => f.editOnly).map(f => `<div><dt>${esc(f.t)}</dt><dd>${fieldInput(f, c)}</dd></div>`).join('')}</dl>` : ''}`).join('') +
      (c.fee_changes && c.fee_changes.length ? `<p class="sig-card-note"><span class="muted">שינויים בדמי השימוש:</span><br>${c.fee_changes.map(f => `${esc(ui.fmtDate(f.effective_date))}: ${esc(money(f.old_fee) || '—')} ← <strong>${esc(money(f.new_fee) || '—')}</strong>${f.note ? ' · ' + esc(f.note) : ''}${f.created_by_name ? ` <span class="muted">(${esc(f.created_by_name)})</span>` : ''}`).join('<br>')}</p>` : '') +
      `<h3 class="rent-h">הערות</h3>` + (E ? `<textarea name="notes" rows="2" aria-label="הערות">${esc(c.notes || '')}</textarea>` : `<p class="sig-card-note">${c.notes ? esc(c.notes) : '<span class="muted">—</span>'}</p>`);
  }

  function contractHtml(c, isCurrent, canEdit) {
    const h = c.holder || {};
    const meta = `${c.created_by_name ? 'נרשם על ידי ' + c.created_by_name : ''}${c.created_at ? ' · ' + new Date(c.created_at).toLocaleDateString('he-IL') : ''}`;
    return `<form class="rent-contract${isCurrent ? '' : ' past'}" data-contract="${esc(c.id)}" autocomplete="off">
      <div class="sig-card-head"><strong>${isCurrent ? 'החוזה הנוכחי' : 'חוזה קודם'} ${pill(c.status)}</strong>
        ${canEdit ? `<span class="sig-card-actions view-only"><button type="button" class="${isCurrent ? 'primary' : ''}" data-contract-edit>✎ עריכת החוזה</button></span>` : ''}</div>
      <div data-body>${body(c, false)}</div>
      <p class="hint view-only">${h.id ? `<a href="../contacts.html?id=${encodeURIComponent(h.id)}">לכרטיס איש הקשר של השוכר</a> · ` : ''}${esc(meta)}</p>
    </form>`;
  }
  const actionsHtml = (isNew, canDelete) => `<div class="sig-actions rent-actions"><button class="primary" type="submit">שמירה</button> <button type="button" data-contract-cancel>ביטול</button>
    ${canDelete ? '<button type="button" class="link danger" data-contract-delete>מחיקת החוזה</button>' : ''}
    <span class="hint">${isNew ? 'השם שלך והתאריך נרשמים אוטומטית. ' : ''}שוכר שעוד לא קיים מוסיפים קודם בדף <a href="../contacts.html" target="_blank" rel="noopener">אנשי קשר</a>.</span></div>`;

  // תוכן הלשונית
  function html(a, canEdit) {
    return `<section class="card"><div class="card-head"><h2>חוזים</h2>${canEdit ? `<button type="button" class="primary" id="newContractBtn">＋ ${a.contracts.length ? 'חוזה חדש / חידוש' : 'הוספת חוזה'}</button>` : ''}</div>
      <div id="newContractSlot"></div>
      ${a.current_contract ? contractHtml(a.current_contract, true, canEdit) : `<p class="empty" id="noContract">${a.contracts.length ? 'אין חוזה פעיל – כל החוזים הסתיימו.' : 'לנכס הזה עוד לא נרשם חוזה.'}</p>`}
      ${a.past_contracts.length ? `<details class="more"><summary>חוזים קודמים (${a.past_contracts.length})</summary>${a.past_contracts.map(c => contractHtml(c, false, canEdit)).join('')}</details>` : ''}
    </section>`;
  }

  // חיבור הכפתורים. act(fn, tab, msg) מבצע, מודיע וטוען מחדש את הכרטיס באותה לשונית.
  function wire(a, root, act) {
    const nb = root.querySelector('#newContractBtn'), slot = root.querySelector('#newContractSlot');
    const isAdmin = BBM.me && BBM.me.role === 'admin';
    const submit = (form, c) => e => {
      e.preventDefault();
      if (!form.classList.contains('editing-card')) return;
      const g = k => form.elements[k] ? form.elements[k].value.trim() : '';
      if (g('start_date') && g('end_date') && g('end_date') < g('start_date')) { ui.toast('תאריך הסיום מוקדם מתאריך התחילה.', 'err'); return; }
      const row = { asset_id: a.id };
      if (c) row.id = c.id;
      for (const f of FIELDS) row[f.k] = g(f.k) || null;
      row.contract_kind = row.contract_kind || data.CONTRACT_KINDS[0][0];
      row.monthly_fee = g('monthly_fee') === '' ? null : Number(g('monthly_fee'));
      row.vat_applies = g('vat_applies') === 'true' ? true : g('vat_applies') === 'false' ? false : null;
      row.notes = g('notes') || null;
      form.querySelector('button[type=submit]').disabled = true;
      act(() => data.saveContract(row, { effective_date: g('fee_from'), note: g('fee_note') }), 'contracts', 'החוזה נשמר');
    };

    // עריכה במקום: גוף החוזה מוחלף באותם שדות כתיבות, וכפתורי שמירה / ביטול מופיעים מתחתיו
    root.querySelectorAll('form[data-contract]').forEach(form => {
      const c = a.contracts.find(x => x.id === form.dataset.contract), bodyEl = form.querySelector('[data-body]');
      const close = () => { bodyEl.innerHTML = body(c, false); form.querySelectorAll('.rent-actions').forEach(x => x.remove()); form.classList.remove('is-editing'); };
      ui.watchEdit(form, { cls: 'is-editing', save: () => form.requestSubmit(), close });
      const eb = form.querySelector('[data-contract-edit]');
      if (eb) eb.onclick = () => {
        bodyEl.innerHTML = body(c, true, false); bodyEl.insertAdjacentHTML('afterend', actionsHtml(false, isAdmin)); form.classList.add('is-editing');
        form.closest('details') && (form.closest('details').open = true);
      };
      form.addEventListener('click', e => {
        if (e.target.closest('[data-contract-cancel]')) { ui.leaveEdit(); return; }
        const del = e.target.closest('[data-contract-delete]');
        if (del) {
          if (!del.dataset.sure) { del.dataset.sure = '1'; del.textContent = 'ללחוץ שוב לאישור המחיקה'; return; }
          act(() => data.deleteContract(c.id), 'contracts', 'החוזה נמחק');
        }
      });
      form.addEventListener('submit', submit(form, c));
    });

    // חוזה חדש: נפתח במקום שבו יופיע החוזה הנוכחי, באותו מבנה, עם הצדדים ודמי השימוש מהחוזה הקודם
    if (nb && slot) {
      nb.onclick = () => {
        const last = a.contracts[0];
        const v = { contract_kind: (last && last.contract_kind) || data.CONTRACT_KINDS[0][0], lessor: (last && last.lessor) || 'עיריית בני ברק', via_company: (last && last.via_company) || a.managed_by || '',
          holder_id: (last && last.holder_id) || (a.current_holding && a.current_holding.holder_id) || '', tenant_signer: last ? last.tenant_signer : '',
          contract_type: last ? last.contract_type : '', monthly_fee: last ? last.monthly_fee : null, vat_applies: last ? last.vat_applies : null,
          indexation: last ? last.indexation : '', payment_terms: last ? last.payment_terms : '', permitted_use: last ? last.permitted_use : '' };
        slot.innerHTML = `<form class="rent-contract is-editing" id="newContractForm" autocomplete="off">
          <div class="sig-card-head"><strong>${a.contracts.length ? 'חוזה חדש / חידוש' : 'חוזה חדש'}</strong></div>
          <div data-body>${body(v, true, true)}</div>${actionsHtml(true, false)}</form>`;
        const form = slot.firstElementChild; nb.hidden = true;
        const empty = root.querySelector('#noContract'); if (empty) empty.hidden = true;
        ui.watchEdit(form, { cls: 'is-editing', save: () => form.requestSubmit(), close: () => { slot.innerHTML = ''; nb.hidden = false; if (empty) empty.hidden = false; } });
        form.addEventListener('click', e => { if (e.target.closest('[data-contract-cancel]')) ui.leaveEdit(); });
        form.addEventListener('submit', submit(form, null));
        const first = form.querySelector('input,select'); if (first) first.focus();
      };
    }
  }

  window.BBM.contractsTab = { html, wire };
})();

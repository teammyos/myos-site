/* BBM – נתוני תמורה ציבורית בכרטיס הנכס: תצוגה ועריכה במקום.
   כלל: מצב עריכה נראה כמו מצב תצוגה – אותן שורות באותו סדר; הערך הופך לתיבה.
   תמורה אחת יכולה להיות משותפת לכמה נכסים (אותה בקשה להיתר) – שינוי כאן נראה בכולם. */
(function () {
  const { ui, data } = window.BBM, esc = ui.esc, L = data.label;
  const CT = { shell: 'רמת מעטפת', finish: 'רמת גמר' };
  const yn = v => v === true ? 'כן' : v === false ? 'לא' : '';
  const pre = t => t ? `<span style="white-space:pre-wrap">${esc(t)}</span>` : '';
  const link = x => `<a href="asset.html?id=${encodeURIComponent(x.id)}">${esc(x.asset_number)} · ${esc(x.title || data.displayName(x))}</a>`;

  function inner(a, c, canEdit, E) {
    const v = k => esc(c[k] == null ? '' : c[k]);
    const realized = c.id ? data.listAssets().filter(x => x.considerations.some(y => y.id === c.id && y.role === 'realized')) : [];
    const delivered = realized.reduce((s, x) => s + (Number(x.area_built) || 0), 0);
    const shared = c.id ? data.listAssets().filter(x => x.id !== a.id && x.considerations.some(y => y.id === c.id)) : [];
    // שורה: בתצוגה הערך, בעריכה התיבה. שורה בלי תיבה (מחושבת) נשארת לקריאה גם בעריכה.
    const row = (t, view, input, calc) => `<dt>${t}</dt><dd${calc ? ' class="calc"' : ''}>${E && input ? input : (view === '' || view == null ? '<span class="empty">—</span>' : view)}</dd>`;
    const text = (k, extra = '') => `<input name="${k}" value="${v(k)}" aria-label="${k}" ${extra}>`;
    const num = (k, lab) => `<input name="${k}" type="number" min="0" step="any" inputmode="decimal" value="${v(k)}" aria-label="${esc(lab || k)}">`;
    const date = k => `<input name="${k}" type="date" value="${v(k)}" aria-label="${k}">`;
    const area = (k, rows = 3) => `<textarea name="${k}" rows="${rows}" aria-label="${k}">${v(k)}</textarea>`;
    const tri = (k, labels = ['לא ידוע', 'כן', 'לא']) => `<select name="${k}" aria-label="${k}"><option value="">${labels[0]}</option><option value="true"${c[k] === true ? ' selected' : ''}>${labels[1]}</option><option value="false"${c[k] === false ? ' selected' : ''}>${labels[2]}</option></select>`;
    const has = (flag, dt, labels) => `<span class="pair">${tri(flag, labels)} ${date(dt)}</span>`;
    const hasView = (flag, dt, no = 'אין') => c[flag] ? 'יש' + (c[dt] ? ' · ' + ui.fmtDate(c[dt]) : '') : c[flag] === false ? no : '';
    const areas = [['40% מקומה א\'', 'area_floor40'], ['החלטת ועדה', 'area_committee'], ['היתר', 'permit_area'], ['התחייבות', 'area_commitment']];
    return `<div class="sig-card-head"><strong>${c.request_number ? 'בקשה ' + esc(c.request_number) : 'תמורה ציבורית'}</strong>
        ${canEdit && c.id ? '<span class="sig-card-actions view-only"><button type="button" class="primary" data-cons-edit>✎ עריכת התמורה</button></span>' : ''}</div>
      ${shared.length ? `<p class="hint">${E ? `<strong>שימו לב:</strong> הבקשה משותפת ל-${shared.length + 1} נכסים, והשינוי יופיע בכולם. ` : 'הבקשה משותפת גם לנכסים: '}${shared.map(link).join(' · ')}</p>` : ''}
      <dl class="fields${E ? ' editing' : ''}">
        ${row('תפקיד הנכס בתמורה', c.role === 'commitment' ? 'רשומת ההתחייבות' : 'נכס שמומש')}
        ${row('מספר בקשה להיתר', esc(c.request_number), text('request_number'))}
        ${row('כתובת הבקשה', esc(c.project_name), text('project_name'))}
        ${row('יזם', pre(c.developer), text('developer'))}
        ${row('שלב', esc(L('consideration_stage', c.stage)), ui.selectHtml('stage', 'consideration_stage', c.stage, { empty: '— בחר —', id: 'cons_stage_' + c.id }))}
        ${row('יש התחייבות', yn(c.has_commitment), tri('has_commitment'))}
        ${row('שטח שהובטח', ui.fmtNum(c.promised_area) && ui.fmtNum(c.promised_area) + ' מ"ר', num('promised_area', 'שטח שהובטח'))}
        ${row('שטח שנמסר', realized.length ? `${ui.fmtNum(delivered)} מ"ר <span class="calc-note">(מחושב מ-${realized.length} נכסים)</span>` : '', '', true)}
        ${row('התאמת שטחים', esc(L('area_match', c.area_match)), ui.selectHtml('area_match', 'area_match', c.area_match, { empty: '— בחר —', id: 'cons_am_' + c.id }))}
        ${row('היתר', hasView('has_permit', 'permit_date'), has('has_permit', 'permit_date', ['לא ידוע', 'יש', 'אין']))}
        ${row('טופס 4 (לבניין)', hasView('has_form4', 'form4_date'), has('has_form4', 'form4_date', ['לא ידוע', 'יש', 'אין']))}
        ${row('טופס 4 לשטח הציבורי', hasView('has_public_form4', 'public_form4_date', 'לא') || '<span class="muted">לא הוזן</span>', has('has_public_form4', 'public_form4_date', ['לא הוזן', 'יש', 'לא']))}
        ${row('מסירה וחזקה', esc(c.handover_status), text('handover_status'))}
        ${row('פרסום 77', esc(c.publication_77), text('publication_77', 'placeholder="לפני פרסום / אחרי פרסום"'))}
        ${row('סוג התחייבות', CT[c.commitment_type] || (c.developer_builds != null ? `<span class="hint">לא הוגדר. ברישום הישן – "היזם בונה את השטח": ${yn(c.developer_builds)}</span>` : ''),
          `<select name="commitment_type" aria-label="סוג התחייבות"><option value="">לא הוגדר</option><option value="shell"${c.commitment_type === 'shell' ? ' selected' : ''}>רמת מעטפת</option><option value="finish"${c.commitment_type === 'finish' ? ' selected' : ''}>רמת גמר</option></select>`)}
        ${row('תאימות שטחים', areas.filter(x => c[x[1]] != null).map(x => `${x[0]}: ${ui.fmtNum(c[x[1]])} מ"ר`).join(' · ') + (c.area_match_note ? `<br><span class="hint" style="white-space:pre-wrap">${esc(c.area_match_note)}</span>` : ''),
          `<span class="quad">${areas.map(x => `<label>${x[0]}${num(x[1], x[0])}</label>`).join('')}</span>${area('area_match_note', 2)}`)}
        ${row('ייפוי כוח', yn(c.power_of_attorney), tri('power_of_attorney'))}
        ${row('הערת אזהרה (סעיף 126)', yn(c.section_126), tri('section_126'))}
        ${row('הפקעה', esc(c.expropriation_note), text('expropriation_note'))}
        ${row('פעולה נדרשת', pre(c.required_action), area('required_action', 2))}
        ${row('שימוש לפי האקסל', pre(c.actual_use))}
        ${row('הערות', pre(c.notes), area('notes', 3))}
      </dl>
      ${E ? '<div class="sig-actions inplace-actions"><button class="primary" type="submit">שמירה</button> <button type="button" data-cons-cancel>ביטול</button></div>' : ''}
      ${realized.length && c.role === 'commitment' ? '<h2 style="margin-top:14px">נכסים שמומשו מהתמורה</h2><ul class="links">' + realized.map(x => `<li>${link(x)} · ${ui.fmtNum(x.area_built)} מ"ר</li>`).join('') + '</ul>' : ''}`;
  }

  // כל תמורה בטופס משלה, כדי שאפשר יהיה לערוך אותה במקום
  const html = (a, canEdit) => a.considerations.length
    ? a.considerations.map((c, i) => `<form class="inplace cons-form" data-cons="${i}" autocomplete="off">${inner(a, c, canEdit, false)}</form>`).join('<hr>')
    : '<p class="empty">הנכס אינו מקושר לתמורה ציבורית</p>';

  function wire(a, root, act) {
    root.querySelectorAll('form[data-cons]').forEach(form => {
      const c = a.considerations[+form.dataset.cons], canEdit = !!form.querySelector('[data-cons-edit]');
      ui.watchEdit(form, { cls: 'is-editing', save: () => form.requestSubmit(), close: () => { form.innerHTML = inner(a, c, canEdit, false); form.classList.remove('is-editing'); } });
      form.addEventListener('click', e => {
        if (e.target.closest('[data-cons-edit]')) { form.innerHTML = inner(a, c, true, true); form.classList.add('is-editing'); }
        else if (e.target.closest('[data-cons-cancel]')) ui.leaveEdit();
      });
      form.addEventListener('submit', e => {
        e.preventDefault(); if (!form.classList.contains('is-editing')) return;
        const fd = new FormData(form), row = { id: c.id };
        const TEXT = ['commitment_type', 'request_number', 'stage', 'project_name', 'developer', 'publication_77', 'handover_status', 'area_match', 'area_match_note', 'expropriation_note', 'required_action', 'notes'];
        const NUM = ['promised_area', 'area_floor40', 'area_committee', 'permit_area', 'area_commitment'];
        // developer_builds ("היזם בונה את השטח") לא נערך יותר ולכן לא נשלח – הערך הישן נשאר במסד כמו שהוא
        const BOOL = ['has_commitment', 'has_permit', 'has_form4', 'has_public_form4', 'power_of_attorney', 'section_126'];
        const DATE = ['permit_date', 'form4_date', 'public_form4_date'];
        TEXT.forEach(k => { const t = String(fd.get(k) || '').trim(); row[k] = t || null; });
        NUM.forEach(k => { const t = String(fd.get(k) || '').trim(); row[k] = t === '' ? null : Number(t); });
        BOOL.forEach(k => { const t = fd.get(k); row[k] = t === 'true' ? true : t === 'false' ? false : null; });
        DATE.forEach(k => { row[k] = fd.get(k) || null; });
        if (!row.stage) row.stage = 'unknown';
        if (!row.area_match) row.area_match = 'not_checked';
        form.querySelector('button[type=submit]').disabled = true;
        act(() => data.saveConsideration(row), 'cons', 'התמורה נשמרה');
      });
    });
  }

  window.BBM.consBox = { html, wire };
})();

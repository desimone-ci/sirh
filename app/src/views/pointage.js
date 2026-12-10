// Grille de pointage : agents × jours de la période, saisie au clavier comme dans Excel.
import { api } from '../api.js';
import { S, loadPointages, ctxFor, isLocked, loadAll, emit } from '../store.js';
import { h, icon, toast, errMsg, modal, field, sel, inp, norm, hh, fr, frLong, confirmDlg } from '../ui.js';
import { iso, addDays, periodOf, periodLabel, periodOvertime, dayHours, modeleResolver } from '../calc.js';
import { exportPointage } from '../xl.js';

const KEYS = { d: 'D', n: 'N', o: 'OFF', c: 'CN', a: 'AB', m: 'MA', p: 'PM', i: 'MI' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const st = { dep: null, q: '' };

export async function render(root) {
  let period = S.period, pm = new Map(), days = [], rows = [], cur = null, anchor = null, selR = null;
  let pick = new Set(), rectOn = true; // pick : cellules ajoutées avec Ctrl + clic (« r|c »)
  const pending = new Map(); let flushT = null, busy = 0;
  if (!st.dep || !S.departements.some((d) => d.id === st.dep)) st.dep = S.departements[0]?.id ?? null;

  const sync = h('span', { class: 'syncst okk' }, 'Enregistré');
  const selInfo = h('span', { class: 'selinfo', hidden: true });
  const plabel = h('b', { style: 'font-size:14px;min-width:230px;text-align:center' });
  const q = h('input', { class: 'inp', placeholder: 'Filtrer les agents…', style: 'width:200px', value: st.q });
  const lockBtn = h('button', { class: 'btn' });
  const top = h('div', { class: 'pg-top' },
    h('button', { class: 'btn ghost', title: 'Période précédente', onclick: () => go(-1) }, icon('chevl')), plabel,
    h('button', { class: 'btn ghost', title: 'Période suivante', onclick: () => go(1) }, icon('chevr')),
    h('button', { class: 'btn ghost sm', title: 'Revenir à la période en cours', onclick: () => { period = periodOf(new Date(), Number(S.params.periode_jour_debut || 16)); load(); } }, 'Période en cours'),
    h('button', { class: 'btn sm', onclick: () => { period = periodOf(new Date(), Number(S.params.periode_jour_debut || 16)); load(); } }, 'Aujourd\'hui'),
    h('span', { class: 'sp' }), selInfo, q, sync,
    h('button', { class: 'btn', onclick: () => { if (!cur) { toast('Sélectionnez d\'abord une ou plusieurs cases (clic, Ctrl + clic, ou clic sur une date).'); return; } detail(cur[0], cur[1], selCells()); }, title: 'Modifier l\'heure de début ou de fin des cases sélectionnées (ou Entrée / double-clic)' }, icon('clock'), 'Horaires'),
    h('button', { class: 'btn', onclick: cycleDlg, title: 'Remplir les cellules sélectionnées avec un cycle de rotation' }, icon('wand'), 'Cycle'),
    lockBtn,
    h('button', { class: 'btn', onclick: exportDlg }, icon('print'), 'Exporter pour signature'));
  const depsBar = h('div', { class: 'depts' });
  const wrap = h('div', { class: 'gridwrap', tabindex: 0 });
  const legend = h('div', { class: 'legend' });
  root.replaceChildren(top, depsBar, wrap, legend);
  q.oninput = () => { st.q = q.value; cur = anchor = selR = null; pick.clear(); rectOn = true; draw(); };

  function go(n) { const d = n > 0 ? addDays(period.fin, 1) : addDays(period.debut, -1); period = periodOf(d, Number(S.params.periode_jour_debut || 16)); load(); }

  async function load() {
    S.period = period; plabel.textContent = periodLabel(period);
    days = []; for (let d = period.debut; d <= period.fin; d = addDays(d, 1)) days.push(iso(d));
    wrap.innerHTML = '<div class="empty">Chargement du pointage…</div>';
    try { pm = await loadPointages(addDays(period.debut, -6), period.fin); } catch (e) { wrap.innerHTML = ''; wrap.append(h('div', { class: 'empty' }, h('b', {}, 'Erreur'), errMsg(e))); return; }
    draw();
  }

  function agentsOf(depId) {
    const p0 = iso(period.debut);
    return S.agents.filter((a) => a.departement_id === depId && (a.statut !== 'Sorti' || (a.date_sortie && a.date_sortie >= p0) || pm.has(a.id)))
      .sort((a, b) => (S.equipes.find((e) => e.id === a.equipe_id)?.ordre ?? 9999) - (S.equipes.find((e) => e.id === b.equipe_id)?.ordre ?? 9999) || (a._eq || '').localeCompare(b._eq || '') || a.ordre - b.ordre);
  }

  function draw() {
    // garde-fou : période sans aucun pointage (souvent une flèche cliquée par erreur)
    { const enCours = periodOf(new Date(), Number(S.params.periode_jour_debut || 16)); const vide = ![...pm.values()].some((m) => [...m.keys()].some((d) => d >= iso(period.debut) && d <= iso(period.fin)));
      let ban = root.querySelector('.pg-vide'); if (ban) ban.remove();
      if (vide && iso(enCours.debut) !== iso(period.debut)) { ban = h('div', { class: 'callout pg-vide', style: 'margin:0 0 10px;display:flex;align-items:center;gap:10px' },
          h('span', {}, `Aucun pointage pour la période du ${periodLabel(period)}. Vos pointages sont dans la période en cours (${periodLabel(enCours)}).`),
          h('button', { class: 'btn pri sm', onclick: () => { period = enCours; load(); } }, 'Revenir à la période en cours'));
        wrap.before(ban); } }
    depsBar.replaceChildren(...S.departements.map((d) => { const n = S.agents.filter((a) => a.departement_id === d.id && a.statut !== 'Sorti').length; if (!n) return null;
      return h('button', { class: d.id === st.dep ? 'on' : '', onclick: () => { st.dep = d.id; cur = anchor = selR = null; pick.clear(); rectOn = true; draw(); } }, d.nom, h('small', {}, n)); }));
    const locked = S.periodes.find((p) => p.statut === 'validee' && String(p.debut).slice(0, 10) === iso(period.debut) && (!p.departement_id || p.departement_id === st.dep));
    lockBtn.replaceChildren(icon(locked ? 'unlock' : 'lock'), locked ? 'Déverrouiller' : 'Valider la période');
    lockBtn.onclick = () => toggleLock(locked);
    const qq = norm(st.q);
    rows = agentsOf(st.dep).filter((a) => !qq || a._search.includes(qq));
    const T = iso(new Date());
    let html = '<table class="pg"><thead><tr><th class="sticky agent" style="text-align:left;padding-left:10px">Agent <span style="font-weight:400;color:var(--faint)">(' + rows.length + ')</span></th>';
    for (const d of days) { const dt = new Date(d + 'T00:00:00Z'); const fe = S.feries.get(d); const we = dt.getUTCDay() === 0;
      html += `<th class="day ${fe ? 'fe' : we ? 'we' : ''}${d === T ? ' td' : ''}" data-c="${days.indexOf(d)}" title="${esc(frLong(d))}${fe ? ' — ' + esc(fe) : ''} — cliquer pour sélectionner tous les agents de ce jour (Ctrl + clic pour ajouter)">${'DLMMJVS'[dt.getUTCDay()]}<b>${dt.getUTCDate()}</b></th>`; }
    html += '<th class="tot" title="Postes de jour">D</th><th class="tot" title="Postes de nuit">N</th><th class="tot" title="Repos">OFF</th><th class="tot" title="Absences, congés, maladie…">Abs.</th><th class="tot" title="Heures supplémentaires de la période">H.S.</th></tr></thead><tbody>';
    let lastEq;
    rows.forEach((a, ri) => {
      if (a._eq !== lastEq) { lastEq = a._eq; html += `<tr class="grp"><td class="sticky">${esc(a._eq || 'Sans équipe')}</td><td colspan="${days.length + 5}"></td></tr>`; }
      const lk = isLocked(days[0], a.departement_id);
      html += `<tr data-r="${ri}"><td class="sticky agent" data-a="${esc(a.id)}" title="${esc(a.nom_complet)} — ${esc(a.fonction || '')}${a.jour_nuit ? ' — groupe jour-nuit (D 9h–21h, N 21h–9h)' : ''}"><small>${esc(a.matricule || '—')}</small>${esc(a.nom_complet)}${a.jour_nuit ? '<span class="jn">J/N</span>' : ''}</td>`;
      const pmap = pm.get(a.id);
      days.forEach((d, ci) => { const p = pmap?.get(d); const c = p ? S.codes[p.code] : null; const fe = S.feries.has(d), we = new Date(d + 'T00:00:00Z').getUTCDay() === 0;
        const ov = p && (p.debut || p.fin || p.heures != null || p.pause != null || p.note);
        html += `<td class="c${fe ? ' fe' : we ? ' we' : ''}${ov ? ' ov' : ''}${lk ? ' lock' : ''}" data-r="${ri}" data-c="${ci}"${ov ? ` title="${esc(ovTip(p))}"` : ''}>${p ? `<span style="${spanStyle(c)}">${esc(p.code)}</span>` : ''}</td>`; });
      html += totals(a) + '</tr>';
    });
    html += '</tbody></table>';
    if (!rows.length) html = '<div class="empty"><b>Aucun agent</b>Ce département n\'a pas d\'agent actif' + (st.q ? ' pour ce filtre' : '') + '.</div>';
    wrap.innerHTML = html; paintSel();
    legend.replaceChildren(h('b', { style: 'color:var(--ink-2)' }, 'Saisie rapide :'),
      ...Object.entries(KEYS).map(([k, c]) => h('span', {}, h('kbd', {}, k.toUpperCase()), h('span', { class: 'code', style: spanStyle(S.codes[c]) }, c))),
      h('span', {}, h('kbd', {}, 'Suppr'), 'effacer'), h('span', {}, h('kbd', {}, 'Entrée'), 'détail / horaires'), h('span', {}, h('kbd', {}, 'Ctrl V'), 'coller depuis Excel'), h('span', {}, h('kbd', {}, 'Ctrl clic'), 'ajouter des agents à la sélection'), h('span', {}, h('kbd', {}, 'clic date'), 'tout le jour'),
      h('span', { style: 'margin-left:auto' }, h('span', { class: 'dot', style: 'background:var(--warn)' }), 'horaire modifié'));
  }
  function spanStyle(c) { if (!c) return ''; if (c.code === 'D') return 'color:var(--ink-2)'; if (c.code === 'OFF') return 'color:var(--faint)'; return `background:${c.couleur}1f;color:${c.couleur}`; }
  function totals(a) {
    const pmap = pm.get(a.id) || new Map(); let D = 0, N = 0, O = 0, X = 0;
    for (const d of days) { const p = pmap.get(d); if (!p) continue; if (p.code === 'D') D++; else if (p.code === 'N') N++; else if (p.code === 'OFF') O++; else if (!S.codes[p.code]?.travail) X++; }
    const r = periodOvertime(a, pmap, period, ctxFor(a));
    const hs = r.eligible ? `<td class="tot hs" title="15 % : ${hh(r.h15)} · 50 % : ${hh(r.h50)} · 75 % : ${hh(r.h75)} · 100 % : ${hh(r.h100)}">${hh(r.hsup)}</td>` : '<td class="tot" title="Pas de droit aux heures sup. (cadre ou « Non » dans la fiche)" style="color:var(--faint)">—</td>';
    return `<td class="tot">${D || ''}</td><td class="tot">${N || ''}</td><td class="tot">${O || ''}</td><td class="tot">${X || ''}</td>${hs}`;
  }
  function refreshRow(ri) {
    const a = rows[ri]; const tr = wrap.querySelector(`tr[data-r="${ri}"]`); if (!tr) return;
    const pmap = pm.get(a.id);
    tr.querySelectorAll('td.c').forEach((td) => { const d = days[+td.dataset.c]; const p = pmap?.get(d); const c = p ? S.codes[p.code] : null;
      td.innerHTML = p ? `<span style="${spanStyle(c)}">${esc(p.code)}</span>` : ''; const ov = !!(p && (p.debut || p.fin || p.heures != null || p.pause != null || p.note)); td.classList.toggle('ov', ov); if (ov) td.title = ovTip(p); else td.removeAttribute('title'); });
    tr.querySelectorAll('td.tot').forEach((t) => t.remove());
    tr.insertAdjacentHTML('beforeend', totals(a));
  }

  /* ---------- sélection ---------- */
  /** Toutes les cellules sélectionnées : rectangle (glisser / Maj) + cellules ajoutées avec Ctrl + clic. */
  function selCells() {
    const out = new Map();
    if (rectOn && selR) for (let r = selR.r0; r <= selR.r1; r++) for (let c = selR.c0; c <= selR.c1; c++) out.set(r + '|' + c, [r, c]);
    for (const k of pick) { const [r, c] = k.split('|').map(Number); if (r < rows.length && c < days.length) out.set(k, [r, c]); }
    return [...out.values()];
  }
  function materialize() { if (rectOn && selR) for (let r = selR.r0; r <= selR.r1; r++) for (let c = selR.c0; c <= selR.c1; c++) pick.add(r + '|' + c); rectOn = false; }
  function paintSel() {
    wrap.querySelectorAll('td.sel,td.cur').forEach((t) => t.classList.remove('sel', 'cur'));
    if (!cur) { selInfo.hidden = true; return; }
    const [r0, r1] = [Math.min(anchor[0], cur[0]), Math.max(anchor[0], cur[0])], [c0, c1] = [Math.min(anchor[1], cur[1]), Math.max(anchor[1], cur[1])];
    selR = { r0, r1, c0, c1 };
    const cells = selCells();
    if (cells.length > 1) for (const [r, c] of cells) wrap.querySelector(`td.c[data-r="${r}"][data-c="${c}"]`)?.classList.add('sel');
    const td = wrap.querySelector(`td.c[data-r="${cur[0]}"][data-c="${cur[1]}"]`); td?.classList.add('cur');
    const nA = new Set(cells.map((x) => x[0])).size, nJ = new Set(cells.map((x) => x[1])).size;
    selInfo.hidden = cells.length < 2;
    selInfo.textContent = `${cells.length} cellule(s) · ${nA} agent(s) · ${nJ} jour(s) — tapez un code ou Entrée`;
  }
  function scrollTo() { const td = wrap.querySelector(`td.c[data-r="${cur[0]}"][data-c="${cur[1]}"]`); if (!td) return;
    const w = wrap.getBoundingClientRect(), r = td.getBoundingClientRect(); const left = 250;
    if (r.left < w.left + left) wrap.scrollLeft -= w.left + left - r.left; if (r.right > w.right) wrap.scrollLeft += r.right - w.right + 6;
    if (r.top < w.top + 40) wrap.scrollTop -= w.top + 40 - r.top; if (r.bottom > w.bottom) wrap.scrollTop += r.bottom - w.bottom + 6; }
  let dragging = false;
  wrap.addEventListener('mousedown', (e) => { const td = e.target.closest('td.c'); if (!td) { const ag = e.target.closest('td.agent'); if (ag) import('./personnel.js').then((m) => m.openAgent(ag.dataset.a)); return; }
    const p = [+td.dataset.r, +td.dataset.c];
    if ((e.ctrlKey || e.metaKey) && cur) { materialize(); const k = p.join('|'); if (pick.has(k)) pick.delete(k); else pick.add(k); cur = anchor = p; dragging = 'add'; }
    else if (e.shiftKey && cur) { cur = p; rectOn = true; dragging = true; }
    else { pick.clear(); rectOn = true; cur = p; anchor = p; dragging = true; }
    paintSel(); wrap.focus({ preventScroll: true }); e.preventDefault(); });
  wrap.addEventListener('mouseover', (e) => { if (!dragging) return; const td = e.target.closest('td.c'); if (!td) return; const p = [+td.dataset.r, +td.dataset.c];
    if (dragging === 'add') { pick.add(p.join('|')); cur = anchor = p; } else cur = p; paintSel(); });
  wrap.addEventListener('click', (e) => { const th = e.target.closest('th.day'); if (!th || !rows.length) return; const c = +th.dataset.c;
    if ((e.ctrlKey || e.metaKey) && cur) { materialize(); rows.forEach((_, r) => pick.add(r + '|' + c)); cur = anchor = [0, c]; }
    else { pick.clear(); rectOn = true; anchor = [0, c]; cur = [rows.length - 1, c]; }
    paintSel(); wrap.focus({ preventScroll: true }); });
  const up = () => { dragging = false; }; document.addEventListener('mouseup', up);
  wrap.addEventListener('dblclick', (e) => { const td = e.target.closest('td.c'); if (td) detail(+td.dataset.r, +td.dataset.c, selCells()); });

  wrap.addEventListener('keydown', (e) => {
    if (!cur || e.target !== wrap) return;
    const mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Tab: [0, e.shiftKey ? -1 : 1] }[e.key];
    if (mv) { e.preventDefault(); const n = [Math.max(0, Math.min(rows.length - 1, cur[0] + mv[0])), Math.max(0, Math.min(days.length - 1, cur[1] + mv[1]))];
      if (e.shiftKey && e.key !== 'Tab') { cur = n; rectOn = true; } else { cur = n; anchor = n; pick.clear(); rectOn = true; } paintSel(); scrollTo(); return; }
    if (e.key === 'Enter') { e.preventDefault(); detail(cur[0], cur[1], selCells()); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); applySel(null); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { e.preventDefault(); copySel(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const code = KEYS[e.key.toLowerCase()];
    if (code) { e.preventDefault(); const one = selCells().length === 1; applySel(code); if (one) { cur = [cur[0], Math.min(days.length - 1, cur[1] + 1)]; anchor = cur; paintSel(); scrollTo(); } }
  });
  wrap.addEventListener('paste', (e) => {
    if (!cur) return; const t = e.clipboardData.getData('text/plain'); if (!t) return; e.preventDefault();
    const lines = t.replace(/\r/g, '').split('\n').filter((l, i, arr) => l.length || i < arr.length - 1);
    let n = 0, bad = 0;
    lines.forEach((l, i) => l.split('\t').forEach((v, j) => { const r = cur[0] + i, c = cur[1] + j; if (r >= rows.length || c >= days.length) return; const code = v.trim().toUpperCase();
      if (code && !S.codes[code]) { bad++; return; } if (setCell(r, c, code || null)) n++; }));
    for (let i = 0; i < lines.length; i++) refreshRow(cur[0] + i);
    toast(`${n} cellule(s) collée(s)${bad ? ` · ${bad} code(s) inconnu(s) ignoré(s)` : ''}.`);
  });
  async function copySel() { const { r0, r1, c0, c1 } = selR; const out = [];
    for (let r = r0; r <= r1; r++) { const a = rows[r]; const line = []; for (let c = c0; c <= c1; c++) line.push(pm.get(a.id)?.get(days[c])?.code || ''); out.push(line.join('\t')); }
    try { await navigator.clipboard.writeText(out.join('\n')); toast('Copié.'); } catch (e) {} }

  /* ---------- écriture ---------- */
  function ovTip(p) { const x = [];
    if (p.debut || p.fin) x.push(`Horaire modifié : ${p.debut ? String(p.debut).slice(0, 5) : 'prévu'} → ${p.fin ? String(p.fin).slice(0, 5) : 'prévu'}`);
    if (p.pause != null) x.push(`pause ${p.pause} h`); if (p.heures != null) x.push(`${p.heures} h forcées`); if (p.note) x.push(p.note); return x.join(' · '); }
  function setCell(r, c, code, extra, quiet) {
    const a = rows[r], d = days[c]; if (!a) return false;
    if (isLocked(d, a.departement_id)) { if (!quiet) toast('Période validée : déverrouillez-la pour modifier.', 'bad'); return false; }
    if (!pm.has(a.id)) pm.set(a.id, new Map());
    const m = pm.get(a.id), old = m.get(d);
    if (!code) { if (!old) return false; m.delete(d); pending.set(a.id + '|' + d, { del: true, agent_id: a.id, jour: d, old }); }
    else { const keep = extra || (old && old.code === code ? old : {}); const row = { agent_id: a.id, jour: d, code, debut: keep.debut ?? null, fin: keep.fin ?? null, pause: keep.pause ?? null, heures: keep.heures ?? null, note: keep.note ?? null };
      m.set(d, row); pending.set(a.id + '|' + d, { row, old }); }
    schedule(); return true;
  }
  function applySel(code) { if (!cur) return; const cells = selCells(); let blocked = 0; for (const [r, c] of cells) if (!setCell(r, c, code, null, true) && isLocked(days[c], rows[r]?.departement_id)) blocked++;
    for (const r of new Set(cells.map((x) => x[0]))) refreshRow(r); paintSel();
    if (blocked) toast(`${blocked} cellule(s) d'une période validée non modifiée(s) : déverrouillez-la pour modifier.`, 'bad');
    else if (cells.length > 1) toast(`${code || 'Effacé'} : ${cells.length} cellule(s) mise(s) à jour.`); }
  window.addEventListener('beforeunload', (e) => { if (pending.size || busy) { flush(); e.preventDefault(); e.returnValue = ''; } });
  function schedule() { sync.className = 'syncst busy'; sync.textContent = 'Enregistrement…'; clearTimeout(flushT); flushT = setTimeout(flush, 500); }
  async function flush() {
    if (!pending.size) return; const items = [...pending.values()]; pending.clear(); busy++;
    const ups = items.filter((x) => !x.del).map((x) => x.row), dels = items.filter((x) => x.del);
    try {
      if (ups.length) await api.upsert('pointages', ups);
      for (const d of dels) await api.del('pointages', { agent_id: d.agent_id, jour: d.jour });
      busy--; if (!busy && !pending.size) { sync.className = 'syncst okk'; sync.textContent = 'Enregistré'; }
    } catch (e) {
      busy--; sync.className = 'syncst'; sync.textContent = 'Non enregistré';
      toast('Enregistrement impossible : ' + errMsg(e), 'bad');
      for (const x of items) { const m = pm.get(x.agent_id || x.row.agent_id); const d = x.jour || x.row.jour; if (x.old) m.set(d, x.old); else m.delete(d); }
      draw();
    }
  }

  /* ---------- détail d'une journée ---------- */
  function detail(r, c, cells) {
    cells = cells && cells.length > 1 && cells.some(([r2, c2]) => r2 === r && c2 === c) ? cells : [[r, c]];
    const multi = cells.length > 1;
    const a = rows[r], d = days[c]; if (!a) return; const p = pm.get(a.id)?.get(d) || {};
    const codeS = sel([['', '— vide —'], ...S.codeList.map((x) => [x.code, `${x.code} — ${x.libelle}`])], p.code || '');
    const mf = modeleResolver(S.modeles)(a);
    const cd0 = S.codes[p.code], m0 = cd0?.poste ? mf(cd0.poste) : null, t5 = (x) => (x ? String(x).slice(0, 5) : '');
    const deb = inp({ type: 'time', value: t5(p.debut || m0?.debut) }), fin = inp({ type: 'time', value: t5(p.fin || m0?.fin) });
    const pau = inp({ type: 'number', step: '0.25', min: 0, max: 6, value: p.pause ?? m0?.pause ?? '' }), hrs = inp({ type: 'number', step: '0.25', min: 0, max: 24, value: p.heures ?? '' });
    const note = inp({ value: p.note || '', placeholder: 'Ex. : remplacement, heures validées par…' });
    const info = h('div', { class: 'callout info', style: 'grid-column:1/-1' });
    const upd = () => { const cd = S.codes[codeS.value]; const m = cd?.poste ? mf(cd.poste) : null;
      const x = dayHours({ code: codeS.value, debut: deb.value || null, fin: fin.value || null, pause: pau.value === '' ? null : pau.value, heures: hrs.value === '' ? null : hrs.value }, cd, m, S.params);
      info.textContent = cd ? (cd.travail ? `Horaire prévu : ${m ? m.debut.slice(0, 5) + ' → ' + m.fin.slice(0, 5) + ', pause ' + m.pause + ' h' : (cd.heures_defaut ?? 8) + ' h forfaitaires'} · Heures retenues : ${hh(x.total) || 0} h (dont ${hh(x.nuit) || 0} h de nuit)${S.feries.has(d) ? ' · jour férié : toutes ces heures sont des heures sup.' : ''}` : `${cd.libelle} : pas d'heures travaillées.`) : 'Aucun code.'; };
    [codeS, deb, fin, pau, hrs].forEach((x) => x.addEventListener('input', upd)); upd();
    const nA = new Set(cells.map((x) => x[0])).size, jours = [...new Set(cells.map((x) => x[1]))].sort((x, y) => x - y);
    const title = multi ? `${nA} agent(s) — ${jours.length === 1 ? frLong(days[jours[0]]) : jours.length + ' jours (' + fr(days[jours[0]]) + ' → ' + fr(days[jours[jours.length - 1]]) + ')'}` : `${a.nom_complet} — ${frLong(d)}`;
    const qui = multi ? h('div', { class: 'callout', style: 'grid-column:1/-1;max-height:110px;overflow:auto;font-size:12.5px' }, 'Saisie groupée pour : ' + [...new Set(cells.map((x) => rows[x[0]].nom_complet))].join(', ')) : null;
    modal({ title, body: h('div', { class: 'grid-form' }, qui, field('Code', codeS, 'wide'), field('Heure de début', deb), field('Heure de fin', fin), field('Pause (h)', pau), field('Heures forcées (rare)', hrs),
      h('div', { style: 'grid-column:1/-1;display:flex;gap:8px;align-items:center;font-size:12.5px;color:var(--ink-2)' },
        h('button', { type: 'button', class: 'btn sm', onclick: () => { const cd = S.codes[codeS.value]; const m = cd?.poste ? mf(cd.poste) : null; deb.value = t5(m?.debut); fin.value = t5(m?.fin); pau.value = m?.pause ?? ''; hrs.value = ''; upd(); } }, icon('clock'), 'Rétablir l\'horaire prévu'),
        multi ? 'Pour chaque agent, seul ce qui diffère de son horaire d\'équipe est enregistré.' : 'Modifiez le début ou la fin si l\'agent a travaillé à d\'autres heures.'), field('Note', note, 'wide'), info),
      actions: [{ label: 'Annuler' }, { label: 'Enregistrer', cls: 'pri', run: () => {
        const v = (x) => (x.value === '' ? null : x.value);
        // n'enregistrer un horaire que s'il diffère de l'horaire prévu de l'agent (équipe / département / défaut)
        const exFor = (ag) => { if (!codeS.value) return null; const cd = S.codes[codeS.value]; if (!cd?.travail) return { debut: null, fin: null, pause: null, heures: null, note: note.value.trim() || null }; const m = cd?.poste ? modeleResolver(S.modeles)(ag)(cd.poste) : null;
          const same = (x, y) => (x || '') === t5(y); const pz = v(pau);
          return { debut: deb.value && !same(deb.value, m?.debut) ? deb.value : null, fin: fin.value && !same(fin.value, m?.fin) ? fin.value : null,
            pause: pz != null && Number(pz) !== Number(m?.pause ?? S.params.pause_defaut ?? 1) ? pz : null, heures: v(hrs), note: note.value.trim() || null }; };
        let n = 0, blocked = 0; for (const [r2, c2] of cells) { if (setCell(r2, c2, codeS.value || null, exFor(rows[r2]), multi)) n++; else if (isLocked(days[c2], rows[r2]?.departement_id)) blocked++; }
        for (const r2 of new Set(cells.map((x) => x[0]))) refreshRow(r2); paintSel(); setTimeout(() => wrap.focus(), 0);
        if (multi) toast(`${n} cellule(s) enregistrée(s)${blocked ? ` · ${blocked} en période validée ignorée(s)` : ''}.`, blocked ? 'bad' : undefined); } }] });
  }

  /* ---------- cycle de rotation ---------- */
  function cycleDlg() {
    if (!cur) { toast('Sélectionnez d\'abord des cellules (glisser, Maj + clic ou Ctrl + clic).'); return; }
    const cells = selCells(); const c0 = Math.min(...cells.map((x) => x[1])), nA = new Set(cells.map((x) => x[0])).size, nJ = new Set(cells.map((x) => x[1])).size;
    const pat = inp({ value: (() => { try { return localStorage.getItem('sirh-cycle'); } catch (e) { return null; } })() || 'D×4, N×4, OFF×8', placeholder: 'D×4, N×4, OFF×8' });
    modal({ title: 'Appliquer un cycle de rotation', body: h('div', { class: 'grid-form' },
      field('Cycle (codes séparés par des virgules, × pour répéter)', pat, 'wide'),
      h('p', { class: 'wide', style: 'margin:0;color:var(--mute);font-size:12.5px' }, `Le cycle démarre au ${fr(days[c0])} et s'applique aux ${nA} agent(s) et ${nJ} jour(s) sélectionnés. Exemples : « D×7, OFF×7 » · « D×8, OFF×8 » · « D×4, N×4, OFF×8 ».`)),
      actions: [{ label: 'Annuler' }, { label: 'Appliquer', cls: 'pri', run: () => {
        const seq = []; for (const t of pat.value.split(/[,;]+/)) { const m = t.trim().toUpperCase().match(/^([A-Z]+)\s*(?:[×X*]\s*(\d+))?$/); if (!m) continue; if (!S.codes[m[1]]) { toast(`Code inconnu : ${m[1]}`, 'bad'); return false; } for (let i = 0; i < (+m[2] || 1); i++) seq.push(m[1]); }
        if (!seq.length) { toast('Cycle vide.', 'bad'); return false; } try { localStorage.setItem('sirh-cycle', pat.value); } catch (e) {}
        for (const [r, c] of cells) setCell(r, c, seq[(c - c0) % seq.length], null, true); for (const r of new Set(cells.map((x) => x[0]))) refreshRow(r); paintSel(); } }] });
  }

  async function toggleLock(locked) {
    const dep = S.departements.find((d) => d.id === st.dep);
    if (locked) { if (!(await confirmDlg('Déverrouiller la période', `Le pointage de ${dep?.nom} pour la période du ${periodLabel(period)} redeviendra modifiable. L'opération est tracée dans le journal.`, 'Déverrouiller'))) return;
      await api.update('periodes', { id: locked.id }, { statut: 'ouverte', valide_le: null, valide_par: null }); }
    else { if (!(await confirmDlg('Valider la période', `Après signature de la feuille par le manager : le pointage de ${dep?.nom} du ${periodLabel(period)} ne sera plus modifiable sans déverrouillage.`, 'Valider', 'pri'))) return;
      await flush();
      const ex = S.periodes.find((p) => String(p.debut).slice(0, 10) === iso(period.debut) && p.departement_id === st.dep);
      const v = { statut: 'validee', valide_le: new Date().toISOString(), valide_par: S.user?.email };
      if (ex) await api.update('periodes', { id: ex.id }, v); else await api.insert('periodes', [{ debut: iso(period.debut), fin: iso(period.fin), departement_id: st.dep, ...v }]); }
    S.periodes = await api.list('periodes'); emit(); draw(); toast(locked ? 'Période déverrouillée.' : 'Période validée et verrouillée.');
  }
  function exportDlg() {
    const scope = sel([['cur', 'Département affiché'], ['all', 'Tous les départements (les uns sous les autres)']], 'cur');
    modal({ title: 'Exporter la feuille de pointage', body: h('div', { class: 'grid-form' }, field('Contenu', scope, 'wide'),
      h('p', { class: 'wide', style: 'margin:0;color:var(--mute);font-size:12.5px' }, `Période du ${periodLabel(period)}. Un fichier Excel avec 2 feuilles : « Pointage » (codes en couleur) et « Heures sup. » (agents ayant droit). Prêt à imprimer en paysage, avec zones de signature RH, superviseur et manager.`)),
      actions: [{ label: 'Annuler' }, { label: 'Télécharger', cls: 'pri', run: async () => { await flush(); await exportPointage(period, scope.value === 'all' ? S.departements.map((d) => d.id) : [st.dep]); } }] });
  }

  await load();
  return () => { document.removeEventListener('mouseup', up); flush(); };
}

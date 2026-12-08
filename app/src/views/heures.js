// Heures supplémentaires : calcul automatique à partir du pointage et du calendrier.
import { S, loadPointages, ctxFor, isLocked } from '../store.js';
import { api } from '../api.js';
import { h, icon, table, hh, fr, frLong, drawer, modal, field, sel, inp, norm, errMsg, toast } from '../ui.js';
import { addDays, periodOf, periodLabel, periodOvertime, iso, droitHS, modeleResolver, dayHours } from '../calc.js';
import { exportHeuresSup } from '../xl.js';

const st = { dep: 'all', q: '', only: true };

export async function render(root) {
  let period = S.period, pm = new Map();
  const plabel = h('b', { style: 'font-size:14px;min-width:230px;text-align:center' });
  const depS = sel([['all', 'Tous les départements'], ...S.departements.map((d) => [String(d.id), d.nom])], String(st.dep));
  const q = h('input', { class: 'inp', placeholder: 'Filtrer…', style: 'width:180px', value: st.q });
  const only = h('input', { type: 'checkbox', checked: st.only });
  const kpis = h('div', { class: 'kpis' }), body = h('div');
  root.replaceChildren(
    h('div', { class: 'toolbar' }, h('button', { class: 'btn ghost', onclick: () => go(-1) }, icon('chevl')), plabel, h('button', { class: 'btn ghost', onclick: () => go(1) }, icon('chevr')),
      depS, q, h('label', { style: 'display:flex;gap:6px;align-items:center;color:var(--mute)' }, only, 'Seulement les agents avec heures sup.'), h('span', { class: 'sp' }),
      h('button', { class: 'btn pri', onclick: exportDlg }, icon('download'), 'Exporter (signature + paie)')),
    h('div', { class: 'callout info' }, 'Règle des heures « effectuées » (décret, art. 24), depuis la semaine du 16/11/2026 : les heures sont comptées dans l\'ordre où elles sont travaillées, du lundi au dimanche. Les 40 premières sont normales ; au-delà, chaque heure prend le taux du moment où elle est faite : jour en semaine 15 % (41e à 46e heure) puis 50 %, nuit (21 h – 5 h) 75 %, dimanche de jour 75 %, dimanche de nuit (21 h → 5 h) 100 % si l\'agent a travaillé les 7 jours de la semaine, sinon 75 %. Jour férié : toutes les heures sont des heures sup. (75 % jour, 100 % nuit), hors compteur. Avant le 16/11/2026 : ancienne répartition (du taux le plus bas au plus élevé).'),
    kpis, body);
  depS.onchange = () => { st.dep = depS.value; draw(); }; q.oninput = () => { st.q = q.value; draw(); }; only.onchange = () => { st.only = only.checked; draw(); };
  function go(n) { period = periodOf(n > 0 ? addDays(period.fin, 1) : addDays(period.debut, -1), Number(S.params.periode_jour_debut || 16)); load(); }
  async function load() {
    S.period = period; plabel.textContent = periodLabel(period); body.replaceChildren(h('div', { class: 'empty' }, 'Calcul en cours…'));
    try { pm = await loadPointages(addDays(period.debut, -6), period.fin); } catch (e) { body.replaceChildren(h('div', { class: 'empty' }, h('b', {}, 'Erreur'), errMsg(e))); return; }
    draw();
  }
  function draw() {
    const qq = norm(st.q);
    const all = S.agents.filter((a) => (st.dep === 'all' || String(a.departement_id) === st.dep) && (pm.has(a.id)) && (!qq || a._search.includes(qq)));
    const ag = all.filter((a) => droitHS(a)); const exclus = all.length - ag.length;
    const rows = ag.map((a) => { const r = periodOvertime(a, pm.get(a.id), period, ctxFor(a)); return { a, ...r, id: a.id, nom: a.nom_complet, mat: a.matricule, dep: a._dep, eq: a._eq }; })
      .filter((r) => !st.only || r.hsup > 0);
    const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
    const weeks = rows[0]?.weeks || [];
    kpis.replaceChildren(
      kpi('Total heures sup.', hh(sum('hsup')), `${rows.filter((r) => r.hsup > 0).length} agent(s) concerné(s)${exclus ? ` · ${exclus} sans droit (cadres…) exclus` : ''}`),
      kpi('à 15 %', hh(sum('h15'))), kpi('à 50 %', hh(sum('h50'))), kpi('à 75 %', hh(sum('h75'))), kpi('à 100 %', hh(sum('h100'))));
    const cols = [{ k: 'mat', l: 'Mat.', cls: 'd' }, { k: 'nom', l: 'Agent', f: (r) => h('b', { style: 'font-weight:550' }, r.nom) }, { k: 'dep', l: 'Département' }, { k: 'eq', l: 'Équipe' },
      ...weeks.map((w, i) => ({ k: 'w' + i, l: `${fr(w.lundi).slice(0, 5)}–${fr(w.dimanche).slice(0, 5)}`, cls: 'n', v: (r) => r.weeks[i].hsup, f: (r) => { const x = r.weeks[i]; return x.hsup ? h('span', { title: `${hh(x.heures)} h travaillées` }, hh(x.hsup)) : h('span', { style: 'color:var(--faint)' }, x.heures ? '0' : '—'); } })),
      { k: 'h15', l: '15 %', cls: 'n', f: (r) => hh(r.h15) }, { k: 'h50', l: '50 %', cls: 'n', f: (r) => hh(r.h50) }, { k: 'h75', l: '75 %', cls: 'n', f: (r) => hh(r.h75) }, { k: 'h100', l: '100 %', cls: 'n', f: (r) => hh(r.h100) },
      { k: 'hsup', l: 'Total H.S.', cls: 'n', f: (r) => h('b', {}, hh(r.hsup)) }];
    body.replaceChildren(table(cols, rows, { onRow: (r) => detail(r), sort: { k: 'hsup', d: -1 }, empty: 'Aucune heure supplémentaire pour ces critères.',
      foot: (rs) => h('tr', {}, h('td', { colspan: 4 }, `Total (${rs.length})`), ...weeks.map((_, i) => h('td', { class: 'n' }, hh(rs.reduce((s, r) => s + r.weeks[i].hsup, 0)))),
        ...['h15', 'h50', 'h75', 'h100', 'hsup'].map((k) => h('td', { class: 'n' }, hh(rs.reduce((s, r) => s + r[k], 0))))) }));
  }
  function kpi(l, v, s) { return h('div', { class: 'kpi' }, h('div', { class: 'l' }, l), h('div', { class: 'v' }, v || '0'), s ? h('div', { class: 's' }, s) : null); }
  /** Horaire effectif d'une journée : { debut, fin, modif } */
  function horaire(a, date) { const p = pm.get(a.id)?.get(iso(date)); const cd = p ? S.codes[p.code] : null; if (!cd?.travail || !cd.poste) return null;
    const m = modeleResolver(S.modeles)(a)(cd.poste); const t5 = (x) => (x ? String(x).slice(0, 5) : '?');
    return { debut: t5(p.debut || m?.debut), fin: t5(p.fin || m?.fin), modif: !!(p.debut || p.fin || p.pause != null) }; }
  /** Modifier le début / la fin d'une journée travaillée, puis recalculer. */
  function editDay(r, date, closeDrawer) {
    const a = r.a, j = iso(date), p = pm.get(a.id)?.get(j); if (!p) return;
    if (isLocked(j, a.departement_id)) { toast('Période validée : déverrouillez-la dans Pointage pour modifier.', 'bad'); return; }
    const cd = S.codes[p.code], m = cd?.poste ? modeleResolver(S.modeles)(a)(cd.poste) : null, t5 = (x) => (x ? String(x).slice(0, 5) : '');
    const deb = inp({ type: 'time', value: t5(p.debut || m?.debut) }), fin = inp({ type: 'time', value: t5(p.fin || m?.fin) }), pau = inp({ type: 'number', step: '0.25', min: 0, max: 6, value: p.pause ?? m?.pause ?? '' });
    const note = inp({ value: p.note || '', placeholder: 'Ex. : resté pour une panne, validé par…' });
    const info = h('div', { class: 'callout info', style: 'grid-column:1/-1' });
    const upd = () => { const x = dayHours({ ...p, debut: deb.value || null, fin: fin.value || null, pause: pau.value === '' ? null : pau.value }, cd, m, S.params);
      info.textContent = `Horaire prévu : ${m ? t5(m.debut) + ' → ' + t5(m.fin) + ', pause ' + m.pause + ' h' : '—'} · Heures retenues : ${hh(x.total) || 0} h (dont ${hh(x.nuit) || 0} h de nuit)`; };
    [deb, fin, pau].forEach((x) => x.addEventListener('input', upd)); upd();
    modal({ title: `${a.nom_complet} — ${frLong(date)} (${p.code})`, body: h('div', { class: 'grid-form' }, field('Heure de début', deb), field('Heure de fin', fin), field('Pause (h)', pau), field('Note', note), info,
        h('div', { style: 'grid-column:1/-1' }, h('button', { type: 'button', class: 'btn sm', onclick: () => { deb.value = t5(m?.debut); fin.value = t5(m?.fin); pau.value = m?.pause ?? ''; upd(); } }, icon('clock'), 'Rétablir l\'horaire prévu'))),
      actions: [{ label: 'Annuler' }, { label: 'Enregistrer et recalculer', cls: 'pri', run: async () => {
        const same = (v, y) => (v || '') === t5(y);
        const row = { agent_id: a.id, jour: j, code: p.code, heures: p.heures ?? null,
          debut: deb.value && !same(deb.value, m?.debut) ? deb.value : null, fin: fin.value && !same(fin.value, m?.fin) ? fin.value : null,
          pause: pau.value !== '' && Number(pau.value) !== Number(m?.pause ?? S.params.pause_defaut ?? 1) ? Number(pau.value) : null, note: note.value.trim() || null };
        try { await api.upsert('pointages', [row]); } catch (e) { toast(errMsg(e), 'bad'); return false; }
        pm.get(a.id).set(j, row); toast('Horaire enregistré, heures sup. recalculées.');
        closeDrawer?.(); draw(); const nr = periodOvertime(a, pm.get(a.id), period, ctxFor(a)); detail({ ...r, ...nr }); } }] });
  }
  function detail(r) {
    drawer((d, close) => {
      d.append(h('div', { class: 'drawer-h' }, h('div', { style: 'flex:1' }, h('h2', {}, r.nom), h('div', { class: 'sub' }, `${r.mat || ''} · ${r.dep} ${r.eq ? '· ' + r.eq : ''} · ${periodLabel(period)}`)), h('button', { class: 'iconbtn', onclick: close }, icon('x'))));
      const b = h('div', { class: 'drawer-b' });
      for (const w of r.weeks) {
        b.append(h('h4', { style: 'margin:14px 0 6px;font-size:13px' }, `Semaine du ${fr(w.lundi)} au ${fr(w.dimanche)}`, h('span', { style: 'font-weight:400;color:var(--mute)' }, ` — ${hh(w.heures)} h travaillées, ${hh(w.hsup)} h sup.`)));
        b.append(table([{ k: 'j', l: 'Jour', f: (x) => h('span', {}, frLong(x.date).replace(/ \d{4}$/, ''), x.ferie ? h('span', { class: 'tag bad', style: 'margin-left:6px' }, 'férié') : '') },
          { k: 'code', l: 'Code' },
          { k: 'hor', l: 'Début → fin', ns: true, f: (x) => { const t = horaire(r.a, x.date); return t ? h('span', { class: t.modif ? 'tag warn' : '', title: t.modif ? 'Horaire modifié' : 'Horaire prévu' }, `${t.debut} → ${t.fin}`) : ''; } },
          { k: 'total', l: 'Heures', cls: 'n', f: (x) => hh(x.total) }, { k: 'jour', l: 'dont jour', cls: 'n', f: (x) => hh(x.jour) }, { k: 'nuit', l: 'dont nuit', cls: 'n', f: (x) => hh(x.nuit) },
          { k: 'ed', l: '', ns: true, f: (x) => (x.date >= period.debut && x.date <= period.fin && S.codes[x.code]?.travail ? h('button', { class: 'btn ghost sm', title: 'Modifier l\'heure de début ou de fin', onclick: (e) => { e.stopPropagation(); editDay(r, x.date, close); } }, icon('clock'), 'Modifier') : '') }], w.detail, {}));
        b.append(h('div', { style: 'display:flex;gap:14px;font-size:12.5px;margin-top:6px;color:var(--ink-2)' }, ...[['15 %', w.h15], ['50 %', w.h50], ['75 %', w.h75], ['100 %', w.h100]].map(([l, v]) => h('span', {}, l + ' : ', h('b', {}, hh(v) || '0')))));
      }
      d.append(b);
    });
  }
  function exportDlg() {
    const scope = sel([['cur', st.dep === 'all' ? 'Tous les départements' : 'Département affiché'], ['all', 'Tous les départements (un onglet chacun)']], 'all');
    modal({ title: 'Exporter les heures supplémentaires', body: h('div', { class: 'grid-form' }, field('Contenu', scope, 'wide'),
      h('p', { class: 'wide', style: 'margin:0;color:var(--mute);font-size:12.5px' }, 'Un onglet par département (semaines, taux 15 / 50 / 75 / 100 %, zones de signature) et un onglet « Synthèse » pour la paie.')),
      actions: [{ label: 'Annuler' }, { label: 'Télécharger', cls: 'pri', run: () => exportHeuresSup(period, scope.value === 'cur' && st.dep !== 'all' ? [Number(st.dep) || st.dep] : S.departements.map((d) => d.id)) }] });
  }
  await load();
}

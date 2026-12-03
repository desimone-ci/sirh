// Congés : droits acquis, pris / à prendre, saisie (reportée automatiquement dans le pointage).
import { api } from '../api.js';
import { S, loadAll, actifs, agentById, isLocked } from '../store.js';
import { h, icon, table, tag, fr, nf, modal, field, sel, inp, toast, norm, confirmDlg } from '../ui.js';
import { pd, iso, addDays, today, ouvrables } from '../calc.js';
import { exportList } from '../xl.js';

const TYPES = [['Congé annuel', 'CN'], ['Congé maladie', 'MA'], ['Congé de maternité', 'CM'], ['Permission', 'PM'], ['Congé exceptionnel', 'PM']];
const st = { f: 'Congé dû', q: '', dep: '' };

export async function render(root) {
  const chips = h('div', { class: 'chips', style: 'display:flex;gap:6px;flex-wrap:wrap' }), body = h('div'), plan = h('div');
  const q = h('input', { class: 'inp', placeholder: 'Rechercher un agent…', style: 'width:220px', value: st.q });
  const dep = sel([['', 'Tous les départements'], ...S.departements.map((d) => [String(d.id), d.nom])], st.dep);
  root.replaceChildren(h('div', { class: 'toolbar' }, chips, h('span', { class: 'sp' }), dep, q,
    h('button', { class: 'btn', onclick: () => exportList('Congés — ' + (st.f || 'tous'), [['matricule', 'Matricule', 10], ['nom_complet', 'Agent', 30], ['_dep', 'Département', 16], ['type_contrat', 'Contrat', 8], ['debut_contrat', 'Embauche', 11, 'date'], [(a) => a._cg.dernier, 'Dernier congé (retour)', 13, 'date'], [(a) => a._cg.acquis, 'Jours acquis', 10], [(a) => a._cg.duLe, 'Congé dû le', 11, 'date'], [(a) => a._cg.statut, 'Statut', 14]], rows()) }, icon('download'), 'Exporter'),
    h('button', { class: 'btn pri', onclick: () => saisie() }, icon('plus'), 'Saisir un congé')), body,
    h('div', { class: 'cols', style: 'margin-top:18px' },
      h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, 'Absents et départs des 30 prochains jours')), h('div', { class: 'card-b' }, plan)),
      h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, 'Règle de calcul')), h('div', { class: 'card-b', style: 'color:var(--ink-2)' },
        `${String(S.params.conges_jours_mois || 2.2).replace('.', ',')} jours ouvrables acquis par mois de service. Le congé annuel est dû 12 mois après l'embauche ou après le retour du dernier congé annuel. « Dû sous 2 mois » : entre 10 et 12 mois. Saisir un congé ici inscrit automatiquement le code correspondant (CN, MA, CM, PM) dans la grille de pointage.`))));
  q.oninput = () => { st.q = q.value; draw(); }; dep.onchange = () => { st.dep = dep.value; draw(); };
  const rows = () => { const qq = norm(st.q); return actifs().filter((a) => (!st.f || a._cg.statut === st.f) && (!st.dep || String(a.departement_id) === st.dep) && (!qq || a._search.includes(qq))); };
  function draw() {
    const A = actifs().filter((a) => !st.dep || String(a.departement_id) === st.dep);
    chips.replaceChildren(...['Congé dû', 'Dû sous 2 mois', 'En congé', 'Planifié', 'Congé pris', 'En acquisition', ''].map((k) =>
      h('button', { class: 'chip' + (st.f === k ? ' on' : ''), onclick: () => { st.f = k; draw(); } }, k ? h('b', {}, A.filter((a) => a._cg.statut === k).length) : null, k === 'Congé pris' ? 'Déjà pris' : k || 'Tous')));
    body.replaceChildren(table([
      { k: 'matricule', l: 'Mat.', cls: 'd' }, { k: 'nom_complet', l: 'Agent', f: (a) => h('b', { style: 'font-weight:550' }, a.nom_complet) }, { k: '_dep', l: 'Département' }, { k: 'type_contrat', l: 'Contrat' },
      { k: 'debut_contrat', l: 'Embauche', cls: 'd', f: (a) => fr(a.debut_contrat) },
      { k: 'dern', l: 'Dernier congé', cls: 'd', v: (a) => a._cg.dernier, f: (a) => a._cg.dernier ? fr(a._cg.dernier) : h('span', { style: 'color:var(--faint)' }, 'aucun saisi') },
      { k: 'acq', l: 'Jours acquis', cls: 'n', v: (a) => a._cg.acquis, f: (a) => nf(a._cg.acquis, 1) },
      { k: 'pris', l: 'Pris (12 m)', cls: 'n', v: (a) => a._cg.pris12, f: (a) => nf(a._cg.pris12, 1) || '' },
      { k: 'du', l: 'Dû le', cls: 'd', v: (a) => a._cg.duLe, f: (a) => fr(a._cg.duLe) },
      { k: 'st', l: 'Statut', v: (a) => a._cg.statut, f: (a) => tag(a._cg.statut) },
      { k: 'x', l: '', ns: 1, f: (a) => h('button', { class: 'btn sm', onclick: () => saisie(a.id) }, 'Saisir') }],
      rows(), { onRow: (a) => import('./personnel.js').then((m) => m.openAgent(a.id, 'conges')), sort: { k: 'du', d: 1 }, empty: 'Aucun agent dans ce statut.' }));
    const T = today(), L = addDays(T, 30);
    const up = S.conges.filter((c) => pd(c.fin) >= T && pd(c.debut) <= L).map((c) => ({ ...c, a: agentById(c.agent_id) })).filter((c) => c.a);
    plan.replaceChildren(table([{ k: 'n', l: 'Agent', f: (c) => c.a.nom_complet, v: (c) => c.a.nom_complet }, { k: 'type', l: 'Type' }, { k: 'debut', l: 'Départ', cls: 'd', f: (c) => fr(c.debut) }, { k: 'fin', l: 'Retour', cls: 'd', f: (c) => fr(c.fin) },
      { k: 's', l: '', f: (c) => pd(c.debut) <= T ? tag('En cours', 'info') : tag('À venir', 'warn') }], up, { sort: { k: 'debut', d: 1 }, onRow: (c) => saisie(c.agent_id, c), empty: 'Aucun congé dans les 30 prochains jours.' }));
  }
  draw();
}

/** Fenêtre de saisie / modification d'un congé. */
export function saisie(agentId, c) {
  const list = actifs().sort((a, b) => a.nom_complet.localeCompare(b.nom_complet));
  const label = (a) => `${a.nom_complet}${a.matricule ? ' — ' + a.matricule : ''}`;
  const dl = h('datalist', { id: 'dl-ag' }, list.map((a) => h('option', { value: label(a) })));
  const ag = inp({ list: 'dl-ag', value: agentId ? label(agentById(agentId)) : '', placeholder: 'Nom ou matricule' });
  const type = sel(TYPES.map((t) => t[0]), c?.type || 'Congé annuel');
  const d1 = inp({ type: 'date', value: c?.debut || '' }), d2 = inp({ type: 'date', value: c?.fin || '' });
  const j = inp({ type: 'number', step: '0.5', min: 0, value: c?.jours ?? '' }), note = inp({ value: c?.note || '' });
  const info = h('div', { class: 'callout info wide', hidden: true });
  const reportP = h('input', { type: 'checkbox', checked: true });
  const upd = () => { const a = list.find((x) => label(x) === ag.value); const x = pd(d1.value), y = pd(d2.value);
    if (x && y && y >= x) j.value = ouvrables(x, y);
    info.hidden = !a; if (a) info.textContent = `Statut actuel : ${a._cg.statut || '—'} · ${nf(a._cg.acquis, 1)} jours acquis · congé dû le ${fr(a._cg.duLe)}`; };
  [ag, d1, d2].forEach((x) => x.addEventListener('change', upd)); upd();
  modal({ title: c ? 'Modifier le congé' : 'Saisir un congé',
    body: h('div', { class: 'grid-form' }, dl, field('Agent', ag, 'wide'), field('Type', type), field('Jours ouvrables (lun. → sam.)', j), field('Date de départ', d1), field('Date de retour (dernier jour)', d2), field('Note', note, 'wide'),
      h('label', { class: 'wide', style: 'display:flex;gap:8px;align-items:center;font-size:13px' }, reportP, 'Inscrire le code dans la grille de pointage (hors jours de repos OFF déjà saisis)'), info),
    actions: [...(c ? [{ label: 'Supprimer', cls: 'red', run: async () => { if (!(await confirmDlg('Supprimer ce congé ?', 'La saisie sera supprimée. Les codes déjà inscrits dans le pointage restent à corriger manuellement si besoin.', 'Supprimer'))) return false; await api.del('conges', { id: c.id }); await loadAll(); toast('Congé supprimé.'); } }, 'sp'] : []),
      { label: 'Annuler' }, { label: 'Enregistrer', cls: 'pri', run: async () => {
        const a = list.find((x) => label(x) === ag.value); if (!a) { toast('Choisissez l\'agent dans la liste.', 'bad'); return false; }
        const x = pd(d1.value), y = pd(d2.value); if (!x || !y || y < x) { toast('Dates invalides.', 'bad'); return false; }
        const row = { agent_id: a.id, type: type.value, debut: iso(x), fin: iso(y), jours: j.value === '' ? ouvrables(x, y) : Number(j.value), note: note.value.trim() || null };
        if (c) await api.update('conges', { id: c.id }, row); else await api.insert('conges', [row]);
        let n = 0, lk = 0;
        if (reportP.checked) {
          const code = TYPES.find((t) => t[0] === type.value)?.[1] || 'CN';
          const ex = await api.list('pointages', { eq: { agent_id: a.id }, gte: { jour: iso(x) }, lte: { jour: iso(y) } }); const off = new Set(ex.filter((p) => p.code === 'OFF').map((p) => String(p.jour).slice(0, 10)));
          const ups = []; for (let d = x; d <= y; d = addDays(d, 1)) { const k = iso(d); if (off.has(k)) continue; if (isLocked(k, a.departement_id)) { lk++; continue; } ups.push({ agent_id: a.id, jour: k, code, debut: null, fin: null, pause: null, heures: null }); }
          if (ups.length) { await api.upsert('pointages', ups); n = ups.length; }
        }
        await loadAll(); toast(`Congé enregistré${n ? ` · ${n} jour(s) inscrit(s) au pointage` : ''}${lk ? ` · ${lk} jour(s) en période validée non modifiés` : ''}.`);
        if (location.hash.startsWith('#conges')) window.dispatchEvent(new HashChangeEvent('hashchange'));
      } }] });
}

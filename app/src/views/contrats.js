// Contrats : échéances, renouvellements, sorties.
import { api } from '../api.js';
import { S, loadAll, actifs, agentById } from '../store.js';
import { h, icon, table, tag, fr, modal, field, sel, inp, toast, norm } from '../ui.js';
import { pd, iso, addDays, addMonths, today } from '../calc.js';
import { exportList } from '../xl.js';

const MOTIFS = ['Fin de CDD', 'Démission', 'Licenciement', "Rupture période d'essai", 'Transfert inter-sites', 'Décès', 'Autre départ'];
const st = { f: 'mois', q: '', dep: '' };

export async function render(root) {
  const chips = h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' }), body = h('div');
  const q = h('input', { class: 'inp', placeholder: 'Rechercher…', style: 'width:200px', value: st.q });
  const dep = sel([['', 'Tous les départements'], ...S.departements.map((d) => [String(d.id), d.nom])], st.dep);
  root.replaceChildren(h('div', { class: 'toolbar' }, chips, h('span', { class: 'sp' }), dep, q,
    h('button', { class: 'btn pri', onclick: exportRenew }, icon('print'), 'Liste à valider par les managers')), body);
  q.oninput = () => { st.q = q.value; draw(); }; dep.onchange = () => { st.dep = dep.value; draw(); };
  const T = today(); const finMois = new Date(Date.UTC(T.getUTCFullYear(), T.getUTCMonth() + 1, 0)); const finMoisProch = new Date(Date.UTC(T.getUTCFullYear(), T.getUTCMonth() + 2, 0));
  const F = {
    mois: ['À renouveler ce mois-ci', (a) => a.type_contrat === 'CDD' && a.fin_contrat && pd(a.fin_contrat) <= finMois],
    prochain: ['Mois prochain', (a) => a.type_contrat === 'CDD' && a.fin_contrat && pd(a.fin_contrat) > finMois && pd(a.fin_contrat) <= finMoisProch],
    j90: ['Sous 90 jours', (a) => a._ct.jours != null && a._ct.jours <= 90],
    echus: ['Échus', (a) => a._ct.echeance === 'Échu'],
    sansfin: ['CDD sans date de fin', (a) => a._ct.echeance === 'Sans date de fin'],
    cdd: ['Tous les CDD', (a) => a.type_contrat === 'CDD'], cdi: ['CDI', (a) => a.type_contrat === 'CDI'],
  };
  const rows = () => { const qq = norm(st.q); return actifs().filter((a) => F[st.f][1](a) && (!st.dep || String(a.departement_id) === st.dep) && (!qq || a._search.includes(qq))); };
  function draw() {
    const A = actifs().filter((a) => !st.dep || String(a.departement_id) === st.dep);
    chips.replaceChildren(...Object.entries(F).map(([k, [l, f]]) => h('button', { class: 'chip' + (st.f === k ? ' on' : ''), onclick: () => { st.f = k; draw(); } }, h('b', {}, A.filter(f).length), l)));
    body.replaceChildren(table([
      { k: 'matricule', l: 'Mat.', cls: 'd' }, { k: 'nom_complet', l: 'Agent', f: (a) => h('b', { style: 'font-weight:550' }, a.nom_complet) }, { k: 'fonction', l: 'Fonction' }, { k: '_dep', l: 'Département' },
      { k: 'type_contrat', l: 'Contrat' }, { k: 'debut_contrat', l: 'Début', cls: 'd', f: (a) => fr(a.debut_contrat) }, { k: 'fin_contrat', l: 'Fin', cls: 'd', f: (a) => fr(a.fin_contrat) },
      { k: 'j', l: 'Jours rest.', cls: 'n', v: (a) => a._ct.jours, f: (a) => a._ct.jours ?? '' }, { k: 'e', l: 'Échéance', v: (a) => a._ct.jours ?? 99999, f: (a) => tag(a._ct.echeance) },
      { k: 'x', l: '', ns: 1, f: (a) => h('span', { style: 'display:flex;gap:6px;justify-content:flex-end' }, a.type_contrat === 'CDD' ? h('button', { class: 'btn sm', onclick: () => renouveler(a.id) }, 'Renouveler') : '', h('button', { class: 'btn sm red', onclick: () => sortie(a.id) }, 'Sortie')) }],
      rows(), { onRow: (a) => import('./personnel.js').then((m) => m.openAgent(a.id, 'contrats')), sort: { k: 'e', d: 1 }, empty: 'Aucun contrat pour ce filtre.' }));
  }
  function exportRenew() {
    exportList(`Contrats — ${F[st.f][0]}`, [['matricule', 'Matricule', 10], ['nom_complet', 'Agent', 30], ['fonction', 'Fonction', 26], ['_dep', 'Département', 16], ['type_contrat', 'Contrat', 8], ['debut_contrat', 'Début', 11, 'date'], ['fin_contrat', 'Fin', 11, 'date'],
      [(a) => a._ct.jours, 'Jours rest.', 9], [() => '', 'Décision manager (renouveler : durée / ne pas renouveler)', 34], [() => '', 'Visa', 10]], rows());
  }
  draw();
}

export function renouveler(id) {
  const a = agentById(id); const f0 = pd(a.fin_contrat) || today();
  const debut = inp({ type: 'date', value: iso(a.fin_contrat ? addDays(f0, 1) : today()) });
  const duree = sel([['1', '1 mois'], ['3', '3 mois'], ['6', '6 mois'], ['12', '12 mois'], ['0', 'Autre date']], '6');
  const fin = inp({ type: 'date' }); const type = sel(['CDD', 'CDI'], 'CDD'); const note = inp({ placeholder: 'Ex. : avenant n°2 signé le…' });
  const sync = () => { const d = pd(debut.value), m = +duree.value; if (d && m) fin.value = iso(addDays(addMonths(d, m), -1)); fin.disabled = type.value === 'CDI'; };
  [debut, duree, type].forEach((x) => x.addEventListener('change', sync)); sync();
  modal({ title: `Renouveler — ${a.nom_complet}`, body: h('div', { class: 'grid-form' },
    h('div', { class: 'callout info wide' }, `Contrat actuel : ${a.type_contrat || '—'} du ${fr(a.debut_contrat) || '—'} au ${fr(a.fin_contrat) || '—'}. La date d'embauche est conservée pour l'ancienneté et les congés.`),
    field('Nouveau type', type), field('Nouvelle période à partir du', debut), field('Durée', duree), field('Nouvelle fin', fin), field('Note', note, 'wide')),
    actions: [{ label: 'Annuler' }, { label: 'Valider le renouvellement', cls: 'pri', run: async () => {
      const d = pd(debut.value), f = type.value === 'CDI' ? null : pd(fin.value); if (!d || (type.value === 'CDD' && (!f || f < d))) { toast('Dates invalides.', 'bad'); return false; }
      await api.insert('contrats', [{ agent_id: a.id, type_contrat: type.value, debut: iso(d), fin: f ? iso(f) : null, evenement: type.value === 'CDI' && a.type_contrat === 'CDD' ? 'Passage CDI' : 'Renouvellement', note: note.value.trim() || null }]);
      await api.update('agents', { id: a.id }, { type_contrat: type.value, fin_contrat: f ? iso(f) : null });
      await loadAll(); toast(type.value === 'CDI' ? 'Passage en CDI enregistré.' : `Contrat renouvelé jusqu'au ${fr(f)}.`); rerender(); } }] });
}
export function sortie(id) {
  const a = agentById(id);
  const d = inp({ type: 'date', value: a.fin_contrat && pd(a.fin_contrat) <= addDays(today(), 31) ? a.fin_contrat : iso(today()) });
  const m = sel(MOTIFS, a.type_contrat === 'CDD' ? 'Fin de CDD' : 'Démission'); const det = inp({ placeholder: 'Facultatif' });
  modal({ title: `Enregistrer une sortie — ${a.nom_complet}`, body: h('div', { class: 'grid-form' }, field('Date de sortie', d), field('Motif', m), field('Détail', det, 'wide'),
    h('div', { class: 'callout warn wide' }, 'L\'agent n\'apparaîtra plus dans les listes d\'actifs ni dans les nouvelles périodes de pointage. Sa fiche et son historique sont conservés.')),
    actions: [{ label: 'Annuler' }, { label: 'Confirmer la sortie', cls: 'red', run: async () => { if (!d.value) { toast('Date requise.', 'bad'); return false; }
      await api.update('agents', { id: a.id }, { statut: 'Sorti', date_sortie: d.value, motif_sortie: m.value, detail_sortie: det.value.trim() || m.value });
      await api.insert('contrats', [{ agent_id: a.id, type_contrat: a.type_contrat || 'NON RENSEIGNÉ', debut: a.debut_contrat, fin: d.value, evenement: 'Sortie', note: m.value + (det.value ? ' — ' + det.value : '') }]);
      await loadAll(); toast('Sortie enregistrée.'); rerender(); } }] });
}
const rerender = () => { if (/^#(contrats|accueil|personnel)/.test(location.hash) || !location.hash) window.dispatchEvent(new HashChangeEvent('hashchange')); };

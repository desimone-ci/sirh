// Personnel : liste, fiche agent complète, création et modification.
import { api } from '../api.js';
import { S, loadAll, agentById, loadPointages, ctxFor } from '../store.js';
import { h, icon, table, tag, fr, nf, hh, drawer, field, sel, inp, toast, norm, initials, errMsg, modal } from '../ui.js';
import { addDays, iso, periodLabel, periodOvertime } from '../calc.js';
import { exportList } from '../xl.js';

const st = { statut: 'Actif', dep: '', ct: '', q: '' };
const chk = new Set(); // agents cochés pour une modification groupée
// Champs modifiables en groupe (les champs propres à chaque personne — nom, matricule, CNPS… — sont exclus).
const GROUP = ['fonction', 'departement_id', 'equipe_id', 'categorie', 'cat', 'grade', 'type_contrat', 'droit_hs', 'jour_nuit', 'debut_contrat', 'fin_contrat', 'site',
  'salaire_net', 'paiement', 'logement_prime', 'residence', 'restauration', 'badge', 'visite_embauche', 'visite_periodique', 'remarque'];
const FIELDS = [
  ['IDENTITÉ'], ['matricule', 'Matricule'], ['cnps', 'N° CNPS'], ['civilite', 'Civilité', ['', 'Monsieur', 'Madame', 'Mademoiselle']], ['nom_complet', 'Nom et prénoms *'], ['nom', 'Nom'], ['prenoms', 'Prénoms'],
  ['sexe', 'Sexe', ['', 'M', 'F']], ['date_naissance', 'Date de naissance', 'date'], ['situation', 'Situation matrimoniale', ['', 'Célibataire', 'Marié(e)', 'Divorcé(e)', 'Veuf(ve)']], ['enfants', "Nombre d'enfants", 'number'],
  ['contacts', 'Contacts'], ['nationalite', 'Nationalité'], ['provenance', 'Provenance'],
  ['POSTE & CONTRAT'], ['fonction', 'Fonction'], ['departement_id', 'Département', 'dep'], ['equipe_id', 'Équipe', 'eq'], ['categorie', 'Catégorie'], ['cat', 'Cat.'], ['grade', 'Grade'],
  ['type_contrat', 'Type de contrat', ['', 'CDD', 'CDI']], ['droit_hs', 'Droit aux heures sup.', 'hs'], ['jour_nuit', 'Groupe horaire', 'jn'], ['debut_contrat', 'Début de contrat (embauche)', 'date'], ['fin_contrat', 'Fin de contrat', 'date'], ['site', 'Site'],
  ['RÉMUNÉRATION & AVANTAGES'], ['salaire_net', 'Salaire net (FCFA)', 'number'], ['paiement', 'Paiement', ['', 'Bank', 'Cash']], ['logement_prime', 'Logement / Prime'], ['residence', 'Résidence'], ['restauration', 'Restauration'],
  ['badge', 'Badge accès'], ['visite_embauche', 'Visite médicale d\'embauche'], ['visite_periodique', 'Visite médicale périodique'],
  ['SORTIE'], ['statut', 'Statut', ['Actif', 'Sorti']], ['date_sortie', 'Date de sortie', 'date'], ['motif_sortie', 'Motif', ['', 'Fin de CDD', 'Démission', 'Licenciement', "Rupture période d'essai", 'Transfert inter-sites', 'Décès', 'Autre départ']], ['detail_sortie', 'Détail'], ['remarque', 'Remarque'],
];

export async function render(root) {
  const q = h('input', { class: 'inp', placeholder: 'Nom, matricule, fonction, CNPS, téléphone…', style: 'width:280px', value: st.q });
  const dep = sel([['', 'Tous les départements'], ...S.departements.map((d) => [String(d.id), d.nom])], st.dep);
  const ct = sel([['', 'Tous contrats'], 'CDD', 'CDI'], st.ct);
  const stat = sel([['Actif', 'Actifs'], ['Sorti', 'Sortis'], ['', 'Tous']], st.statut);
  const cnt = h('span', { style: 'color:var(--mute);font-size:12.5px' });
  const body = h('div');
  const bulk = h('div', { class: 'bulkbar', hidden: true });
  root.replaceChildren(h('div', { class: 'toolbar' }, q, dep, ct, stat, cnt, h('span', { class: 'sp' }),
    h('button', { class: 'btn', onclick: () => exportList('Liste du personnel', [['matricule', 'Matricule', 10], ['cnps', 'N° CNPS', 14], ['nom_complet', 'Nom et prénoms', 30], ['sexe', 'Sexe', 5], ['date_naissance', 'Naissance', 11, 'date'], ['contacts', 'Contacts', 15], ['nationalite', 'Nationalité', 12], ['fonction', 'Fonction', 26], ['_dep', 'Département', 15], ['_eq', 'Équipe', 18], ['categorie', 'Catégorie', 14], ['grade', 'Grade', 10], ['type_contrat', 'Contrat', 8], ['debut_contrat', 'Début', 11, 'date'], ['fin_contrat', 'Fin', 11, 'date'], ['salaire_net', 'Salaire net', 11, 'num'], ['statut', 'Statut', 8], ['date_sortie', 'Sortie', 11, 'date'], ['motif_sortie', 'Motif', 16]], rows()) }, icon('download'), 'Exporter'),
    h('button', { class: 'btn pri', onclick: () => openAgent(null) }, icon('plus'), 'Nouvel agent')), bulk, body);
  const rows = () => { const qq = norm(st.q); return S.agents.filter((a) => (!st.statut || a.statut === st.statut) && (!st.dep || String(a.departement_id) === st.dep) && (!st.ct || a.type_contrat === st.ct) && (!qq || a._search.includes(qq))); };
  const drawBulk = () => {
    for (const id of [...chk]) if (!S.agents.some((a) => a.id === id)) chk.delete(id);
    bulk.hidden = !chk.size;
    bulk.replaceChildren(h('b', {}, `${chk.size} agent(s) sélectionné(s)`),
      h('button', { class: 'btn pri sm', onclick: () => groupEdit([...chk], () => { draw(); }) }, 'Modifier en groupe'),
      h('button', { class: 'btn sm', onclick: () => exportList('Sélection du personnel', [['matricule', 'Matricule', 10], ['cnps', 'N° CNPS', 14], ['nom_complet', 'Nom et prénoms', 30], ['fonction', 'Fonction', 26], ['_dep', 'Département', 15], ['_eq', 'Équipe', 18], ['categorie', 'Catégorie', 14], ['type_contrat', 'Contrat', 8], ['debut_contrat', 'Début', 11, 'date'], ['fin_contrat', 'Fin', 11, 'date'], ['salaire_net', 'Salaire net', 11, 'num']], S.agents.filter((a) => chk.has(a.id))) }, icon('download'), 'Exporter la sélection'),
      h('span', { class: 'sp' }),
      h('button', { class: 'btn ghost sm', onclick: () => { chk.clear(); draw(); } }, 'Tout désélectionner'));
  };
  const draw = () => { const rs = rows();
    const all = h('input', { type: 'checkbox', title: 'Sélectionner tous les agents affichés' });
    all.checked = rs.length > 0 && rs.every((a) => chk.has(a.id)); all.indeterminate = !all.checked && rs.some((a) => chk.has(a.id));
    all.onclick = (e) => { e.stopPropagation(); if (all.checked) rs.forEach((a) => chk.add(a.id)); else rs.forEach((a) => chk.delete(a.id)); draw(); };
    const box = (a) => { const c = h('input', { type: 'checkbox' }); c.checked = chk.has(a.id);
      c.onclick = (e) => { e.stopPropagation(); if (c.checked) chk.add(a.id); else chk.delete(a.id); c.closest('tr')?.classList.toggle('picked', c.checked);
        all.checked = rs.every((x) => chk.has(x.id)); all.indeterminate = !all.checked && rs.some((x) => chk.has(x.id)); drawBulk(); };
      return h('label', { class: 'chkcell' }, c); };
    drawBulk(); cnt.textContent = `${rs.length} agent(s) · masse salariale nette ${nf(rs.filter((a) => a.statut !== 'Sorti').reduce((s, a) => s + Number(a.salaire_net || 0), 0))} FCFA`;
    body.replaceChildren(table([
      { k: '_chk', l: all, ns: true, cls: 'chkcol', f: box },
      { k: 'matricule', l: 'Mat.', cls: 'd', v: (a) => Number(a.matricule) || a.matricule }, { k: 'nom_complet', l: 'Agent', f: (a) => h('b', { style: 'font-weight:550' }, a.nom_complet) }, { k: 'fonction', l: 'Fonction' },
      { k: '_dep', l: 'Département' }, { k: '_eq', l: 'Équipe' }, { k: 'type_contrat', l: 'Contrat' }, { k: 'fin_contrat', l: 'Fin', cls: 'd', f: (a) => fr(a.fin_contrat) },
      { k: 'salaire_net', l: 'Salaire net', cls: 'n', v: (a) => Number(a.salaire_net) || null, f: (a) => nf(a.salaire_net) }, { k: 'cnps', l: 'N° CNPS', cls: 'd' },
      { k: 'e', l: 'Contrat', v: (a) => a._ct.jours ?? 99999, f: (a) => tag(a._ct.echeance) }, { k: 'c', l: 'Congé', v: (a) => a._cg.statut, f: (a) => tag(a._cg.statut) }],
      rs, { onRow: (a) => openAgent(a.id), sort: { k: 'nom_complet', d: 1 }, limit: 800 })); };
  q.oninput = () => { st.q = q.value; draw(); }; dep.onchange = () => { st.dep = dep.value; draw(); }; ct.onchange = () => { st.ct = ct.value; draw(); }; stat.onchange = () => { st.statut = stat.value; draw(); };
  draw();
}

/** Fiche agent (tiroir latéral). */
export function openAgent(id, tab = 'fiche') {
  const a = id ? agentById(id) : { statut: 'Actif', site: 'SITE SEGUELA' };
  if (!a) return;
  drawer((d, close) => {
    const tabs = h('div', { class: 'drawer-tabs' }), b = h('div', { class: 'drawer-b' }), f = h('div', { class: 'drawer-f' });
    d.append(h('div', { class: 'drawer-h' }, h('div', { class: 'avatar', style: 'width:40px;height:40px;font-size:14px' }, initials(a.nom_complet || '+')),
      h('div', { style: 'flex:1' }, h('h2', {}, a.nom_complet || 'Nouvel agent'), id ? h('div', { class: 'sub' }, [a.matricule && 'Mat. ' + a.matricule, a.fonction, a._dep, a._eq].filter(Boolean).join(' · ')) : null,
        id ? h('div', { style: 'display:flex;gap:6px;margin-top:8px;flex-wrap:wrap' }, tag(a.statut), tag(a._ct.echeance), a._cg.statut ? tag(a._cg.statut) : '') : null),
      h('button', { class: 'iconbtn', onclick: close }, icon('x'))), id ? tabs : null, b, f);
    const T = [['fiche', 'Fiche'], ['contrats', 'Contrats'], ['conges', 'Congés'], ['pointage', 'Pointage & heures sup.'], ['journal', 'Historique']];
    const show = (t) => { tab = t; tabs.replaceChildren(...T.map(([k, l]) => h('button', { class: k === t ? 'on' : '', onclick: () => show(k) }, l))); f.replaceChildren(); ({ fiche, contrats, conges, pointage, journal })[t](); };
    function fiche() {
      const ctrls = {}; const form = h('div', { class: 'grid-form' });
      for (const [k, l, t] of FIELDS) {
        if (!l) { form.append(h('div', { class: 'fs' }, k)); continue; }
        let c;
        if (t === 'dep') c = sel([['', '—'], ...S.departements.map((x) => [String(x.id), x.nom])], a[k] != null ? String(a[k]) : '');
        else if (t === 'eq') { c = sel([['', '—'], ...S.equipes.filter((e) => !a.departement_id || e.departement_id === a.departement_id).map((x) => [String(x.id), x.nom])], a[k] != null ? String(a[k]) : ''); }
        else if (t === 'hs') c = sel([['', 'Automatique (non pour les cadres)'], ['true', 'Oui'], ['false', 'Non']], a[k] == null ? '' : String(a[k]));
        else if (t === 'jn') c = sel([['false', 'Jour uniquement (horaire de l\'équipe)'], ['true', 'Jour-nuit 4 D / 4 N (D 9h–21h, N 21h–9h)']], String(!!a[k]));
        else if (Array.isArray(t)) c = sel(t, a[k] ?? '');
        else c = inp({ type: t === 'date' ? 'date' : t === 'number' ? 'number' : 'text', value: a[k] ?? '' });
        ctrls[k] = c; form.append(field(l, c, ['nom_complet', 'detail_sortie', 'remarque'].includes(k) ? 'wide' : ''));
      }
      ctrls.departement_id.onchange = () => { const v = ctrls.departement_id.value; ctrls.equipe_id.replaceChildren(...[['', '—'], ...S.equipes.filter((e) => String(e.departement_id) === v).map((x) => [String(x.id), x.nom])].map(([v2, l]) => h('option', { value: v2 }, l))); };
      b.replaceChildren(form);
      const save = h('button', { class: 'btn pri' }, id ? 'Enregistrer les modifications' : 'Créer la fiche');
      save.onclick = async () => {
        const row = {}; for (const [k, , t] of FIELDS) { if (!ctrls[k]) continue; let v = ctrls[k].value.trim?.() ?? ctrls[k].value; if (t === 'jn') v = v === 'true'; else if (v === '') v = null; else if (t === 'hs') v = v === 'true'; else if (t === 'number' || t === 'dep' || t === 'eq') v = isNaN(+v) ? v : Number(v); row[k] = v; }
        if (!row.nom_complet) { toast('Le nom est obligatoire.', 'bad'); return; }
        if (row.statut === 'Actif') { row.date_sortie = null; row.motif_sortie = null; }
        save.disabled = true;
        try { if (id) await api.update('agents', { id }, row); else { const [n] = await api.insert('agents', [{ ...row, ordre: S.agents.length + 1 }]); if (row.type_contrat) await api.insert('contrats', [{ agent_id: n.id, type_contrat: row.type_contrat, debut: row.debut_contrat, fin: row.fin_contrat, evenement: 'Embauche' }]); }
          await loadAll(); toast(id ? 'Fiche enregistrée.' : 'Agent créé.'); close(); if (location.hash.startsWith('#personnel')) window.dispatchEvent(new HashChangeEvent('hashchange')); }
        catch (e) { toast(errMsg(e), 'bad'); save.disabled = false; }
      };
      f.append(save);
      if (id && a.statut !== 'Sorti') f.append(h('span', { style: 'flex:1' }),
        a.type_contrat === 'CDD' ? h('button', { class: 'btn', onclick: () => import('./contrats.js').then((m) => { close(); m.renouveler(id); }) }, 'Renouveler le contrat') : '',
        h('button', { class: 'btn', onclick: () => import('./conges.js').then((m) => { close(); m.saisie(id); }) }, 'Saisir un congé'),
        h('button', { class: 'btn red', onclick: () => import('./contrats.js').then((m) => { close(); m.sortie(id); }) }, 'Sortie'));
    }
    async function contrats() {
      b.replaceChildren(h('div', { class: 'empty' }, 'Chargement…'));
      const rs = await api.list('contrats', { eq: { agent_id: id }, order: 'cree_le desc' });
      b.replaceChildren(h('dl', { class: 'kv', style: 'margin:0 0 16px' }, h('dt', {}, 'Contrat actuel'), h('dd', {}, `${a.type_contrat || '—'} · du ${fr(a.debut_contrat) || '—'} au ${fr(a.fin_contrat) || '—'}`),
        h('dt', {}, 'Échéance'), h('dd', {}, a._ct.jours != null ? `${a._ct.jours} jour(s)` : a._ct.echeance)),
        table([{ k: 'cree_le', l: 'Saisi le', cls: 'd', f: (r) => fr(String(r.cree_le).slice(0, 10)) }, { k: 'evenement', l: 'Événement' }, { k: 'type_contrat', l: 'Type' }, { k: 'debut', l: 'Début', cls: 'd', f: (r) => fr(r.debut) }, { k: 'fin', l: 'Fin', cls: 'd', f: (r) => fr(r.fin) }, { k: 'note', l: 'Note' }], rs, { empty: 'Aucun historique.' }));
      if (a.statut !== 'Sorti' && a.type_contrat === 'CDD') f.append(h('button', { class: 'btn pri', onclick: () => import('./contrats.js').then((m) => { close(); m.renouveler(id); }) }, 'Renouveler'));
    }
    function conges() {
      const rs = S.conges.filter((c) => c.agent_id === id);
      b.replaceChildren(h('dl', { class: 'kv', style: 'margin:0 0 16px' }, h('dt', {}, 'Statut'), h('dd', {}, tag(a._cg.statut)), h('dt', {}, 'Jours acquis'), h('dd', {}, nf(a._cg.acquis, 1)),
        h('dt', {}, 'Dernier congé (retour)'), h('dd', {}, fr(a._cg.dernier) || 'aucun saisi'), h('dt', {}, 'Congé dû le'), h('dd', {}, fr(a._cg.duLe)), h('dt', {}, 'Jours pris (12 mois)'), h('dd', {}, nf(a._cg.pris12, 1) || '0')),
        table([{ k: 'type', l: 'Type' }, { k: 'debut', l: 'Départ', cls: 'd', f: (r) => fr(r.debut) }, { k: 'fin', l: 'Retour', cls: 'd', f: (r) => fr(r.fin) }, { k: 'jours', l: 'Jours', cls: 'n' }, { k: 'note', l: 'Note' }], rs,
          { sort: { k: 'debut', d: -1 }, onRow: (c) => import('./conges.js').then((m) => { close(); m.saisie(id, c); }), empty: 'Aucun congé saisi.' }));
      f.append(h('button', { class: 'btn pri', onclick: () => import('./conges.js').then((m) => { close(); m.saisie(id); }) }, 'Saisir un congé'));
    }
    async function pointage() {
      b.replaceChildren(h('div', { class: 'empty' }, 'Calcul…'));
      const p = S.period; const pm = await loadPointages(addDays(p.debut, -6), p.fin); const r = periodOvertime(a, pm.get(id) || new Map(), p, ctxFor(a));
      const cnt = {}; for (const [k, x] of pm.get(id) || []) if (k >= iso(p.debut)) cnt[x.code] = (cnt[x.code] || 0) + 1;
      b.replaceChildren(h('p', { style: 'margin:0 0 10px;color:var(--mute)' }, `Période du ${periodLabel(p)}`),
        h('div', { class: 'kpis' }, ...[['Heures travaillées', hh(r.heures)], ['Heures sup.', hh(r.hsup)], ['15 % / 50 %', `${hh(r.h15) || 0} / ${hh(r.h50) || 0}`], ['75 % / 100 %', `${hh(r.h75) || 0} / ${hh(r.h100) || 0}`]].map(([l, v]) => h('div', { class: 'kpi' }, h('div', { class: 'l' }, l), h('div', { class: 'v', style: 'font-size:20px' }, v || '0')))),
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, ...Object.entries(cnt).map(([c, n]) => h('span', { class: 'chip' }, h('span', { class: 'dot', style: `background:${S.codes[c]?.couleur}` }), c, h('b', {}, n)))));
    }
    async function journal() {
      b.replaceChildren(h('div', { class: 'empty' }, 'Chargement…'));
      const rs = await api.list('journal', { eq: { table_nom: 'agents', cle: id }, order: 'le desc', limit: 50 }).catch(() => []);
      b.replaceChildren(table([{ k: 'le', l: 'Date', cls: 'd', f: (r) => new Date(r.le).toLocaleString('fr-FR') }, { k: 'auteur', l: 'Par' }, { k: 'action', l: 'Action' },
        { k: 'x', l: 'Changements', f: (r) => { if (!r.avant || !r.apres) return r.action === 'insert' ? 'Création' : ''; return Object.keys(r.apres).filter((k) => k !== 'modifie_le' && JSON.stringify(r.avant[k]) !== JSON.stringify(r.apres[k])).map((k) => `${k} : ${r.avant[k] ?? '∅'} → ${r.apres[k] ?? '∅'}`).join(' · '); } }], rs, { empty: 'Aucune modification enregistrée.' }));
    }
    if (id) show(tab); else { tab = 'fiche'; fiche(); }
  });
}

/** Modification groupée : un champ, une valeur, appliqués à tous les agents cochés. */
export function groupEdit(ids, done) {
  const defs = FIELDS.filter((f) => GROUP.includes(f[0]));
  const fieldS = sel(defs.map(([k, l]) => [k, l]), 'fin_contrat');
  const slot = h('div', { class: 'wide' });
  let ctl;
  const build = () => { const [k, l, t] = defs.find((f) => f[0] === fieldS.value);
    if (t === 'dep') ctl = sel([['', '— vider —'], ...S.departements.map((x) => [String(x.id), x.nom])], '');
    else if (t === 'eq') ctl = sel([['', '— vider —'], ...S.equipes.map((x) => [String(x.id), `${S.departements.find((d) => d.id === x.departement_id)?.nom || ''} · ${x.nom}`])], '');
    else if (t === 'hs') ctl = sel([['', 'Automatique (non pour les cadres)'], ['true', 'Oui'], ['false', 'Non']], '');
    else if (t === 'jn') ctl = sel([['false', 'Jour uniquement (horaire de l\'équipe)'], ['true', 'Jour-nuit 4 D / 4 N (D 9h–21h, N 21h–9h)']], 'true');
    else if (Array.isArray(t)) ctl = sel(t.map((v) => (v === '' ? ['', '— vider —'] : v)), '');
    else ctl = inp({ type: t === 'date' ? 'date' : t === 'number' ? 'number' : 'text', placeholder: 'Laisser vide pour effacer la valeur' });
    slot.replaceChildren(field('Nouvelle valeur — ' + l, ctl)); };
  fieldS.onchange = build; build();
  const noms = ids.map((id) => agentById(id)?.nom_complet).filter(Boolean);
  modal({ title: `Modifier ${ids.length} agent(s) en une fois`, body: h('div', { class: 'grid-form' }, field('Champ à modifier', fieldS, 'wide'), slot,
      h('div', { class: 'callout', style: 'grid-column:1/-1;max-height:120px;overflow:auto;font-size:12.5px' }, noms.join(', '))),
    actions: [{ label: 'Annuler' }, { label: `Appliquer à ${ids.length} agent(s)`, cls: 'pri', run: async () => {
      const [k, , t] = defs.find((f) => f[0] === fieldS.value);
      let v = ctl.value.trim?.() ?? ctl.value; if (t === 'jn') v = v === 'true'; else if (v === '') v = null; else if (t === 'hs') v = v === 'true'; else if (t === 'number' || t === 'dep' || t === 'eq') v = isNaN(+v) ? v : Number(v);
      const patch = { [k]: v };
      if (k === 'departement_id') patch.equipe_id = null; // l'ancienne équipe n'appartient plus au nouveau département
      if (k === 'equipe_id' && v != null) { const e = S.equipes.find((x) => x.id === v); if (e) patch.departement_id = e.departement_id; }
      let ok = 0; const errs = [];
      for (let i = 0; i < ids.length; i += 10) await Promise.all(ids.slice(i, i + 10).map((id) => api.update('agents', { id }, patch).then(() => ok++).catch((e) => errs.push(errMsg(e)))));
      await loadAll();
      toast(`${ok} fiche(s) mise(s) à jour${errs.length ? ` · ${errs.length} erreur(s) : ${errs[0]}` : ''}.`, errs.length ? 'bad' : undefined);
      done?.(); } }] });
}

// Paramètres : comptes RH, codes, horaires, règles de calcul, structure, journal, sauvegarde.
import { api } from '../api.js';
import { S, loadAll } from '../store.js';
import { h, icon, table, tag, modal, field, sel, inp, toast, confirmDlg, errMsg } from '../ui.js';
import { exportBackup } from '../xl.js';
import { horaireJourNuit } from '../calc.js';

let sec = 'users';
export async function render(root) {
  const nav = h('div', { class: 'seg', style: 'margin-bottom:16px;flex-wrap:wrap' }), body = h('div');
  root.replaceChildren(nav, body);
  const S_ = [['users', 'Utilisateurs RH'], ['calc', 'Règles de calcul'], ['postes', 'Horaires des postes'], ['codes', 'Codes de pointage'], ['struct', 'Départements & équipes'], ['journal', 'Journal'], ['backup', 'Sauvegarde']];
  const show = (k) => { sec = k; nav.replaceChildren(...S_.map(([x, l]) => h('button', { class: x === k ? 'on' : '', onclick: () => show(x) }, l))); body.replaceChildren(h('div', { class: 'empty' }, 'Chargement…')); ({ users, calc, postes, codes, struct, journal, backup })[k]().catch((e) => body.replaceChildren(h('div', { class: 'empty' }, h('b', {}, 'Erreur'), errMsg(e)))); };

  async function users() {
    const rs = await api.list('rh_users', { order: 'ajoute_le' });
    body.replaceChildren(h('div', { class: 'toolbar' }, h('div', { style: 'color:var(--mute)' }, 'Seules ces adresses peuvent se connecter. Tous les comptes ont les mêmes droits.'), h('span', { class: 'sp' }),
      h('button', { class: 'btn pri', onclick: () => compte() }, icon('plus'), 'Ajouter un utilisateur')),
      table([{ k: 'nom', l: 'Nom' }, { k: 'email', l: 'Adresse e-mail' }, { k: 'actif', l: 'Statut', f: (r) => r.actif ? tag('Actif', 'ok') : tag('Désactivé', 'mut') }, { k: 'ajoute_le', l: 'Ajouté le', cls: 'd', f: (r) => new Date(r.ajoute_le).toLocaleDateString('fr-FR') },
        { k: 'x', l: '', ns: 1, f: (r) => h('span', { style: 'display:flex;gap:6px;justify-content:flex-end' }, h('button', { class: 'btn sm', onclick: () => compte(r) }, 'Nouveau mot de passe'),
          h('button', { class: 'btn sm ' + (r.actif ? 'red' : ''), onclick: async () => { try { await api.rpc('desactiver_compte_rh', { p_email: r.email, p_actif: !r.actif }); toast(r.actif ? 'Compte désactivé.' : 'Compte réactivé.'); users(); } catch (e) { toast(errMsg(e), 'bad'); } } }, r.actif ? 'Désactiver' : 'Réactiver')) }], rs, { empty: 'Aucun utilisateur.' }));
  }
  function compte(r) {
    const nom = inp({ value: r?.nom || '' }), em = inp({ type: 'email', value: r?.email || '', disabled: !!r }), pw = inp({ type: 'text', value: genPw() });
    modal({ title: r ? `Nouveau mot de passe — ${r.email}` : 'Ajouter un utilisateur RH', body: h('div', { class: 'grid-form' }, r ? null : field('Nom et prénoms', nom, 'wide'), r ? null : field('Adresse e-mail', em, 'wide'),
      field('Mot de passe provisoire', pw, 'wide'), h('div', { class: 'callout info wide' }, 'Transmettez ce mot de passe à la personne ; elle le change ensuite depuis l\'icône cadenas en bas du menu.')),
      actions: [{ label: 'Annuler' }, { label: r ? 'Enregistrer' : 'Créer le compte', cls: 'pri', run: async () => {
        if (!r && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em.value.trim())) { toast('Adresse e-mail invalide.', 'bad'); return false; }
        await api.rpc('creer_compte_rh', { p_email: (r?.email || em.value).trim().toLowerCase(), p_nom: r?.nom || nom.value.trim() || null, p_mdp: pw.value });
        try { await navigator.clipboard.writeText(pw.value); } catch (e) {}
        toast(r ? 'Mot de passe réinitialisé (copié).' : 'Compte créé, mot de passe copié.'); users(); } }] });
  }
  const genPw = () => { const c = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'; let s = ''; const r = crypto.getRandomValues(new Uint32Array(10)); for (const x of r) s += c[x % c.length]; return s; };

  async function calc() {
    const P = S.params; const taux = P.taux || {}; const nuit = P.nuit || {};
    const c = { seuil: inp({ type: 'number', value: P.seuil_hebdo ?? 40 }), plaf: inp({ type: 'number', value: P.plafond_15 ?? 6 }), t15: inp({ type: 'number', value: taux.t15 ?? 15 }), t50: inp({ type: 'number', value: taux.t50 ?? 50 }),
      t75: inp({ type: 'number', value: taux.t75 ?? 75 }), t100: inp({ type: 'number', value: taux.t100 ?? 100 }), nd: inp({ type: 'time', value: nuit.debut ?? '21:00' }), nf: inp({ type: 'time', value: nuit.fin ?? '05:00' }),
      pause: inp({ type: 'number', step: '0.25', value: P.pause_defaut ?? 1 }), cj: inp({ type: 'number', step: '0.1', value: P.conges_jours_mois ?? 2.2 }), pj: inp({ type: 'number', min: 1, max: 28, value: P.periode_jour_debut ?? 16 }) };
    body.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, 'Heures supplémentaires — décret n° 96-203, art. 24')), h('div', { class: 'card-b' },
      h('div', { class: 'grid-form' }, field('Seuil hebdomadaire (h)', c.seuil), field('Heures à 15 % max. par semaine', c.plaf), field('Début des heures de nuit', c.nd), field('Fin des heures de nuit', c.nf), field('Pause déduite par poste (h)', c.pause),
        h('div', { class: 'fs' }, 'TAUX (affichage et exports)'), field('Taux 1 (%)', c.t15), field('Taux 2 (%)', c.t50), field('Taux 3 (%)', c.t75), field('Taux 4 (%)', c.t100),
        h('div', { class: 'fs' }, 'CONGÉS ET PÉRIODE'), field('Jours de congé acquis par mois', c.cj), field('Jour de début de la période de paie', c.pj)),
      h('div', { class: 'callout info', style: 'margin-top:14px' }, 'Règle des heures « effectuées » (décret, art. 24), depuis la semaine du 16/11/2026 : les heures sont comptées dans l\'ordre où elles sont travaillées, du lundi au dimanche. Les 40 premières sont normales ; au-delà, chaque heure prend le taux du moment où elle est faite : jour en semaine 15 % (41e à 46e heure) puis 50 %, nuit (21 h – 5 h) 75 %, dimanche de jour 75 %, dimanche de nuit (21 h → 5 h) 100 % si l\'agent a travaillé les 7 jours de la semaine, sinon 75 %. Jour férié : toutes les heures sont des heures sup. (75 % jour, 100 % nuit), hors compteur. Avant le 16/11/2026 : ancienne répartition (du taux le plus bas au plus élevé).'),
      h('button', { class: 'btn pri', onclick: async () => {
        const rows = [['seuil_hebdo', +c.seuil.value], ['plafond_15', +c.plaf.value], ['taux', { t15: +c.t15.value, t50: +c.t50.value, t75: +c.t75.value, t100: +c.t100.value }], ['nuit', { debut: c.nd.value, fin: c.nf.value }],
          ['pause_defaut', +c.pause.value], ['conges_jours_mois', +c.cj.value], ['periode_jour_debut', +c.pj.value]].map(([cle, valeur]) => ({ cle, valeur }));
        await api.upsert('parametres', rows); await loadAll(); toast('Paramètres enregistrés : les calculs sont à jour.'); } }, 'Enregistrer'))));
  }

  async function postes() {
    const rs = S.modeles.map((m) => ({ ...m, dep: S.departements.find((d) => d.id === m.departement_id)?.nom || '', eq: S.equipes.find((e) => e.id === m.equipe_id)?.nom || '' }));
    body.replaceChildren(h('div', { class: 'toolbar' }, h('div', { style: 'color:var(--mute)' }, 'Horaire appliqué aux codes D et N. Priorité : équipe, puis département, puis horaire par défaut. Un horaire différent peut toujours être saisi pour un jour précis dans la grille.'),
      h('span', { class: 'sp' }), h('button', { class: 'btn pri', onclick: () => poste() }, icon('plus'), 'Ajouter un horaire')),
      (() => { const J = horaireJourNuit(), n = S.agents.filter((a) => a.jour_nuit && a.statut !== 'Sorti').length, t5 = (x) => String(x).slice(0, 5);
        return h('div', { class: 'callout', style: 'margin:0 0 14px;display:flex;align-items:center;gap:12px;flex-wrap:wrap' },
          h('div', {}, h('b', {}, 'Groupe jour-nuit (4 D / 4 N) — '), `D ${t5(J.D.debut)} → ${t5(J.D.fin)}, N ${t5(J.N.debut)} → ${t5(J.N.fin)}, pause ${J.D.pause} h · ${n} agent(s). Ces horaires passent avant ceux de l'équipe. Un agent se rattache au groupe dans sa fiche (« Groupe horaire »).`),
          h('span', { class: 'sp' }), h('button', { class: 'btn sm', onclick: () => editJN() }, 'Modifier')); })(),
      table([{ k: 'portee', l: 'S\'applique à', v: (m) => (m.eq ? 2 : m.dep ? 1 : 0) + m.dep + m.eq, f: (m) => m.eq ? `${m.dep} › ${m.eq}` : m.dep || h('b', {}, 'Par défaut (tout le site)') }, { k: 'poste', l: 'Poste', f: (m) => m.poste === 'D' ? 'Jour (D)' : 'Nuit (N)' },
        { k: 'debut', l: 'Début', f: (m) => String(m.debut).slice(0, 5) }, { k: 'fin', l: 'Fin', f: (m) => String(m.fin).slice(0, 5) }, { k: 'pause', l: 'Pause (h)', cls: 'n' },
        { k: 'x', l: '', ns: 1, f: (m) => h('span', { style: 'display:flex;gap:6px;justify-content:flex-end' }, h('button', { class: 'btn sm', onclick: () => poste(m) }, 'Modifier'), (m.departement_id || m.equipe_id) ? h('button', { class: 'btn sm red', onclick: async () => { if (await confirmDlg('Supprimer cet horaire ?', 'Les agents concernés reprendront l\'horaire du niveau supérieur.', 'Supprimer')) { await api.del('modeles_poste', { id: m.id }); await loadAll(); postes(); } } }, 'Supprimer') : '') }], rs, { sort: { k: 'portee', d: 1 } }));
  }
  function editJN() {
    const J = horaireJourNuit(), t5 = (x) => String(x).slice(0, 5);
    const dd = inp({ type: 'time', value: t5(J.D.debut) }), df = inp({ type: 'time', value: t5(J.D.fin) }), nd = inp({ type: 'time', value: t5(J.N.debut) }), nf = inp({ type: 'time', value: t5(J.N.fin) }), pa = inp({ type: 'number', step: '0.25', value: J.D.pause });
    modal({ title: 'Horaires du groupe jour-nuit', body: h('div', { class: 'grid-form' }, field('Jour (D) — début', dd), field('Jour (D) — fin', df), field('Nuit (N) — début', nd), field('Nuit (N) — fin', nf), field('Pause (h)', pa)),
      actions: [{ label: 'Annuler' }, { label: 'Enregistrer', cls: 'pri', run: async () => {
        const v = { D: { debut: dd.value, fin: df.value, pause: +pa.value }, N: { debut: nd.value, fin: nf.value, pause: +pa.value } };
        await api.upsert('parametres', [{ cle: 'horaire_jour_nuit', valeur: v, libelle: 'Horaires du groupe jour-nuit (4 D / 4 N)' }], 'cle'); await loadAll(); postes(); } }] });
  }
  function poste(m) {
    const dep = sel([['', 'Tout le site (défaut)'], ...S.departements.map((d) => [String(d.id), d.nom])], m?.departement_id != null ? String(m.departement_id) : '');
    const eq = sel([['', 'Tout le département']], ''); const fillEq = () => { eq.replaceChildren(...[['', 'Tout le département'], ...S.equipes.filter((e) => String(e.departement_id) === dep.value).map((e) => [String(e.id), e.nom])].map(([v, l]) => h('option', { value: v }, l))); if (m?.equipe_id) eq.value = String(m.equipe_id); };
    dep.onchange = fillEq; fillEq();
    const p = sel([['D', 'Jour (D)'], ['N', 'Nuit (N)']], m?.poste || 'D'); const d = inp({ type: 'time', value: String(m?.debut || '06:00').slice(0, 5) }), f = inp({ type: 'time', value: String(m?.fin || '18:00').slice(0, 5) }), pa = inp({ type: 'number', step: '0.25', value: m?.pause ?? 1 });
    modal({ title: m ? 'Modifier l\'horaire' : 'Ajouter un horaire', body: h('div', { class: 'grid-form' }, field('Département', dep), field('Équipe', eq), field('Poste', p), field('Début', d), field('Fin', f), field('Pause (h)', pa)),
      actions: [{ label: 'Annuler' }, { label: 'Enregistrer', cls: 'pri', run: async () => {
        const row = { departement_id: dep.value ? (isNaN(+dep.value) ? dep.value : +dep.value) : null, equipe_id: eq.value ? (isNaN(+eq.value) ? eq.value : +eq.value) : null, poste: p.value, debut: d.value, fin: f.value, pause: +pa.value };
        if (m) await api.update('modeles_poste', { id: m.id }, row); else await api.insert('modeles_poste', [row]); await loadAll(); postes(); } }] });
  }

  async function codes() {
    body.replaceChildren(h('div', { class: 'callout info' }, 'Le code détermine si la journée compte comme travaillée. D et N suivent l\'horaire du poste ; MI (mission) compte un forfait d\'heures.'),
      table([{ k: 'code', l: 'Code', f: (c) => h('span', { class: 'code', style: `background:${c.couleur}` }, c.code) }, { k: 'libelle', l: 'Libellé' }, { k: 'travail', l: 'Travaillé', f: (c) => c.travail ? tag('Oui', 'ok') : tag('Non', 'mut') },
        { k: 'heures_defaut', l: 'Forfait (h)', cls: 'n' }, { k: 'poste', l: 'Horaire', f: (c) => c.poste ? `poste ${c.poste}` : '' }, { k: 'x', l: '', ns: 1, f: (c) => h('button', { class: 'btn sm', onclick: () => code(c) }, 'Modifier') }], S.codeList, {}),
      h('div', { style: 'margin-top:12px' }, h('button', { class: 'btn', onclick: () => code() }, icon('plus'), 'Nouveau code')));
  }
  function code(c) {
    const k = inp({ value: c?.code || '', disabled: !!c, maxlength: 8 }), l = inp({ value: c?.libelle || '' }), col = inp({ type: 'color', value: c?.couleur || '#64748b' }), tr = sel([['false', 'Non'], ['true', 'Oui']], String(!!c?.travail)), hd = inp({ type: 'number', step: '0.5', value: c?.heures_defaut ?? '' });
    modal({ title: c ? `Code ${c.code}` : 'Nouveau code', body: h('div', { class: 'grid-form' }, field('Code', k), field('Libellé', l), field('Couleur', col), field('Compte comme travaillé', tr), field('Forfait d\'heures (si travaillé hors D/N)', hd)),
      actions: [{ label: 'Annuler' }, { label: 'Enregistrer', cls: 'pri', run: async () => { const code = k.value.trim().toUpperCase(); if (!code || !l.value.trim()) { toast('Code et libellé requis.', 'bad'); return false; }
        await api.upsert('codes_pointage', [{ code, libelle: l.value.trim(), couleur: col.value, travail: tr.value === 'true', heures_defaut: hd.value === '' ? null : +hd.value, poste: c?.poste ?? null, ordre: c?.ordre ?? 50 }]); await loadAll(); codes(); } }] });
  }

  async function struct() {
    const rows = S.equipes.map((e) => ({ ...e, dep: S.departements.find((d) => d.id === e.departement_id)?.nom || '', n: S.agents.filter((a) => a.equipe_id === e.id && a.statut !== 'Sorti').length }));
    body.replaceChildren(h('div', { class: 'cols' },
      h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, 'Départements'), h('span', { class: 'sp' }), h('button', { class: 'btn sm', onclick: () => renommer('departements') }, icon('plus'), 'Ajouter')),
        h('div', { class: 'card-b' }, table([{ k: 'ordre', l: 'Ordre', cls: 'n' }, { k: 'nom', l: 'Nom' }, { k: 'n', l: 'Actifs', cls: 'n', f: (d) => S.agents.filter((a) => a.departement_id === d.id && a.statut !== 'Sorti').length }, { k: 'x', l: '', ns: 1, f: (d) => h('button', { class: 'btn sm', onclick: () => renommer('departements', d) }, 'Modifier') }], S.departements, { sort: { k: 'ordre', d: 1 } }))),
      h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, 'Équipes'), h('span', { class: 'sp' }), h('button', { class: 'btn sm', onclick: () => renommer('equipes') }, icon('plus'), 'Ajouter')),
        h('div', { class: 'card-b' }, table([{ k: 'dep', l: 'Département' }, { k: 'nom', l: 'Équipe' }, { k: 'n', l: 'Actifs', cls: 'n' }, { k: 'x', l: '', ns: 1, f: (e) => h('button', { class: 'btn sm', onclick: () => renommer('equipes', e) }, 'Modifier') }], rows, { group: (e) => e.dep, sort: { k: 'dep', d: 1 } })))),
      h('p', { style: 'color:var(--mute);font-size:12.5px' }, 'Les équipes sont créées automatiquement à l\'import des fichiers de pointage (en-têtes « TEAM A PRODUCTION », « MECANICIENS »…). L\'affectation d\'un agent se modifie dans sa fiche.'));
  }
  function renommer(t, r) {
    const nom = inp({ value: r?.nom || '' }), ordre = inp({ type: 'number', value: r?.ordre ?? 100 });
    const dep = t === 'equipes' ? sel(S.departements.map((d) => [String(d.id), d.nom]), r ? String(r.departement_id) : '') : null;
    modal({ title: (r ? 'Modifier ' : 'Ajouter ') + (t === 'equipes' ? 'une équipe' : 'un département'), body: h('div', { class: 'grid-form' }, dep ? field('Département', dep) : null, field('Nom', nom), field('Ordre d\'affichage', ordre)),
      actions: [{ label: 'Annuler' }, { label: 'Enregistrer', cls: 'pri', run: async () => { const row = { nom: nom.value.trim().toUpperCase(), ordre: +ordre.value }; if (!row.nom) return false; if (dep) row.departement_id = isNaN(+dep.value) ? dep.value : +dep.value;
        if (r) await api.update(t, { id: r.id }, row); else await api.insert(t, [row]); await loadAll(); struct(); } }] });
  }

  async function journal() {
    const rs = await api.list('journal', { order: 'le desc', limit: 300 });
    const ag = new Map(S.agents.map((a) => [a.id, a.nom_complet]));
    const desc = (r) => { const x = r.apres || r.avant || {}; if (r.table_nom === 'pointages') return `${ag.get(x.agent_id) || ''} · ${x.jour} : ${r.avant?.code || '∅'} → ${r.apres?.code || '∅'}`;
      if (r.table_nom === 'agents') return x.nom_complet; if (r.table_nom === 'conges') return `${ag.get(x.agent_id) || ''} · ${x.type} ${x.debut} → ${x.fin}`; if (r.table_nom === 'jours_feries') return `${x.jour} ${x.libelle || ''}`; return x.nom || x.cle || x.email || ''; };
    const L = { pointages: 'Pointage', agents: 'Fiche agent', conges: 'Congé', contrats: 'Contrat', jours_feries: 'Jour férié', parametres: 'Paramètre', periodes: 'Période', rh_users: 'Utilisateur', modeles_poste: 'Horaire', codes_pointage: 'Code' };
    body.replaceChildren(h('p', { style: 'margin:0 0 10px;color:var(--mute)' }, 'Les 300 dernières modifications (qui, quoi, quand).'),
      table([{ k: 'le', l: 'Date', cls: 'd', f: (r) => new Date(r.le).toLocaleString('fr-FR') }, { k: 'auteur', l: 'Par' }, { k: 'table_nom', l: 'Élément', f: (r) => L[r.table_nom] || r.table_nom },
        { k: 'action', l: 'Action', f: (r) => ({ insert: 'Création', update: 'Modification', delete: 'Suppression' })[r.action] }, { k: 'd', l: 'Détail', f: desc }], rs, {}));
  }
  async function backup() {
    body.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, 'Sauvegarde complète')), h('div', { class: 'card-b' },
      h('p', { style: 'margin-top:0;color:var(--ink-2)' }, 'Télécharge toutes les données (personnel, pointages, congés, contrats, jours fériés, paramètres) dans un fichier Excel, un onglet par table. Conservez-en une copie chaque fin de période, en plus de la sauvegarde automatique.'),
      h('button', { class: 'btn pri', onclick: async (e) => { e.target.disabled = true; try { await exportBackup(); toast('Sauvegarde téléchargée.'); } finally { e.target.disabled = false; } } }, icon('download'), 'Télécharger la sauvegarde'))));
  }
  show(sec);
}

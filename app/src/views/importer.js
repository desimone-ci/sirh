// Import de vos fichiers Excel : liste du personnel, fichiers de pointage (avec onglet d'heures).
import { S } from '../store.js';
import { h, icon, modal, toast, errMsg, sel, field, fr } from '../ui.js';
import { readWorkbook, detect, parsePersonnel, diffPersonnel, commitPersonnel, detectPeriod, parsePointage, commitPointage } from '../xl.js';
import { periodOf, periodLabel, iso, addDays, today } from '../calc.js';

export function importDialog() {
  const file = h('input', { type: 'file', accept: '.xlsx,.xlsm,.xls', hidden: true });
  const drop = h('div', { class: 'drop' }, icon('upload'), h('div', { style: 'margin-top:8px;font-weight:550;color:var(--ink)' }, 'Déposez un fichier Excel ici ou cliquez pour le choisir'),
    h('div', { style: 'font-size:12.5px;margin-top:4px' }, 'Liste du personnel (onglet « Fichier Général (1) ») ou fichier de pointage (onglets POINTAGE et HEURE DE TRAVAIL…)'));
  const out = h('div', { style: 'margin-top:14px' });
  const m = modal({ title: 'Importer un fichier', wide: true, body: h('div', {}, file, drop, out) });
  drop.onclick = () => file.click();
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) handle(e.dataTransfer.files[0]); };
  file.onchange = () => file.files[0] && handle(file.files[0]);

  async function handle(f) {
    out.replaceChildren(h('div', { class: 'empty' }, `Lecture de « ${f.name} »…`));
    try {
      const wb = await readWorkbook(f); const det = detect(wb);
      if (det.pers) return personnel(wb, det, f);
      if (det.point.length || det.hs.length) return pointage(wb, det, f);
      out.replaceChildren(h('div', { class: 'callout bad' }, 'Aucun onglet reconnu : il faut un onglet « Fichier Général (1) » (personnel) ou « POINTAGE » (pointage).'));
    } catch (e) { out.replaceChildren(h('div', { class: 'callout bad' }, 'Lecture impossible : ' + errMsg(e))); }
  }
  function personnel(wb, det, f) {
    const rows = parsePersonnel(wb, det.pers); const d = diffPersonnel(rows);
    const go = h('button', { class: 'btn pri' }, `Importer (${d.nouveaux.length} nouveaux, ${d.modifies.length} mis à jour)`);
    out.replaceChildren(h('div', { class: 'callout info' }, `Fichier du personnel — onglet « ${det.pers} » : ${rows.length} agents lus.`),
      h('div', { class: 'kpis' }, ...[['Nouveaux agents', d.nouveaux.length], ['Fiches mises à jour', d.modifies.length], ['Identiques', d.identiques], ['Nouveaux départements', d.depts.size]].map(([l, v]) => h('div', { class: 'kpi' }, h('div', { class: 'l' }, l), h('div', { class: 'v' }, v)))),
      d.modifies.length ? h('details', { style: 'margin-bottom:12px' }, h('summary', { style: 'cursor:pointer' }, 'Voir les modifications'),
        h('ul', { style: 'font-size:12.5px;color:var(--ink-2);max-height:220px;overflow:auto' }, d.modifies.slice(0, 200).map((x) => h('li', {}, h('b', {}, x.nom), ' : ', Object.entries(x.ch).map(([k, v]) => `${k.replace('_dep', 'département')} → ${v}`).join(' · '))))) : null,
      h('p', { style: 'font-size:12.5px;color:var(--mute)' }, 'Les agents sont rapprochés par matricule (à défaut, par nom). Une cellule vide dans le fichier n\'efface pas l\'information déjà saisie dans l\'application.'),
      h('div', { style: 'display:flex;justify-content:flex-end' }, go));
    go.onclick = async () => { go.disabled = true; go.textContent = 'Import en cours…'; try { await commitPersonnel(d); toast(`Personnel importé : ${d.nouveaux.length} créés, ${d.modifies.length} mis à jour.`); m.close(); window.dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(errMsg(e), 'bad'); go.disabled = false; go.textContent = 'Réessayer'; } };
  }
  function pointage(wb, det, f) {
    const sd = Number(S.params.periode_jour_debut || 16);
    const auto = detectPeriod(wb, [...det.point, ...det.hs]); let period = auto || S.period;
    const opts = []; for (let i = -4; i <= 1; i++) { const p = periodOf(addDays(today(), i * 30), sd); if (!opts.some((o) => iso(o.debut) === iso(p.debut))) opts.push(p); }
    if (auto && !opts.some((o) => iso(o.debut) === iso(auto.debut))) opts.push(auto);
    const ps = sel(opts.map((p) => [iso(p.debut), periodLabel(p)]), iso(period.debut));
    const eqs = h('input', { type: 'checkbox', checked: true });
    const res = h('div');
    const run = () => {
      period = opts.find((o) => iso(o.debut) === ps.value);
      const r = parsePointage(wb, det, period); const n = r.lignes.reduce((s, l) => s + l.codes.length, 0);
      const go = h('button', { class: 'btn pri' }, `Importer ${n.toLocaleString('fr-FR')} pointages`);
      res.replaceChildren(
        h('div', { class: 'kpis' }, ...[['Agents reconnus', r.lignes.length], ['Jours pointés', n], ['Horaires lus', r.horaires.size], ['Équipes', new Set(r.groupes.values()).size]].map(([l, v]) => h('div', { class: 'kpi' }, h('div', { class: 'l' }, l), h('div', { class: 'v' }, v.toLocaleString('fr-FR'))))),
        r.inconnus.length ? h('div', { class: 'callout warn' }, h('div', {}, h('b', {}, `${r.inconnus.length} agent(s) introuvable(s) dans le personnel — ignorés : `), r.inconnus.slice(0, 15).join(' ; '), r.inconnus.length > 15 ? '…' : '', h('div', { style: 'font-size:12px;margin-top:4px' }, 'Importez d\'abord la liste du personnel à jour, ou corrigez le matricule dans le fichier.'))) : null,
        r.doublons.length ? h('div', { class: 'callout warn' }, h('div', {}, h('b', {}, `${r.doublons.length} agent(s) présent(s) plusieurs fois dans le fichier : `), r.doublons.slice(0, 10).join(' ; '), r.doublons.length > 10 ? '…' : '', h('div', { style: 'font-size:12px;margin-top:4px' }, 'Pour chaque jour, c\'est la dernière ligne lue qui est retenue. Vérifiez ces agents dans la grille après l\'import.'))) : null,
        r.aOngletHS ? h('div', { class: 'callout info' }, `Droit aux heures sup. : ${r.lignes.filter((l) => r.dansHS.has(l.agent.id)).length} agent(s) figurent dans l'onglet d'heures ; les ${r.lignes.filter((l) => !r.dansHS.has(l.agent.id)).length} autres (cadres, encadrement…) seront marqués « sans heures sup. ».`) : null,
        r.codesInconnus.size ? h('div', { class: 'callout warn' }, `Codes non reconnus ignorés : ${[...r.codesInconnus].map(([c, k]) => `${c} (${k})`).join(', ')}. Ajoutez-les dans Paramètres → Codes si besoin.`) : null,
        h('p', { style: 'font-size:12.5px;color:var(--mute)' }, 'Les pointages existants des mêmes jours sont remplacés. Les horaires particuliers de l\'onglet d\'heures (START / END HOUR) sont repris jour par jour. Les jours d\'une période validée ne sont pas modifiés.'),
        h('div', { style: 'display:flex;justify-content:flex-end' }, go));
      go.onclick = async () => { go.disabled = true; go.textContent = 'Import en cours…';
        try { const x = await commitPointage(r, { equipes: eqs.checked }); toast(`${x.lignes} pointages importés${x.creesEq ? ` · ${x.creesEq} équipe(s) créée(s)` : ''}${x.modeles ? ` · ${x.modeles} horaire(s) d'équipe détecté(s)` : ''}${x.verrou ? ` · ${x.verrou} jour(s) verrouillé(s) ignoré(s)` : ''}${x.droits ? ` · droit aux heures sup. mis à jour pour ${x.droits} agent(s)` : ''}.`); S.period = period; m.close(); location.hash = 'pointage'; window.dispatchEvent(new HashChangeEvent('hashchange')); }
        catch (e) { toast(errMsg(e), 'bad'); go.disabled = false; go.textContent = 'Réessayer'; } };
    };
    ps.onchange = run;
    out.replaceChildren(h('div', { class: 'callout info' }, `Fichier de pointage « ${f.name} » — onglets : ${[...det.point, ...det.hs].join(', ')}.${auto ? ' Période détectée automatiquement.' : ''}`),
      h('div', { class: 'grid-form', style: 'margin-bottom:12px' }, field('Période', ps), h('label', { style: 'display:flex;gap:8px;align-items:center;font-size:13px;align-self:end' }, eqs, 'Mettre à jour les équipes d\'après les en-têtes du fichier')), res);
    run();
  }
}

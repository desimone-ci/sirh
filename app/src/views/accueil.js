// Accueil : ce qui demande une action aujourd'hui.
import { S, actifs, loadPointages } from '../store.js';
import { h, icon, table, tag, fr, frLong, nf } from '../ui.js';
import { today, iso, addDays, pd, periodLabel } from '../calc.js';

export async function render(root) {
  const T = today(), t = iso(T), p = S.period;
  const A = actifs();
  const finMois = new Date(Date.UTC(T.getUTCFullYear(), T.getUTCMonth() + 1, 0));
  const ctrMois = A.filter((a) => a.type_contrat === 'CDD' && a.fin_contrat && pd(a.fin_contrat) <= finMois).sort((a, b) => String(a.fin_contrat).localeCompare(b.fin_contrat));
  const dus = A.filter((a) => a._cg.statut === 'Congé dû');
  const hr = new Date().getHours(); const prenom = (S.user?.email || '').split('@')[0].split(/[._-]/)[0];
  const hello = h('div', { style: 'margin-bottom:18px' }, h('h2', { style: 'margin:0;font-size:22px;letter-spacing:-.02em' }, `${hr < 12 ? 'Bonjour' : hr < 18 ? 'Bon après-midi' : 'Bonsoir'}${prenom ? ', ' + prenom.charAt(0).toUpperCase() + prenom.slice(1) : ''}`),
    h('div', { style: 'color:var(--mute);margin-top:2px' }, `${frLong(t)} · période de paie du ${periodLabel(p)}`));
  const kp = h('div', { class: 'kpis' }); const prog = h('div'), abs = h('div');
  root.replaceChildren(hello, kp, h('div', { class: 'cols' },
    h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, 'Pointage de la période'), h('span', { class: 'sp' }), h('a', { class: 'btn sm', href: '#pointage' }, 'Ouvrir la grille')), h('div', { class: 'card-b' }, prog)),
    h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, 'Contrats à renouveler ce mois-ci'), h('span', { class: 'sp' }), h('a', { class: 'btn sm', href: '#contrats' }, 'Tout voir')),
      h('div', { class: 'card-b', style: 'padding:0' }, table([{ k: 'nom_complet', l: 'Agent' }, { k: '_dep', l: 'Département' }, { k: 'fin_contrat', l: 'Fin', cls: 'd', f: (a) => fr(a.fin_contrat) }, { k: 'e', l: '', f: (a) => tag(a._ct.echeance) }], ctrMois,
        { limit: 8, onRow: (a) => import('./personnel.js').then((m) => m.openAgent(a.id, 'contrats')), empty: 'Aucun contrat à renouveler ce mois-ci.' }))),
    h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, 'Absents aujourd\'hui')), h('div', { class: 'card-b', style: 'padding:0' }, abs)),
    h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, 'Prochains jours fériés'), h('span', { class: 'sp' }), h('a', { class: 'btn sm', href: '#calendrier' }, 'Calendrier')),
      h('div', { class: 'card-b' }, ...([...S.feries.entries()].filter(([k]) => k >= t).slice(0, 5).map(([k, l]) => h('div', { style: 'display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line)' }, h('span', {}, l), h('span', { style: 'color:var(--mute)' }, frLong(k))))),
        S.feries.size ? null : h('div', { class: 'empty' }, 'Aucun jour férié saisi.')))));

  const pm = await loadPointages(p.debut, p.fin);
  let pres = 0; const absList = [];
  for (const a of A) { const x = pm.get(a.id)?.get(t); if (!x) continue; if (x.code === 'D' || x.code === 'N') pres++; else if (x.code !== 'OFF') absList.push({ ...a, code: x.code }); }
  const kpi = (l, v, s, cls, href) => h(href ? 'a' : 'div', { class: 'kpi ' + (cls || '') + (href ? ' link' : ''), href, style: 'text-decoration:none;color:inherit' }, h('div', { class: 'l' }, l), h('div', { class: 'v' }, v), s ? h('div', { class: 's' }, s) : null);
  kp.replaceChildren(kpi('Effectif actif', nf(A.length), `${A.filter((a) => a.type_contrat === 'CDI').length} CDI · ${A.filter((a) => a.type_contrat === 'CDD').length} CDD`, '', '#personnel'),
    kpi('Présents aujourd\'hui', nf(pres), 'postes de jour et de nuit pointés', 'ok', '#pointage'),
    kpi('Absents aujourd\'hui', nf(absList.length), 'congé, maladie, absence…', absList.length ? 'warn' : '', null),
    kpi('Contrats ce mois-ci', nf(ctrMois.length), 'CDD qui finissent d\'ici le ' + fr(finMois), ctrMois.length ? 'bad' : '', '#contrats'),
    kpi('Congés dus', nf(dus.length), 'plus de 12 mois sans congé saisi', dus.length ? 'warn' : '', '#conges'));
  abs.replaceChildren(table([{ k: 'nom_complet', l: 'Agent' }, { k: '_dep', l: 'Département' }, { k: 'code', l: 'Motif', f: (a) => h('span', { class: 'code', style: `background:${S.codes[a.code]?.couleur}` }, a.code), v: (a) => a.code }], absList,
    { onRow: (a) => import('./personnel.js').then((m) => m.openAgent(a.id)), empty: 'Personne n\'est noté absent aujourd\'hui.' }));
  const until = T < p.fin ? T : p.fin; const nd = Math.max(1, Math.round((until - p.debut) / 864e5) + 1);
  const rows = S.departements.map((d) => { const ag = A.filter((a) => a.departement_id === d.id); if (!ag.length) return null; let f = 0;
    for (const a of ag) { const m = pm.get(a.id); if (!m) continue; for (let i = 0; i < nd; i++) if (m.has(iso(addDays(p.debut, i)))) f++; }
    return { d: d.nom, pct: f / (ag.length * nd), n: ag.length }; }).filter(Boolean);
  prog.replaceChildren(h('div', { style: 'color:var(--mute);font-size:12.5px;margin-bottom:10px' }, `Cases remplies du ${fr(p.debut)} au ${fr(until)}, par département`),
    ...rows.map((r) => h('div', { style: 'display:grid;grid-template-columns:130px 1fr 44px;gap:10px;align-items:center;padding:5px 0' }, h('span', { style: 'font-size:12.5px' }, r.d),
      h('div', { class: 'bar' }, h('i', { style: `width:${Math.round(r.pct * 100)}%;background:${r.pct > .98 ? 'var(--ok)' : r.pct > .6 ? 'var(--ink)' : 'var(--warn)'}` })), h('span', { class: 'num', style: 'text-align:right;font-size:12.5px' }, Math.round(r.pct * 100) + ' %'))));
}

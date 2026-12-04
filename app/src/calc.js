// Moteur de calcul — heures travaillées, heures supplémentaires, congés, périodes.
// Règles validées le 03/12/2026 (décret n° 96-203, art. 24) :
//  - jour férié : toutes les heures travaillées sont des heures sup. (75 % jour, 100 % nuit), hors seuil de 40 h ;
//  - autres jours : volume = total semaine − seuil, réparti du taux le plus bas au plus élevé :
//    15 % (plafond 6 h, heures de jour) → 50 % (heures de jour) → 75 % (nuit, ou jour le dimanche) → 100 % (nuit du dimanche) ;
//  - semaine lundi → dimanche, rattachée à la période qui contient son dimanche ;
//  - un poste de nuit appartient à son jour de début ; la pause est retirée des heures de nuit.

export const DAY = 864e5;
export const pd = (s) => (s ? new Date(String(s).slice(0, 10) + 'T00:00:00Z') : null);
export const iso = (d) => d.toISOString().slice(0, 10);
export const addDays = (d, n) => new Date(d.getTime() + n * DAY);
export const addMonths = (d, m) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m, d.getUTCDate()));
export const monthsBetween = (a, b) => (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth()) - (b.getUTCDate() < a.getUTCDate() ? 1 : 0);
export const today = () => { const n = new Date(); return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())); };
export const mondayOf = (d) => addDays(d, -((d.getUTCDay() + 6) % 7));
const toMin = (t) => { if (!t) return null; const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };

/** Période de paie (du jour J au jour J-1 du mois suivant) contenant la date d. */
export function periodOf(d, startDay = 16) {
  const y = d.getUTCFullYear(), m = d.getUTCMonth();
  const s = d.getUTCDate() >= startDay ? new Date(Date.UTC(y, m, startDay)) : new Date(Date.UTC(y, m - 1, startDay));
  const e = addDays(new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, startDay)), -1);
  return { debut: s, fin: e };
}
export function periodLabel(p) {
  const f = (d) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return `${f(p.debut)} – ${f(p.fin)} ${p.fin.getUTCFullYear()}`;
}
/** Semaines (lundi→dimanche) dont le dimanche tombe dans la période. */
export function weeksOfPeriod(p) {
  const out = [];
  let sun = addDays(p.debut, (7 - p.debut.getUTCDay()) % 7);
  while (sun <= p.fin) { out.push({ lundi: addDays(sun, -6), dimanche: sun }); sun = addDays(sun, 7); }
  return out;
}

/** Heures d'une journée : { total, jour, nuit } (en heures). */
export function dayHours(p, codeDef, modele, params) {
  if (!p || !codeDef || !codeDef.travail) return { total: 0, jour: 0, nuit: 0 };
  if (p.heures != null && p.heures !== '') {
    const h = Number(p.heures);
    if (!p.debut || !p.fin) return { total: h, jour: h, nuit: 0 };
  }
  if (!codeDef.poste) { const h = Number(p.heures ?? codeDef.heures_defaut ?? 8); return { total: h, jour: h, nuit: 0 }; }
  const deb = toMin(p.debut || modele?.debut), fin = toMin(p.fin || modele?.fin);
  if (deb == null || fin == null) return { total: 0, jour: 0, nuit: 0 };
  let end = fin <= deb ? fin + 1440 : fin;
  const ns = toMin(params.nuit?.debut ?? '21:00'), ne = toMin(params.nuit?.fin ?? '05:00');
  let night = 0;
  for (let t = deb; t < end; t++) {
    const m = t % 1440;
    if (ns > ne ? (m >= ns || m < ne) : (m >= ns && m < ne)) night++;
  }
  const amp = end - deb;
  const pause = Math.round(60 * Number(p.pause ?? modele?.pause ?? params.pause_defaut ?? 1));
  let n = night, d = amp - night, rest = pause;
  const fromN = Math.min(rest, n); n -= fromN; rest -= fromN; d = Math.max(0, d - rest);
  let total = (n + d) / 60;
  if (p.heures != null && p.heures !== '') { const k = Number(p.heures) / (total || 1); return { total: Number(p.heures), jour: d / 60 * k, nuit: n / 60 * k }; }
  return { total, jour: d / 60, nuit: n / 60 };
}

const r2 = (x) => Math.round(x * 100) / 100;

/** Calcul d'une semaine pour un agent. days = [{date, p}] lundi→dimanche. */
export function weekOvertime(days, ctx) {
  const { codes, modeleFor, feries, params } = ctx;
  const seuil = Number(params.seuil_hebdo ?? 40), plaf = Number(params.plafond_15 ?? 6);
  let total = 0, wkDay = 0, pool75 = 0, sunNight = 0, f75 = 0, f100 = 0, travailles = 0;
  const detail = [];
  for (const { date, p } of days) {
    const cd = p ? codes[p.code] : null;
    const h = dayHours(p, cd, cd?.poste ? modeleFor(cd.poste) : null, params);
    const ferie = feries.has(iso(date)), dim = date.getUTCDay() === 0;
    detail.push({ date, code: p?.code || '', ...h, ferie, dim });
    if (h.total > 0) travailles++;
    if (ferie) { f75 += h.jour; f100 += h.nuit; continue; }
    total += h.total;
    if (dim) { pool75 += h.jour; sunNight += h.nuit; } else { wkDay += h.jour; pool75 += h.nuit; }
  }
  let v = Math.max(0, total - seuil);
  const a15 = Math.min(v, plaf, wkDay); v -= a15;
  const a50 = Math.min(v, wkDay - a15); v -= a50;
  const a75 = Math.min(v, pool75); v -= a75;
  const a100 = Math.min(v, sunNight); v -= a100;
  const res = { heures: r2(total + f75 + f100), normales: r2(Math.min(total, seuil)), h15: r2(a15), h50: r2(a50 + v), h75: r2(a75 + f75), h100: r2(a100 + f100), jours: travailles, detail };
  res.hsup = r2(res.h15 + res.h50 + res.h75 + res.h100);
  return res;
}

/** Droit aux heures sup. : choix explicite de la fiche, sinon non pour la catégorie CADRE (non majorés, comme dans vos feuilles d'heures). */
export function droitHS(agent) {
  if (agent?.droit_hs === true || agent?.droit_hs === false) return agent.droit_hs;
  return String(agent?.categorie || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase() !== 'CADRE';
}

/** Calcul de la période pour un agent. pmap: Map iso→pointage. */
export function periodOvertime(agent, pmap, period, ctx) {
  const weeks = weeksOfPeriod(period).map((w) => {
    const days = [];
    for (let i = 0; i < 7; i++) { const date = addDays(w.lundi, i); days.push({ date, p: pmap.get(iso(date)) }); }
    return { ...w, ...weekOvertime(days, ctx) };
  });
  const eligible = droitHS(agent);
  if (!eligible) for (const w of weeks) { w.h15 = w.h50 = w.h75 = w.h100 = w.hsup = 0; }
  const sum = (k) => r2(weeks.reduce((s, w) => s + w[k], 0));
  return { weeks, eligible, h15: sum('h15'), h50: sum('h50'), h75: sum('h75'), h100: sum('h100'), hsup: sum('hsup'), heures: sum('heures') };
}

/** Résolution du modèle de poste : équipe > département > défaut. */
export function modeleResolver(modeles) {
  return (agent) => (poste) =>
    modeles.find((m) => m.poste === poste && m.equipe_id && m.equipe_id === agent.equipe_id) ||
    modeles.find((m) => m.poste === poste && !m.equipe_id && m.departement_id && m.departement_id === agent.departement_id) ||
    modeles.find((m) => m.poste === poste && !m.equipe_id && !m.departement_id);
}

/** Congés : droits et statut. conges = congés de l'agent. */
export function congeStatus(agent, conges, jm = 2.2, T = today()) {
  if (agent.statut === 'Sorti') return { statut: null };
  const deb = pd(agent.debut_contrat);
  const ann = conges.filter((c) => c.type === 'Congé annuel').map((c) => ({ d: pd(c.debut), f: pd(c.fin), j: Number(c.jours || 0) }));
  const enCours = conges.find((c) => pd(c.debut) <= T && pd(c.fin) >= T);
  const plan = ann.filter((c) => c.d > T).sort((a, b) => a.d - b.d)[0];
  const past = ann.filter((c) => c.f < T).sort((a, b) => b.f - a.f)[0];
  const ref = past ? past.f : deb;
  if (!ref) return { statut: null };
  const m = Math.max(0, monthsBetween(ref, T));
  const pris12 = ann.filter((c) => c.d <= T && c.d >= addMonths(T, -12)).reduce((s, c) => s + c.j, 0);
  const statut = enCours ? 'En congé' : plan ? 'Planifié' : m >= 12 ? 'Congé dû' : m >= 10 ? 'Dû sous 2 mois' : past ? 'Congé pris' : 'En acquisition';
  return { statut, mois: m, acquis: Math.round(m * jm * 10) / 10, dernier: past ? iso(past.f) : null, duLe: iso(addMonths(ref, 12)), prochain: plan ? iso(plan.d) : null, pris12, enCours: !!enCours };
}

export function contratStatus(agent, T = today()) {
  if (agent.statut === 'Sorti') return { echeance: 'Sorti', jours: null };
  if (agent.type_contrat === 'CDI') return { echeance: 'CDI', jours: null };
  if (agent.type_contrat !== 'CDD') return { echeance: 'Non renseigné', jours: null };
  const f = pd(agent.fin_contrat);
  if (!f) return { echeance: 'Sans date de fin', jours: null };
  const j = Math.round((f - T) / DAY);
  return { echeance: j < 0 ? 'Échu' : j <= 30 ? '≤ 30 jours' : j <= 60 ? '31–60 jours' : j <= 90 ? '61–90 jours' : '> 90 jours', jours: j };
}

/** Jours ouvrables (lundi → samedi). */
export function ouvrables(d, f) { let n = 0; for (let x = d; x <= f; x = addDays(x, 1)) if (x.getUTCDay() !== 0) n++; return n; }

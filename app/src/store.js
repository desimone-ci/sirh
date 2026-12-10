// Cache des données de référence, partagé par tous les écrans.
import { api } from './api.js';
import { congeStatus, contratStatus, modeleResolver, periodOf, today, pd, iso, addDays, setHoraireJourNuit } from './calc.js';

export const S = {
  user: null, agents: [], departements: [], equipes: [], codes: {}, codeList: [], modeles: [], params: {}, feries: new Map(), conges: [], periodes: [],
  period: periodOf(today()), loaded: false, listeners: new Set(),
};
export const onChange = (f) => { S.listeners.add(f); return () => S.listeners.delete(f); };
export const emit = () => S.listeners.forEach((f) => f());

export async function loadAll() {
  const [agents, departements, equipes, codes, modeles, params, feries, conges, periodes] = await Promise.all([
    api.list('agents', { order: ['ordre', 'nom_complet'] }), api.list('departements', { order: 'ordre' }), api.list('equipes', { order: 'ordre' }),
    api.list('codes_pointage', { order: 'ordre' }), api.list('modeles_poste'), api.list('parametres'), api.list('jours_feries', { order: 'jour' }),
    api.list('conges', { order: 'debut desc' }), api.list('periodes'),
  ]);
  Object.assign(S, { agents, departements, equipes, modeles, conges, periodes });
  S.codeList = codes; S.codes = Object.fromEntries(codes.map((c) => [c.code, c]));
  S.params = Object.fromEntries(params.map((p) => [p.cle, typeof p.valeur === 'string' ? safeJSON(p.valeur) : p.valeur]));
  setHoraireJourNuit(S.params.horaire_jour_nuit);
  S.feries = new Map(feries.map((f) => [String(f.jour).slice(0, 10), f.libelle]));
  const sd = Number(S.params.periode_jour_debut || 16); S.period = periodOf(today(), sd);
  derive(); S.loaded = true; emit();
}
const safeJSON = (s) => { try { return JSON.parse(s); } catch (e) { return s; } };

export function derive() {
  const byA = new Map(); for (const c of S.conges) { if (!byA.has(c.agent_id)) byA.set(c.agent_id, []); byA.get(c.agent_id).push(c); }
  const jm = Number(S.params.conges_jours_mois || 2.2);
  const dep = new Map(S.departements.map((d) => [d.id, d])), eq = new Map(S.equipes.map((e) => [e.id, e]));
  for (const a of S.agents) {
    a._dep = dep.get(a.departement_id)?.nom || 'NON RENSEIGNÉ';
    a._eq = eq.get(a.equipe_id)?.nom || '';
    a._cg = congeStatus(a, byA.get(a.id) || [], jm);
    a._ct = contratStatus(a);
    a._search = [a.nom_complet, a.matricule, a.fonction, a._dep, a.cnps, a.contacts].join(' ').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }
}
export const ctxFor = (agent) => ({ codes: S.codes, modeleFor: modeleResolver(S.modeles)(agent), feries: new Set(S.feries.keys()), params: S.params });
export const actifs = () => S.agents.filter((a) => a.statut !== 'Sorti');
export const agentById = (id) => S.agents.find((a) => a.id === id);

export function isLocked(jour, departement_id) {
  return S.periodes.some((p) => p.statut === 'validee' && jour >= String(p.debut).slice(0, 10) && jour <= String(p.fin).slice(0, 10) && (!p.departement_id || p.departement_id === departement_id));
}

/** Pointages d'une plage → Map agent_id → Map iso → pointage */
export async function loadPointages(from, to) {
  // ordre fixe obligatoire : sans lui, la pagination par 1 000 lignes peut sauter des pointages
  const rows = await api.list('pointages', { gte: { jour: iso(from) }, lte: { jour: iso(to) }, order: ['jour', 'agent_id'] });
  const m = new Map();
  for (const r of rows) { const k = String(r.jour).slice(0, 10); if (!m.has(r.agent_id)) m.set(r.agent_id, new Map()); m.get(r.agent_id).set(k, { ...r, jour: k }); }
  return m;
}
export const periodRange = (p) => ({ from: addDays(p.debut, -6), to: p.fin });
export { pd, iso };

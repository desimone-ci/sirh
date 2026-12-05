// Imports (lecture de vos fichiers Excel actuels) et exports (feuilles à imprimer et signer).
import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import { api } from './api.js';
import { S, loadAll, loadPointages, ctxFor, isLocked } from './store.js';
import { pd, iso, addDays, periodOf, periodLabel, weeksOfPeriod, periodOvertime, modeleResolver, droitHS } from './calc.js';
import { norm, fr } from './ui.js';

/* ======================= utilitaires ======================= */
const txt = (v) => { if (v == null) return null; if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v); const s = String(v).replace(/\s+/g, ' ').trim(); return s || null; };
const dIso = (v) => {
  if (v instanceof Date) return iso(new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate())));
  if (typeof v === 'string') { const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10); }
  return null;
};
const hhmm = (v) => {
  if (v instanceof Date) return `${String(v.getHours()).padStart(2, '0')}:${String(v.getMinutes()).padStart(2, '0')}`;
  if (typeof v === 'number' && v >= 0 && v < 1) { const m = Math.round(v * 1440); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
  if (typeof v === 'string' && /^\d{1,2}:\d{2}/.test(v)) return v.padStart(5, '0').slice(0, 5);
  return null;
};
export async function readWorkbook(file) { return XLSX.read(await file.arrayBuffer(), { cellDates: true }); }
const rowsOf = (ws) => XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
function motifDe(o) { o = norm(o); if (!o) return null; if (/cdd|fin contrat|renouvellement/.test(o)) return 'Fin de CDD'; if (o.includes('demission')) return 'Démission'; if (o.includes('licenciement')) return 'Licenciement';
  if (o.includes('essai')) return "Rupture période d'essai"; if (o.includes('transfert')) return 'Transfert inter-sites'; if (o.includes('deces')) return 'Décès'; return 'Autre départ'; }
const nameKey = (s) => norm(s).replace(/[^a-z]/g, '');

/* ======================= détection ======================= */
export function detect(wb) {
  const names = wb.SheetNames;
  const pers = names.find((n) => /fichier g[ée]n[ée]ral \(1\)/i.test(n)) || names.find((n) => { const r = rowsOf(wb.Sheets[n]).slice(0, 5).flat(); return r.some((c) => /noms? (et )?pr[ée]noms/i.test(String(c || ''))) && r.some((c) => /type contrat/i.test(String(c || ''))); });
  const point = names.filter((n) => /pointage/i.test(n) && !/heure/i.test(n));
  const hs = names.filter((n) => rowsOf(wb.Sheets[n]).some((r) => r && r.some((c) => String(c || '').trim().toUpperCase() === 'START HOUR')));
  return { pers, point, hs };
}

/* ======================= Personnel ======================= */
const ALIAS = { 'matricule': 'matricule', 'n cnps': 'cnps', 'n° cnps': 'cnps', 'civilite': 'civilite', 'noms prenoms': 'nom_complet', 'nom et prenoms': 'nom_complet', 'noms': 'nom', 'nom': 'nom', 'prenoms': 'prenoms',
  'situation matrimoniale': 'situation', "nombre d'enfants": 'enfants', 'date de naissance': 'date_naissance', 'sexe': 'sexe', 'contacts': 'contacts', 'badge acces': 'badge', 'fonction': 'fonction',
  'examen medical em': 'visite_embauche', 'examen medical pr': 'visite_periodique', 'bank / cash': 'paiement', 'nationalite': 'nationalite', 'villages': 'provenance', 'log / prime': 'logement_prime',
  'residence': 'residence', 'nourritures': 'restauration', 'site': 'site', 'type contrat': 'type_contrat', 'debut contrat': 'debut_contrat', 'fin contrat': 'fin_contrat', 'cat': 'cat', 'grade': 'grade',
  'categorie': 'categorie', 'salaire net': 'salaire_net', 'departements': '_dep', 'departement': '_dep', 'observations': 'detail_sortie', 'date': 'date_sortie' };
const DATEF = new Set(['date_naissance', 'debut_contrat', 'fin_contrat', 'date_sortie']);

export function parsePersonnel(wb, sheet) {
  const rows = rowsOf(wb.Sheets[sheet]);
  const hi = rows.findIndex((r) => r && r.some((c) => /noms? (et )?pr[ée]noms/i.test(String(c || ''))));
  const head = rows[hi].map((c) => ALIAS[norm(c)]);
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    if (!r) continue; const a = {};
    head.forEach((k, j) => { if (!k || a[k] != null) return; const v = r[j];
      if (DATEF.has(k)) a[k] = dIso(v); else if (k === 'enfants') a[k] = v == null || v === '' ? null : parseInt(v) || 0;
      else if (k === 'salaire_net') { const n = Number(String(v ?? '').replace(/\s/g, '')); a[k] = n >= 30000 ? n : null; } else a[k] = txt(v); });
    if (!a.nom_complet) continue;
    if (a.fonction) a.fonction = a.fonction.toUpperCase(); if (a.nationalite) a.nationalite = a.nationalite.toUpperCase();
    if (a.categorie === 'OUVRIERS') a.categorie = 'OUVRIER';
    if (/^mari/i.test(a.situation || '')) a.situation = 'Marié(e)';
    a._dep = (a._dep || 'NON RENSEIGNÉ').toUpperCase();
    a.statut = a.detail_sortie ? 'Sorti' : 'Actif'; a.motif_sortie = motifDe(a.detail_sortie); if (!a.detail_sortie) a.date_sortie = null;
    if (!a.sexe && a.civilite) a.sexe = a.civilite === 'Monsieur' ? 'M' : 'F';
    out.push(a);
  }
  // doublons de matricule : on garde la première ligne
  const seen = new Set(); for (const a of out) { if (a.matricule) { if (seen.has(a.matricule)) a.matricule = null; else seen.add(a.matricule); } }
  return out;
}

export function diffPersonnel(rows) {
  const byMat = new Map(S.agents.filter((a) => a.matricule).map((a) => [a.matricule, a]));
  const byName = new Map(S.agents.map((a) => [nameKey(a.nom_complet), a]));
  const res = { nouveaux: [], modifies: [], identiques: 0, depts: new Set() };
  rows.forEach((r, i) => {
    r.ordre = i; if (!S.departements.some((d) => d.nom === r._dep)) res.depts.add(r._dep);
    const ex = (r.matricule && byMat.get(r.matricule)) || (!r.matricule && byName.get(nameKey(r.nom_complet)));
    if (!ex) { res.nouveaux.push(r); return; }
    const ch = {};
    for (const [k, v] of Object.entries(r)) { if (k.startsWith('_') || k === 'ordre' || v == null || v === '') continue; if (String(ex[k] ?? '') !== String(v)) ch[k] = v; }
    if (r.statut === 'Actif' && ex.statut === 'Sorti' && !r.detail_sortie) { /* le fichier ne réintègre pas un agent sorti dans l'appli */ delete ch.statut; }
    const depId = S.departements.find((d) => d.nom === r._dep)?.id;
    if (r._dep && depId !== ex.departement_id) ch._dep = r._dep;
    if (Object.keys(ch).length) res.modifies.push({ id: ex.id, nom: ex.nom_complet, ch }); else res.identiques++;
  });
  return res;
}

export async function commitPersonnel(diff) {
  if (diff.depts.size) await api.upsert('departements', [...diff.depts].map((nom, i) => ({ nom, ordre: 50 + i })), 'nom');
  const deps = await api.list('departements');
  const depId = (n) => deps.find((d) => d.nom === n)?.id ?? null;
  const strip = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith('_')));
  if (diff.nouveaux.length) {
    const ins = diff.nouveaux.map((r) => ({ ...strip(r), departement_id: depId(r._dep) }));
    const created = await api.insert('agents', ins);
    const ctr = created.filter((a) => a.type_contrat || a.debut_contrat).map((a) => ({ agent_id: a.id, type_contrat: a.type_contrat || 'NON RENSEIGNÉ', debut: a.debut_contrat, fin: a.fin_contrat, evenement: 'Contrat en cours (import)' }));
    if (ctr.length) await api.insert('contrats', ctr);
  }
  for (const m of diff.modifies) {
    const patch = strip(m.ch); if (m.ch._dep) patch.departement_id = depId(m.ch._dep);
    await api.update('agents', { id: m.id }, patch);
  }
  await loadAll();
}

/* ======================= Pointage ======================= */
const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
export function detectPeriod(wb, sheets) {
  for (const n of sheets) for (const r of rowsOf(wb.Sheets[n]).slice(0, 6)) for (const c of r || []) {
    const m = norm(c).match(/(\d{1,2})\s+([a-z]+)\s*-\s*(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
    if (m) { const mi = MOIS.indexOf(m[2]), mf = MOIS.indexOf(m[4]); if (mi >= 0 && mf >= 0) { const y = +m[5]; const fin = new Date(Date.UTC(y, mf, +m[3])); return periodOf(addDays(fin, -1), +m[1]); } }
  }
  return null;
}
function dayColumns(row, startCol, period) {
  const cols = []; const seen = new Set(); const sd = period.debut.getUTCDate();
  for (let j = startCol; j < row.length; j++) {
    const v = row[j]; if (typeof v !== 'number' || v < 1 || v > 31 || !Number.isInteger(v)) { if (cols.length && typeof v === 'string') break; continue; }
    const base = v >= sd ? period.debut : new Date(Date.UTC(period.debut.getUTCFullYear(), period.debut.getUTCMonth() + 1, 1));
    const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), v));
    if (d < period.debut || d > period.fin) continue; const k = iso(d); if (seen.has(k)) continue; seen.add(k); cols.push([j, k]);
  }
  return cols;
}
function headerInfo(rows) {
  const hi = rows.findIndex((r) => r && r.some((c) => String(c || '').trim().toUpperCase() === 'MATRICULE'));
  if (hi < 0) return null;
  const r = rows[hi].map((c) => String(c || '').trim().toUpperCase());
  return { hi, nom: r.indexOf('NOM'), pre: r.indexOf('PRENOM'), mat: r.indexOf('MATRICULE') };
}
function findAgent(nom, pre, mat) {
  if (mat) { const a = S.agents.find((x) => x.matricule === String(mat).trim()); if (a) return a; }
  const k = nameKey((nom || '') + (pre || '')); return S.agents.find((x) => nameKey(x.nom_complet) === k) || null;
}

export function parsePointage(wb, det, period) {
  const res = { lignes: [], inconnus: [], doublons: [], codesInconnus: new Map(), groupes: new Map(), horaires: new Map(), dansHS: new Set(), aOngletHS: det.hs.length > 0 };
  const valid = new Set(Object.keys(S.codes));
  for (const n of det.point) {
    const rows = rowsOf(wb.Sheets[n]); const H = headerInfo(rows); if (!H) continue;
    const cols = dayColumns(rows[H.hi], H.mat + 1, period); let grp = null;
    for (const r of rows.slice(H.hi + 1)) {
      if (!r) continue; const nom = txt(r[H.nom]), pre = txt(r[H.pre]), mat = txt(r[H.mat]);
      if (!nom) { const g = txt(r[H.pre]) || (txt(r[0]) && !/^\d+$/.test(txt(r[0])) ? txt(r[0]) : null); if (g && !/^(total|presence)/i.test(g)) grp = g.toUpperCase(); continue; }
      const a = findAgent(nom, pre, mat);
      if (!a) { res.inconnus.push(`${nom} ${pre || ''}${mat ? ' (' + mat + ')' : ''} — ${n}`); continue; }
      const codes = [];
      for (const [j, jour] of cols) { const v = txt(r[j]); if (!v) continue; const c = v.toUpperCase(); if (!valid.has(c)) { res.codesInconnus.set(c, (res.codesInconnus.get(c) || 0) + 1); continue; } codes.push([jour, c]); }
      if (res.lignes.some((l) => l.agent.id === a.id)) res.doublons.push(`${a.nom_complet}${a.matricule ? ' (' + a.matricule + ')' : ''} — ${n}`);
      res.lignes.push({ agent: a, grp, codes, feuille: n });
      if (grp) res.groupes.set(a.id, grp);
    }
  }
  for (const n of det.hs) {
    const rows = rowsOf(wb.Sheets[n]); const H = headerInfo(rows); if (!H) continue;
    const cols = dayColumns(rows[H.hi], H.mat + 1, period);
    const lab = rows.map((r) => String((r || []).find((c) => /^(START HOUR|END HOUR|OVERTIME)$/i.test(String(c || '').trim())) || '').toUpperCase().trim());
    for (let i = H.hi + 1; i < rows.length - 3; i++) {
      if (lab[i] !== 'START HOUR' || lab[i + 3] !== 'OVERTIME') continue;
      const o = rows[i + 3]; const a = findAgent(txt(o[H.nom]), txt(o[H.pre]), txt(o[H.mat])); if (!a) continue; res.dansHS.add(a.id);
      for (const [j, jour] of cols) { const s = hhmm(rows[i][j]), e = hhmm(rows[i + 1][j]); const ot = o[j];
        if (s && e && s !== e) res.horaires.set(a.id + '|' + jour, { debut: s, fin: e, ot: typeof ot === 'number' ? ot : null }); }
    }
  }
  return res;
}

export async function commitPointage(parsed, { equipes = true } = {}) {
  let creesEq = 0, majEq = 0, lignes = 0, verrou = 0, modeles = 0;
  // 1. équipes
  if (equipes) {
    const need = new Map();
    for (const [aid, g] of parsed.groupes) { const a = S.agents.find((x) => x.id === aid); if (!a?.departement_id) continue; need.set(a.departement_id + '|' + g, { departement_id: a.departement_id, nom: g }); }
    const exist = new Set(S.equipes.map((e) => e.departement_id + '|' + e.nom));
    const nouv = [...need.entries()].filter(([k]) => !exist.has(k)).map(([, v], i) => ({ ...v, ordre: 100 + i }));
    if (nouv.length) { await api.upsert('equipes', nouv, 'departement_id,nom'); creesEq = nouv.length; }
    const eqs = await api.list('equipes'); S.equipes = eqs;
    for (const [aid, g] of parsed.groupes) { const a = S.agents.find((x) => x.id === aid); const e = eqs.find((x) => x.departement_id === a?.departement_id && x.nom === g);
      if (e && a.equipe_id !== e.id) { await api.update('agents', { id: a.id }, { equipe_id: e.id }); a.equipe_id = e.id; majEq++; } }
    // modèles de poste par équipe (horaire majoritaire)
    const stats = new Map();
    for (const l of parsed.lignes) for (const [jour, c] of l.codes) { const cd = S.codes[c]; const h = parsed.horaires.get(l.agent.id + '|' + jour); if (!cd?.poste || !h || !l.agent.equipe_id) continue;
      const k = l.agent.equipe_id + '|' + cd.poste; if (!stats.has(k)) stats.set(k, new Map()); const m = stats.get(k); const p = h.debut + '-' + h.fin; m.set(p, (m.get(p) || 0) + 1); }
    const resolve = modeleResolver(S.modeles);
    for (const [k, m] of stats) {
      const [eid, poste] = k.split('|'); const tot = [...m.values()].reduce((s, x) => s + x, 0); const [best, n] = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
      const eqo = S.equipes.find((e) => String(e.id) === eid); const cur = resolve({ equipe_id: eqo?.id, departement_id: eqo?.departement_id })(poste);
      if (n / tot > 0.5 && n >= 10 && cur && best !== cur.debut.slice(0, 5) + '-' + cur.fin.slice(0, 5) && !S.modeles.some((x) => String(x.equipe_id) === eid && x.poste === poste)) {
        const [d, f] = best.split('-'); await api.insert('modeles_poste', [{ equipe_id: eqo.id, departement_id: eqo.departement_id, poste, debut: d, fin: f, pause: 1 }]); modeles++;
      }
    }
    S.modeles = await api.list('modeles_poste');
  }
  // 1 bis. droit aux heures sup. : un agent absent de l'onglet d'heures du fichier n'a pas d'heures sup.
  let droits = 0;
  if (parsed.aOngletHS) { const grp = { true: [], false: [] };
    for (const l of parsed.lignes) { const v = parsed.dansHS.has(l.agent.id); if (l.agent.droit_hs !== v && !grp[v].includes(l.agent.id)) { grp[v].push(l.agent.id); l.agent.droit_hs = v; droits++; } }
    for (const v of [true, false]) for (let i = 0; i < grp[v].length; i += 100) await api.updateIn('agents', 'id', grp[v].slice(i, i + 100), { droit_hs: v }); }
  // 2. pointages
  const resolve = modeleResolver(S.modeles); const rows = [];
  for (const l of parsed.lignes) {
    const mf = resolve(l.agent);
    for (const [jour, c] of l.codes) {
      if (isLocked(jour, l.agent.departement_id)) { verrou++; continue; }
      const r = { agent_id: l.agent.id, jour, code: c, debut: null, fin: null, pause: null, heures: null };
      const cd = S.codes[c]; const h = parsed.horaires.get(l.agent.id + '|' + jour);
      if (cd?.poste && h) {
        const m = mf(cd.poste); if (!m || h.debut !== m.debut.slice(0, 5) || h.fin !== m.fin.slice(0, 5)) { r.debut = h.debut; r.fin = h.fin; }
        if (h.ot != null) { const [a1, a2] = h.debut.split(':').map(Number), [b1, b2] = h.fin.split(':').map(Number); let amp = (b1 * 60 + b2 - a1 * 60 - a2) / 60; if (amp <= 0) amp += 24;
          const pause = Math.round((amp - h.ot) * 100) / 100; if (pause >= 0 && pause <= 6 && Math.abs(pause - Number(m?.pause ?? 1)) > 0.01) r.pause = pause; }
      }
      rows.push(r);
    }
  }
  // un même agent peut figurer deux fois dans le fichier (deux sections, deux onglets) : on ne garde qu'une ligne par agent et par jour
  const uniq = [...new Map(rows.map((r) => [r.agent_id + '|' + r.jour, r])).values()];
  for (let i = 0; i < uniq.length; i += 1000) { await api.upsert('pointages', uniq.slice(i, i + 1000)); lignes += Math.min(1000, uniq.length - i); }
  await loadAll();
  return { lignes, creesEq, majEq, verrou, modeles, droits };
}

/* ======================= Exports (ExcelJS, mis en forme pour impression) ======================= */
const RED = 'FFE10600', INK = 'FF16181D', GREY = 'FFF2F3F5', LINE = 'FFD9DBE0';
const thin = { style: 'thin', color: { argb: LINE } };
const box = { top: thin, left: thin, bottom: thin, right: thin };
async function logoId(wb) { try { const b = await (await fetch(new URL('./emblem.png', document.baseURI))).arrayBuffer(); return wb.addImage({ buffer: b, extension: 'png' }); } catch (e) { return null; } }
async function header(wb, ws, title, sub, ncols) {
  const lid = await logoId(wb); if (lid != null) ws.addImage(lid, { tl: { col: 0, row: 0 }, ext: { width: 42, height: 42 } });
  ws.mergeCells(1, 2, 1, Math.max(4, ncols)); ws.getCell(1, 2).value = 'DESIMONE-CI · Site de Séguéla'; ws.getCell(1, 2).font = { bold: true, size: 9, color: { argb: RED } };
  ws.mergeCells(2, 2, 2, Math.max(4, ncols)); ws.getCell(2, 2).value = title; ws.getCell(2, 2).font = { bold: true, size: 14, color: { argb: INK } };
  ws.mergeCells(3, 2, 3, Math.max(4, ncols)); ws.getCell(3, 2).value = sub; ws.getCell(3, 2).font = { size: 10, color: { argb: 'FF6B7280' } };
  ws.getRow(1).height = 16; ws.getRow(2).height = 20;
}
function signatures(ws, row, ncols) {
  const blocks = ['Établi par (Ressources humaines)', 'Vérifié par (Superviseur)', 'Validé par (Manager)'];
  const w = Math.max(3, Math.floor(ncols / 3));
  blocks.forEach((b, i) => { const c1 = 1 + i * w, c2 = Math.min(ncols, c1 + w - 1);
    ws.mergeCells(row, c1, row, c2); ws.getCell(row, c1).value = b; ws.getCell(row, c1).font = { bold: true, size: 10 };
    ws.mergeCells(row + 1, c1, row + 4, c2); ws.getCell(row + 1, c1).border = box;
    ws.mergeCells(row + 5, c1, row + 5, c2); ws.getCell(row + 5, c1).value = 'Nom, date et signature'; ws.getCell(row + 5, c1).font = { size: 8, color: { argb: 'FF9AA0AA' } }; });
}
function setup(ws, land = true) { ws.pageSetup = { orientation: land ? 'landscape' : 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: .3, right: .3, top: .4, bottom: .4, header: .2, footer: .2 } };
  ws.headerFooter = { oddFooter: '&L&8SIRH DESIMONE-CI — édité le &D&R&8Page &P / &N' }; }
async function save(wb, name) {
  const buf = await wb.xlsx.writeBuffer(); const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 3000);
}
const tint = (hex, k = 0.22) => { const m = String(hex || '#64748b').replace('#', ''); const v = [0, 2, 4].map((i) => Math.round(parseInt(m.slice(i, i + 2), 16) * k + 255 * (1 - k)));
  return 'FF' + v.map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase(); };
const argb = (hex) => 'FF' + String(hex || '#64748b').replace('#', '').toUpperCase();
const safeName = (s) => String(s).replace(/[\\/*?:[\]]/g, ' ').slice(0, 31);
const agentsOf = (depId) => S.agents.filter((a) => a.statut !== 'Sorti' && (!depId || a.departement_id === depId))
  .sort((a, b) => (S.departements.find((d) => d.id === a.departement_id)?.ordre ?? 999) - (S.departements.find((d) => d.id === b.departement_id)?.ordre ?? 999) || (a._eq || '').localeCompare(b._eq || '') || a.ordre - b.ordre);

const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const depName = (depIds) => (depIds.length === 1 ? S.departements.find((d) => d.id === depIds[0])?.nom || '' : 'Tous les départements');

/** Feuille « Pointage » : tous les départements demandés, l'un sous l'autre. */
async function sheetPointage(wb, period, depIds, pm) {
  const days = []; for (let d = period.debut; d <= period.fin; d = addDays(d, 1)) days.push(d);
  const codes = S.codeList.filter((c) => c.actif !== false);
  const ws = wb.addWorksheet('Pointage', { views: [{ state: 'frozen', xSplit: 4, ySplit: 6 }] });
  const nc = 4 + days.length + codes.length;
  await header(wb, ws, `Feuille de pointage — ${depName(depIds)}`, `Période du ${periodLabel(period)}`, nc);
  const r5 = ws.getRow(5), r6 = ws.getRow(6);
  ['N°', 'Matricule', 'Nom et prénoms', 'Fonction'].forEach((t, i) => { ws.mergeCells(5, i + 1, 6, i + 1); ws.getCell(5, i + 1).value = t; });
  days.forEach((d, i) => { r5.getCell(5 + i).value = ['D', 'L', 'M', 'M', 'J', 'V', 'S'][d.getUTCDay()]; r6.getCell(5 + i).value = d.getUTCDate();
    const fe = S.feries.has(iso(d)), we = d.getUTCDay() === 0; for (const rr of [r5, r6]) { const c = rr.getCell(5 + i); if (fe || we) c.fill = fill(fe ? 'FFFDECEC' : 'FFEDEEF1'); if (fe) c.font = { bold: true, color: { argb: RED } }; } });
  codes.forEach((c, i) => { ws.mergeCells(5, 5 + days.length + i, 6, 5 + days.length + i); const hc = ws.getCell(5, 5 + days.length + i); hc.value = c.code; hc.fill = fill(tint(c.couleur)); hc.font = { bold: true, color: { argb: argb(c.couleur) } }; });
  for (const rr of [r5, r6]) rr.eachCell({ includeEmpty: true }, (c, col) => { if (col > nc) return; c.font = { bold: true, size: 9, ...(c.font || {}) }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; c.border = box; if (!c.fill) c.fill = fill(GREY); });
  let r = 7, n = 0;
  for (const depId of depIds) {
    const dep = S.departements.find((d) => d.id === depId); const ag = agentsOf(depId); if (!ag.length) continue;
    if (depIds.length > 1) { ws.mergeCells(r, 1, r, nc); const c = ws.getCell(r, 1); c.value = dep?.nom || ''; c.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } }; c.fill = fill(INK); r++; }
    let lastEq;
    for (const a of ag) {
      if (a._eq !== lastEq) { lastEq = a._eq; ws.mergeCells(r, 1, r, nc); const c = ws.getCell(r, 1); c.value = a._eq || 'Sans équipe'; c.font = { bold: true, size: 9, color: { argb: 'FF3C4049' } }; c.fill = fill(GREY); r++; }
      const row = ws.getRow(r); n++;
      row.values = [n, a.matricule || '', a.nom_complet, a.fonction || ''];
      const pmap = pm.get(a.id) || new Map(); const cnt = {};
      days.forEach((d, i) => { const p = pmap.get(iso(d)); const c = row.getCell(5 + i); c.border = box; c.alignment = { horizontal: 'center' };
        if (p) { c.value = p.code; cnt[p.code] = (cnt[p.code] || 0) + 1; const col = S.codes[p.code]?.couleur; c.fill = fill(tint(col)); c.font = { bold: true, size: 9, color: { argb: argb(col) } }; }
        else if (S.feries.has(iso(d)) || d.getUTCDay() === 0) c.fill = fill('FFF7F7F8'); });
      codes.forEach((c, i) => { const cell = row.getCell(5 + days.length + i); cell.value = cnt[c.code] || null; cell.border = box; cell.alignment = { horizontal: 'center' }; cell.font = { size: 9, bold: true }; });
      for (let i = 1; i <= 4; i++) { const c = row.getCell(i); c.border = box; c.font = { size: 9 }; }
      row.height = 15; r++;
    }
  }
  ws.getColumn(1).width = 4; ws.getColumn(2).width = 9; ws.getColumn(3).width = 30; ws.getColumn(4).width = 22;
  days.forEach((_, i) => { ws.getColumn(5 + i).width = 4.2; }); codes.forEach((_, i) => { ws.getColumn(5 + days.length + i).width = 5; });
  // légende des codes avec leurs couleurs
  r += 1; ws.getCell(r, 2).value = 'Légende :'; ws.getCell(r, 2).font = { bold: true, size: 9 };
  { let rr = r; const per = 4; codes.forEach((c, i) => { const row = rr + Math.floor(i / per), base = 5 + (i % per) * 8;
      const k = ws.getCell(row, base); k.value = c.code; k.fill = fill(tint(c.couleur)); k.font = { bold: true, size: 9, color: { argb: argb(c.couleur) } }; k.alignment = { horizontal: 'center' }; k.border = box;
      ws.mergeCells(row, base + 1, row, base + 6); const l = ws.getCell(row, base + 1); l.value = c.libelle || ''; l.font = { size: 9 }; });
    r = rr + Math.ceil(codes.length / per); }
  signatures(ws, r + 2, nc); setup(ws);
  return n;
}

/** Feuille « Heures sup. » : agents ayant droit, semaine par semaine, sous-total par département. */
async function sheetHeuresSup(wb, period, depIds, pm, synRows) {
  const weeks = weeksOfPeriod(period);
  const ws = wb.addWorksheet('Heures sup.', { views: [{ state: 'frozen', xSplit: 3, ySplit: 6 }] });
  const nc = 3 + weeks.length * 5 + 6;
  await header(wb, ws, `Heures supplémentaires — ${depName(depIds)}`, `Période du ${periodLabel(period)} · décret n° 96-203 art. 24 · semaines du lundi au dimanche · agents ayant droit aux heures sup.`, nc);
  ['Matricule', 'Nom et prénoms', 'Fonction'].forEach((t, i) => { ws.mergeCells(5, i + 1, 6, i + 1); ws.getCell(5, i + 1).value = t; });
  weeks.forEach((w, k) => { const c0 = 4 + k * 5; ws.mergeCells(5, c0, 5, c0 + 4); ws.getCell(5, c0).value = `Sem. ${fr(w.lundi).slice(0, 5)} → ${fr(w.dimanche).slice(0, 5)}`;
    ['Heures', '15 %', '50 %', '75 %', '100 %'].forEach((t, i) => { ws.getCell(6, c0 + i).value = t; }); });
  const t0 = 4 + weeks.length * 5; ws.mergeCells(5, t0, 5, t0 + 5); ws.getCell(5, t0).value = 'TOTAL PÉRIODE';
  ['Heures', '15 %', '50 %', '75 %', '100 %', 'Total H.S.'].forEach((t, i) => { ws.getCell(6, t0 + i).value = t; });
  for (const rr of [5, 6]) for (let c = 1; c <= nc; c++) { const cell = ws.getCell(rr, c); cell.font = { bold: true, size: 9, color: c >= t0 ? { argb: 'FFFFFFFF' } : undefined }; cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; cell.border = box; cell.fill = fill(c >= t0 ? INK : GREY); }
  const totalRow = (r, label, tot, bg) => { const tr = ws.getRow(r); tr.getCell(2).value = label;
    for (let c = 1; c <= nc; c++) { const cell = tr.getCell(c); cell.font = { bold: true, size: 9, color: bg === INK ? { argb: 'FFFFFFFF' } : undefined }; cell.border = box; cell.fill = fill(bg); if (c > 3) { cell.value = Math.round(tot[c] * 100) / 100 || null; cell.alignment = { horizontal: 'center' }; cell.numFmt = '0.##'; } } };
  let r = 7, n = 0; const grand = Array(nc + 1).fill(0);
  for (const depId of depIds) {
    const dep = S.departements.find((d) => d.id === depId); const ag = agentsOf(depId).filter((a) => droitHS(a)); if (!ag.length) continue;
    if (depIds.length > 1) { ws.mergeCells(r, 1, r, nc); const c = ws.getCell(r, 1); c.value = dep?.nom || ''; c.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } }; c.fill = fill(INK); r++; }
    let lastEq; const tot = Array(nc + 1).fill(0);
    for (const a of ag) {
      if (a._eq !== lastEq) { lastEq = a._eq; ws.mergeCells(r, 1, r, nc); const c = ws.getCell(r, 1); c.value = a._eq || 'Sans équipe'; c.font = { bold: true, size: 9 }; c.fill = fill(GREY); r++; }
      const res = periodOvertime(a, pm.get(a.id) || new Map(), period, ctxFor(a));
      const vals = [a.matricule || '', a.nom_complet, a.fonction || ''];
      res.weeks.forEach((w) => vals.push(w.heures || null, w.h15 || null, w.h50 || null, w.h75 || null, w.h100 || null));
      vals.push(res.heures || null, res.h15 || null, res.h50 || null, res.h75 || null, res.h100 || null, res.hsup || null);
      const row = ws.getRow(r); row.values = vals; row.height = 15; n++;
      for (let c = 1; c <= nc; c++) { const cell = row.getCell(c); cell.border = box; cell.font = { size: 9, bold: c === nc }; if (c > 3) { cell.alignment = { horizontal: 'center' }; cell.numFmt = '0.##'; tot[c] += Number(cell.value || 0); grand[c] += Number(cell.value || 0); } }
      synRows?.push([a.matricule || '', a.nom_complet, dep?.nom || '', a._eq || '', res.h15, res.h50, res.h75, res.h100, res.hsup]);
      r++;
    }
    totalRow(r++, depIds.length > 1 ? `TOTAL ${dep?.nom || ''}` : 'TOTAL', tot, GREY);
  }
  if (depIds.length > 1 && n) totalRow(r++, 'TOTAL GÉNÉRAL', grand, INK);
  if (!n) { ws.mergeCells(7, 1, 7, nc); ws.getCell(7, 1).value = 'Aucun agent ayant droit aux heures supplémentaires.'; r = 8; }
  ws.getColumn(1).width = 9; ws.getColumn(2).width = 28; ws.getColumn(3).width = 20; for (let c = 4; c <= nc; c++) ws.getColumn(c).width = 6.5;
  signatures(ws, r + 2, nc); setup(ws);
  return n;
}

/** Fichier de pointage : 2 feuilles — « Pointage » et « Heures sup. ». */
export async function exportPointage(period, depIds) {
  const pm = await loadPointages(addDays(period.debut, -6), period.fin);
  const wb = new ExcelJS.Workbook(); wb.creator = 'SIRH DESIMONE-CI';
  await sheetPointage(wb, period, depIds, pm);
  await sheetHeuresSup(wb, period, depIds, pm);
  const nom = depIds.length === 1 ? '_' + String(depName(depIds)).replace(/\W+/g, '_') : '';
  await save(wb, `Pointage${nom}_${iso(period.debut)}_${iso(period.fin)}.xlsx`);
}

/** Fichier d'heures sup. (écran Heures sup.) : feuille détaillée + synthèse pour la paie. */
export async function exportHeuresSup(period, depIds) {
  const pm = await loadPointages(addDays(period.debut, -6), period.fin);
  const wb = new ExcelJS.Workbook(); wb.creator = 'SIRH DESIMONE-CI'; const synRows = [];
  const syn = wb.addWorksheet('Synthèse');
  await sheetHeuresSup(wb, period, depIds, pm, synRows);
  await header(wb, syn, 'Synthèse des heures supplémentaires (pour la paie)', `Période du ${periodLabel(period)}`, 9);
  syn.getRow(5).values = ['Matricule', 'Nom et prénoms', 'Département', 'Équipe', 'H.S. 15 %', 'H.S. 50 %', 'H.S. 75 %', 'H.S. 100 %', 'Total H.S.'];
  syn.getRow(5).eachCell((c) => { c.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } }; c.fill = fill(INK); c.border = box; });
  synRows.filter((x) => x[8] > 0).forEach((x, i) => { const row = syn.getRow(6 + i); row.values = x; row.eachCell((c) => { c.border = box; c.font = { size: 9 }; }); });
  [10, 30, 16, 22, 10, 10, 10, 10, 11].forEach((w, i) => { syn.getColumn(i + 1).width = w; }); setup(syn, false);
  await save(wb, `Heures_sup_${iso(period.debut)}_${iso(period.fin)}.xlsx`);
}

/** Export d'une liste quelconque. cols: [[clé, libellé, largeur?, format?]] */
export async function exportList(title, cols, rows, fname) {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet(safeName(title));
  await header(wb, ws, title, `Édité le ${fr(new Date())} · ${rows.length} ligne(s)`, cols.length);
  const hr = ws.getRow(5); hr.values = cols.map((c) => c[1]);
  hr.eachCell((c) => { c.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INK } }; c.border = box; c.alignment = { vertical: 'middle', wrapText: true }; });
  rows.forEach((r, i) => { const row = ws.getRow(6 + i); row.values = cols.map(([k, , , f]) => { const v = typeof k === 'function' ? k(r) : r[k]; return f === 'date' ? (v ? pd(v) : null) : v ?? null; });
    row.eachCell({ includeEmpty: true }, (c, j) => { if (j > cols.length) return; c.border = box; c.font = { size: 9 }; if (cols[j - 1][3] === 'date') c.numFmt = 'dd/mm/yyyy'; if (cols[j - 1][3] === 'num') c.numFmt = '#,##0'; }); });
  cols.forEach((c, i) => { ws.getColumn(i + 1).width = c[2] || 14; });
  ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5 + rows.length, column: cols.length } };
  ws.views = [{ state: 'frozen', ySplit: 5 }];
  signatures(ws, 8 + rows.length, cols.length); setup(ws, cols.length > 7);
  await save(wb, fname || `${title.replace(/\W+/g, '_')}_${iso(new Date())}.xlsx`);
}

/** Sauvegarde complète : toutes les tables, un onglet chacune. */
export async function exportBackup() {
  const wb = new ExcelJS.Workbook();
  for (const t of ['agents', 'departements', 'equipes', 'pointages', 'jours_feries', 'conges', 'contrats', 'periodes', 'codes_pointage', 'modeles_poste', 'parametres', 'rh_users']) {
    const rows = await api.list(t); const ws = wb.addWorksheet(t);
    const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))]; ws.addRow(keys);
    for (const r of rows) ws.addRow(keys.map((k) => (r[k] != null && typeof r[k] === 'object' ? JSON.stringify(r[k]) : r[k])));
    ws.getRow(1).font = { bold: true };
  }
  await save(wb, `SIRH_sauvegarde_complete_${iso(new Date())}.xlsx`);
}

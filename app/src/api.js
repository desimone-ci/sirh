// Accès aux données. En production : Supabase (base + comptes). En test local : base simulée en mémoire.
import { createClient } from '@supabase/supabase-js';
import DEMO_SEED from './demo-seed.js';

const URL = 'https://rglzscgtaqnnnhtjedky.supabase.co';
const KEY = 'sb_publishable_zTgjcucfODHshh_dVrwlJw_oXJy33Bq';
export const MOCK = import.meta.env.VITE_DEMO === '1' || (typeof window !== 'undefined' && (window.__SIRH_MOCK__ || new URLSearchParams(location.search).has('demo')));

const PK = { pointages: ['agent_id', 'jour'], jours_feries: ['jour'], parametres: ['cle'], codes_pointage: ['code'], rh_users: ['email'] };

/* ======================= Supabase ======================= */
function supa() {
  const sb = createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  const chk = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const apply = (q, f = {}) => {
    for (const [k, v] of Object.entries(f.eq || {})) q = v === null ? q.is(k, null) : q.eq(k, v);
    for (const [k, v] of Object.entries(f.gte || {})) q = q.gte(k, v);
    for (const [k, v] of Object.entries(f.lte || {})) q = q.lte(k, v);
    for (const [k, v] of Object.entries(f.in || {})) q = q.in(k, v);
    return q;
  };
  return {
    async session() { return (await sb.auth.getSession()).data.session; },
    onAuth(cb) { sb.auth.onAuthStateChange((_e, s) => cb(s)); },
    async signIn(email, password) { chk(await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })); },
    async signOut() { await sb.auth.signOut(); },
    async changePassword(password) { chk(await sb.auth.updateUser({ password })); },
    async list(table, f = {}) {
      const out = []; const page = 1000;
      for (let from = 0; ; from += page) {
        let q = sb.from(table).select(f.select || '*');
        q = apply(q, f);
        // ordre stable par défaut : indispensable pour paginer sans perdre ni doubler de lignes
        const ord = f.order || (table === 'pointages' ? ['jour', 'agent_id'] : ['agents', 'conges', 'contrats', 'departements', 'equipes', 'journal', 'modeles_poste', 'periodes'].includes(table) ? ['id'] : []);
        for (const o of [].concat(ord)) { const [c, dir] = o.split(' '); q = q.order(c, { ascending: dir !== 'desc' }); }
        if (f.limit) { q = q.limit(f.limit); return chk(await q); }
        const rows = chk(await q.range(from, from + page - 1)); out.push(...rows);
        if (rows.length < page) return out;
      }
    },
    async upsert(table, rows, onConflict) {
      rows = [].concat(rows); const out = [];
      for (let i = 0; i < rows.length; i += 500) out.push(...chk(await sb.from(table).upsert(rows.slice(i, i + 500), { onConflict: onConflict || (PK[table] || ['id']).join(',') }).select()));
      return out;
    },
    async insert(table, rows) { return chk(await sb.from(table).insert(rows).select()); },
    async update(table, match, patch) { let q = sb.from(table).update(patch); q = apply(q, { eq: match }); return chk(await q.select()); },
    async updateIn(table, col, vals, patch) { if (!vals.length) return []; return chk(await sb.from(table).update(patch).in(col, vals).select('id')); },
    async del(table, match) { let q = sb.from(table).delete(); q = apply(q, { eq: match }); chk(await q); },
    async delIn(table, col, values, extra = {}) { for (let i = 0; i < values.length; i += 300) { let q = sb.from(table).delete().in(col, values.slice(i, i + 300)); q = apply(q, { eq: extra }); chk(await q); } },
    async rpc(fn, args) { return chk(await sb.rpc(fn, args)); },
  };
}

/* ======================= Base simulée (démo / tests) ======================= */
function mock() {
  const KEYS = 'sirh-mock-db';
  let db; try { db = JSON.parse(localStorage.getItem(KEYS)); } catch (e) {}
  db = db || window.__SIRH_SEED__ || JSON.parse(JSON.stringify(DEMO_SEED));
  const T = (t) => (db[t] = db[t] || []);
  const save = () => { try { localStorage.setItem(KEYS, JSON.stringify(db)); } catch (e) {} };
  let seq = 1000;
  const id = () => 'm' + (++seq) + Math.random().toString(36).slice(2, 8);
  const match = (r, f = {}) => Object.entries(f.eq || {}).every(([k, v]) => (v === null ? r[k] == null : String(r[k]) === String(v))) &&
    Object.entries(f.gte || {}).every(([k, v]) => r[k] >= v) && Object.entries(f.lte || {}).every(([k, v]) => r[k] <= v) &&
    Object.entries(f.in || {}).every(([k, v]) => v.map(String).includes(String(r[k])));
  const keyOf = (t, r) => (PK[t] || ['id']).map((k) => r[k]).join('|');
  const user = { email: 'demo@desimone-ci.com' };
  const ls = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} } };
  let authed = !!ls.get('sirh-mock-auth'), cb = () => {};
  return {
    async session() { return authed ? { user } : null; },
    onAuth(f) { cb = f; },
    async signIn() { authed = true; ls.set('sirh-mock-auth', '1'); cb({ user }); },
    async signOut() { authed = false; ls.set('sirh-mock-auth', null); cb(null); },
    async changePassword() {},
    async list(t, f = {}) {
      let rs = T(t).filter((r) => match(r, f)).map((r) => ({ ...r }));
      for (const o of [].concat(f.order || []).reverse()) { const [c, d] = o.split(' '); rs.sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (d === 'desc' ? -1 : 1)); }
      return f.limit ? rs.slice(0, f.limit) : rs;
    },
    async upsert(t, rows) {
      const out = [];
      for (const r0 of [].concat(rows)) {
        const r = { ...r0 }; if (!PK[t] && !r.id) r.id = typeof r.id === 'number' ? r.id : id();
        const k = keyOf(t, r); const i = T(t).findIndex((x) => keyOf(t, x) === k);
        if (i >= 0) T(t)[i] = { ...T(t)[i], ...r }; else T(t).push(r);
        out.push(r);
      }
      save(); return out;
    },
    async insert(t, rows) { return this.upsert(t, [].concat(rows).map((r) => ({ ...r, id: r.id || id() }))); },
    async updateIn(t, col, vals, patch) { const out = []; for (const v of vals) out.push(...await this.update(t, { [col]: v }, patch)); return out; },
    async update(t, m, patch) { const out = []; T(t).forEach((r, i) => { if (match(r, { eq: m })) { T(t)[i] = { ...r, ...patch }; out.push(T(t)[i]); } }); save(); return out; },
    async del(t, m) { db[t] = T(t).filter((r) => !match(r, { eq: m })); save(); },
    async delIn(t, col, vals, extra = {}) { const s = new Set(vals.map(String)); db[t] = T(t).filter((r) => !(s.has(String(r[col])) && match(r, { eq: extra }))); save(); },
    async rpc(fn, a) {
      if (fn === 'creer_compte_rh') return this.upsert('rh_users', [{ email: a.p_email.toLowerCase(), nom: a.p_nom, actif: true }]);
      if (fn === 'desactiver_compte_rh') return this.update('rh_users', { email: a.p_email }, { actif: a.p_actif });
    },
  };
}

export const api = MOCK ? mock() : supa();

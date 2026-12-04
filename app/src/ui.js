// Petits outils d'interface : création d'éléments, icônes, toasts, fenêtres, tiroirs.
import { pd } from './calc.js';

export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'string') e.style.cssText = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) { if (k == null || k === false) continue; e.append(k instanceof Node ? k : document.createTextNode(String(k))); }
  return e;
}
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const P = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  cal: 'M7 3v3M17 3v3M3.5 9h17M5 5h14a1.5 1.5 0 0 1 1.5 1.5v12A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5v-12A1.5 1.5 0 0 1 5 5z',
  sun: 'M12 3v2M12 19v2M5 12H3M21 12h-2M6.3 6.3 4.9 4.9M19.1 19.1l-1.4-1.4M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  doc: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6',
  users: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM22 19v-1a4 4 0 0 0-3-3.9M16 3.1a3.5 3.5 0 0 1 0 6.8',
  cog: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  search: 'M21 21l-4.3-4.3M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0z',
  upload: 'M12 15V3M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  download: 'M12 3v12M7 10l5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  plus: 'M12 5v14M5 12h14',
  x: 'M18 6 6 18M6 6l12 12',
  chevl: 'M15 18l-6-6 6-6', chevr: 'M9 18l6-6-6-6',
  lock: 'M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z', unlock: 'M7 11V7a5 5 0 0 1 9.9-1M5 11h14v10H5z',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  out: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  refresh: 'M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5',
  wand: 'M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8 19 13M17.8 6.2 19 5M3 21l9-9M12.2 6.2 11 5',
  print: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
};
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.7'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', P[name] || ''); s.append(p);
  return s;
}

/* ---------- formats ---------- */
export const fr = (s) => { const d = s instanceof Date ? s : pd(s); return d ? d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }) : ''; };
export const frLong = (s) => { const d = s instanceof Date ? s : pd(s); return d ? d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : ''; };
export const nf = (v, dec = 0) => (v == null || v === '' || isNaN(v) ? '' : Number(v).toLocaleString('fr-FR', { maximumFractionDigits: dec, minimumFractionDigits: 0 }));
export const hh = (v) => (!v ? '' : nf(v, 2));
export const initials = (s) => String(s || '?').split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('');
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const TAGC = { 'Échu': 'bad', '≤ 30 jours': 'bad', '31–60 jours': 'warn', '61–90 jours': 'warn', '> 90 jours': 'ok', 'CDI': 'ok', 'Sorti': 'mut', 'Sans date de fin': 'mut',
  'Congé dû': 'bad', 'Dû sous 2 mois': 'warn', 'En congé': 'info', 'Planifié': 'info', 'Congé pris': 'ok', 'En acquisition': 'mut', 'Actif': 'ok', 'validee': 'ok', 'ouverte': 'mut' };
export const tag = (v, cls) => (v ? h('span', { class: 'tag ' + (cls || TAGC[v] || 'mut') }, v) : '');

/* ---------- toasts ---------- */
export function toast(msg, kind) {
  let box = $('.toasts'); if (!box) { box = h('div', { class: 'toasts' }); document.body.append(box); }
  const t = h('div', { class: 'toast ' + (kind || '') }, msg); box.append(t);
  setTimeout(() => t.remove(), kind === 'bad' ? 6000 : 3200);
}

/* ---------- fenêtres ---------- */
export function modal({ title, body, actions = [], wide, onClose }) {
  const ov = h('div', { class: 'overlay' });
  const close = () => { ov.remove(); document.removeEventListener('keydown', esc); onClose && onClose(); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  const foot = h('div', { class: 'modal-f' });
  const m = h('div', { class: 'modal' + (wide ? ' wide' : '') },
    h('div', { class: 'modal-h' }, h('h3', {}, title), h('span', { style: 'flex:1' }), h('button', { class: 'iconbtn', onclick: close, 'aria-label': 'Fermer' }, icon('x'))),
    h('div', { class: 'modal-b' }, body), foot);
  for (const a of actions) {
    if (a === 'sp') { foot.append(h('span', { class: 'sp' })); continue; }
    const b = h('button', { class: 'btn ' + (a.cls || ''), type: 'button' }, a.label);
    b.onclick = async () => { b.disabled = true; try { const r = await a.run?.(); if (r !== false) close(); } catch (e) { toast(errMsg(e), 'bad'); } finally { b.disabled = false; } };
    foot.append(b);
  }
  if (!actions.length) foot.remove();
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
  document.addEventListener('keydown', esc);
  ov.append(m); document.body.append(ov);
  setTimeout(() => m.querySelector('input:not([type=hidden]),select,textarea')?.focus(), 30);
  return { close, el: m };
}
export function confirmDlg(title, text, label = 'Confirmer', cls = 'red') {
  return new Promise((res) => { let ok = false; modal({ title, body: h('p', { style: 'margin:0;color:var(--ink-2)' }, text), actions: [{ label: 'Annuler' }, { label, cls, run: () => { ok = true; } }], onClose: () => res(ok) }); });
}
export function drawer(build) {
  const ov = h('div', { class: 'overlay', style: 'background:rgba(10,12,16,.18)' });
  const d = h('div', { class: 'drawer' });
  const close = () => { ov.remove(); d.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape' && !document.querySelector('.modal')) close(); };
  ov.onclick = close; document.addEventListener('keydown', esc);
  document.body.append(ov, d);
  build(d, close);
  return close;
}
export function errMsg(e) {
  const m = e?.message || String(e);
  if (/JWT|session/i.test(m)) return 'Session expirée : reconnectez-vous.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Connexion impossible au serveur. Vérifiez internet.';
  return m.replace(/^.*?ERROR:\s*/, '');
}
export function field(label, input, cls) { return h('label', { class: 'field ' + (cls || '') }, label, input); }
export function inp(attrs) { return h('input', { class: 'inp', ...attrs }); }
export function sel(options, value, attrs) {
  const s = h('select', { class: 'sel', ...attrs });
  for (const o of options) { const [v, l] = Array.isArray(o) ? o : [o, o]; const op = h('option', { value: v ?? '' }, l); if ((v ?? '') === (value ?? '')) op.selected = true; s.append(op); }
  return s;
}

/** Tableau triable générique. cols: [{k,l,f?,cls?,v?(valeur de tri)}] */
export function table(cols, rows, { onRow, sort, empty = 'Aucune ligne.', group, foot, limit } = {}) {
  const st = { sort: sort || null };
  const wrap = h('div', { class: 'tw' });
  const draw = () => {
    let rs = rows;
    if (st.sort) { const c = cols.find((c) => c.k === st.sort.k); const g = c?.v || ((r) => r[c?.k]);
      rs = [...rows].sort((a, b) => { const x = g(a), y = g(b); if (x == null || x === '') return 1; if (y == null || y === '') return -1; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'fr', { numeric: true })) * st.sort.d; }); }
    const lim = limit ? rs.slice(0, limit) : rs;
    const tb = h('tbody');
    let lastG;
    for (const r of lim) {
      if (group) { const g = group(r); if (g !== lastG) { tb.append(h('tr', { class: 'grp' }, h('td', { colspan: cols.length }, g))); lastG = g; } }
      const tr = h('tr', { class: onRow ? 'cl' : '' }, cols.map((c) => { const v = c.f ? c.f(r) : r[c.k]; return h('td', { class: c.cls || '' }, v == null ? '' : v); }));
      if (onRow) tr.onclick = (e) => { if (!e.target.closest('button,a,input,select,label')) onRow(r); };
      tb.append(tr);
    }
    if (!lim.length) tb.append(h('tr', {}, h('td', { colspan: cols.length }, h('div', { class: 'empty' }, empty))));
    const th = h('tr', {}, cols.map((c) => { const e = h('th', { class: (c.cls?.includes('n') ? 'n ' : '') + (c.ns ? '' : 's') }, c.l, st.sort?.k === c.k ? (st.sort.d > 0 ? ' ↑' : ' ↓') : '');
      if (!c.ns) e.onclick = () => { st.sort = { k: c.k, d: st.sort?.k === c.k ? -st.sort.d : 1 }; draw(); }; return e; }));
    wrap.replaceChildren(h('table', { class: 't' }, h('thead', {}, th), tb, foot ? h('tfoot', {}, foot(rs)) : null));
  };
  draw();
  wrap.redraw = (newRows) => { rows = newRows; draw(); };
  return wrap;
}

import './style.css';
// replaceChildren / append ignorent null, false et les tableaux imbriqués
for (const m of ['replaceChildren', 'append']) { const o = Element.prototype[m]; Element.prototype[m] = function (...k) { return o.apply(this, k.flat(Infinity).filter((x) => x != null && x !== false)); }; }
import { api, MOCK } from './api.js';
import { S, loadAll, onChange, actifs } from './store.js';
import { h, icon, $, toast, errMsg, initials, norm, modal } from './ui.js';
const importDialog = () => import('./views/importer.js').then((m) => m.importDialog());
import { openAgent } from './views/personnel.js';

const ROUTES = {
  accueil: { t: 'Accueil', i: 'home', load: () => import('./views/accueil.js') },
  pointage: { t: 'Pointage', i: 'grid', load: () => import('./views/pointage.js'), full: true },
  heures: { t: 'Heures supplémentaires', i: 'clock', load: () => import('./views/heures.js') },
  calendrier: { t: 'Jours fériés', i: 'cal', load: () => import('./views/calendrier.js') },
  conges: { t: 'Congés', i: 'sun', load: () => import('./views/conges.js') },
  contrats: { t: 'Contrats', i: 'doc', load: () => import('./views/contrats.js') },
  personnel: { t: 'Personnel', i: 'users', load: () => import('./views/personnel.js') },
  parametres: { t: 'Paramètres', i: 'cog', load: () => import('./views/parametres.js') },
};
const app = $('#app');
let current = null, cleanup = null;

async function boot() {
  const s = await api.session().catch(() => null);
  if (!s) return login();
  S.user = s.user;
  app.replaceChildren(h('div', { class: 'empty', style: 'padding-top:30vh' }, h('b', {}, 'Chargement…'), 'Connexion à la base de données'));
  try { await loadAll(); } catch (e) {
    app.replaceChildren(h('div', { class: 'empty', style: 'padding-top:25vh' }, h('b', {}, 'Accès impossible'), errMsg(e), h('div', { style: 'margin-top:14px' }, h('button', { class: 'btn', onclick: async () => { await api.signOut(); location.reload(); } }, 'Se déconnecter'))));
    return;
  }
  shell(); route();
}

function login() {
  const email = h('input', { class: 'inp', type: 'email', placeholder: 'prenom.nom@…', autocomplete: 'username', required: true });
  const pw = h('input', { class: 'inp', type: 'password', placeholder: 'Mot de passe', autocomplete: 'current-password', required: true });
  const err = h('div', { class: 'callout bad', hidden: true });
  const btn = h('button', { class: 'btn pri', type: 'submit' }, 'Se connecter');
  const f = h('form', {},
    h('img', { src: './emblem.png', alt: '', style: 'width:44px;height:44px' }),
    h('div', {}, h('h1', {}, 'Connexion au SIRH'), h('p', { style: 'margin:4px 0 0;color:var(--mute)' }, 'Espace réservé à l\'équipe Ressources humaines.')),
    h('label', { class: 'field' }, 'Adresse e-mail', email), h('label', { class: 'field' }, 'Mot de passe', pw), err, btn,
    h('p', { style: 'font-size:12px;color:var(--mute);margin:0' }, MOCK ? 'Version de démonstration : saisissez n\'importe quelle adresse et n\'importe quel mot de passe, puis importez vos fichiers Excel. Rien n\'est envoyé en ligne.' : 'Pas de compte ou mot de passe oublié ? Un collègue RH le crée ou le réinitialise depuis Paramètres → Utilisateurs.'));
  f.onsubmit = async (e) => { e.preventDefault(); btn.disabled = true; err.hidden = true;
    try { await api.signIn(email.value, pw.value); boot(); } catch (x) { err.hidden = false; err.textContent = /invalid/i.test(x.message) ? 'Adresse ou mot de passe incorrect.' : errMsg(x); } finally { btn.disabled = false; } };
  app.replaceChildren(h('div', { class: 'login' },
    h('div', { class: 'art' },
      h('div', { style: 'display:flex;align-items:center;gap:12px' }, h('img', { src: './emblem.png', style: 'width:36px;height:36px;background:#fff;border-radius:50%;padding:3px' }), h('b', { style: 'font-size:15px;letter-spacing:.02em' }, 'DESIMONE-CI')),
      h('div', {}, h('h2', {}, 'Pointage, heures sup., congés et contrats — au même endroit.'),
        h('p', {}, 'Le SIRH du site de Séguéla. Les heures supplémentaires se calculent seules selon le décret n° 96-203, jours fériés compris.')),
      h('div', { style: 'font-size:12px;color:#8a8c93' }, 'Côte d\'Ivoire · Site de Séguéla')),
    h('div', { class: 'form' }, f)));
  setTimeout(() => email.focus(), 50);
}

function shell() {
  const nav = h('nav', { style: 'display:contents' });
  const counts = () => {
    const a = actifs();
    return { contrats: a.filter((x) => ['Échu', '≤ 30 jours'].includes(x._ct.echeance)).length, conges: a.filter((x) => x._cg.statut === 'Congé dû').length, personnel: a.length };
  };
  const drawNav = () => {
    const c = counts(); nav.replaceChildren();
    const item = (k) => { const r = ROUTES[k]; const b = h('a', { class: 'nav' + (current === k ? ' on' : ''), href: '#' + k }, icon(r.i), r.t);
      if (k === 'contrats' && c.contrats) b.append(h('span', { class: 'cnt alert', title: 'Contrats échus ou finissant sous 30 jours' }, c.contrats));
      if (k === 'conges' && c.conges) b.append(h('span', { class: 'cnt' }, c.conges));
      if (k === 'personnel') b.append(h('span', { class: 'cnt' }, c.personnel));
      return b; };
    nav.append(item('accueil'), h('div', { class: 'navsec' }, 'TEMPS DE TRAVAIL'), item('pointage'), item('heures'), item('calendrier'),
      h('div', { class: 'navsec' }, 'ADMINISTRATION'), item('conges'), item('contrats'), item('personnel'), item('parametres'));
  };
  const email = S.user?.email || '';
  const side = h('aside', { class: 'side' },
    h('div', { class: 'brand' }, h('img', { src: './emblem.png', alt: 'DESIMONE-CI' }), h('div', {}, h('b', {}, 'DESIMONE-CI'), h('small', {}, 'SIRH · Séguéla'))),
    nav, h('div', { class: 'grow' }),
    h('button', { class: 'nav', onclick: () => importDialog() }, icon('upload'), 'Importer un fichier'),
    h('div', { class: 'me' }, h('div', { class: 'avatar' }, initials(email)), h('div', { class: 'who' }, 'Ressources humaines', h('small', {}, email)), h('span', { style: 'flex:1' }),
      h('button', { class: 'iconbtn', title: 'Thème clair / sombre', onclick: toggleTheme }, icon('moon')),
      h('button', { class: 'iconbtn', title: 'Changer mon mot de passe', onclick: changePw }, icon('lock')),
      h('button', { class: 'iconbtn', title: 'Se déconnecter', onclick: async () => { await api.signOut(); location.hash = ''; location.reload(); } }, icon('out'))));
  const top = h('header', { class: 'top' });
  const content = h('main', { class: 'content' });
  app.replaceChildren(h('div', { class: 'shell' }, side, h('div', { class: 'main' }, top, content)));
  S._ui = { top, content, drawNav };
  drawNav(); onChange(drawNav);
  if (MOCK) toast('Démonstration : les données restent dans ce navigateur. Commencez par « Importer un fichier ».');
}

async function route() {
  const k = (location.hash.slice(1).split('/')[0]) || 'accueil';
  const r = ROUTES[k] || ROUTES.accueil; current = ROUTES[k] ? k : 'accueil';
  const { top, content, drawNav } = S._ui; drawNav();
  cleanup?.(); cleanup = null;
  top.replaceChildren(h('h1', {}, r.t), h('span', { class: 'sp' }),
    h('div', { class: 'search', onclick: cmdk, title: 'Rechercher (Ctrl+K)' }, icon('search'), 'Rechercher un agent…', h('kbd', {}, 'Ctrl K')));
  content.className = 'content' + (r.full ? ' full' : '');
  content.replaceChildren(h('div', { class: 'empty' }, 'Chargement…'));
  try { const m = await r.load(); cleanup = await m.render(content, top, location.hash.slice(1).split('/').slice(1)); }
  catch (e) { console.error(e); content.replaceChildren(h('div', { class: 'empty' }, h('b', {}, 'Erreur'), errMsg(e))); }
}

function cmdk() {
  if ($('.cmdk')) return;
  const inp = h('input', { placeholder: 'Nom, matricule, fonction, page…' });
  const res = h('div', { class: 'res' });
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'cmdk' }, inp, res));
  let items = [], idx = 0;
  const close = () => ov.remove();
  const draw = () => {
    const q = norm(inp.value); res.replaceChildren(); items = [];
    const pages = Object.entries(ROUTES).filter(([, r]) => !q || norm(r.t).includes(q)).map(([k, r]) => ({ label: r.t, sub: 'Page', run: () => { location.hash = k; } }));
    const ags = q ? S.agents.filter((a) => a._search.includes(q)).slice(0, 12).map((a) => ({ label: a.nom_complet, sub: [a.matricule, a._dep, a.statut === 'Sorti' ? 'Sorti' : ''].filter(Boolean).join(' · '), run: () => openAgent(a.id) })) : [];
    const acts = [{ label: 'Importer un fichier Excel', sub: 'Action', run: () => importDialog() }].filter((x) => !q || norm(x.label).includes(q));
    for (const [g, list] of [['Agents', ags], ['Pages', pages], ['Actions', acts]]) { if (!list.length) continue; res.append(h('div', { class: 'grp' }, g));
      for (const it of list) { const i = items.length; items.push(it); res.append(h('div', { class: 'it' + (i === idx ? ' on' : ''), onmousedown: (e) => { e.preventDefault(); close(); it.run(); } }, it.label, h('small', {}, it.sub))); } }
    if (!items.length) res.append(h('div', { class: 'empty' }, 'Aucun résultat'));
  };
  inp.oninput = () => { idx = 0; draw(); };
  inp.onkeydown = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowDown') { idx = Math.min(items.length - 1, idx + 1); draw(); e.preventDefault(); } if (e.key === 'ArrowUp') { idx = Math.max(0, idx - 1); draw(); e.preventDefault(); } if (e.key === 'Enter' && items[idx]) { close(); items[idx].run(); } };
  ov.onmousedown = (e) => { if (e.target === ov) close(); };
  document.body.append(ov); draw(); inp.focus();
}
function toggleTheme() { const d = document.documentElement; const t = d.dataset.theme === 'dark' ? 'light' : 'dark'; d.dataset.theme = t; try { localStorage.setItem('sirh-theme', t); } catch (e) {} }
function changePw() {
  const a = h('input', { class: 'inp', type: 'password', autocomplete: 'new-password' }), b = h('input', { class: 'inp', type: 'password', autocomplete: 'new-password' });
  modal({ title: 'Changer mon mot de passe', body: h('div', { class: 'grid-form' }, h('label', { class: 'field wide' }, 'Nouveau mot de passe (8 caractères minimum)', a), h('label', { class: 'field wide' }, 'Confirmer', b)),
    actions: [{ label: 'Annuler' }, { label: 'Enregistrer', cls: 'pri', run: async () => { if (a.value.length < 8) { toast('8 caractères minimum.', 'bad'); return false; } if (a.value !== b.value) { toast('Les deux saisies diffèrent.', 'bad'); return false; } await api.changePassword(a.value); toast('Mot de passe modifié.'); } }] });
}

window.addEventListener('hashchange', () => { if (S._ui) route(); });
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && S._ui) { e.preventDefault(); cmdk(); } });
api.onAuth((s) => { if (!s && S._ui) location.reload(); });
boot();

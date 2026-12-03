// Calendrier des jours fériés : un clic sur un jour le déclare férié (les heures sup. se recalculent aussitôt).
import { api } from '../api.js';
import { S, emit } from '../store.js';
import { h, icon, modal, field, inp, toast, frLong, table, fr, confirmDlg } from '../ui.js';
import { iso, today } from '../calc.js';

const FIXES = [['01-01', "Jour de l'An"], ['05-01', 'Fête du Travail'], ['08-07', 'Fête nationale'], ['08-15', 'Assomption'], ['11-01', 'Toussaint'], ['11-15', 'Journée nationale de la Paix'], ['12-25', 'Noël']];
function paques(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), hh = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - hh - k) % 7, m = Math.floor((a + 11 * hh + 22 * l) / 451), mo = Math.floor((hh + l - 7 * m + 114) / 31), da = ((hh + l - 7 * m + 114) % 31) + 1; return new Date(Date.UTC(y, mo - 1, da)); }
const plus = (d, n) => new Date(d.getTime() + n * 864e5);
let year = today().getUTCFullYear();

export async function render(root) {
  const body = h('div');
  const yl = h('b', { style: 'font-size:15px;min-width:60px;text-align:center' });
  root.replaceChildren(h('div', { class: 'toolbar' },
    h('button', { class: 'btn ghost', onclick: () => { year--; draw(); } }, icon('chevl')), yl, h('button', { class: 'btn ghost', onclick: () => { year++; draw(); } }, icon('chevr')),
    h('span', { class: 'sp' }), h('button', { class: 'btn', onclick: prefill }, icon('plus'), 'Ajouter les fêtes légales de l\'année')),
    h('div', { class: 'callout info' }, 'Cliquez un jour pour le déclarer férié (ou le retirer). Les fêtes religieuses musulmanes (Ramadan, Tabaski, Maouloud, lendemain de la Nuit du Destin) changent de date chaque année : ajoutez-les dès leur annonce officielle. Les heures travaillées un jour férié sont toutes des heures sup.'),
    body);
  function draw() {
    yl.textContent = year;
    const cal = h('div', { class: 'cal' }); const T = iso(today()); const sd = Number(S.params.periode_jour_debut || 16);
    for (let m = 0; m < 12; m++) {
      const first = new Date(Date.UTC(year, m, 1)); const n = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
      const g = h('div', { class: 'g' }, ...['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((x) => h('span', { class: 'h' }, x)));
      for (let i = 0; i < (first.getUTCDay() + 6) % 7; i++) g.append(h('span'));
      for (let d = 1; d <= n; d++) { const dt = new Date(Date.UTC(year, m, d)), k = iso(dt), fe = S.feries.get(k);
        g.append(h('button', { class: [fe ? 'fe' : '', dt.getUTCDay() === 0 ? 'su' : '', k === T ? 'td' : '', d === sd ? 'ps' : ''].join(' '), title: frLong(k) + (fe ? ' — ' + fe : '') + (d === sd ? ' · début de période de paie' : ''), onclick: () => toggle(k) }, d)); }
      cal.append(h('div', { class: 'mon' }, h('h4', {}, first.toLocaleDateString('fr-FR', { month: 'long', timeZone: 'UTC' })), g));
    }
    const list = [...S.feries.entries()].filter(([k]) => k.startsWith(String(year))).map(([jour, libelle]) => ({ jour, libelle }));
    body.replaceChildren(cal, h('div', { class: 'card', style: 'margin-top:16px' }, h('div', { class: 'card-h' }, h('h3', {}, `Jours fériés ${year}`), h('span', { class: 'sp' }), h('span', { class: 'tag mut' }, list.length + ' jour(s)')),
      h('div', { class: 'card-b' }, table([{ k: 'jour', l: 'Date', f: (r) => frLong(r.jour) }, { k: 'libelle', l: 'Fête' }, { k: 'x', l: '', ns: 1, f: (r) => h('button', { class: 'btn sm red', onclick: () => remove(r.jour) }, 'Retirer') }], list, { sort: { k: 'jour', d: 1 }, empty: 'Aucun jour férié saisi pour cette année.' }))));
  }
  function toggle(k) {
    if (S.feries.has(k)) return remove(k);
    const lib = inp({ placeholder: 'Ex. : Tabaski' });
    modal({ title: 'Déclarer un jour férié', body: h('div', {}, h('p', { style: 'margin:0 0 10px' }, frLong(k)), field('Libellé', lib)),
      actions: [{ label: 'Annuler' }, { label: 'Déclarer férié', cls: 'pri', run: async () => { if (!lib.value.trim()) { toast('Indiquez le libellé.', 'bad'); return false; }
        await api.upsert('jours_feries', [{ jour: k, libelle: lib.value.trim() }]); S.feries.set(k, lib.value.trim()); emit(); draw(); toast('Jour férié ajouté : les heures sup. sont recalculées.'); } }] });
  }
  async function remove(k) {
    if (!(await confirmDlg('Retirer ce jour férié ?', `${frLong(k)} — ${S.feries.get(k)}. Les heures sup. de cette semaine seront recalculées.`, 'Retirer'))) return;
    await api.del('jours_feries', { jour: k }); S.feries.delete(k); emit(); draw(); toast('Jour férié retiré.');
  }
  async function prefill() {
    const p = paques(year);
    const list = [...FIXES.map(([md, l]) => [`${year}-${md}`, l]), [iso(plus(p, 1)), 'Lundi de Pâques'], [iso(plus(p, 39)), 'Ascension'], [iso(plus(p, 50)), 'Lundi de Pentecôte']].filter(([k]) => !S.feries.has(k));
    if (!list.length) { toast('Toutes les fêtes légales à date fixe sont déjà saisies.'); return; }
    await api.upsert('jours_feries', list.map(([jour, libelle]) => ({ jour, libelle }))); list.forEach(([k, l]) => S.feries.set(k, l)); emit(); draw();
    toast(`${list.length} jour(s) férié(s) ajouté(s). Pensez aux fêtes musulmanes.`);
  }
  draw();
}

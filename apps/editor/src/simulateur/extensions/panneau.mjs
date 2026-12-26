// What the pupil sees of the panel of an extension, and what they can do there: the only place
// that says it, for the page (PanneauExtension.jsx), the device (appareil.mjs), a module of kit A
// (kitA/panneauDirect.mjs) and the trial of the examples (scripts/scenario.mjs). controles: those
// of lirePanneau() (controle.mjs).
import { ledsEcrites } from './leds.mjs';

export function trouver(controles, id) {
  for (const c of controles) {
    const trouve = c.id === id ? c : trouver(c.contenu ?? c.options ?? [], id);
    if (trouve) return trouve;
  }
  return null;
}

// The panel with one control changed; the same one without it.
export function remplacer(controles, id, changer) {
  let change = false;
  const suite = controles.map((c) => {
    if (c.id === id) {
      change = true;
      return Object.freeze(changer(c));
    }
    for (const cle of ['contenu', 'options']) {
      const dedans = c[cle] && remplacer(c[cle], id, changer);
      if (dedans && dedans !== c[cle]) {
        change = true;
        return Object.freeze({ ...c, [cle]: dedans });
      }
    }
    return c;
  });
  return change ? Object.freeze(suite) : controles;
}

// The held buttons that are held, as they are in the panel.
export const tenues = (controles) =>
  controles.flatMap((c) =>
    c.type === 'touche' ? (c.valeur ? [c.id] : []) : tenues(c.contenu ?? c.options ?? []),
  );

// The controls drawn under this one: those of a group once it is unfolded, the options of a
// field that has a button.
export function dedans(c) {
  if (c.type === 'groupe') return c.valeur ? c.contenu : [];
  return c.type === 'champ' && c.bouton ? c.options : [];
}

export const estMontre = (controles, id) =>
  controles.some((c) => c.visible && (c.id === id || estMontre(dedans(c), id)));

// A number as the panel writes it, with as many decimals as its step.
function nombreEcrit({ valeur, pas }) {
  const decimales = String(pas).split('.')[1]?.length ?? 0;
  return valeur.toFixed(decimales).replace('.', ',').replace('-', '−');
}

// That of a dial, as a program may calculate it: to about a thousandth of its range.
function arrondi({ valeur, min, max }) {
  const decimales = Math.ceil(3 - Math.log10(max - min));
  const lisible = Number(valeur.toFixed(Math.min(10, Math.max(0, decimales))));
  // Not -0.
  return String(lisible || 0)
    .replace('.', ',')
    .replace('-', '−');
}

// The value of a control, with its unit.
export function valeurEcrite(c) {
  if (c.type === 'cadran') {
    return `${arrondi(c)}${c.unite && c.unite !== '°' ? ' ' : ''}${c.unite ?? ''}`;
  }
  const valeur = c.type === 'curseur' ? nombreEcrit(c) : c.valeur;
  return [valeur, c.unite].filter((v) => v !== null && v !== undefined && v !== '').join(' ');
}

// The texts that a control shows, [] when it is not shown. messages: of a list.
export function textesMontres(controles, id, messages = []) {
  if (!estMontre(controles, id)) return [];
  const c = trouver(controles, id);
  if (c.type === 'journal') return messages.length ? messages.map((m) => m.texte) : [c.vide ?? ''];
  if (c.type === 'choix') return c.liste.filter((o) => o.valeur === c.valeur).map((o) => o.nom);
  if (c.type === 'ligne') return [c.texte];
  if (c.type === 'leds') return [ledsEcrites(c)];
  return [valeurEcrite(c)];
}

const entre = (c, n) => n >= c.min && n <= c.max;

// A cursor stops at its steps only; the calculation of a computer falls just beside them.
function surUnPas({ min, pas }, n) {
  const rang = (n - min) / pas;
  return Math.abs(rang - Math.round(rang)) < 1e-3;
}

// Whole numbers only are asked for.
const veutEntier = (c) => [c.min, c.max, c.pas].every(Number.isInteger);

// Why the pupil cannot give this value to a control of this kind, null when they can.
const REFUS = {
  champ: (c, valeur) => (typeof valeur === 'string' ? null : 'valeur'),
  nombre(c, valeur) {
    if (typeof valeur !== 'number') return 'valeur';
    if (veutEntier(c)) return entre(c, valeur) && Number.isInteger(valeur) ? null : 'entier';
    return entre(c, valeur) ? null : 'bornes';
  },
  curseur(c, valeur) {
    if (typeof valeur !== 'number') return 'valeur';
    if (!entre(c, valeur)) return 'bornes';
    return surUnPas(c, valeur) ? null : 'pas';
  },
  bouton: (c, valeur) => (valeur === null ? null : 'valeur'),
  touche: (c, valeur) => (typeof valeur === 'boolean' ? null : 'valeur'),
  choix: (c, valeur) => (c.liste.some((o) => o.valeur === valeur) ? null : 'liste'),
  groupe: (c, valeur) => (typeof valeur === 'boolean' ? null : 'valeur'),
};

// Why the pupil cannot do this now, null when they can. valeur: null for a button.
//   'inconnu' no such control
//   'cache'   it is there, not shown
//   'valeur'  not a value of this kind of control, one that only shows included
//   'entier', 'bornes', 'pas', 'liste'
//             not whole or out of bounds, out of bounds, between two steps, not in the list
export function refusDe(controles, id, valeur) {
  const c = trouver(controles, id);
  if (!c) return 'inconnu';
  // A held button that was just hidden is released all the same.
  const relache = c.type === 'touche' && valeur === false;
  if (!relache && !estMontre(controles, id)) return 'cache';
  return REFUS[c.type] ? REFUS[c.type](c, valeur) : 'valeur';
}

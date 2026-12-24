// What a demo is doing, from what the controller of the simulator says (src/simulateur/simulateur.mjs),
// and what the page writes about it.
import { TEXTES_SIMULATEUR } from '../src/textes/simulateur.fr.mjs';
import { TEXTES } from './textes.fr.mjs';

const FINS = { arret: 'arret', normale: 'fin', erreur: 'erreur' };

// lance: the wiki has given a program. Gives 'chargement', 'marche', 'arret' (by the reader), 'fin'
// (the program came to its end) or 'erreur' (its own).
export function etatDe({ etat, arretPossible, fin }, lance) {
  if (etat === 'execution') return 'marche';
  if (!lance || arretPossible) return 'chargement';
  return FINS[fin] ?? 'chargement';
}

// consigne: what to do while the program runs, given by the wiki.
export function messageDe(etat, { consigne, attendReponse = false }) {
  if (attendReponse) return TEXTES.attendReponse;
  return (etat === 'marche' && consigne) || TEXTES.etats[etat];
}

// The engine says once where to turn the sound on, for the editor. Here, the button is in view.
const SON_COUPE = `${TEXTES_SIMULATEUR.simulateurSonCoupe}\n`;
// The library says in English which board it has found, for one that is not simulated.
const CARTE_TROUVEE = /^\[STeaMi\] Board .*\n/m;

// The output, then the error that ended the program (null without one).
export function texteAffiche(sortie, traceback) {
  const texte = sortie.replace(SON_COUPE, '').replace(CARTE_TROUVEE, '');
  if (!traceback) return texte;
  return `${texte}${texte && !texte.endsWith('\n') ? '\n' : ''}${traceback}`;
}

import { TEXTES } from '../textes/fr.mjs';

// The simulator in mirror: while presenting, what runs on the board runs in the
// simulator too, driven there by the teacher (its sensors are not those of the board).

// Whether the simulator follows the board: presenting, aimed at the board, and one is
// connected. presentation: usePresentation().actif; cible: 'carte' or 'simulateur'.
export const miroirActif = ({ presentation, cible, connectee }) =>
  Boolean(presentation && cible === 'carte' && connectee);

// What the mirror can do now, null when it is not active: 'suit' (the next run goes to
// the simulator too), 'chargement' (its engine is not ready: the board runs alone) or
// 'indisponible' (no simulator in this page). isolation: that of the page;
// etatSimulateur: simulateur.etat ('absent', 'chargement', 'pret' or 'execution').
export function etatMiroir({ actif, isolation, etatSimulateur }) {
  if (!actif) return null;
  if (isolation !== 'ok') return 'indisponible';
  return etatSimulateur === 'pret' || etatSimulateur === 'execution' ? 'suit' : 'chargement';
}

const derniereLigne = (texte) =>
  texte
    .split('\n')
    .map((l) => l.trim())
    .findLast(Boolean) ?? '';

// The line that tells an error of the simulator alone: the last line of its traceback
// (the error itself), or the one by which the engine said it broke (simulateurArrete),
// or else the last line of its output.
export function texteArret({ traceback, sortie }) {
  const ligne = derniereLigne(traceback ?? sortie);
  const dejaDit = TEXTES.simulateurArrete('');
  return ligne.startsWith(dejaDit)
    ? TEXTES.miroirArret(ligne.slice(dejaDit.length))
    : TEXTES.miroirArret(ligne);
}

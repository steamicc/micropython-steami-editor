import { TEXTES } from '../textes/fr.mjs';

// The simulator in mirror: while presenting, what runs on the board runs in the
// simulator too, driven there by the teacher (its sensors are not those of the board).

// Whether the simulator follows the board: presenting, aimed at the board, and one is
// connected. presentation: usePresentation().actif; cible: 'carte' or 'simulateur'.
export const miroirActif = ({ presentation, cible, connectee }) =>
  Boolean(presentation && cible === 'carte' && connectee);

// What the mirror can do now, null when it is not active: 'suit' (the next run goes to
// the simulator too; during the reload that follows a program it waits for the engine,
// the board does not), 'chargement' (its engine was never loaded yet: the board runs
// alone), 'echec' (its loading failed: the board runs alone, the next run tries again) or
// 'indisponible' (no simulator in this page). isolation: that of the page;
// etatSimulateur: simulateur.etat ('absent', 'chargement', 'pret' or 'execution');
// dejaCharge, echec: simulateur.dejaCharge, simulateur.echecChargement.
export function etatMiroir({
  actif,
  isolation,
  etatSimulateur,
  dejaCharge = false,
  echec = false,
}) {
  if (!actif) return null;
  if (isolation !== 'ok') return 'indisponible';
  if (etatSimulateur === 'pret' || etatSimulateur === 'execution') return 'suit';
  if (echec) return 'echec';
  return dejaCharge ? 'suit' : 'chargement';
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

// What the panel of the simulator says of the mirror: etatMiroir, except 'prochain' when
// the board runs a program that the simulator did not get (its engine was loading):
// it follows the next run. carteTourne: a program runs on the board; parMiroir: what the
// simulator runs, or ran last, was started by the mirror.
export const vueMiroir = ({ etat, carteTourne, parMiroir }) =>
  etat === 'suit' && carteTourne && !parMiroir ? 'prochain' : etat;

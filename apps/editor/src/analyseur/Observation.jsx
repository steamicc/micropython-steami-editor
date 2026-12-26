// The observation of a line of main.py: what picks it above the exchanges, and what says
// what was seen (observation/observation.mjs).
import { useId } from 'react';
import { BoutonCarte } from '../carte/BoutonsCarte.jsx';
import { ligneObservable, nomPris } from '../observation/marques.mjs';
import { FICHIER_PRINCIPAL } from '../projet/principal.mjs';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { sansRepetition } from './touches.mjs';

// The line that « observer » would take, or why there is none. surPrincipal: main.py is on
// screen, with its cursor on the line curseur; apercu: an example shows in its place.
function viser(fichiers, source, curseur, surPrincipal, apercu) {
  if (apercu) return { ligne: null, raison: T.exempleAObserver };
  if (nomPris(fichiers)) return { ligne: null, raison: T.problemes.nom() };
  if (!surPrincipal) return { ligne: null, raison: T.seulementMain };
  const { ligne, refus } = ligneObservable(source, curseur);
  if (refus === 'aucune') return { ligne: null, raison: T.aucuneInstruction };
  // With a syntax error, the run tells it.
  return { ligne: ligne ?? curseur, raison: null };
}

// fichiers: those of the project; marquee: the line that has the mark, or null; possible:
// Essayer is; absent: the board is out of reach. onObserver(ligne). onPas(): starts a step by
// step, null for the board; refPas: its button.
export function BarreObservation(proprietes) {
  const { fichiers, curseur, surPrincipal, apercu, marquee, possible, absent, onObserver } =
    proprietes;
  const { onPas, refPas } = proprietes;
  const id = useId();
  const source = fichiers.find((f) => f.nom === FICHIER_PRINCIPAL)?.contenu ?? '';
  const { ligne, raison } = viser(fichiers, source, curseur, surPrincipal, apercu);
  // It runs the whole program: any line of any file may be on screen. Not an example shown.
  const sansPas = !possible || apercu || nomPris(fichiers);
  return (
    <div className="observation">
      {ligne !== null && (
        <p className="observation-ligne">
          {ligne === marquee && <span aria-hidden="true">◆ </span>}
          {T.ligneVisee(ligne)} <code>{source.split('\n')[ligne - 1]?.trim()}</code>
        </p>
      )}
      {raison && (
        <p id={id} className="observation-raison">
          {raison}
        </p>
      )}
      {/* They keep the focus while they cannot answer. */}
      <div className="observation-boutons">
        <BoutonCarte
          className="bouton-principal"
          inactif={!possible || ligne === null}
          absent={absent}
          aria-describedby={raison ? id : undefined}
          onClick={() => onObserver(ligne)}
        >
          {ligne === null ? T.observerUneLigne : T.observer(ligne)}
        </BoutonCarte>
        {onPas && (
          <button
            ref={refPas}
            type="button"
            className="bouton bouton-bordure"
            aria-disabled={sansPas ? 'true' : undefined}
            aria-describedby={sansPas && raison ? id : undefined}
            onKeyDown={sansRepetition}
            onClick={sansPas ? undefined : onPas}
          >
            {T.pasAPas}
          </button>
        )}
      </div>
    </div>
  );
}

// What the view says of an observation on the board: { etat (the line that tells what the
// list is), messages }. etat of observation.mjs, or null. mots: TEXTES_BUS, or its serie.
export function direObservation(etat, mots = T) {
  if (!etat) return { etat: null, messages: [] };
  const { ligne, passage, phase, capture, echanges, probleme } = etat;
  const messages = [];
  // How long the capture lasted, in ms: its points, not the time until the marks stopped it.
  const ms = capture && Math.round((capture.points * 1000) / capture.frequence);
  if (probleme) messages.push(mots.problemes[probleme](ligne, ms));
  // One of the two is enough.
  if (echanges.some((e) => e.coupe)) messages.push(mots.coupee);
  else if (etat.incomplete) messages.push(mots.incomplete);
  if (mots.apresDouteux && echanges.some((e) => e.douteux)) messages.push(mots.apresDouteux);
  if (etat.sansFin && echanges.length) messages.push(mots.finNonVue);
  if (etat.memoireApres) messages.push(mots.memoireApres);
  let dit = null;
  if (echanges.length) dit = mots.mesure(ligne, passage, echanges.length, etat.sansFin);
  else if (phase !== 'finie' && !capture && !probleme) dit = mots.attente(ligne);
  return { etat: dit, messages };
}

// What the view says of the exchanges of the simulator: { vide (without any), messages }.
// mots: TEXTES_BUS, or its serie for the messages of the serial line.
export function direSimulation({ liste, oublies, observe, sansFin }, marche, mots = T) {
  const messages = [];
  const vus = liste.some((e) => e.pendant);
  if (observe?.refusee) messages.push(T.problemes.refus(observe.ligne));
  // Some may have been forgotten: nothing is said of them then.
  else if (observe && marche === 'fini' && liste.length && !oublies && !vus) {
    // Without its end, it may have made some after those that are placed.
    messages.push((sansFin ? mots.ligneNonReperee : mots.videLigne)(observe.ligne));
  }
  if (sansFin && vus && observe) messages.push(mots.finNonVue);
  const vide = { avant: mots.vide, encours: mots.videEnCours, fini: mots.videFini }[marche];
  return { vide, messages };
}

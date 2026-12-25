// The observation of a line of main.py: what picks it above the exchanges, and what says
// what was seen (observation/observation.mjs).
import { useId } from 'react';
import { ligneObservable, nomPris } from '../observation/marques.mjs';
import { FICHIER_PRINCIPAL } from '../projet/principal.mjs';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';

// The line that « observer » would take, or why there is none. surPrincipal: main.py is on
// screen, with its cursor on the line curseur.
function viser(fichiers, source, curseur, surPrincipal) {
  if (nomPris(fichiers)) return { ligne: null, raison: T.problemes.nom() };
  if (!surPrincipal) return { ligne: null, raison: T.seulementMain };
  const { ligne, refus } = ligneObservable(source, curseur);
  if (refus === 'aucune') return { ligne: null, raison: T.aucuneInstruction };
  // With a syntax error, the run tells it.
  return { ligne: ligne ?? curseur, raison: null };
}

// fichiers: those of the project; marquee: the line that has the mark, or null; possible:
// Essayer is. onObserver(ligne).
export function BarreObservation({
  fichiers,
  curseur,
  surPrincipal,
  marquee,
  possible,
  onObserver,
}) {
  const id = useId();
  const source = fichiers.find((f) => f.nom === FICHIER_PRINCIPAL)?.contenu ?? '';
  const { ligne, raison } = viser(fichiers, source, curseur, surPrincipal);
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
      <button
        type="button"
        className="bouton bouton-principal observation-bouton"
        disabled={!possible || ligne === null}
        aria-describedby={raison ? id : undefined}
        onClick={() => onObserver(ligne)}
      >
        {ligne === null ? T.observerUneLigne : T.observer(ligne)}
      </button>
    </div>
  );
}

// What the view says of an observation on the board: { etat (the line that tells what the
// list is), messages }. etat of observation.mjs, or null.
export function direObservation(etat) {
  if (!etat) return { etat: null, messages: [] };
  const { ligne, passage, phase, capture, echanges, probleme } = etat;
  const messages = [];
  // How long the capture lasted, in ms: its points, not the time until the marks stopped it.
  const ms = capture && Math.round((capture.points * 1000) / capture.frequence);
  if (probleme) messages.push(T.problemes[probleme](ligne, ms));
  // One of the two is enough.
  if (echanges.some((e) => e.coupe)) messages.push(T.coupee);
  else if (etat.incomplete) messages.push(T.incomplete);
  if (etat.sansFin && echanges.length) messages.push(T.finNonVue);
  if (etat.memoireApres) messages.push(T.memoireApres);
  let dit = null;
  if (echanges.length) dit = T.mesure(ligne, passage, echanges.length, etat.sansFin);
  else if (phase !== 'finie' && !capture && !probleme) dit = T.attente(ligne);
  return { etat: dit, messages };
}

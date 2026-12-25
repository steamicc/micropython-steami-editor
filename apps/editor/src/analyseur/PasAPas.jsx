// The step by step of the simulator, in the I²C view: the next line, the orders, the variables
// and the exchanges of the line that has just run.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { Echanges } from './Echanges.jsx';
import { sansRepetition } from './touches.mjs';

// A program that stops again sooner is not said to go on: nothing flickers, nothing is read out
// between two steps.
const DELAI_AVANCE_MS = 300;

// The program runs, and for long enough to say it. Before the first stop, at once.
function useAvance({ arrete, ligne }) {
  const [long, setLong] = useState(false);
  if (long && arrete) setLong(false);
  useEffect(() => {
    if (arrete) return undefined;
    const minuterie = setTimeout(() => setLong(true), DELAI_AVANCE_MS);
    return () => clearTimeout(minuterie);
  }, [arrete]);
  return !arrete && (long || ligne === null);
}

// It stays focusable while it cannot answer.
function Ordre({ inactif, className = 'bouton', onClick, children }) {
  return (
    <button
      type="button"
      className={className}
      aria-disabled={inactif || undefined}
      onKeyDown={sansRepetition}
      onClick={inactif ? undefined : onClick}
    >
      {children}
    </button>
  );
}

// retour: the button that starts a step by step, which takes the focus when the orders go away
// with it.
function Commandes({ pas, avance, onEtape, onContinuer, onPause, onArreter, retour }) {
  const rangee = useRef(null);
  useLayoutEffect(() => {
    const e = rangee.current;
    const bouton = retour.current;
    return () => {
      if (e.contains(document.activeElement)) bouton?.focus();
    };
  }, [retour]);
  return (
    <div className="pas-commandes" ref={rangee}>
      <Ordre className="bouton bouton-principal" inactif={avance} onClick={onEtape}>
        {T.etapeSuivante}
      </Ordre>
      <Ordre
        className="bouton pas-reprise"
        // Before the first stop, there is nothing to pause.
        inactif={pas.ligne === null}
        onClick={avance ? onPause : onContinuer}
      >
        {avance && pas.ligne !== null ? T.mettreEnPause : T.continuer}
      </Ordre>
      <Ordre onClick={onArreter}>{TEXTES.arreter}</Ordre>
    </div>
  );
}

function Variables({ variables, total }) {
  return (
    <div className="pas-variables">
      <table>
        <caption>{T.variables}</caption>
        <tbody>
          {variables.map(({ nom, texte, change }) => (
            <tr key={nom} data-change={change || undefined}>
              <th scope="row">
                <code>{nom}</code>
              </th>
              <td>
                {/* The texts come from the program: React shows them as text. */}
                <code>{texte}</code>
                {change && <span className="pas-changee"> ({T.changee})</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {variables.length === 0 && <p>{T.aucuneVariable}</p>}
      {total > variables.length && <p>{T.autresVariables(total - variables.length)}</p>}
    </div>
  );
}

// The line that has just run, with its exchanges.
function EchangesDeLaLigne({ ligne, echanges, avant }) {
  return (
    <div className="pas-echanges">
      <h3>{T.echangesLigne(ligne)}</h3>
      <Echanges
        // Those of another stop: nothing is chosen.
        key={avant}
        liste={echanges}
        oublies={avant}
        vide={T.aucunEchangeLigne(ligne)}
      />
    </div>
  );
}

// pas: simulateur.pas, or null. programme: { source (main.py as launched), change (main.py is
// not that any more) }. It is always there, empty without a step by step: a live region added
// with its text is not announced.
export function PasAPas({ pas, programme, ...ordres }) {
  const enPas = pas && !pas.refus ? pas : null;
  const avance = useAvance(enPas ?? { arrete: true, ligne: null });
  let dit = '';
  if (pas?.refus) dit = pas.refus === 'nom' ? T.pasRefus.nom() : T.pasRefus.marques;
  else if (enPas) dit = avance ? T.programmeAvance : T.prochaineLigne(enPas.ligne);
  const code = enPas && !avance && programme?.source.split('\n')[enPas.ligne - 1]?.trim();
  return (
    <div className={pas ? (enPas ? 'pas' : 'pas pas-refuse') : 'pas-absent'}>
      <div className="pas-tete">
        <p role="status">{dit}</p>
        {code && <code>{code}</code>}
      </div>
      {enPas && <Commandes pas={enPas} avance={avance} {...ordres} />}
      <p className="pas-change" role="status">
        {enPas && programme?.change ? T.programmeChange : ''}
      </p>
      {enPas && (
        <div className="pas-corps">
          <Variables variables={enPas.variables} total={enPas.total} />
          {enPas.precedente !== null && (
            <EchangesDeLaLigne
              ligne={enPas.precedente}
              echanges={enPas.echanges}
              avant={enPas.avant}
            />
          )}
        </div>
      )}
    </div>
  );
}

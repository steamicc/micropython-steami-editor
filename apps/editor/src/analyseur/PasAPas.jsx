// The step by step of the simulator, in the I²C view: the next line, the orders, the variables
// and the exchanges since the stop before; then the same at the end of the program.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { Echanges } from './Echanges.jsx';
import { dansFonction } from './fonction.mjs';
import { titreDesEchanges } from './lignes.mjs';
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
function Ordre(proprietes) {
  const { ref, inactif, className = 'bouton bouton-bordure', onClick, children } = proprietes;
  return (
    <button
      ref={ref}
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
// with it; premier: the first order, for the focus that comes back from another view.
// demandee: a pause has been asked, and the program has not stopped yet.
function Commandes(proprietes) {
  const { pas, avance, demandee, onEtape, onContinuer, onPause, onArreter, retour } = proprietes;
  const { premier } = proprietes;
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
      <Ordre ref={premier} className="bouton bouton-principal" inactif={avance} onClick={onEtape}>
        {T.etapeSuivante}
      </Ordre>
      <Ordre
        className="bouton bouton-bordure pas-reprise"
        // Before the first stop, there is nothing to pause.
        inactif={pas.ligne === null || demandee}
        onClick={avance ? onPause : onContinuer}
      >
        {avance && pas.ligne !== null ? T.mettreEnPause : T.continuer}
      </Ordre>
      <Ordre onClick={onArreter}>{TEXTES.arreter}</Ordre>
    </div>
  );
}

// The rows that have just changed are brought into view, or the first one when they do not hold
// together. Only the boxes of the variables move: the orders stay under the pointer.
function montrerChangees(boite) {
  const rangs = boite.querySelectorAll('tr[data-change]');
  if (rangs.length === 0) return;
  const [premier, dernier] = [rangs[0], rangs[rangs.length - 1]];
  const { bottom } = dernier.getBoundingClientRect();
  const hauteur = bottom - premier.getBoundingClientRect().top;
  // With the title, when they hold under it. On a narrow screen the view is lower than the box.
  const vue = (boite.closest('.observation-vue') ?? boite).getBoundingClientRect();
  const fond = Math.min(boite.getBoundingClientRect().bottom, vue.bottom);
  if (bottom + boite.scrollTop <= fond) boite.scrollTop = 0;
  if (hauteur <= boite.clientHeight - hauteurNote(boite)) montrerRang(dernier, boite);
  montrerRang(premier, boite);
}
// The note stays over the rows that scroll.
const hauteurNote = (boite) => boite.querySelector('.pas-note')?.offsetHeight ?? 0;
function montrerRang(rang, boite) {
  for (const cadre of [boite, boite.closest('.pas-corps')]) {
    if (!cadre) continue;
    const { top, bottom } = rang.getBoundingClientRect();
    const vu = cadre.getBoundingClientRect();
    const haut = vu.top + (cadre === boite ? hauteurNote(boite) : 0);
    if (bottom > vu.bottom) cadre.scrollTop += bottom - vu.bottom;
    else if (top < haut) cadre.scrollTop -= haut - top;
  }
}

// enFonction: the line is in a function, whose variables are not all there.
function Variables({ variables, total, enFonction }) {
  const boite = useRef(null);
  const titre = useId();
  useLayoutEffect(() => montrerChangees(boite.current), [variables]);
  return (
    <div className="pas-variables" ref={boite}>
      {/* Not a caption: the note goes between the title and the rows, and stays over them. */}
      <h3 id={titre}>{T.variables}</h3>
      {enFonction && <p className="pas-note">{T.dansFonction}</p>}
      <table aria-labelledby={titre}>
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
      {variables.length === 0 && !enFonction && <p>{T.aucuneVariable}</p>}
      {total > variables.length && <p>{T.autresVariables(total - variables.length)}</p>}
    </div>
  );
}

// On a narrow screen the variables are above, and what an exchange says would be out of view.
function montrerEchanges() {
  const bloc = document.querySelector('.pas-echanges');
  const cadre = bloc.closest('.pas-corps');
  cadre.scrollTop += bloc.getBoundingClientRect().top - cadre.getBoundingClientRect().top;
}

// Of simulateur.pas, or of simulateur.bilan.
function EchangesDuPas({ precedente, echanges, avant, tronques }) {
  const { titre, plusieurs } = titreDesEchanges(echanges, precedente);
  return (
    <div className="pas-echanges">
      <div className="pas-echanges-titre">
        <h3>{titre}</h3>
        {echanges.length > 0 && <p>{T.nombreEchanges(echanges.length, tronques)}</p>}
      </div>
      <Echanges
        // Those of another stop: nothing is chosen.
        key={avant}
        liste={echanges}
        oublies={avant}
        vide={T.aucunEchangeEtape}
        sources={plusieurs}
        surChoix={montrerEchanges}
        // The request comes first: the list is read from there.
        debut
      />
    </div>
  );
}

// The orders given while the program cannot take them: « Continuer » is kept for the next stop,
// a pause is said to be asked. A step is not queued.
function useOrdres(pas, { onContinuer, onPause }) {
  // Read only when the program stops: nothing to draw again.
  const voulu = useRef(false);
  const [demandee, setDemandee] = useState(false);
  const arrete = Boolean(pas?.arrete);
  // That run is over, or another one has started: nothing is kept for it.
  const perdu = !pas || pas.ligne === null;
  if (demandee && (arrete || perdu)) setDemandee(false);
  useEffect(() => {
    const garde = voulu.current && arrete;
    if (arrete || perdu) voulu.current = false;
    if (garde) onContinuer();
  }, [arrete, perdu, onContinuer]);
  return {
    demandee,
    onContinuer() {
      if (arrete) onContinuer();
      else voulu.current = true;
    },
    onPause() {
      voulu.current = false;
      setDemandee(true);
      onPause();
    },
  };
}

// What a step by step keeps while its view does not show: whether the program is said to run,
// and the orders that wait for its stop. pas: simulateur.pas, or null. To call where it outlives
// the tab of PasAPas, which takes what it gives as suivi.
export function useSuiviDuPas(pas, { onContinuer, onPause }) {
  const enPas = pas && !pas.refus ? pas : null;
  const avance = useAvance(enPas ?? { arrete: true, ligne: null });
  return { avance, ...useOrdres(enPas, { onContinuer, onPause }) };
}

// What ends the program without an error, wherever it is.
const SORTIE = /\bSystemExit\b|\b(exit|reset|deepsleep)\s*\(/;

// pas: simulateur.pas, or null. bilan: simulateur.bilan while it is about main.py as it is, or
// null. programme: { source (main.py as launched), change (main.py is not that any more, or
// another project is on screen) }. Its head is always there, empty without a step by step: a live
// region added with its text is not announced.
export function PasAPas({ pas, bilan, programme, suivi, ...ordres }) {
  const enPas = pas && !pas.refus ? pas : null;
  const vu = enPas ?? (pas ? null : bilan);
  const { avance, demandee, ...reprise } = suivi;
  let dit = '';
  if (pas?.refus) dit = pas.refus === 'nom' ? T.pasRefus.nom() : T.pasRefus.marques;
  else if (enPas && avance) dit = demandee ? T.pauseDemandee : T.programmeAvance;
  else if (enPas) dit = T.prochaineLigne(enPas.ligne);
  else if (vu) dit = vu.erreur ? T.finErreur : T.finProgramme;
  const texteDe = (n) => programme?.source.split('\n')[n - 1] ?? '';
  const code = enPas && !avance && texteDe(enPas.ligne).trim();
  // At the end, only an error or an exit may have left a function.
  const sorti = vu && (vu.erreur || SORTIE.test(texteDe(vu.precedente)));
  const ligne = enPas ? enPas.ligne : sorti ? vu.precedente : null;
  const enFonction = Boolean(ligne && programme) && dansFonction(programme.source, ligne);
  // On a narrow and low panel, the bar above leaves its room to the step by step, once.
  const racine = useRef(null);
  const commence = Boolean(enPas);
  useLayoutEffect(() => {
    if (!commence) return;
    const cadre = racine.current.parentElement;
    cadre.scrollTop +=
      racine.current.getBoundingClientRect().top - cadre.getBoundingClientRect().top;
  }, [commence]);
  return (
    <div ref={racine} className={vu ? 'pas' : pas ? 'pas pas-refuse' : 'pas-absent'}>
      <div className="pas-tete">
        <p role="status">{dit}</p>
        {code && <code>{code}</code>}
      </div>
      {enPas && (
        <Commandes pas={enPas} avance={avance} demandee={demandee} {...ordres} {...reprise} />
      )}
      <p className="pas-change" role="status">
        {enPas && programme?.change ? T.programmeChange : ''}
      </p>
      {vu && (
        <div className="pas-corps">
          <Variables variables={vu.variables} total={vu.total} enFonction={enFonction} />
          {vu.precedente !== null && <EchangesDuPas {...vu} />}
        </div>
      )}
    </div>
  );
}

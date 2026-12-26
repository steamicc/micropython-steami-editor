import { memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { TEXTES_SIMULATEUR as TEXTES } from '../../textes/simulateur.fr.mjs';
import { useAppuis, useGestes } from '../useAppuis.js';
import { creerAiguille } from './aiguille.mjs';
import { Led } from '../Led.jsx';
import { ledsDe, ledsEcrites } from './leds.mjs';
import { dedans, valeurEcrite } from './panneau.mjs';

const T = TEXTES.simulateurExtensions;

const Chevron = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
    <path d="M3 1l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

const Erreur = ({ id, texte }) => (
  <p id={id} className="ext-erreur" role="alert">
    {texte}
  </p>
);

// What describes a field: its help, its error.
const decritPar = (...ids) => ids.filter(Boolean).join(' ') || undefined;

// A field alone, on the line of its label: each change is told.
function Champ({ c, appareil }) {
  const id = useId();
  const erreur = appareil.erreur(c.id);
  return (
    <>
      <div className="ext-ligne">
        <label htmlFor={id}>{c.nom}</label>
        <input
          id={id}
          className="ext-champ"
          type="text"
          autoComplete="off"
          value={c.valeur}
          aria-invalid={erreur !== null}
          aria-describedby={decritPar(c.aide && `${id}-aide`, erreur && `${id}-erreur`)}
          onChange={(e) => appareil.agir(c.id, e.target.value)}
        />
      </div>
      {erreur && <Erreur id={`${id}-erreur`} texte={erreur} />}
      {c.aide && (
        <p id={`${id}-aide`} className="ext-aide">
          {c.aide}
        </p>
      )}
    </>
  );
}

// A field with its button, and the options of what it sends: told with the button, or Enter.
function Envoi({ c, appareil, appuis }) {
  const id = useId();
  const champ = useRef(null);
  const erreur = appareil.erreur(c.id);
  const envoyer = (e) => {
    e.preventDefault();
    appareil.agir(c.id, c.valeur);
    champ.current.focus();
  };
  return (
    // The error is of what was sent, not of what is being written, an option included.
    <form className="ext-envoi" onSubmit={envoyer} onChange={() => appareil.oublierErreur(c.id)}>
      <label htmlFor={id}>{c.nom}</label>
      <div className="ext-ligne">
        <input
          id={id}
          ref={champ}
          className="ext-champ"
          type="text"
          autoComplete="off"
          value={c.valeur}
          aria-invalid={erreur !== null}
          aria-describedby={decritPar(c.aide && `${id}-aide`, erreur && `${id}-erreur`)}
          onChange={(e) => appareil.ecrire(c.id, e.target.value)}
        />
        <button type="submit" className="simu-action" aria-label={c.nomBouton ?? undefined}>
          {c.bouton}
        </button>
      </div>
      {erreur && <Erreur id={`${id}-erreur`} texte={erreur} />}
      {c.aide && (
        <p id={`${id}-aide`} className="ext-aide">
          {c.aide}
        </p>
      )}
      <Controles controles={dedans(c)} appareil={appareil} appuis={appuis} />
    </form>
  );
}

// A number: that of the extension, until the pupil writes one. Only a right one is told.
function Nombre({ c, appareil }) {
  const id = useId();
  const [saisi, setSaisi] = useState(null);
  const lire = (texte) => (texte === '' ? NaN : Number(texte));
  const phrase = { entier: T.entier, bornes: T.nombre }[
    saisi === null ? null : appareil.refus(c.id, lire(saisi))
  ];
  const erreur = phrase ? phrase(c.min, c.max) : appareil.erreur(c.id);
  const changer = (texte) => {
    setSaisi(texte);
    appareil.agir(c.id, lire(texte));
  };
  return (
    <>
      <div className="ext-ligne ext-nombre">
        <label htmlFor={id}>{c.nom}</label>
        <input
          id={id}
          className="ext-champ"
          type="number"
          min={c.min}
          max={c.max}
          step={c.pas}
          value={saisi ?? c.valeur}
          aria-invalid={erreur !== null}
          aria-describedby={decritPar(c.aide && `${id}-aide`, erreur && `${id}-erreur`)}
          onChange={(e) => changer(e.target.value)}
          onBlur={() => setSaisi(null)}
        />
        {c.unite}
      </div>
      {erreur && <Erreur id={`${id}-erreur`} texte={erreur} />}
      {c.aide && (
        <p id={`${id}-aide`} className="ext-aide">
          {c.aide}
        </p>
      )}
    </>
  );
}

function Curseur({ c, appareil }) {
  const id = useId();
  const texte = valeurEcrite(c);
  return (
    <div className="simu-reglage ext-curseur">
      <label htmlFor={id} className="simu-voisin-nom">
        {c.nom}
      </label>
      <span className="simu-valeur" aria-hidden="true">
        {texte}
      </span>
      <input
        id={id}
        type="range"
        min={c.min}
        max={c.max}
        step={c.pas}
        value={c.valeur}
        aria-valuetext={texte}
        onChange={(e) => appareil.agir(c.id, e.target.valueAsNumber)}
      />
    </div>
  );
}

function Bouton({ c, appareil }) {
  const erreur = appareil.erreur(c.id);
  return (
    <>
      <button
        type="button"
        className="simu-action ext-bouton"
        aria-label={c.dit}
        onClick={() => appareil.agir(c.id, null)}
      >
        {c.nom}
      </button>
      {erreur && <Erreur texte={erreur} />}
    </>
  );
}

// Held while it is pressed, as A and B of the board.
function Touche({ c, appareil, appuis }) {
  const gestes = useGestes(c.id, appuis);
  const erreur = appareil.erreur(c.id);
  // Hidden or gone while it is held: nothing more would release it.
  useEffect(() => () => appuis.lacher(c.id), [appuis, c.id]);
  return (
    <>
      <button
        type="button"
        className="simu-action ext-bouton ext-touche"
        aria-label={c.dit}
        aria-pressed={c.valeur}
        // It would take the release of the pointer.
        onContextMenu={(e) => e.preventDefault()}
        {...gestes}
      >
        {c.nom}
      </button>
      {erreur && <Erreur texte={erreur} />}
    </>
  );
}

// One among several, all in view: the list may grow while it is read (devices found).
function Choix({ c, appareil }) {
  const nom = useId();
  const erreur = appareil.erreur(c.id);
  return (
    <fieldset className="ext-choix" aria-describedby={erreur ? `${nom}-erreur` : undefined}>
      <legend>{c.nom}</legend>
      <div className="ext-options">
        {c.liste.map((option) => (
          <label key={option.valeur}>
            <input
              type="radio"
              name={nom}
              value={option.valeur}
              checked={option.valeur === c.valeur}
              onChange={() => appareil.agir(c.id, option.valeur)}
            />
            {option.nom}
          </label>
        ))}
      </div>
      {erreur && <Erreur id={`${nom}-erreur`} texte={erreur} />}
    </fieldset>
  );
}

const Valeur = ({ c }) => (
  <p className="ext-valeur">
    {c.nom} : <strong>{valeurEcrite(c)}</strong>
  </p>
);

const sansMouvement = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// A half circle, from min on the left to max on the right. What is written is the value; the needle
// goes there at its speed.
function Cadran({ c }) {
  const cadre = useRef(null);
  const trait = useRef(null);
  const aiguille = useRef(null);
  const { min, max, valeur, vitesse } = c;
  const ecrite = valeurEcrite(c);
  useLayoutEffect(() => {
    const creee = creerAiguille({
      dessiner: (part) =>
        trait.current.setAttribute('transform', `rotate(${Number((180 * part).toFixed(2))} 50 50)`),
    });
    aiguille.current = creee;
    // Folded, in another tab, or scrolled away: not seen.
    const vue = new IntersectionObserver((vues) => creee.montrer(vues.at(-1).isIntersecting));
    vue.observe(cadre.current);
    return () => {
      vue.disconnect();
      creee.fermer();
    };
  }, []);
  useLayoutEffect(() => {
    const etendue = max - min;
    const allure = vitesse === null || sansMouvement() ? null : vitesse / etendue;
    aiguille.current.viser((valeur - min) / etendue, allure);
  }, [min, max, valeur, vitesse]);
  return (
    <div
      ref={cadre}
      className="ext-cadran"
      role="meter"
      aria-label={c.nom}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={valeur}
      aria-valuetext={c.repos ? T.cadranRepos(ecrite) : ecrite}
      data-repos={c.repos || undefined}
    >
      <span>{c.nom}</span>
      <svg viewBox="0 0 100 58" aria-hidden="true">
        <path className="ext-cadran-fond" d="M8 50A42 42 0 0 1 92 50" />
        <path className="ext-cadran-reperes" d="M5 50h6M50 5v6M89 50h6" />
        <g ref={trait} className="ext-aiguille">
          <path d="M17 50h33" />
          <circle cx="50" cy="50" r="5" />
        </g>
      </svg>
      <span>
        <strong>{ecrite}</strong>
        {c.repos && ' '}
        {c.repos && <span className="ext-cadran-repos">{T.repos}</span>}
      </span>
    </div>
  );
}

// What holds the LEDs: a ring, or a bar for each line of a strip.
function Support({ forme, largeur, hauteur, leds }) {
  if (forme === 'anneau') {
    const r = hauteur / 2 - leds[0].y;
    return <circle cx={largeur / 2} cy={hauteur / 2} r={r} strokeWidth="22" />;
  }
  const barres = leds.map(({ x, y }, i) => (y === leds[i - 1]?.y ? `H${x}` : `M${x} ${y}h0`));
  return <path d={barres.join('')} strokeWidth="22" />;
}

// One drawing for all of them, as large as their number asks for. Its sentence is read, never
// announced: a program may change it many times a second.
const Leds = memo(function Leds({ c }) {
  const { largeur, hauteur, leds } = ledsDe(c);
  return (
    <svg
      className="ext-leds"
      width={largeur}
      height={hauteur}
      viewBox={`0 0 ${largeur} ${hauteur}`}
      role="img"
      aria-label={ledsEcrites(c)}
    >
      <Support forme={c.forme} largeur={largeur} hauteur={hauteur} leds={leds} />
      {leds.map(({ x, y, couleur }, i) => (
        <Led key={i} x={x} y={y} couleur={couleur} />
      ))}
    </svg>
  );
});

// The newest at the bottom, always in view.
function Journal({ c, appareil }) {
  const id = useId();
  const liste = useRef(null);
  const messages = appareil.messages(c.id);
  useEffect(() => {
    liste.current.scrollTop = liste.current.scrollHeight;
  }, [messages]);
  return (
    <>
      <p id={id} className="ext-titre">
        {c.nom}
      </p>
      <div
        ref={liste}
        className="ext-messages"
        role="log"
        aria-live="polite"
        aria-labelledby={id}
        tabIndex={0}
      >
        {messages.length === 0 && c.vide && <p>{c.vide}</p>}
        {messages.map(({ cle, de, texte, envoye }) => {
          const auteur = de ?? (envoye ? T.envoye : null);
          return (
            <p key={cle} className={envoye ? 'ext-envoye' : undefined}>
              {auteur && <span className="ext-de">{auteur}</span>}
              {auteur && ' '}
              {texte}
            </p>
          );
        })}
      </div>
    </>
  );
}

function Groupe({ c, appareil, appuis }) {
  const id = useId();
  return (
    <>
      <button
        type="button"
        className="simu-deplier ext-deplier"
        aria-expanded={c.valeur}
        aria-controls={id}
        onClick={() => appareil.agir(c.id, !c.valeur)}
      >
        <Chevron />
        {c.nom}
      </button>
      <div id={id} hidden={!c.valeur}>
        <Controles controles={dedans(c)} appareil={appareil} appuis={appuis} />
      </div>
    </>
  );
}

// Always there: a screen reader tells what comes in it.
const Ligne = ({ c }) => (
  <p className="ext-texte" aria-live="polite">
    {c.texte}
  </p>
);

const COMPOSANTS = {
  champ: ({ c, appareil, appuis }) =>
    c.bouton ? (
      <Envoi c={c} appareil={appareil} appuis={appuis} />
    ) : (
      <Champ c={c} appareil={appareil} />
    ),
  nombre: Nombre,
  curseur: Curseur,
  bouton: Bouton,
  touche: Touche,
  choix: Choix,
  valeur: Valeur,
  cadran: Cadran,
  leds: ({ c }) => <Leds c={c} />,
  journal: Journal,
  ligne: Ligne,
  groupe: Groupe,
};

// nommer(control): { nom }, for a row that shows several panels (kitA/ModuleKitA.jsx): what is said
// in place of the name that its description gives; { dit }, of a button: said only, not written.
export function Controles({ controles, appareil, appuis, nommer = null }) {
  return controles.map((c) => {
    if (!c.visible) return null;
    const Composant = COMPOSANTS[c.type];
    const dit = nommer ? { ...c, ...nommer(c) } : c;
    return <Composant key={c.id} c={dit} appareil={appareil} appuis={appuis} />;
  });
}

// The panel that an extension describes (controle.mjs), drawn by the editor: its texts are
// texts, never HTML. appareil: see appareil.mjs.
export function PanneauExtension({ appareil }) {
  const panneau = useRef(null);
  const actif = useRef(null); // the control that has the focus
  const appuyer = useCallback((id) => appareil.agir(id, true), [appareil]);
  const relacher = useCallback((id) => appareil.agir(id, false), [appareil]);
  const { appuis } = useAppuis(appuyer, relacher);
  // It may hide the control that was just used: the focus stays in the panel, where Tab goes on
  // from.
  useLayoutEffect(() => {
    if (!actif.current || actif.current.isConnected) return;
    actif.current = null;
    if (document.activeElement === document.body) panneau.current.focus({ preventScroll: true });
  });
  return (
    <div
      ref={panneau}
      className="ext-panneau"
      tabIndex={-1}
      onFocus={(e) => (actif.current = e.target)}
      onBlur={() => (actif.current = null)}
    >
      <Controles controles={appareil.controles} appareil={appareil} appuis={appuis} />
    </div>
  );
}

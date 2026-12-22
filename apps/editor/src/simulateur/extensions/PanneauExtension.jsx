import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { TEXTES } from '../../textes/fr.mjs';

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
function Envoi({ c, appareil }) {
  const id = useId();
  const champ = useRef(null);
  const erreur = appareil.erreur(c.id);
  const envoyer = (e) => {
    e.preventDefault();
    appareil.agir(c.id, c.valeur, { envoyer: true });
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
      <Controles controles={c.options} appareil={appareil} />
    </form>
  );
}

// A number: that of the extension, until the pupil writes one. Only a right one is told.
function Nombre({ c, appareil }) {
  const id = useId();
  const [saisi, setSaisi] = useState(null);
  const entier = [c.min, c.max, c.pas].every(Number.isInteger);
  const juste = (texte) => {
    const n = Number(texte);
    return texte !== '' && n >= c.min && n <= c.max && (!entier || Number.isInteger(n));
  };
  const faux = saisi !== null && !juste(saisi);
  const erreur = faux ? (entier ? T.entier : T.nombre)(c.min, c.max) : appareil.erreur(c.id);
  const changer = (texte) => {
    setSaisi(texte);
    if (juste(texte)) appareil.agir(c.id, Number(texte));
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
  const decimales = String(c.pas).split('.')[1]?.length ?? 0;
  const nombre = c.valeur.toFixed(decimales).replace('.', ',').replace('-', '−');
  const texte = c.unite ? `${nombre} ${c.unite}` : nombre;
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
        onClick={() => appareil.agir(c.id, null)}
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
    {c.nom} : <strong>{[c.valeur, c.unite].filter(Boolean).join(' ')}</strong>
  </p>
);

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

function Groupe({ c, appareil }) {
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
        <Controles controles={c.contenu} appareil={appareil} />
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
  champ: ({ c, appareil }) =>
    c.bouton ? <Envoi c={c} appareil={appareil} /> : <Champ c={c} appareil={appareil} />,
  nombre: Nombre,
  curseur: Curseur,
  bouton: Bouton,
  choix: Choix,
  valeur: Valeur,
  journal: Journal,
  ligne: Ligne,
  groupe: Groupe,
};

function Controles({ controles, appareil }) {
  return controles.map((c) => {
    if (!c.visible) return null;
    const Composant = COMPOSANTS[c.type];
    return <Composant key={c.id} c={c} appareil={appareil} />;
  });
}

// The panel that an extension describes (controle.mjs), drawn by the editor: its texts are
// texts, never HTML. appareil: see appareil.mjs.
export function PanneauExtension({ appareil }) {
  const panneau = useRef(null);
  const actif = useRef(null); // the control that has the focus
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
      <Controles controles={appareil.controles} appareil={appareil} />
    </div>
  );
}

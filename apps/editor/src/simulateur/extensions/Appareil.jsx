import { useId, useLayoutEffect, useRef } from 'react';
import { TEXTES_SIMULATEUR as TEXTES } from '../../textes/simulateur.fr.mjs';
import { PanneauExtension } from './PanneauExtension.jsx';

const J = TEXTES.simulateurJacdac;
const V = TEXTES.simulateurVoisins;
const E = TEXTES.simulateurExtensions;

// The distance to a board or a device, from 10 cm to 10 m. libelle: a shorter
// label, when the name is just above; children: beside the label.
export function Distance({ voisin, nom, libelle, simulateur, idEtat, children }) {
  const id = useId();
  const texte = V.metres(voisin.distance);
  return (
    <>
      <span className="simu-voisin-nom">
        <label htmlFor={id}>{libelle ?? V.distance(nom)}</label>
        {children}
      </span>
      <span className="simu-valeur" aria-hidden="true">
        {texte}
      </span>
      <input
        id={id}
        type="range"
        min={0.1}
        max={10}
        step={0.1}
        value={voisin.distance}
        aria-label={V.distance(nom)}
        aria-valuetext={texte}
        aria-describedby={voisin.connectee ? idEtat : undefined}
        onChange={(e) => simulateur.reglerDistance(voisin.adresse, e.target.valueAsNumber)}
      />
    </>
  );
}

// By Bluetooth, to the board of this tab.
export const Connectee = ({ id, texte = V.connectee }) => (
  <span id={id} className="simu-voisin-connectee">
    {texte}
  </span>
);

export const Croix = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
    <path d="M2 2l8 8M10 2l-8 8" fill="none" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

// Why its extension is stopped, with the message for its author, and how to start it again.
function Arret({ appareil, nom }) {
  const { cause, detail, ligne } = appareil.arret;
  return (
    <>
      <div role="alert">
        <p className="ext-erreur">{E.arrets[cause]}</p>
        {detail && <p className="ext-detail">{ligne === null ? detail : E.ligne(ligne, detail)}</p>}
      </div>
      <button
        type="button"
        className="simu-action"
        aria-label={E.relancer.nom(nom)}
        onClick={() => appareil.relancer()}
      >
        {E.relancer.texte}
      </button>
    </>
  );
}

// Of an extension that the pupil has added: whose code it is, and how to have its last version.
function Origine({ origine, nom, onRecharger }) {
  const action = origine.genre === 'depot' ? E.mettreAJour : E.recharger;
  return (
    <div className="simu-origine">
      <p>
        {E.personnelle} <span className="simu-lieu">{origine.lieu}</span>
      </p>
      <button
        type="button"
        className="simu-action"
        aria-label={action.nom(nom)}
        onClick={onRecharger}
      >
        {action.texte}
      </button>
    </div>
  );
}

function Brancher({ appareil, module: { cle, branche }, nom }) {
  const action = branche ? J.debrancher : J.brancher;
  return (
    <button
      type="button"
      className="simu-action"
      aria-label={action.nom(nom)}
      onClick={() => appareil.brancherModule(cle, !branche)}
    >
      {action.texte}
    </button>
  );
}

// The Jacdac modules of a device, each with its button, as those of kit A. seul: the only one, that
// has the name of the device, already written above. suffixe(name): with the name of the device,
// when there are two of this kind.
function Modules({ appareil, seul, nom, suffixe }) {
  if (seul) {
    return (
      <div className="simu-actions">
        <Brancher appareil={appareil} module={seul} nom={nom} />
      </div>
    );
  }
  const { modules } = appareil;
  // The author may give the same name twice.
  const nomDe = (module) => {
    const pareils = modules.filter((m) => m.nom === module.nom);
    return pareils.length > 1 ? V.numerote(module.nom, pareils.indexOf(module) + 1) : module.nom;
  };
  return (
    <ul className="simu-modules">
      {modules.map((module) => (
        <li key={module.cle} className="simu-module" data-identifie={module.identifie || undefined}>
          <p className="simu-module-nom">
            {module.branche ? nomDe(module) : J.debranche(nomDe(module))}
          </p>
          <Brancher appareil={appareil} module={module} nom={suffixe(nomDe(module))} />
        </li>
      ))}
    </ul>
  );
}

// A device added here: its settings fold, those that its extension describes. voisin: null as long
// as it has no radio, thus no distance. nom: the one it has here, with a number when there are two of
// its kind.
export function Appareil({
  appareil: { cle, nom: nomSimple, ouvert, origine, note, appareil },
  voisin,
  nom,
  simulateur,
  onRecharger,
  onRetirer,
}) {
  const id = useId();
  const rang = useRef(null);
  const actif = useRef(null); // what has the focus in the row
  // « Relancer », or a button of the panel that stops the extension, goes away with the focus: it
  // stays in the row, where Tab goes on from.
  useLayoutEffect(() => {
    if (!actif.current || actif.current.isConnected) return;
    actif.current = null;
    if (document.activeElement === document.body) {
      rang.current.querySelector('.simu-deplier').focus({ preventScroll: true });
    }
  });
  const { modules } = appareil;
  const seul = modules.length === 1 && modules[0].nom === nomSimple ? modules[0] : null;
  return (
    <li
      ref={rang}
      className="simu-appareil"
      data-identifie={seul?.identifie || undefined}
      onFocus={(e) => (actif.current = e.target)}
      onBlur={() => (actif.current = null)}
    >
      <div className="simu-appareil-tete">
        <button
          type="button"
          className="simu-deplier"
          aria-expanded={ouvert}
          aria-controls={id}
          onClick={() => simulateur.deplierAppareil(cle, !ouvert)}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M3 1l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
          {seul && !seul.branche ? J.debranche(nom) : nom}
        </button>
        {voisin?.connectee && <Connectee id={`${id}-etat`} texte={V.connexion} />}
        <button
          type="button"
          className="simu-retirer"
          aria-label={V.retirer(nom)}
          title={V.retirer(nom)}
          onClick={onRetirer}
        >
          <Croix />
        </button>
      </div>
      {origine && <Origine origine={origine} nom={nom} onRecharger={onRecharger} />}
      {origine && (
        <p className={note?.alerte ? 'ext-erreur' : 'ext-aide'} role="status">
          {note?.texte}
        </p>
      )}
      {appareil.etat === 'arret' && <Arret appareil={appareil} nom={nom} />}
      {modules.length > 0 && (
        <Modules
          appareil={appareil}
          seul={seul}
          nom={nom}
          suffixe={(module) => (nom === nomSimple ? module : J.moduleDe(module, nom))}
        />
      )}
      {voisin && (
        <div className="simu-reglage">
          <Distance
            voisin={voisin}
            nom={nom}
            libelle={V.distanceCourte}
            simulateur={simulateur}
            idEtat={`${id}-etat`}
          />
        </div>
      )}
      <div
        id={id}
        className="simu-appareil-reglages"
        role="group"
        aria-label={nom}
        hidden={!ouvert}
      >
        {appareil.etat === 'demarrage' && <p className="ext-aide">{E.demarrage}</p>}
        {appareil.etat === 'marche' && <PanneauExtension appareil={appareil} />}
      </div>
    </li>
  );
}

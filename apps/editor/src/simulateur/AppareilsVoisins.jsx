import { useEffect, useId, useRef, useState } from 'react';
import { MenuActions } from '../code/MenuActions.jsx';
import { TEXTES } from '../textes/fr.mjs';
import { nomsDesAppareils } from './appareils.mjs';
import { ordonner } from './extensions/catalogue.mjs';
import { choisirFichier } from './extensions/fichier.js';
import { PanneauExtension } from './extensions/PanneauExtension.jsx';
import { DISTANCE_DEFAUT } from './memoire.mjs';
import { useSuivi } from './useSuivi.js';

const V = TEXTES.simulateurVoisins;
const E = TEXTES.simulateurExtensions;

// The distance to a board or a device, from 10 cm to 10 m. libelle: a shorter
// label, when the name is just above; children: beside the label.
function Distance({ voisin, nom, libelle, simulateur, idEtat, children }) {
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
const Connectee = ({ id, texte = V.connectee }) => (
  <span id={id} className="simu-voisin-connectee">
    {texte}
  </span>
);

// The board of another tab.
function Carte({ voisin, simulateur }) {
  const idEtat = useId();
  return (
    <li className="simu-reglage">
      <Distance voisin={voisin} nom={voisin.nom} simulateur={simulateur} idEtat={idEtat}>
        {voisin.connectee && <Connectee id={idEtat} />}
      </Distance>
    </li>
  );
}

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

// A device added here: its settings fold, those that its extension describes.
function Appareil({
  appareil: { cle, ouvert, origine, note, appareil },
  voisin,
  nom,
  simulateur,
  onRecharger,
  onRetirer,
}) {
  const id = useId();
  return (
    <li className="simu-appareil">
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
          {nom}
        </button>
        {voisin.connectee && <Connectee id={`${id}-etat`} texte={V.connexion} />}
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
      <div className="simu-reglage">
        <Distance
          voisin={voisin}
          nom={nom}
          libelle={V.distanceCourte}
          simulateur={simulateur}
          idEtat={`${id}-etat`}
        />
      </div>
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

const Croix = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
    <path d="M2 2l8 8M10 2l-8 8" fill="none" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

// The address of a repository, that a teacher gives. onFermer(): given up, or added.
function FormulaireAdresse({ extensions, onFermer }) {
  const id = useId();
  const champ = useRef(null);
  const [adresse, setAdresse] = useState('');
  const { demande } = extensions;
  const erreur = demande?.etat === 'erreur';
  useEffect(() => champ.current.focus(), []);
  return (
    <form
      className="simu-adresse"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await extensions.ajouterParAdresse(adresse)) onFermer();
        else champ.current?.focus();
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        // Prevented: the panel open over the code stays (App.jsx).
        e.preventDefault();
        onFermer();
      }}
    >
      <label htmlFor={id}>{E.adresse}</label>
      <input
        id={id}
        ref={champ}
        className="ext-champ"
        type="text"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={adresse}
        aria-invalid={erreur}
        aria-describedby={`${id}-aide ${id}-etat`}
        onChange={(e) => {
          setAdresse(e.target.value);
          if (erreur) extensions.annuler();
        }}
      />
      <p id={`${id}-aide`} className="ext-aide">
        {E.aideAdresse}
      </p>
      <p id={`${id}-etat`} className={erreur ? 'ext-erreur' : undefined} role="status">
        {demande?.texte}
      </p>
      <div className="ext-ligne">
        <button type="submit" className="simu-action" aria-label={E.ajouter.nom}>
          {E.ajouter.texte}
        </button>
        <button type="button" className="simu-action" onClick={onFermer}>
          {E.annuler}
        </button>
      </div>
    </form>
  );
}

// What « + Ajouter » lists: the devices of the site, those of the pupil, then how to add one.
function actionsDuMenu({ extensions, noms, ajouter, onAdresse, onFichier }) {
  const libelle = (nom, utile, lieu) => (
    <>
      {nom}
      {lieu && <span className="simu-utile">{lieu}</span>}
      {utile && <span className="simu-utile">{V.utile}</span>}
    </>
  );
  const nomComplet = (nom, utile) => (utile ? V.nomUtile(nom) : nom);
  const site = ordonner(extensions.catalogue, noms).map(({ id, nom, utile }) => ({
    cle: id,
    nom: nomComplet(nom, utile),
    libelle: libelle(nom, utile),
    agir: () => ajouter(() => extensions.ajouterDuSite(id)),
  }));
  const mes = ordonner(extensions.mes, noms).map(({ cle, nom, lieu, utile }) => {
    const deux = nom === lieu ? nom : `${nom}, ${lieu}`;
    return {
      cle,
      nom: nomComplet(deux, utile),
      libelle: libelle(nom, utile, nom === lieu ? null : lieu),
      agir: () => ajouter(() => extensions.ajouterGardee(cle)),
      retirer: {
        nom: E.oublier(deux),
        contenu: <Croix />,
        agir: () => extensions.oublier(cle),
      },
    };
  });
  return [
    ...site,
    ...(mes.length > 0 ? [{ cle: 'mes', titre: E.mes }, ...mes] : []),
    { cle: 'adresse', nom: E.parAdresse, libelle: E.parAdresse, agir: onAdresse, trait: true },
    { cle: 'fichier', nom: E.parFichier, libelle: E.parFichier, agir: onFichier },
  ];
}

// The neighbours are shown for a program that uses the radio, before it runs too, and while a
// device is there. programme: see useCapteursUtilises.js; null when nobody could read it: then
// once the program has turned the radio on.
export function useVoisinsVisibles(simulateur, programme) {
  const [radio] = useSuivi(simulateur, 'radio');
  const { appareils, extensions } = simulateur;
  // The program that runs may not be the one shown any more.
  const parLaCarte = radio && (!programme || simulateur.etat === 'execution');
  return Boolean(extensions && (parLaCarte || programme?.radio || appareils.length > 0));
}

// The neighbours that the radio of the board hears: the boards of the other tabs, and the
// devices that the pupil adds. visible: useVoisinsVisibles().
export function AppareilsVoisins({ simulateur, programme, visible }) {
  const bloc = useRef(null);
  const champFichier = useRef(null);
  const [echec, setEchec] = useState(false);
  const [parAdresse, setParAdresse] = useState(false);
  const fichiers = programme?.fichiers;
  useEffect(() => {
    if (fichiers) simulateur.lireProgramme(fichiers);
  }, [simulateur, fichiers]);

  const { appareils, voisins, extensions } = simulateur;
  // Those that the pupil has kept: read when the menu is there.
  useEffect(() => {
    if (visible) extensions?.preparer();
  }, [visible, extensions]);
  if (!visible) return null;

  const noms = nomsDesAppareils(appareils, V.numerote);
  const cartes = voisins.filter((v) => !appareils.some((a) => a.adresse === v.adresse));
  const { demande } = extensions;
  const rendreFocus = () => bloc.current?.querySelector('.simu-ajouter')?.focus();
  const fermerAdresse = () => {
    extensions.annuler();
    setParAdresse(false);
    rendreFocus();
  };
  const ajouter = (fn) => {
    setEchec(false);
    setParAdresse(false);
    extensions.annuler();
    fn().catch(() => setEchec(true));
  };
  const retirer = (cle) => {
    simulateur.retirerAppareil(cle);
    // Its button goes away with the focus.
    rendreFocus();
  };
  const ouvrirFichier = async () => {
    const fichier = await choisirFichier(champFichier.current);
    if (fichier) ajouter(() => extensions.ajouterFichier(fichier));
  };
  const recharger = async ({ cle, origine }) => {
    if (origine.genre === 'depot' || extensions.relisible(cle)) {
      extensions.recharger(cle);
      return;
    }
    const fichier = await choisirFichier(champFichier.current);
    if (fichier) extensions.recharger(cle, fichier);
  };
  return (
    <div ref={bloc}>
      <div className="simu-voisins-tete">
        <h3>{V.titre}</h3>
        <MenuActions
          nom={V.ajouter.nom}
          classe="simu-ajouter"
          actions={actionsDuMenu({
            ...{ extensions, ajouter, noms: programme?.noms ?? null },
            onAdresse() {
              setEchec(false);
              extensions.annuler();
              setParAdresse(true);
            },
            onFichier: ouvrirFichier,
          })}
        >
          <span aria-hidden="true">+ </span>
          {V.ajouter.texte}
        </MenuActions>
        <input ref={champFichier} type="file" accept=".mjs,.js" hidden aria-label={E.parFichier} />
      </div>
      {parAdresse && <FormulaireAdresse extensions={extensions} onFermer={fermerAdresse} />}
      {!parAdresse && demande && (
        <p className="simu-voisins-note" role={demande.etat === 'erreur' ? 'alert' : 'status'}>
          {demande.texte}
        </p>
      )}
      {echec && (
        <p className="simu-voisins-note" role="alert">
          {V.echec}
        </p>
      )}
      {cartes.length + appareils.length === 0 ? (
        !echec && !demande && !parAdresse && <p className="simu-voisins-note">{V.aucun}</p>
      ) : (
        <ul className="simu-voisins">
          {cartes.map((voisin) => (
            <Carte key={voisin.adresse} voisin={voisin} simulateur={simulateur} />
          ))}
          {appareils.map((appareil) => (
            <Appareil
              key={appareil.cle}
              appareil={appareil}
              // Not heard yet, just after it was added.
              voisin={
                voisins.find((v) => v.adresse === appareil.adresse) ?? {
                  adresse: appareil.adresse,
                  distance: DISTANCE_DEFAUT,
                  connectee: false,
                }
              }
              nom={noms.get(appareil.cle)}
              simulateur={simulateur}
              onRecharger={() => recharger(appareil)}
              onRetirer={() => retirer(appareil.cle)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

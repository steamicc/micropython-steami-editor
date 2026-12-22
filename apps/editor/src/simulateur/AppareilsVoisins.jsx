import { useEffect, useId, useRef, useState } from 'react';
import { MenuActions } from '../code/MenuActions.jsx';
import { TEXTES } from '../textes/fr.mjs';
import { menuDesAppareils } from './appareils/catalogue.mjs';
import { nomsDesAppareils } from './appareils.mjs';
import { DISTANCE_DEFAUT } from './memoire.mjs';
import { useSuivi } from './useSuivi.js';

const V = TEXTES.simulateurVoisins;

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
const Connectee = ({ id }) => (
  <span id={id} className="simu-voisin-connectee">
    {V.connectee}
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

// A device added here: its settings fold, those of its extension.
function Appareil({
  appareil: { cle, ouvert, appareil, Vue },
  voisin,
  nom,
  simulateur,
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
        {voisin.connectee && <Connectee id={`${id}-etat`} />}
        <button
          type="button"
          className="simu-retirer"
          aria-label={V.retirer(nom)}
          title={V.retirer(nom)}
          onClick={onRetirer}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M2 2l8 8M10 2l-8 8" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
      </div>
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
        <Vue appareil={appareil} />
      </div>
    </li>
  );
}

// The neighbours that the radio of the board hears: the boards of the other tabs, and the
// devices that the pupil adds. Shown for a program that uses the radio, before it runs too, and
// while a device is there. programme: see useCapteursUtilises.js; null when nobody could read
// it: then once the program has turned the radio on.
export function AppareilsVoisins({ simulateur, programme }) {
  const [radio] = useSuivi(simulateur, 'radio');
  const bloc = useRef(null);
  const [echec, setEchec] = useState(false);
  const fichiers = programme?.fichiers;
  useEffect(() => {
    if (fichiers) simulateur.lireProgramme(fichiers);
  }, [simulateur, fichiers]);

  const { appareils, voisins } = simulateur;
  // The program that runs may not be the one shown any more.
  const parLaCarte = radio && (!programme || simulateur.etat === 'execution');
  if (!parLaCarte && !programme?.radio && appareils.length === 0) return null;

  const noms = nomsDesAppareils(appareils, V.numerote);
  const cartes = voisins.filter((v) => !appareils.some((a) => a.adresse === v.adresse));
  const ajouter = (id) => {
    setEchec(false);
    simulateur.ajouterAppareil(id).catch(() => setEchec(true));
  };
  const retirer = (cle) => {
    simulateur.retirerAppareil(cle);
    // Its button goes away with the focus.
    bloc.current?.querySelector('.simu-ajouter')?.focus();
  };
  return (
    <div ref={bloc}>
      <div className="simu-voisins-tete">
        <h3>{V.titre}</h3>
        <MenuActions
          nom={V.ajouter.nom}
          classe="simu-ajouter"
          actions={menuDesAppareils(programme?.utiles ?? []).map(({ id, nom, utile }) => ({
            cle: id,
            nom: utile ? V.nomUtile(nom) : nom,
            libelle: utile ? (
              <>
                {nom} <span className="simu-utile">{V.utile}</span>
              </>
            ) : (
              nom
            ),
            agir: () => ajouter(id),
          }))}
        >
          <span aria-hidden="true">+ </span>
          {V.ajouter.texte}
        </MenuActions>
      </div>
      {echec && (
        <p className="simu-voisins-note" role="alert">
          {V.echec}
        </p>
      )}
      {cartes.length + appareils.length === 0 ? (
        !echec && <p className="simu-voisins-note">{V.aucun}</p>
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
              onRetirer={() => retirer(appareil.cle)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

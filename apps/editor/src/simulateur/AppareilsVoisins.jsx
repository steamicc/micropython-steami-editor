import { useEffect, useId, useRef, useState } from 'react';
import { MenuActions } from '../code/MenuActions.jsx';
import { TEXTES_SIMULATEUR as TEXTES } from '../textes/simulateur.fr.mjs';
import { nomsDesAppareils } from './appareils.mjs';
import { Appareil, Connectee, Distance } from './extensions/Appareil.jsx';
import { choisirFichier } from './extensions/fichier.js';
import { FormulaireAdresse, actionsDuMenu } from './extensions/MenuAjouter.jsx';
import { DISTANCE_DEFAUT } from './memoire.mjs';

const V = TEXTES.simulateurVoisins;
const E = TEXTES.simulateurExtensions;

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
                appareil.adresse &&
                (voisins.find((v) => v.adresse === appareil.adresse) ?? {
                  adresse: appareil.adresse,
                  distance: DISTANCE_DEFAUT,
                  connectee: false,
                })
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

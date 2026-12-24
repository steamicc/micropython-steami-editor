import { Children, useEffect, useRef, useState } from 'react';
import { MenuActions } from '../../code/MenuActions.jsx';
import { TEXTES_SIMULATEUR as TEXTES } from '../../textes/simulateur.fr.mjs';
import { nomsDesAppareils } from '../appareils.mjs';
import { DISTANCE_DEFAUT } from '../memoire.mjs';
import { Appareil } from './Appareil.jsx';
import { choisirFichier } from './fichier.js';
import { FormulaireAdresse, actionsDuMenu } from './MenuAjouter.jsx';

const V = TEXTES.simulateurVoisins;
const E = TEXTES.simulateurExtensions;

// What the pupil waits for, or where the device that they asked for has gone.
function Demande({ demande, programme }) {
  const { etat, texte, place, nom } = demande;
  return (
    <p className="simu-voisins-note" role={etat === 'erreur' ? 'alert' : 'status'}>
      {etat === 'ailleurs' ? E.ailleurs[place](nom, Boolean(programme?.jacdac)) : texte}
    </p>
  );
}

// A place where the pupil adds devices (placeDe() of catalogue.mjs): its title with « + Ajouter »,
// then a list, children first, which are <li>, then its devices. ajouter: the name of its button;
// vide: a sentence when the list is empty. visible: false, nothing is drawn, and what the pupil
// does there is kept.
export function BlocAppareils({
  place,
  titre,
  ajouter: nomAjouter,
  vide = null,
  simulateur,
  programme,
  visible,
  children,
}) {
  const bloc = useRef(null);
  const champFichier = useRef(null);
  const [echec, setEchec] = useState(false);
  const [parAdresse, setParAdresse] = useState(false);
  const { appareils: tous, voisins, extensions } = simulateur;
  // Those that the pupil has kept: read when the menu is there.
  useEffect(() => {
    if (visible) extensions?.preparer();
  }, [visible, extensions]);
  if (!visible) return null;

  const noms = nomsDesAppareils(tous, V.numerote);
  const appareils = tous.filter((a) => a.place === place);
  let demande = extensions.depuis === place ? extensions.demande : null;
  // Removed since.
  if (demande?.etat === 'ailleurs' && !noms.has(demande.cle)) demande = null;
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
    if (fichier) ajouter(() => extensions.ajouterFichier(fichier, place));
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
        <h3>{titre}</h3>
        <MenuActions
          nom={nomAjouter}
          classe="simu-ajouter"
          actions={actionsDuMenu({
            ...{ extensions, place, ajouter, noms: programme?.noms ?? null },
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
      {parAdresse && (
        <FormulaireAdresse
          extensions={extensions}
          place={place}
          demande={demande}
          onFermer={fermerAdresse}
        />
      )}
      {!parAdresse && demande && <Demande demande={demande} programme={programme} />}
      {echec && (
        <p className="simu-voisins-note" role="alert">
          {V.echec}
        </p>
      )}
      {Children.count(children) + appareils.length === 0 ? (
        vide && !echec && !demande && !parAdresse && <p className="simu-voisins-note">{vide}</p>
      ) : (
        <ul className="simu-voisins">
          {children}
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

import { useCallback, useContext, useLayoutEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import './analyseur.css';
import { OutilsOnglet } from '../disposition/PanneauBas.jsx';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { Echanges } from './Echanges.jsx';
import { EchangesReels } from './EchangesReels.jsx';
import { BarreObservation, direSimulation } from './Observation.jsx';
import { PasAPas } from './PasAPas.jsx';
import { Valeurs } from './Valeurs.jsx';
import { VueJacdac } from './VueJacdac.jsx';
import { VueSerie } from './VueSerie.jsx';
import { VueSpi } from './VueSpi.jsx';
import { direObservation } from './direObservation.mjs';
import { separerFond } from './fond.mjs';
import { FICHIER_PRINCIPAL } from '../projet/principal.mjs';

const AUCUN = Object.freeze([]);

const VUES = [
  ['echanges', T.vueEchanges],
  ['serie', T.vueSerie],
  ['jacdac', T.vueJacdac],
  ['spi', T.vueSpi],
  ['libre', T.vueLibre],
];

// The observation of the board in each view: its bus, its words, and those of its list
// (Echanges.jsx has those of the exchanges).
const SUR_CARTE = {
  echanges: { bus: 'i2c', textes: T },
  serie: { bus: 'serie', textes: T.serie, mots: T.serie },
  jacdac: { bus: 'jacdac', textes: T.jacdac, mots: T.jacdac },
  spi: { bus: 'spi', textes: T.spi, mots: T.spi },
};

const RIEN = Object.freeze({ liste: AUCUN, fond: null });

// What to list of an observation of the board: its exchanges, and the background frames of Jacdac.
// These only of a capture that was read: they would be said absent from another one.
function listerObservation(echanges, capture, probleme) {
  if (!capture) return RIEN;
  const lue = !probleme || probleme.startsWith('vide');
  return lue ? separerFond({ liste: echanges, oublies: 0 }) : RIEN;
}

// The line of an observation, as it is numbered now that others may have come above it.
const suivreLigne = (observation, marque, cible) =>
  marque?.cible === cible && marque.depart === observation.ligne
    ? { ...observation, ligne: marque.ligne }
    : observation;

// The views of the simulator that are not that of the I2C exchanges.
const SIMULEES = { serie: VueSerie, jacdac: VueJacdac, spi: VueSpi };

// The Analyseur logique tab, five views: the I2C exchanges of the program, its serial messages, its
// Jacdac exchanges, its SPI ones (VueSerie.jsx, VueJacdac.jsx and VueSpi.jsx show those of the
// simulator, given in messages, jacdac and spi; fil and onFil: the wire of the SPI view) and the
// free settings (libre: the analyser of the pins). vue ('echanges', 'serie', 'jacdac', 'spi' or
// 'libre') is kept by the caller, which outlives the tab.
// echanges: { liste, oublies, valeur, observe?, sansFin? } of the simulator;
// marche: its program, 'avant', 'encours' or 'fini'; observation: that of the board
// (observation.mjs), or null, shown in the view of its bus only; carteLibre: of EchangesReels; barre: the properties of
// BarreObservation, whose onObserver(ligne, bus) gets the bus of the view; pas: those of PasAPas,
// for the simulator; marque: { cible, depart, ligne }, where the line observed there, which was
// depart, is now, or null; choix: a Map where each view keeps its choice; lancement: the run of the
// simulator, another object for each. A step by step, or its end, takes the place of all below the
// bar.
export function OngletAnalyseur(proprietes) {
  const {
    cible,
    vue,
    onVue,
    marche,
    observation,
    barre,
    libre,
    pas,
    marque,
    choix: gardes,
  } = proprietes;
  const { messages, jacdac, spi, fil, onFil } = proprietes;
  const outils = useContext(OutilsOnglet);
  const simule = cible === 'simulateur';
  const surCarte = !simule && SUR_CARTE[vue];
  // An observation of the other bus shows nothing of itself here.
  const vu =
    surCarte && observation?.bus === surCarte.bus ? suivreLigne(observation, marque, cible) : null;
  const programme = barre.fichiers.find((f) => f.nom === FICHIER_PRINCIPAL)?.contenu;
  const carte = surCarte && direObservation(vu, surCarte.textes, programme);
  const { observe } = proprietes.echanges;
  const echanges = {
    ...proprietes.echanges,
    observe: observe && suivreLigne(observe, marque, cible),
  };
  // A choice holds for one run, however the next one is started.
  const essai = simule ? proprietes.lancement : observation?.essai;
  const garde = { choix: gardes, cle: `${cible}-${vue}`, essai };
  // The same lists as long as the capture shown is the same.
  const { echanges: vus, capture, probleme } = vu ?? {};
  const listes = useMemo(() => listerObservation(vus, capture, probleme), [vus, capture, probleme]);
  const enPas = simule && (pas.pas ? !pas.pas.refus : pas.bilan);
  // Where the focus goes when the orders of the step by step go away.
  const lancePas = useRef(null);
  // The way back from the Série and Jacdac views: to the first order, or without any to the view
  // button.
  const versLePas = useRef(false);
  const premierOrdre = useRef(null);
  const boutonEchanges = useRef(null);
  const boutonDeLaVue = useRef(null);
  const auBoutonDeLaVue = useCallback(() => boutonDeLaVue.current?.focus(), []);
  useLayoutEffect(() => {
    if (!versLePas.current || vue !== 'echanges') return;
    versLePas.current = false;
    (premierOrdre.current ?? boutonEchanges.current)?.focus();
  });
  const simulation = simule && direSimulation(echanges, marche);
  // The line observed in the simulator, once marked.
  const observee = simule && !echanges.observe?.refusee && echanges.observe;
  const choix = (
    <div className="choix-vue" role="group" aria-label={T.vues}>
      {VUES.map(([nom, texte]) => (
        <button
          key={nom}
          ref={nom === 'echanges' ? boutonEchanges : nom === vue ? boutonDeLaVue : undefined}
          type="button"
          aria-pressed={nom === vue}
          onClick={() => onVue(nom)}
        >
          {texte}
        </button>
      ))}
    </div>
  );
  const VueSimulee = simule && SIMULEES[vue];
  return (
    <>
      {/* On the row of the tabs: the views keep all the height. */}
      {outils ? createPortal(choix, outils) : choix}
      {VueSimulee ? (
        <VueSimulee
          // Of its own: a choice made in one view selects nothing in the other.
          key={vue}
          barre={barre}
          echanges={echanges}
          messages={messages}
          jacdac={jacdac}
          spi={spi}
          fil={fil}
          onFil={onFil}
          marche={marche}
          pas={pas.pas}
          garde={garde}
          retour={() => {
            versLePas.current = true;
            onVue('echanges');
          }}
          repli={auBoutonDeLaVue}
        />
      ) : vue !== 'libre' ? (
        <div className="observation-vue">
          <BarreObservation
            {...barre}
            onObserver={(ligne) => barre.onObserver(ligne, surCarte?.bus)}
            refPas={lancePas}
          />
          {simule && <PasAPas {...pas} retour={lancePas} premier={premierOrdre} />}
          {!enPas && observee && (
            <Valeurs
              ligne={observee.ligne}
              noms={observee.noms}
              affecte={observee.affecte}
              affichee={echanges.valeur}
              derniere={null}
            />
          )}
          {vu?.noms && (
            <Valeurs
              ligne={vu.ligne}
              noms={vu.noms}
              affecte={vu.affecte}
              affichee={vu.valeur}
              derniere={vu.derniere}
            />
          )}
          {enPas ? null : simule ? (
            // One key for each target: a choice made on one selects nothing on the other.
            <Echanges
              key="simulateur"
              liste={echanges.liste}
              oublies={echanges.oublies}
              etat={T.simule}
              messages={simulation.messages}
              vide={simulation.vide}
              sansFin={echanges.sansFin}
              // A step by step places its exchanges too, without observing any line.
              reperes={echanges.observe?.ligne}
              garde={garde}
            />
          ) : vue === 'jacdac' && !vu ? (
            <EchangesReels carteLibre={proprietes.carteLibre} choix={gardes} />
          ) : (
            // Not the number of the observation in the key: the status region must stay for its
            // new text to be announced.
            <Echanges
              key={`carte-${surCarte.bus}`}
              garde={garde}
              sansFin={vu?.sansFin}
              liste={listes.liste}
              oublies={0}
              fond={vue === 'jacdac' ? listes.fond : null}
              etat={carte.etat}
              messages={carte.messages}
              // Replaced together with its exchanges, at each passage.
              capture={vu?.capture}
              vide={vu ? null : surCarte.textes.observerAide}
              mots={surCarte.mots}
              // Its columns are tall: on a narrow and low panel, the choice scrolls to its
              // sentence.
              defile={vue === 'spi'}
            />
          )}
        </div>
      ) : (
        libre
      )}
    </>
  );
}

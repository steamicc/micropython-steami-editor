import { useCallback, useContext, useLayoutEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { OutilsOnglet } from '../disposition/PanneauBas.jsx';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { Echanges } from './Echanges.jsx';
import { BarreObservation, direSimulation } from './Observation.jsx';
import { PasAPas, useSuiviDuPas } from './PasAPas.jsx';
import { Valeurs } from './Valeurs.jsx';
import { VueJacdac } from './VueJacdac.jsx';
import { VueSerie } from './VueSerie.jsx';
import { VueSpi } from './VueSpi.jsx';
import { direObservation } from './direObservation.mjs';
import { separerFond } from './fond.mjs';

const AUCUN = Object.freeze([]);

const VUES = [
  ['echanges', T.vueEchanges],
  ['serie', T.vueSerie],
  ['jacdac', T.vueJacdac],
  ['spi', T.vueSpi],
  ['libre', T.vueLibre],
];
// The bus of the connector is not observed on the board: its view is that of the simulator only.
const SIMULEE_SEULE = 'spi';

// The observation of the board in each view: its bus, its words, and those of its list
// (Echanges.jsx has those of the exchanges).
const SUR_CARTE = {
  echanges: { bus: 'i2c', textes: T },
  serie: { bus: 'serie', textes: T.serie, mots: T.serie },
  jacdac: { bus: 'jacdac', textes: T.jacdac, mots: T.jacdac },
};

const RIEN = Object.freeze({ liste: AUCUN, fond: null });

// What to list of an observation of the board: its exchanges, and the background frames of Jacdac.
// These only of a capture that was read: they would be said absent from another one.
function listerObservation(echanges, capture, probleme) {
  if (!capture) return RIEN;
  const lue = !probleme || probleme.startsWith('vide');
  return lue ? separerFond({ liste: echanges, oublies: 0 }) : RIEN;
}

// The views of the simulator that are not that of the I2C exchanges.
const SIMULEES = { serie: VueSerie, jacdac: VueJacdac, spi: VueSpi };

// The Analyseur logique tab, five views: the I2C exchanges of the program, its serial messages, its
// Jacdac exchanges, its SPI ones (VueSerie.jsx, VueJacdac.jsx and VueSpi.jsx show those of the
// simulator, given in messages, jacdac and spi; fil and onFil: the wire of the SPI view) and the
// free settings (libre: the analyser of the pins). vue ('echanges', 'serie', 'jacdac', 'spi' or
// 'libre') is kept by the caller, which outlives the tab. With the board as target there is no SPI
// view: that of the I2C exchanges shows in its place.
// echanges: { liste, oublies, valeur, observe?, sansFin? } of the simulator;
// marche: its program, 'avant', 'encours' or 'fini'; observation: that of the board
// (observation.mjs), or null, shown in the view of its bus only; barre: the properties of
// BarreObservation, whose onObserver(ligne, bus) gets the bus of the view; pas: those of PasAPas,
// for the simulator. A step by step, or its end, takes the place of all below the bar.
export function OngletAnalyseur(proprietes) {
  const { cible, onVue, echanges, marche, observation, barre, libre, pas } = proprietes;
  const { messages, jacdac, spi, fil, onFil } = proprietes;
  const outils = useContext(OutilsOnglet);
  const simule = cible === 'simulateur';
  const vue = !simule && proprietes.vue === SIMULEE_SEULE ? 'echanges' : proprietes.vue;
  const surCarte = !simule && SUR_CARTE[vue];
  // An observation of the other bus shows nothing of itself here.
  const vu = surCarte && observation?.bus === surCarte.bus ? observation : null;
  const carte = surCarte && direObservation(vu, surCarte.textes);
  // The same lists as long as the capture shown is the same.
  const { echanges: vus, capture, probleme } = vu ?? {};
  const listes = useMemo(() => listerObservation(vus, capture, probleme), [vus, capture, probleme]);
  const enPas = simule && (pas.pas ? !pas.pas.refus : pas.bilan);
  // Where the focus goes when the orders of the step by step go away.
  const lancePas = useRef(null);
  // Here, not in PasAPas: an order given stays while another view shows.
  const suivi = useSuiviDuPas(pas.pas, pas);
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
      {VUES.filter(([nom]) => simule || nom !== SIMULEE_SEULE).map(([nom, texte]) => (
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
          {simule && <PasAPas {...pas} suivi={suivi} retour={lancePas} premier={premierOrdre} />}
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
              reperes={Boolean(echanges.observe)}
            />
          ) : (
            // Not the number of the observation in the key: the status region must stay for its
            // new text to be announced.
            <Echanges
              key={`carte-${surCarte.bus}`}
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
            />
          )}
        </div>
      ) : (
        libre
      )}
    </>
  );
}

// What the Série, Jacdac and SPI views of the simulator share (VueSerie.jsx, VueJacdac.jsx,
// VueSpi.jsx): a list of what the program sent, with the observation of a line as in the I²C view, without the step by
// step.
import { useLayoutEffect, useRef } from 'react';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { Echanges } from './Echanges.jsx';
import { BarreObservation, direSimulation } from './Observation.jsx';
import { Valeurs } from './Valeurs.jsx';

const S = T.serie;

// It leaves when the program ends: with the focus, which repli() then takes elsewhere.
function RetourAuPas({ onClick, repli }) {
  const bouton = useRef(null);
  useLayoutEffect(() => {
    const e = bouton.current;
    return () => {
      if (document.activeElement === e) repli();
    };
  }, [repli]);
  return (
    <button ref={bouton} type="button" className="bouton bouton-bordure" onClick={onClick}>
      {S.revenirAuPas}
    </button>
  );
}

// venus: { liste, oublies, fond? }, what the program sent; mots: their words, those of
// TEXTES_BUS.serie; the rest: see OngletAnalyseur. retour(): to the I²C view, where the step by step
// is; repli(): the focus to the button of this view. commande: what the view can set, or nothing.
export function VueSimulee(proprietes) {
  const { barre, echanges, venus, mots, marche, pas, retour, repli, commande, garde } = proprietes;
  const { observe, sansFin, valeur } = echanges;
  const dit = direSimulation({ ...venus, observe, sansFin }, marche, mots);
  // Not hidden: a program that stands still says so here too.
  const enPas = pas && !pas.refus ? pas : null;
  return (
    <div className="observation-vue">
      <BarreObservation {...barre} onPas={null} />
      <div className="pas-ailleurs">
        <p role="status">
          {enPas && (enPas.arrete && enPas.ligne ? S.pasArrete(enPas.ligne) : S.pasAvance)}
        </p>
        {enPas && <RetourAuPas onClick={retour} repli={repli} />}
      </div>
      {commande}
      {observe && !observe.refusee && (
        <Valeurs
          ligne={observe.ligne}
          noms={observe.noms}
          affecte={observe.affecte}
          affichee={valeur}
          derniere={null}
        />
      )}
      <Echanges
        liste={venus.liste}
        oublies={venus.oublies}
        etat={mots.simule}
        messages={dit.messages}
        vide={dit.vide}
        sansFin={sansFin}
        reperes={observe?.ligne}
        garde={garde}
        mots={mots}
        fond={venus.fond}
        // What the view can set takes of the height of the list.
        defile={Boolean(commande)}
        fini={marche !== 'encours'}
      />
    </div>
  );
}

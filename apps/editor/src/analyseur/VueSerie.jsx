// The Série view of the Analyseur logique tab: the messages that the program of the simulator
// sends on the serial line, with the observation of a line as in the I²C view, without the step
// by step.
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { Echanges } from './Echanges.jsx';
import { BarreObservation, direSimulation } from './Observation.jsx';
import { Valeurs } from './Valeurs.jsx';

const S = T.serie;

// messages: simulateur.messages; the rest: see OngletAnalyseur. retour(): to the I²C view, where
// the step by step is.
export function VueSerie({ barre, echanges, messages, marche, pas, retour }) {
  const { observe, sansFin, valeur } = echanges;
  const dit = direSimulation({ ...messages, observe, sansFin }, marche, S);
  // Not hidden: a program that stands still says so here too.
  const enPas = pas && !pas.refus ? pas : null;
  return (
    <div className="observation-vue">
      <BarreObservation {...barre} onPas={null} />
      <div className="pas-ailleurs">
        <p role="status">
          {enPas && (enPas.arrete && enPas.ligne ? S.pasArrete(enPas.ligne) : S.pasAvance)}
        </p>
        {enPas && (
          <button type="button" className="bouton bouton-bordure" onClick={retour}>
            {S.revenirAuPas}
          </button>
        )}
      </div>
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
        liste={messages.liste}
        oublies={messages.oublies}
        etat={S.simule}
        messages={dit.messages}
        vide={dit.vide}
        sansFin={sansFin}
        reperes={Boolean(observe)}
        mots={S}
      />
    </div>
  );
}

import { useId } from 'react';
import { TEXTES } from '../textes/fr.mjs';
import { CAPTEURS } from './capteurs.mjs';

function Reglage({ capteur, simulateur }) {
  const id = useId();
  const valeur = simulateur.reglage(capteur.id);
  const texte = capteur.valeur(valeur);
  return (
    <div className="simu-reglage">
      <label htmlFor={id}>{capteur.nom}</label>
      <span className="simu-valeur" aria-hidden="true">
        {texte}
      </span>
      <input
        id={id}
        type="range"
        min={capteur.min}
        max={capteur.max}
        step={capteur.pas}
        value={valeur}
        aria-valuetext={texte}
        onChange={(e) => simulateur.regler(capteur.id, e.target.valueAsNumber)}
      />
    </div>
  );
}

const ID_AUTRES = 'simu-autres';

// The settings of the sensors: first those that the program uses (utilises, their ids;
// null when nobody could read it: then all of them show), the others folded.
export function Reglages({ simulateur, utilises, ouvert, onOuvrir }) {
  const liste = (capteurs) =>
    capteurs.map((c) => <Reglage key={c.id} capteur={c} simulateur={simulateur} />);
  if (!utilises) {
    return (
      <>
        <h3>{TEXTES.simulateurTousCapteurs}</h3>
        {liste(CAPTEURS)}
      </>
    );
  }
  const premiers = CAPTEURS.filter((c) => utilises.includes(c.id));
  const autres = CAPTEURS.filter((c) => !utilises.includes(c.id));
  return (
    <>
      {premiers.length > 0 && <h3>{TEXTES.simulateurCapteursUtilises}</h3>}
      {liste(premiers)}
      {autres.length > 0 && (
        <>
          <button
            type="button"
            className="simu-deplier"
            aria-expanded={ouvert}
            aria-controls={ID_AUTRES}
            onClick={() => onOuvrir(!ouvert)}
          >
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path d="M3 1l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" />
            </svg>
            {premiers.length > 0 ? TEXTES.simulateurAutresCapteurs : TEXTES.simulateurTousCapteurs}
          </button>
          <div id={ID_AUTRES} hidden={!ouvert}>
            {liste(autres)}
          </div>
        </>
      )}
    </>
  );
}

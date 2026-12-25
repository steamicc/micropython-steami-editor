// What the observed line put in its variables, under the button that observes it. Outside the
// status region of the exchanges: a value that changes four times a second is not announced.
import { Fragment } from 'react';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';

// The texts come from the program: React shows them as text.
function Valeur({ titre, noms, textes }) {
  return (
    <p>
      {titre}{' '}
      {noms.map((nom, i) => (
        <Fragment key={nom}>
          {i > 0 && ', '}
          <code>{`${nom} = ${textes[i]}`}</code>
        </Fragment>
      ))}
    </p>
  );
}

// ligne: the observed one; noms: the variables that it sets. affichee: { passage, textes } of the
// exchanges shown, derniere: the most recent one; each may be null. One line for the same passage.
export function Valeurs({ ligne, noms, affichee, derniere }) {
  if (noms.length === 0) {
    return (
      <div className="valeurs">
        <p>{T.sansVariable(ligne)}</p>
      </div>
    );
  }
  const autre = derniere && derniere.passage !== affichee?.passage ? derniere : null;
  if (!affichee && !autre) return null;
  return (
    <div className="valeurs">
      {affichee && (
        <Valeur titre={T.valeurApres(ligne, affichee.passage)} noms={noms} {...affichee} />
      )}
      {autre && <Valeur titre={T.derniereValeur(autre.passage)} noms={noms} {...autre} />}
    </div>
  );
}

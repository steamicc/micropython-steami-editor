// What the observed line put in its variables, under the button that observes it. Outside the
// status region of the exchanges: a value that changes four times a second is not announced.
import { Fragment, useLayoutEffect, useRef, useState } from 'react';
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

// Its height is bounded by the panel (style.css): a tab stop only when it has to be scrolled.
function Bloc({ children }) {
  const bloc = useRef(null);
  const [deborde, setDeborde] = useState(false);
  useLayoutEffect(() => {
    const e = bloc.current;
    const mesurer = () => setDeborde(e.scrollHeight > e.clientHeight + 1);
    mesurer();
    const observateur = new ResizeObserver(mesurer);
    observateur.observe(e);
    return () => observateur.disconnect();
  });
  return (
    <div
      ref={bloc}
      className="valeurs"
      role="group"
      aria-label={T.valeurs}
      tabIndex={deborde ? 0 : undefined}
    >
      {children}
    </div>
  );
}

// ligne: the observed one; noms: the variables read at its end; affecte: whether it sets any,
// read or not. affichee: { passage, textes } of the exchanges shown, derniere: the most recent
// one; each may be null. One line for the same passage.
export function Valeurs({ ligne, noms, affecte, affichee, derniere }) {
  if (noms.length === 0) {
    return (
      <Bloc>
        <p>{(affecte ? T.valeurNonLue : T.sansVariable)(ligne)}</p>
      </Bloc>
    );
  }
  const autre = derniere && derniere.passage !== affichee?.passage ? derniere : null;
  if (!affichee && !autre) return null;
  return (
    <Bloc>
      {affichee && (
        <Valeur titre={T.valeurApres(ligne, affichee.passage)} noms={noms} {...affichee} />
      )}
      {autre && <Valeur titre={T.derniereValeur(autre.passage)} noms={noms} {...autre} />}
    </Bloc>
  );
}

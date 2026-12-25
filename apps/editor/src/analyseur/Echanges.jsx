import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { decrire, hexa, regrouper } from '../bus/phrases.mjs';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';

const octetsEnHexa = (octets) =>
  octets.length ? octets.map((octet) => hexa(octet)).join(' ') : T.aucunOctet;

// Memoized: most lines stay the same from one batch to the next.
const Ligne = memo(function Ligne({ id, echange, fois, numero, dernier, choisie, onChoisir }) {
  const { acteurs, resume, etat } = decrire(echange);
  return (
    <li
      role="option"
      id={id}
      aria-selected={choisie}
      className="echanges-ligne"
      data-etat={etat}
      onClick={() => onChoisir({ numero: dernier, echange })}
    >
      <span className="echanges-numero">{T.numero(numero)}</span>
      <span className="echanges-acteurs">{acteurs}</span>
      <span className="echanges-resume">{resume}</span>
      {fois > 1 && <span className="echanges-fois">{T.fois(fois)}</span>}
    </li>
  );
});

// What the chosen exchange says, then its bytes.
function Detail({ echange }) {
  const { phrase, resume } = decrire(echange);
  const { parties, balayage } = echange;
  return (
    <>
      <p className="echanges-phrase">{phrase ?? resume}</p>
      <dl>
        {balayage && (
          <>
            <dt>{T.adressesPresentes}</dt>
            <dd className="echanges-octets">{octetsEnHexa(balayage)}</dd>
          </>
        )}
        {parties.map(({ adresse, sens, octets }, i) => (
          <div key={i}>
            <dt>{(sens === 'lecture' ? T.luA : T.ecritA)(hexa(adresse))}</dt>
            <dd className="echanges-octets">{octetsEnHexa(octets)}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

// The I2C exchanges of a program, and the one chosen. liste: the last ones (bus/phrases.mjs
// gives their shape); oublies: how many came before them; origine: 'simule' or 'mesure'; etat:
// the line that says what they are.
export function Echanges({ liste, oublies, origine, etat }) {
  // The numbers count the exchanges from the first one, kept or not: that of a line, and
  // that of the last exchange that it gathers.
  const lignes = useMemo(() => {
    const groupes = regrouper(liste);
    return groupes.map(({ echange, fois, rang }, i) => ({
      echange,
      fois,
      numero: oublies + rang,
      dernier: oublies + (groupes[i + 1]?.rang ?? liste.length + 1) - 1,
    }));
  }, [liste, oublies]);

  // { numero, echange } of the exchange chosen, or null.
  const [choix, setChoix] = useState(null);
  let choisie = -1;
  if (choix) {
    if (choix.numero > oublies) {
      choisie = lignes.findLastIndex((ligne) => ligne.numero <= choix.numero);
    } else if (lignes[0]?.fois > 1) {
      // A program that does the same thing again and again: its one line stays chosen.
      if (JSON.stringify(lignes[0].echange) === JSON.stringify(choix.echange)) choisie = 0;
    }
    if (choisie < 0) setChoix(null);
  }

  const id = useId();
  const idLigne = (ligne) => `${id}-${ligne.numero}`;
  const listbox = useRef(null);
  const suit = choisie < 0;
  // Follows the end of the list as long as nothing is chosen.
  useLayoutEffect(() => {
    if (suit && listbox.current) listbox.current.scrollTop = listbox.current.scrollHeight;
  }, [suit, lignes]);
  useLayoutEffect(() => {
    listbox.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [choix]);

  function surTouche(e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'Escape') {
      setChoix(null);
      return;
    }
    const fin = lignes.length - 1;
    const vers = {
      ArrowUp: suit ? fin : choisie - 1,
      ArrowDown: suit ? fin : choisie + 1,
      Home: 0,
      End: fin,
    }[e.key];
    if (vers === undefined) return;
    e.preventDefault();
    const ligne = lignes[vers];
    if (ligne) setChoix({ numero: ligne.dernier, echange: ligne.echange });
  }

  return (
    <div className="echanges">
      {etat && <p className="echanges-etat">{etat}</p>}
      {liste.length === 0 ? (
        origine === 'simule' && <p className="echanges-vide">{T.vide}</p>
      ) : (
        <div className="echanges-corps">
          <ul
            ref={listbox}
            role="listbox"
            aria-label={T.liste}
            aria-activedescendant={suit ? undefined : idLigne(lignes[choisie])}
            tabIndex={0}
            className="echanges-liste"
            onKeyDown={surTouche}
          >
            {lignes.map((ligne, i) => (
              <Ligne
                // The first line changes its number as the oldest are forgotten: the same element.
                key={i === 0 && oublies > 0 ? 'tete' : ligne.numero}
                id={idLigne(ligne)}
                echange={ligne.echange}
                fois={ligne.fois}
                numero={ligne.numero}
                dernier={ligne.dernier}
                choisie={i === choisie}
                onChoisir={setChoix}
              />
            ))}
          </ul>
          <div className="echanges-detail">
            {suit ? (
              <p className="echanges-aide">{T.choisir}</p>
            ) : (
              <Detail echange={lignes[choisie].echange} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

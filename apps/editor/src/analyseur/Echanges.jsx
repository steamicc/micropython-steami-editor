import { Component, memo, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { decrire, extrait, hexa, memeGeste, regrouper } from '../bus/phrases.mjs';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { Signal } from './Signal.jsx';

// The addresses written of a scan.
const ADRESSES_ECRITES = 64;
// Pixels from the end of the list under which it is at the bottom.
const MARGE_DU_BAS = 2;
// The words of the list of exchanges; TEXTES_BUS.serie has those of the messages.
const MOTS = { liste: T.liste, choisir: T.choisir, titre: T.signal.titre };

function adressesEnHexa(adresses) {
  if (!adresses.length) return T.aucunOctet;
  const debut = adresses
    .slice(0, ADRESSES_ECRITES)
    .map((adresse) => hexa(adresse))
    .join(' ');
  return adresses.length > ADRESSES_ECRITES ? T.premiersOctets(debut, adresses.length) : debut;
}

function Extrait({ echange }) {
  const { texte, note } = extrait(echange);
  if (note) return <span className="echanges-note">{texte}</span>;
  // Isolated: a text read from right to left does not move what follows it.
  return (
    <span className="echanges-texte">
      <bdi>{texte}</bdi>
    </span>
  );
}

// Memoized: most lines stay the same from one batch to the next.
const Ligne = memo(function Ligne(proprietes) {
  const { id, echange, fois, numero, dernier, choisie, onChoisir } = proprietes;
  const { sansFin, reperes, source } = proprietes;
  const { acteurs, resume, etat } = decrire(echange);
  // In the simulator, the exchanges of the observed line stand out. On the board, all are.
  const { origine, pendant } = echange;
  const observee = reperes && origine === 'simule' && pendant;
  return (
    <li
      role="option"
      id={id}
      aria-selected={choisie}
      className="echanges-ligne"
      data-etat={etat}
      data-observee={observee ? true : undefined}
      onClick={() => onChoisir({ numero: dernier, echange })}
    >
      <span className="echanges-numero">{T.numero(numero)}</span>
      {observee && (
        <span className="echanges-pendant">
          <span aria-hidden="true">◆</span>
          <span className="sr-seul">
            {(sansFin ? T.aPartirDeLigne : T.pendantLigne)(pendant.ligne)}
          </span>
        </span>
      )}
      {source && pendant && (
        <span className="echanges-source">{T.ligneEchange(pendant.ligne)}</span>
      )}
      {/* A serial message: its text is what one looks for, and its way never changes. */}
      {echange.bus === 'SERIE' ? (
        <Extrait echange={echange} />
      ) : (
        <span className="echanges-acteurs">{acteurs}</span>
      )}
      <span className="echanges-resume">{resume}</span>
      {fois > 1 && <span className="echanges-fois">{T.fois(fois)}</span>}
    </li>
  );
});

const versLeBas = (liste) => (liste.scrollTop = liste.scrollHeight);

// Around the list of the lines (liste: its ref). While suit, it follows its end if it was there
// before the new lines: a pupil scrolls up to read. A class, to measure it before React changes
// it: the scroll event may come after the new lines, and the browser may move the list
// meanwhile (scroll anchoring).
class Suivi extends Component {
  // The height of the list when it was last seen: a panel made smaller leaves it short of its end.
  hauteur = 0;

  componentDidMount() {
    this.suivre(true);
  }

  getSnapshotBeforeUpdate() {
    const { scrollTop, scrollHeight, clientHeight } = this.props.liste.current;
    return scrollHeight - scrollTop - Math.max(clientHeight, this.hauteur) <= MARGE_DU_BAS;
  }

  componentDidUpdate(avant, etat, etaitEnBas) {
    this.suivre(etaitEnBas);
  }

  suivre(enBas) {
    const liste = this.props.liste.current;
    if (this.props.suit && enBas) versLeBas(liste);
    this.hauteur = liste.clientHeight;
  }

  render() {
    return this.props.children;
  }
}

// What the chosen exchange says, then its bytes and lines. Memoized: the list grows while one
// is looked at.
const Detail = memo(function Detail({ echange, titre, capture }) {
  const { phrase, resume, etat } = decrire(echange);
  const { parties, balayage } = echange;
  // The board does not acknowledge the last byte that it reads: no error.
  const finNormale =
    etat === 'normal' &&
    parties.some(({ sens, accuses }) => sens === 'lecture' && accuses.at(-1) === false);
  return (
    <>
      <div className="echanges-dit">
        <h3 className="echanges-titre">{titre}</h3>
        {/* A doubtful decoding shows no byte. */}
        <p className="echanges-phrase">{etat === 'douteux' ? T.illisible : (phrase ?? resume)}</p>
        {finNormale && <p className="echanges-fin">{T.finDeLecture}</p>}
      </div>
      {balayage && etat !== 'douteux' && (
        <dl>
          <dt>{T.adressesPresentes}</dt>
          <dd className="echanges-octets">{adressesEnHexa(balayage)}</dd>
        </dl>
      )}
      <Signal echange={echange} capture={capture} />
    </>
  );
});

// The I2C exchanges of a program, or its serial messages, and the one chosen. liste: the last
// ones (bus/phrases.mjs gives their shape); oublies: how many came before them; etat: the line
// that says what they are; messages: what went wrong with them; vide: what to say without any;
// capture: that of the board, from which the exchanges of liste were decoded; sansFin: the end of the observed line was not seen; reperes: in the simulator, a line is
// observed, and its exchanges stand out; sources: each one says the line that made it; debut: the
// list is shown from its start, not followed; surChoix(): one has just been chosen, and is in view;
// mots: what names the list and its lines, for the messages.
export function Echanges(proprietes) {
  const { liste, oublies, etat, messages = [], vide, capture, sansFin, reperes } = proprietes;
  const { debut = false, sources = false, surChoix, mots = MOTS } = proprietes;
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

  // { numero, echange } of the exchange chosen, or null. It stays shown once forgotten, with
  // no line chosen in the list, until the next run.
  const [choix, setChoix] = useState(null);
  if (choix && liste.length === 0) setChoix(null);
  // Another capture of the board: the choice stays if its number still does the same thing.
  const [captureVue, setCaptureVue] = useState(capture);
  if (capture !== captureVue) {
    setCaptureVue(capture);
    const ligne =
      choix && lignes.find((l) => l.numero <= choix.numero && choix.numero <= l.dernier);
    const garde = ligne && memeGeste(ligne.echange, choix.echange);
    if (choix) setChoix(garde ? { numero: choix.numero, echange: ligne.echange } : null);
  }
  const choisie =
    choix && choix.numero > oublies
      ? lignes.findLastIndex((ligne) => ligne.numero <= choix.numero)
      : -1;
  const suit = choisie < 0;
  const montre = suit ? choix?.echange : lignes[choisie].echange;

  const id = useId();
  const idLigne = (ligne) => `${id}-${ligne.numero}`;
  const listbox = useRef(null);
  useLayoutEffect(() => {
    listbox.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    if (choix) surChoix?.();
  }, [choix, surChoix]);

  function surTouche(e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    // Back to the end of the list, to follow it again.
    if (e.key === 'Escape') {
      if (choix) versLeBas(listbox.current);
      setChoix(null);
      return;
    }
    const fin = lignes.length - 1;
    // Where the arrows start without a choice.
    const depart = debut ? 0 : fin;
    const vers = {
      ArrowUp: suit ? depart : choisie - 1,
      ArrowDown: suit ? depart : choisie + 1,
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
      {/* Always there: a live region added with its text is not announced. */}
      <div role="status">
        {etat && <p className="echanges-etat">{etat}</p>}
        {messages.map((message) => (
          <p key={message} className="echanges-probleme">
            {message}
          </p>
        ))}
      </div>
      {liste.length === 0 ? (
        vide && <p className="echanges-vide">{vide}</p>
      ) : (
        <div className="echanges-corps">
          <Suivi liste={listbox} suit={suit && !debut}>
            <ul
              ref={listbox}
              role="listbox"
              aria-label={mots.liste}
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
                  sansFin={sansFin}
                  reperes={reperes}
                  source={sources}
                  onChoisir={setChoix}
                />
              ))}
            </ul>
          </Suivi>
          <div className="echanges-detail">
            {montre ? (
              <Detail
                // Another exchange chosen: no byte of it is.
                key={choix.numero}
                echange={montre}
                titre={mots.titre(suit ? choix.numero : lignes[choisie].numero)}
                capture={capture}
              />
            ) : (
              <p className="echanges-aide">{mots.choisir}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

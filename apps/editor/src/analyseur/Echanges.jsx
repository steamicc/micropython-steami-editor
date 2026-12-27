import {
  Component,
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { decrire, enCours, extrait, hexa, memeGeste, regrouper } from '../bus/phrases.mjs';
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
  const choisir = () => onChoisir({ numero: dernier, echange });
  return (
    <li
      role="option"
      id={id}
      aria-selected={choisie}
      className="echanges-ligne"
      data-etat={etat}
      data-bus={echange.bus}
      data-observee={observee ? true : undefined}
      // Chosen as soon as it is pressed: the list may move on before the release, and no line would
      // get the click. A tap sends both; a finger that scrolls, none. A click alone comes from a
      // screen reader.
      onMouseDown={(e) => e.button === 0 && choisir()}
      onClick={(e) => e.detail === 0 && choisir()}
    >
      <span className="echanges-numero">{T.numero(numero)}</span>
      {observee && (
        <span className="echanges-pendant">
          <span aria-hidden="true">◆</span>
          <span className="sr-seul">{(sansFin ? T.aPartirDeLigne : T.pendantLigne)(reperes)}</span>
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

// Whether the chosen line of a list is out of its view. choisie: its index, -1 once forgotten: the
// list is then at its start, unless it was scrolled.
function estDefilee(liste, choisie) {
  const ligne = liste.children[choisie]?.getBoundingClientRect();
  if (!ligne) return liste.scrollTop > 0;
  const { top, bottom } = liste.getBoundingClientRect();
  return ligne.bottom <= top || ligne.top >= bottom;
}

// Where the first line in view of a list is: { id, haut }.
function premiereVue(liste) {
  const bord = liste.getBoundingClientRect().top;
  for (const ligne of liste.children) {
    const { top, bottom } = ligne.getBoundingClientRect();
    if (bottom > bord) return { id: ligne.id, haut: top - bord };
  }
  return null;
}

// Around the list of the lines (liste: its ref). While suit, it follows its end if it was there
// before the new lines: a pupil scrolls up to read. A class, to measure it before React changes
// it: the scroll event may come after the new lines, and the browser may move the list
// meanwhile (scroll anchoring). ancre: the line in view stays where it is while the first ones are
// forgotten, also where the browser does not do it: for a short list, soon renewed.
class Suivi extends Component {
  // The height of the list when it was last seen: a panel made smaller leaves it short of its end.
  hauteur = 0;

  componentDidMount() {
    this.suivre(true);
  }

  getSnapshotBeforeUpdate() {
    const liste = this.props.liste.current;
    const { scrollTop, scrollHeight, clientHeight } = liste;
    const enBas = scrollHeight - scrollTop - Math.max(clientHeight, this.hauteur) <= MARGE_DU_BAS;
    return { enBas, vue: this.props.ancre && scrollTop > 0 ? premiereVue(liste) : null };
  }

  componentDidUpdate(avant, etat, { enBas, vue }) {
    if (vue && !(this.props.suit && enBas)) {
      const liste = this.props.liste.current;
      const ligne = [...liste.children].find(({ id }) => id === vue.id);
      if (ligne) {
        const { top } = ligne.getBoundingClientRect();
        liste.scrollTop += top - liste.getBoundingClientRect().top - vue.haut;
      }
    }
    this.suivre(enBas);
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
const Detail = memo(function Detail(proprietes) {
  const { echange, titre, capture, illisible = T.illisible, fini } = proprietes;
  const { phrase, resume, etat } = decrire(echange, { fini });
  const { parties, balayage } = echange;
  // The board does not acknowledge the last byte that it reads: no error.
  const finNormale =
    etat === 'normal' &&
    parties.some(({ sens, accuses }) => sens === 'lecture' && accuses?.at(-1) === false);
  return (
    <>
      <div className="echanges-dit">
        <h3 className="echanges-titre">{titre}</h3>
        {/* A doubtful decoding shows no byte, but for a Jacdac frame. That of the SPI bus says
            why. */}
        <p className="echanges-phrase">
          {etat === 'douteux' && !echange.raison ? illisible : (phrase ?? resume)}
        </p>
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

// The lines of a list of exchanges and the one chosen among them. The numbers count the exchanges
// from the first one, kept or not: numero is that of a line, dernier that of the last exchange that
// it gathers. choix: { numero, echange } of the exchange chosen, or null. It stays shown once
// forgotten (montre), with no line chosen in the list (choisie: -1), until the next run. garde:
// { choix, cle, essai }, a Map that outlives the list, where it keeps its choice, and what tells its
// run from another; or null.
function useLignes({ liste, oublies }, capture, garde = null) {
  const lignes = useMemo(() => {
    const groupes = regrouper(liste);
    return groupes.map(({ echange, fois, rang }, i) => ({
      echange,
      fois,
      numero: oublies + rang,
      dernier: oublies + (groupes[i + 1]?.rang ?? liste.length + 1) - 1,
    }));
  }, [liste, oublies]);

  // What the open exchange chosen has become. The other I2C bus may have taken its number: the open
  // ones come after those that have ended.
  const suite = ({ numero, echange }) => {
    const sien = liste[numero - oublies - 1];
    return sien?.bus === echange.bus ? sien : null;
  };
  // The choice stays if its number still does the same thing, or is forgotten. In the simulator, one
  // chosen while it was open has gone on: it is known by its number alone, and its end is not known
  // once it is forgotten.
  const retrouver = ({ numero, echange }) => {
    const ouvert = enCours(echange);
    if (ouvert) {
      const sien = suite({ numero, echange });
      return sien && { numero, echange: sien };
    }
    if (numero <= oublies) return { numero, echange };
    const ligne = lignes.find((l) => l.numero <= numero && numero <= l.dernier);
    const meme = ligne && memeGeste(ligne.echange, echange);
    return meme ? { numero, echange: ligne.echange } : null;
  };
  const { choix: gardes, cle, essai } = garde ?? {};
  const [choix, setChoix] = useState(() => {
    const ancien = gardes?.get(cle);
    return ancien && ancien.essai === essai ? retrouver(ancien) : null;
  });
  // What it has become, for when it is forgotten: apart from the choice, which nobody has made again.
  const [suivi, setSuivi] = useState(null);
  const vu = suivi?.choix === choix ? suivi?.echange : choix?.echange;
  const devenu = vu && enCours(vu) && suite(choix);
  if (devenu && devenu !== vu) setSuivi({ choix, echange: devenu });
  useEffect(() => {
    gardes?.set(cle, choix && { numero: choix.numero, echange: vu, essai });
  }, [gardes, cle, essai, choix, vu]);
  if (choix && liste.length === 0) setChoix(null);
  // Another capture of the board.
  const [captureVue, setCaptureVue] = useState(capture);
  if (capture !== captureVue) {
    setCaptureVue(capture);
    if (choix) setChoix(retrouver(choix));
  }
  const choisie =
    choix && choix.numero > oublies
      ? lignes.findLastIndex((ligne) => ligne.numero <= choix.numero)
      : -1;
  return {
    ...{ lignes, oublies, choix, setChoix, choisie },
    montre: choisie < 0 ? vu : lignes[choisie].echange,
    numero: choisie < 0 ? choix?.numero : lignes[choisie].numero,
  };
}

// The list itself. suivi: what useLignes() gave; onChoisir(choix), or null; nom: its name; montre:
// the detail shows its choice, and not that of another list; debut, ancre, sansFin, reperes,
// sources, surChoix: as Echanges and Suivi.
function Liste(proprietes) {
  const { suivi, onChoisir, nom, montre = true, debut = false, ancre = false } = proprietes;
  const { sansFin, reperes, sources = false, surChoix } = proprietes;
  const { lignes, oublies, choix, choisie } = suivi;
  const suit = choisie < 0;
  const id = useId();
  const idLigne = (ligne) => `${id}-${ligne.numero}`;
  const listbox = useRef(null);
  useLayoutEffect(() => {
    listbox.current.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    if (choix) surChoix?.();
  }, [choix, surChoix]);

  function surTouche(e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    // Back to the end of the list, to follow it again; but not when it was scrolled away from the
    // choice, to read something else.
    if (e.key === 'Escape') {
      if (choix && !estDefilee(listbox.current, choisie)) versLeBas(listbox.current);
      onChoisir(null);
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
    if (ligne) onChoisir({ numero: ligne.dernier, echange: ligne.echange });
  }

  return (
    <Suivi liste={listbox} suit={suit && !debut} ancre={ancre}>
      <ul
        ref={listbox}
        role="listbox"
        aria-label={nom}
        aria-activedescendant={suit || !montre ? undefined : idLigne(lignes[choisie])}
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
            choisie={montre && i === choisie}
            sansFin={sansFin}
            reperes={reperes}
            source={sources}
            onChoisir={onChoisir}
          />
        ))}
      </ul>
    </Suivi>
  );
}

// On a narrow and low panel, the detail is below what shows of the lists: its sentence comes into
// view with a choice, and this many pixels of it at least.
const DETAIL_VU = 48;
function montrerLeDit(cadre, detail) {
  const { top, bottom } = cadre.getBoundingClientRect();
  const haut = detail.getBoundingClientRect().top;
  const dit = detail.querySelector('.echanges-dit').getBoundingClientRect().bottom;
  const manque = Math.max(haut + DETAIL_VU, dit) - bottom;
  // Never so far that its start leaves by the top.
  cadre.scrollTop += Math.max(0, Math.min(manque, haut - top));
}

const SANS_FOND = Object.freeze({ liste: Object.freeze([]), oublies: 0 });

// The I2C exchanges of a program, its serial messages or its Jacdac exchanges, and the one chosen.
// liste: the last ones (bus/phrases.mjs gives their shape); oublies: how many came before them;
// etat: the line that says what they are; messages: what went wrong with them; vide: what to say
// without any; capture: that of the board, from which the exchanges of liste were decoded; sansFin:
// the end of the observed line was not seen; reperes: in the simulator, the line that is observed: its
// exchanges stand out; sources: each one says the line that made it; debut: the list is shown from
// its start, not followed; surChoix(): one has just been chosen, and is in view; mots: what names
// the list and its lines, for the other buses; fond: { liste, oublies } of the background frames of
// Jacdac, under the list in a part that opens, or null; defile: on a narrow and low panel, the list
// keeps some lines and all of it scrolls, as with a background; fini: the program that made them is
// over; garde: see useLignes.
export function Echanges(proprietes) {
  const { liste, oublies, etat, messages = [], vide, capture, sansFin, reperes } = proprietes;
  const { debut = false, sources = false, surChoix, mots = MOTS, fond = null } = proprietes;
  const { defile = false, fini = false, garde } = proprietes;
  const echanges = useLignes({ liste, oublies }, capture, garde);
  const deFond = useLignes(fond ?? SANS_FOND, capture);
  const [ouvert, setOuvert] = useState(false);
  const idFond = useId();
  // The detail is of the background while something is chosen there. The exchange chosen before is
  // kept meanwhile.
  const surFond = Boolean(ouvert && deFond.montre);
  const { montre, numero, choix } = surFond ? deFond : echanges;
  const { setChoix: choisirFond } = deFond;
  const { setChoix: choisirEchange } = echanges;
  // Another choice among the exchanges, whatever the background shows. The same function from one
  // batch to the next: the lines are memoized.
  const choisir = useCallback(
    (choisi) => {
      choisirFond(null);
      choisirEchange(choisi);
    },
    [choisirFond, choisirEchange],
  );

  const corps = useRef(null);
  const choixVu = montre && `${surFond}-${choix.numero}`;
  useLayoutEffect(() => {
    if (!choixVu) return;
    const detail = corps.current.querySelector('.echanges-detail');
    // Another choice is read from its sentence, wherever the one before was looked at.
    detail.scrollTop = 0;
    if (corps.current.matches('[data-defile], :has(> .echanges-colonne)')) {
      montrerLeDit(corps.current, detail);
    }
  }, [choixVu]);
  // On a narrow and low panel, the view scrolls too (style.css): what is above the lists leaves
  // the room to them and to the detail.
  useLayoutEffect(() => {
    const cadre = corps.current?.closest('.observation-vue > .echanges')?.parentElement;
    if (!choix || !cadre) return;
    cadre.scrollTop +=
      corps.current.getBoundingClientRect().top - cadre.getBoundingClientRect().top;
    montrerLeDit(cadre, corps.current.querySelector('.echanges-detail'));
  }, [choix]);

  const principale = liste.length > 0 && (
    <Liste
      suivi={echanges}
      onChoisir={choisir}
      nom={mots.liste}
      montre={!surFond}
      {...{ debut, sansFin, reperes, sources, surChoix }}
    />
  );
  const texteVide = vide && <p className="echanges-vide">{vide}</p>;
  const colonne = fond && (
    <div className="echanges-colonne">
      {principale || texteVide}
      <button
        type="button"
        className="echanges-fond"
        aria-expanded={ouvert}
        aria-controls={ouvert ? idFond : undefined}
        onClick={() => {
          if (ouvert) choisirFond(null);
          setOuvert(!ouvert);
        }}
      >
        <span aria-hidden="true">{ouvert ? '▾' : '▸'}</span>{' '}
        {mots.fond.titre(fond.oublies + fond.liste.length)}
      </button>
      {ouvert && (
        <div id={idFond} className="echanges-fond-ouvert">
          {fond.liste.length > 0 ? (
            <Liste suivi={deFond} onChoisir={choisirFond} nom={mots.fond.liste} ancre />
          ) : (
            <p className="echanges-vide">{mots.fond.vide}</p>
          )}
        </div>
      )}
    </div>
  );
  let aide = mots.choisir;
  if (fond && liste.length === 0) aide = mots.fond.choisir;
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
      {liste.length === 0 && !fond ? (
        texteVide
      ) : (
        <div ref={corps} className="echanges-corps" data-defile={defile || undefined}>
          {colonne || principale}
          {(liste.length > 0 || (ouvert && fond.liste.length > 0)) && (
            <div className="echanges-detail">
              {montre ? (
                <Detail
                  // Another exchange chosen: no byte of it is.
                  key={choixVu}
                  echange={montre}
                  titre={surFond ? mots.fond.trame(numero) : mots.titre(numero)}
                  capture={capture}
                  illisible={mots.illisible}
                  fini={fini}
                />
              ) : (
                <p className="echanges-aide">{aide}</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

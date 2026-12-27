import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Courbes from '@steamicc/docusaurus-steami/courbes';
import { CarteSimulee } from '../src/simulateur/CarteSimulee.jsx';
import { Reglages } from '../src/simulateur/Reglages.jsx';
import { TEXTES_SIMULATEUR } from '../src/textes/simulateur.fr.mjs';
import { etatDe, messageDe, texteAffiche } from './etats.mjs';
import { direEchec, direEtat, direPrete, lireMessage } from './messages.mjs';
import { creerExplicationsDuSimulateur } from '../src/erreurs/duSimulateur.mjs';
import { TEXTES } from './textes.fr.mjs';

const dire = (message) => window.parent.postMessage(message, window.location.origin);

// The board takes the keyboard. The page of the wiki must not move: the reader has just put it
// where he wants.
function donnerClavier() {
  window.focus();
  document.querySelector('.simu-carte')?.focus({ preventScroll: true });
}

// Opened alone, without the wiki around it.
export function HorsDuWiki() {
  const { debut, lien, fin } = TEXTES.horsDuWiki;
  return (
    <main className="demo-seule">
      <p>
        {debut}
        <a href="/">{lien}</a>
        {fin}
      </p>
    </main>
  );
}

// The sound of the buzzer, muted at first: a browser plays it after a click only.
function BoutonSon({ simulateur }) {
  const { sonActif, activerSon, couperSon } = simulateur;
  const surClic = (e) => {
    (sonActif ? couperSon : activerSon)();
    // The mouse or a finger. Pressed with the keyboard, the button keeps it.
    if (e.detail > 0) donnerClavier();
  };
  return (
    <button type="button" className="demo-bouton" onClick={surClic}>
      {sonActif ? TEXTES_SIMULATEUR.simulateurCouperSon : TEXTES_SIMULATEUR.simulateurActiverSon}
    </button>
  );
}

// What to do, or what happens. While something else than the instruction is said, the instruction
// keeps its room: the board under it must not move.
function Message({ etat, consigne, attendReponse, part }) {
  return (
    <div className="demo-message">
      <p className="demo-gabarit" aria-hidden="true">
        {consigne}
      </p>
      <div>
        <p role="status">{messageDe(etat, { consigne, attendReponse })}</p>
        {etat === 'chargement' && part < 1 && (
          <progress max={1} value={part} aria-label={TEXTES.progression} />
        )}
      </div>
    </div>
  );
}

// The board, dimmed until the program runs and once it is stopped: some programs show nothing before
// a button is pressed. A program that came to its end leaves its result in full light.
function Carte({ simulateur }) {
  // A click on a button of the board would give it the keyboard: Space would press it again,
  // instead of MENU. The board keeps the keyboard; Tab still goes to each button.
  const garderClavier = (e) => {
    if (!e.target.closest('.simu-carte')) return;
    e.preventDefault();
    donnerClavier();
  };
  return (
    <div className="demo-carte" onMouseDown={garderClavier}>
      <CarteSimulee simulateur={simulateur} avecPhoto actif />
      {/* A screen reader has it as the description of the board. */}
      <p className="demo-clavier" aria-hidden="true">
        {TEXTES_SIMULATEUR.simulateurClavier}
      </p>
    </div>
  );
}

// In pixels: about three lines.
const PRES_DU_BAS = 60;

// What the program writes, its end in view, unless the reader has gone up to read again.
function Texte({ texte }) {
  const zone = useRef(null);
  const suivre = useRef(true);
  const haut = useRef(0);
  useEffect(() => {
    if (!suivre.current) return;
    zone.current.scrollTop = zone.current.scrollHeight;
    haut.current = zone.current.scrollTop;
  }, [texte]);
  const surDefilement = ({ currentTarget: e }) => {
    // The scroll above, told late: the reader may have started to go up since.
    if (e.scrollTop === haut.current) return;
    const reste = e.scrollHeight - e.scrollTop - e.clientHeight;
    // On the way down, lines come before the end is reached.
    suivre.current = reste <= (e.scrollTop > haut.current ? PRES_DU_BAS : 1);
    haut.current = e.scrollTop;
  };
  // Where the scroll is smooth, the next line would cancel its first pixels.
  const surMolette = ({ currentTarget: e, deltaY }) => {
    if (deltaY < 0 && e.scrollTop > 0) suivre.current = false;
  };
  return (
    <section className="demo-texte">
      <h2 id="demo-texte">{TEXTES.texte}</h2>
      <pre
        ref={zone}
        role="region"
        aria-labelledby="demo-texte"
        tabIndex={0}
        onScroll={surDefilement}
        onWheel={surMolette}
      >
        {texte}
      </pre>
    </section>
  );
}

// The sentences of the package: the wiki has neither project nor editor.
const { erreurExpliquee } = creerExplicationsDuSimulateur();

// What the error means, under the text that ends with it.
function Explication({ simulateur: { traceback, lancement } }) {
  const erreur = useMemo(
    () => erreurExpliquee({ traceback, lancement, simulee: true }),
    [traceback, lancement],
  );
  if (!erreur) return null;
  const { titre, conseil, lien, nonSimule } = erreur;
  return (
    <div className="demo-explication">
      <p>
        <strong>{lien && !nonSimule ? TEXTES.erreur(lien, titre) : titre}</strong>
      </p>
      <p>{conseil}</p>
    </div>
  );
}

// The answer to input(), there only while the program waits for it.
function Reponse({ simulateur }) {
  const champ = useRef(null);
  useEffect(() => {
    // Not from the page of the wiki, if the reader is there.
    if (document.hasFocus()) champ.current.focus({ preventScroll: true });
    // The bottom of this page, not of the wiki.
    const { scrollingElement } = document;
    scrollingElement.scrollTop = scrollingElement.scrollHeight;
    return () => {
      if (document.hasFocus()) donnerClavier();
    };
  }, []);
  const envoyer = (e) => {
    e.preventDefault();
    simulateur.repondre(champ.current.value);
    champ.current.value = '';
  };
  return (
    <form className="demo-reponse" onSubmit={envoyer}>
      <label htmlFor="demo-reponse">{TEXTES.reponse}</label>
      <input
        id="demo-reponse"
        ref={champ}
        type="text"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="send"
      />
      <button type="submit" className="demo-bouton">
        {TEXTES.envoyer}
      </button>
    </form>
  );
}

// demo: creerDemo() (main.jsx).
export function Demo({ demo }) {
  const { simulateur, journal, isolation, veille } = demo;
  useSyncExternalStore(demo.abonner, () => `${simulateur.version} ${demo.part} ${demo.echec}`);
  const sortie = useSyncExternalStore(journal.abonner, () => journal.texte);
  const [programme, setProgramme] = useState(null);
  const [onglet, setOnglet] = useState(null);
  const { echec } = demo;
  const etat = etatDe(simulateur, programme !== null);
  const texte = texteAffiche(sortie, simulateur.traceback);

  useEffect(() => {
    const surMessage = (e) => {
      const message = lireMessage(e, window);
      if (!message) return;
      if (message.type === 'refus') {
        demo.echouer('contrat');
        return;
      }
      document.documentElement.dataset.theme = message.theme;
      if (message.type !== 'programme' || demo.echec) return;
      setProgramme(message);
      demo.lancer(message);
      if (message.clavier) donnerClavier();
    };
    window.addEventListener('message', surMessage);
    dire(direPrete(isolation));
    return () => window.removeEventListener('message', surMessage);
  }, [demo, isolation]);

  useEffect(() => {
    if (!echec) return;
    simulateur.arreter();
    dire(direEchec(echec));
  }, [echec, simulateur]);
  useEffect(() => {
    if (!echec) dire(direEtat(etat));
  }, [echec, etat]);

  useEffect(() => {
    if (echec || etat !== 'chargement') return undefined;
    veille.demarrer();
    return veille.arreter;
  }, [echec, etat, veille]);

  if (echec) {
    return (
      <main className="demo-seule" data-echec={echec}>
        <p role="alert">{TEXTES.echecs[echec]}</p>
      </main>
    );
  }

  const { arretPossible, attendReponse } = simulateur;
  const relancer = () => {
    demo.lancer(programme);
    donnerClavier();
  };
  // Safari gives the keyboard to nothing after a click, on a button or beside.
  const surClic = () => document.activeElement === document.body && donnerClavier();
  // On a cursor, Space does nothing but move the page.
  const surTouche = (e) => e.key === ' ' && e.target.type === 'range' && e.preventDefault();
  return (
    <main className="demo" data-etat={etat} onClick={surClic} onKeyDown={surTouche}>
      <div className="demo-tete">
        <h1>{TEXTES.titre}</h1>
        {programme?.lecture.son && <BoutonSon simulateur={simulateur} />}
        <button
          type="button"
          className="demo-bouton demo-principal"
          disabled={!programme}
          onClick={!programme || arretPossible ? simulateur.arreter : relancer}
        >
          {!programme || arretPossible ? TEXTES.arreter : TEXTES.relancer}
        </button>
        <Message
          etat={etat}
          consigne={programme?.consigne ?? ''}
          attendReponse={attendReponse}
          part={demo.part}
        />
      </div>
      <Carte simulateur={simulateur} />
      <div className="demo-suite">
        {programme && (
          <div className="simu-reglages">
            <Reglages
              simulateur={simulateur}
              programme={programme.lecture}
              autres={false}
              cle={programme.id}
              choix={onglet}
              onChoisir={setOnglet}
            />
          </div>
        )}
        {texte && <Texte texte={texte} />}
        <Explication simulateur={simulateur} />
        <Courbes courbes={demo.courbes} nom={TEXTES.fichierCourbes} classeBouton="demo-bouton" />
        {attendReponse && <Reponse simulateur={simulateur} />}
      </div>
    </main>
  );
}

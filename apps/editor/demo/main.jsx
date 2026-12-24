// The demo of the wiki: the simulated board alone, in a frame, for one program that the wiki gives
// (messages.mjs). Built apart from the editor (vite.config.mjs), and served by the wiki.
import { createRoot } from 'react-dom/client';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
// In this order, as in the editor (src/main.jsx).
import '../src/commun.css';
import '../src/simulateur/simulateur.css';
import './demo.css';
import { creerJournal } from '../src/carte/journalTexte.mjs';
import { creerSimulateur } from '../src/simulateur/simulateur.mjs';
import { Demo, HorsDuWiki } from './Demo.jsx';
import { dansLeWiki } from './messages.mjs';
import { creerPremierAppui } from './premierAppui.mjs';
import { creerTelechargement, creerVeille } from './telechargement.mjs';

// Without a byte for so long, the loading has failed.
const SILENCE_MS = 20_000;
// The watch above decides, not the controller: a slow loading goes on.
const CHARGEMENT_MS = 60 * 60_000;

// What is missing in the demo: the controller fills it.
const SANS_COURBES = { ajouter() {}, vider() {}, retirerFin() {} };

// Everything that a demo needs, out of React: it starts before the wiki answers.
function creerDemo() {
  const base = new URL('simulateur/', document.baseURI).href;
  const isolation = globalThis.crossOriginIsolated ? 'ok' : 'refusee';
  const journal = creerJournal();
  const abonnes = new Set();
  let echec = isolation === 'ok' ? null : 'isolation';
  const publier = () => abonnes.forEach((fn) => fn());
  const echouer = (code) => {
    if (echec) return;
    echec = code;
    publier();
  };

  const veille = creerVeille({ delai: SILENCE_MS, surSilence: () => echouer('chargement') });
  const telechargement =
    isolation === 'ok' &&
    creerTelechargement({
      ...{ base, tailles: __TAILLES__ },
      surChangement() {
        veille.signe();
        publier();
      },
    });
  if (telechargement) telechargement.fichiers.catch(() => echouer('chargement'));

  let lecture = null;
  const simulateur = creerSimulateur({
    creerWorker() {
      const worker = new Worker(new URL('./moteur.worker.mjs', import.meta.url), {
        type: 'module',
      });
      worker.addEventListener('message', veille.signe);
      telechargement.fichiers.then(
        (fichiers) => worker.postMessage({ type: 'fichiers', fichiers }),
        () => {}, // told above
      );
      return worker;
    },
    ...{ journal, courbes: SANS_COURBES, isolation, base },
    // Read before, by the wiki.
    chargerLecture: () => ({ lireProgramme: () => lecture }),
    delaiChargement: CHARGEMENT_MS,
  });
  const { attendre, appuyer, relacher } = creerPremierAppui(simulateur);
  window.addEventListener('pagehide', simulateur.fermer, { once: true });
  simulateur.preparer();

  return {
    ...{ journal, isolation, veille, echouer },
    // The controller, with the buttons above.
    simulateur: Object.assign(Object.create(simulateur), { appuyer, relacher }),
    get echec() {
      return echec ?? (simulateur.probleme && 'chargement');
    },
    get part() {
      return telechargement ? telechargement.part : 0;
    },
    lancer(programme) {
      lecture = programme.lecture;
      simulateur.executer(programme);
      attendre();
    },
    abonner(fn) {
      abonnes.add(fn);
      const quitter = simulateur.abonner(fn);
      return () => {
        abonnes.delete(fn);
        quitter();
      };
    },
  };
}

createRoot(document.getElementById('racine')).render(
  dansLeWiki(window) ? <Demo demo={creerDemo()} /> : <HorsDuWiki />,
);

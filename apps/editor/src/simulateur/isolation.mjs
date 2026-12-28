// The simulator needs an isolated page (SharedArrayBuffer), hence two headers that
// GitHub Pages cannot send: the service worker of public/isolation.js adds them. It only
// serves the pages loaded after it: on a first visit, the page is loaded a second time,
// before the application is mounted.
import { estFenetrePrincipale } from '../carte/navigateur.mjs';

// How long a first visit waits for the service worker, then for the reload. After that
// the application opens without isolation; the next visit will have it. A browser that refuses
// the service worker says so at once: only a slow one is waited for. Firefox, on a loaded
// machine, took up to 7 s.
const ATTENTE_MS = 10_000;
const ATTENTE_RECHARGEMENT_MS = 5000;

// Says that this page has already been reloaded. In the state of the history: it needs no
// storage, which the browser may refuse.
const MARQUE = 'isolationTentee';

// The mark alone is not enough: Chromium loses it when the page becomes isolated. WebKit
// keeps it, but does not always tell a reload.
function dejaRechargee({ history, performance }) {
  if (history.state?.[MARQUE]) return true;
  return performance.getEntriesByType('navigation')[0]?.type === 'reload';
}

// 'ok': SharedArrayBuffer can be used. 'cadre': the page is in a frame, which only the
// page around it could isolate. 'refusee': no service worker, or without effect.
export function etatIsolation(fenetre = globalThis) {
  if (fenetre.crossOriginIsolated) return 'ok';
  return estFenetrePrincipale(fenetre) ? 'refusee' : 'cadre';
}

const delai = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// True when the mark is really in the history: without it, a reload could loop.
function marquer({ history }) {
  history.replaceState({ ...history.state, [MARQUE]: true }, '');
  return history.state?.[MARQUE] === true;
}

function effacerMarque({ history }) {
  if (!history.state?.[MARQUE]) return;
  const etat = { ...history.state };
  delete etat[MARQUE];
  history.replaceState(Object.keys(etat).length > 0 ? etat : null, '');
}

async function tenter({ fenetre, adresse, attente, attenteRechargement }) {
  const etat = etatIsolation(fenetre);
  if (etat === 'ok') effacerMarque(fenetre);
  if (etat !== 'refusee') return;
  // An old browser, that no header would isolate.
  if (typeof fenetre.crossOriginIsolated !== 'boolean') return;
  const { serviceWorker } = fenetre.navigator;
  // Already served by the service worker, or already reloaded: once more changes nothing.
  if (!serviceWorker || serviceWorker.controller || dejaRechargee(fenetre)) return;

  // No registration at all is a refusal too: this is what Playwright answers when it blocks
  // the service workers.
  const pret = serviceWorker.register(adresse).then((r) => r.active ?? serviceWorker.ready);
  const actif = await Promise.race([pret.then(() => true), delai(attente).then(() => false)]);
  if (!actif || !marquer(fenetre)) return;
  fenetre.location.reload();
  // The page goes away here. If it does not (the student pressed Esc), it opens as it is,
  // and the reload is given up: it would take away what is typed.
  await delai(attenteRechargement);
  fenetre.stop();
}

// Resolves when the application can be mounted, whatever happened. On a first visit, the
// page is reloaded instead.
export async function isolerPage({
  fenetre = globalThis,
  adresse,
  attente = ATTENTE_MS,
  attenteRechargement = ATTENTE_RECHARGEMENT_MS,
}) {
  try {
    await tenter({ fenetre, adresse, attente, attenteRechargement });
  } catch {
    // Refused by the browser: the page works without isolation.
  }
}

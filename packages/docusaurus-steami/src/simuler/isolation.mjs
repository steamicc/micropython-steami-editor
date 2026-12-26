// Isoler la page du site pour le simulateur, qui a besoin de la mémoire partagée. GitHub Pages ne
// peut pas envoyer les deux en-têtes demandés : un service worker (service-worker/isolation.js) les ajoute,
// et la page doit être rechargée une fois pour les recevoir.
//
// Au clic : etatIsolation(), puis preparer(), puis recharger(). Au retour : reprendre(). Le
// rechargement suit toujours un clic : reprendre() ne recharge jamais, donc rien ne boucle. Rien
// n'est retenu d'une visite à l'autre : Safari oublie le service worker après une semaine sans
// visite, et un nouveau clic recharge alors de nouveau.
//
// Sans React. Rien ici ne lève d'erreur : un échec est rendu, comme false, null ou un mot.

const ADRESSE = '/isolation.js';
const CLE = 'steami-simuler';

// Attente du service worker, puis du rechargement. Les deux passent par le réseau, parfois très
// lent (classe entière, GitHub Pages juste après une mise en ligne). Un rechargement peut aussi ne
// pas avoir lieu (touche Échap, demande de confirmation refusée).
const ATTENTE_SERVICE_WORKER_MS = 20000;
// Attente d'une nouvelle version du service worker, quand le navigateur en a déjà une qui marche.
const ATTENTE_VERSION_MS = 3000;
const ATTENTE_RECHARGEMENT_MS = 20000;

// Les erreurs d'un navigateur qui interdit les service workers (réglages, navigation privée).
const REFUS = ['SecurityError', 'NotSupportedError'];

const delai = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pageDe = ({ location }) => location.pathname.replace(/\/$/, '');

// 'isolee' : le simulateur peut tourner. 'cadre' : la page est affichée dans un autre site, que
// seul celui-ci pourrait isoler ; dans un onglet, elle marcherait. 'refusee' : le navigateur n'a
// pas ce qu'il faut. 'a-preparer' : preparer() et recharger() peuvent l'isoler.
export function etatIsolation(fenetre = globalThis) {
  if (fenetre.crossOriginIsolated) return 'isolee';
  if (fenetre.top !== fenetre.self) return 'cadre';
  try {
    const possible =
      typeof fenetre.crossOriginIsolated === 'boolean' && fenetre.navigator.serviceWorker;
    return possible ? 'a-preparer' : 'refusee';
  } catch {
    return 'refusee';
  }
}

function marquer(fenetre, marque) {
  try {
    const texte = JSON.stringify(marque);
    fenetre.sessionStorage.setItem(CLE, texte);
    return fenetre.sessionStorage.getItem(CLE) === texte;
  } catch {
    return false;
  }
}

function effacer(fenetre) {
  try {
    fenetre.sessionStorage.removeItem(CLE);
  } catch {
    // Stockage refusé : aucune marque n'a pu y être mise.
  }
}

async function activer({ serviceWorker }, adresse, attenteVersion) {
  const registration = await serviceWorker.register(adresse);
  // Le navigateur peut avoir gardé une version de retrait, qui n'isole pas les pages : demander
  // celle qui est en ligne. Sans réponse, celle qu'il a fera l'affaire.
  if (registration.active) {
    const enLigne = registration.update?.().catch(() => {});
    await Promise.race([enLigne, delai(attenteVersion)]);
  }
  const suivi = registration.installing ?? registration.waiting ?? registration.active;
  // « activating » suffit : la page rechargée attend la fin, et WebKit la retarde parfois jusque-là.
  const pret = () => ['activating', 'activated'].includes(suivi.state);
  await new Promise((resolve) => {
    const voir = () => (pret() || suivi.state === 'redundant') && resolve();
    suivi.addEventListener?.('statechange', voir);
    voir();
  });
  return pret() ? 'prete' : 'chargement';
}

// Enregistre le service worker et attend qu'il soit actif. Rend 'prete', 'refusee' (le navigateur
// ne veut pas) ou 'chargement' (réseau lent ou coupé : un autre essai peut réussir).
// Ne recharge pas : l'appelant vérifie d'abord qu'aucune carte n'est connectée.
export async function preparer({
  fenetre = globalThis,
  adresse = ADRESSE,
  attente = ATTENTE_SERVICE_WORKER_MS,
  attenteVersion = ATTENTE_VERSION_MS,
} = {}) {
  const etat = etatIsolation(fenetre);
  if (etat !== 'a-preparer') return etat === 'isolee' ? 'prete' : 'refusee';
  // Sans marque possible, le rechargement serait perdu : ne rien installer pour rien.
  const marquable = marquer(fenetre, {});
  effacer(fenetre);
  if (!marquable) return 'refusee';
  try {
    return await Promise.race([
      activer(fenetre.navigator, adresse, attenteVersion),
      delai(attente).then(() => 'chargement'),
    ]);
  } catch (erreur) {
    // Un réseau coupé donne une TypeError.
    return REFUS.includes(erreur?.name) ? 'refusee' : 'chargement';
  }
}

// Recharge la page pour y rouvrir la démo `demo`, `haut` étant sa position dans la fenêtre. Sert au
// premier clic, et à « Réessayer » sur une page déjà isolée. Ne rend false que si la page est
// toujours là : la marque ne peut pas être gardée, ou le rechargement n'a pas eu lieu.
export async function recharger({
  fenetre = globalThis,
  demo,
  haut,
  attente = ATTENTE_RECHARGEMENT_MS,
}) {
  if (!marquer(fenetre, { demo, haut, page: pageDe(fenetre) })) return false;
  fenetre.location.reload();
  // La page disparaît ici. Sinon, abandonner : rechargée plus tard, elle surprendrait le lecteur.
  await delai(attente);
  fenetre.stop();
  effacer(fenetre);
  return false;
}

function lireMarque(fenetre) {
  try {
    return JSON.parse(fenetre.sessionStorage.getItem(CLE));
  } catch {
    return null;
  }
}

// À l'arrivée sur la page : { haut, isolee } si recharger() vient de la recharger pour cette démo,
// sinon null. La marque est effacée par cette lecture. Une page peut avoir plusieurs démos : celle
// d'une autre démo de la même page lui est laissée. `isolee` à false : le rechargement n'a rien
// changé, le navigateur refuse.
export function reprendre({ fenetre = globalThis, demo }) {
  const marque = lireMarque(fenetre);
  if (marque?.demo && marque.page === pageDe(fenetre) && marque.demo !== demo) return null;
  effacer(fenetre);
  if (marque?.demo !== demo || marque?.page !== pageDe(fenetre)) return null;
  return { haut: marque.haut, isolee: etatIsolation(fenetre) === 'isolee' };
}

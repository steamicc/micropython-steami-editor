// Service worker : ajoute les deux en-têtes qui isolent la page (mémoire partagée, demandée par le
// simulateur), car GitHub Pages ne peut pas les envoyer. Enregistré par
// simuler/isolation.mjs, pour tout le site. Il ne garde rien en cache.
//
// Seuls les pages, les cadres et les workers du site passent par lui : les en-têtes ne comptent
// que là. Un cadre sans ces en-têtes resterait vide dans une page isolée. Tout le reste (scripts,
// images, firmwares, autres sites) va droit au réseau.
//
// Ne jamais supprimer ni déplacer ce fichier : les navigateurs qui l'ont le garderaient. Pour le
// retirer, voir « Retirer l'isolation » dans le README du paquet.
const ENTETES = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};
const DESTINATIONS = ['document', 'iframe', 'worker', 'sharedworker'];

// Une nouvelle version remplace aussitôt la précédente : il n'y a pas d'état à garder, les pages
// ouvertes ne voient rien.
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('fetch', (event) => {
  const { url, destination } = event.request;
  if (!DESTINATIONS.includes(destination) || !url.startsWith(`${self.location.origin}/`)) return;
  event.respondWith(fetch(event.request).then(isoler));
});

function isoler(reponse) {
  // Une redirection, que le navigateur suit lui-même, ne peut pas être refaite.
  if (reponse.status === 0) return reponse;
  try {
    const headers = new Headers(reponse.headers);
    for (const [nom, valeur] of Object.entries(ENTETES)) headers.set(nom, valeur);
    // Le corps est transmis au fil de l'eau, quelle que soit sa taille.
    return new Response(reponse.body, {
      status: reponse.status,
      statusText: reponse.statusText,
      headers,
    });
  } catch {
    // Mieux vaut une page sans isolation que pas de page.
    return reponse;
  }
}

// Retrait de l'isolation, premier temps (voir « Retirer l'isolation » dans le README du paquet). Prend la
// place de static/isolation.js le jour du retrait ; n'est pas servi d'ici là.
//
// Les pages ne sont plus isolées. Une page ouverte avant le retrait l'est encore, et le reste d'un
// lien à l'autre : ses cadres, schémas compris, seraient vides sans cet en-tête.
const ENTETES = { 'Cross-Origin-Embedder-Policy': 'require-corp' };
const DESTINATIONS = ['iframe', 'worker', 'sharedworker'];

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('fetch', (event) => {
  const { url, destination } = event.request;
  if (!DESTINATIONS.includes(destination) || !url.startsWith(`${self.location.origin}/`)) return;
  event.respondWith(fetch(event.request).then(laisserPasser));
});

function laisserPasser(reponse) {
  // Une redirection, que le navigateur suit lui-même, ne peut pas être refaite.
  if (reponse.status === 0) return reponse;
  try {
    const headers = new Headers(reponse.headers);
    for (const [nom, valeur] of Object.entries(ENTETES)) headers.set(nom, valeur);
    return new Response(reponse.body, {
      status: reponse.status,
      statusText: reponse.statusText,
      headers,
    });
  } catch {
    return reponse;
  }
}

// Service worker: adds the two headers that isolate the page (SharedArrayBuffer, for the
// simulator), because GitHub Pages cannot send them. Registered by
// src/simulateur/isolation.mjs. It caches nothing.
//
// Only the pages and the workers go through it, because the headers count only there. All
// the rest (scripts, firmware, examples, other origins) goes straight to the network.
//
// To withdraw it, never delete this file: the browsers that have it would keep it. The
// README says how.
const ENTETES = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};
const DESTINATIONS = ['document', 'worker', 'sharedworker'];

// A new version replaces the previous one at once: it keeps no state, so open pages do not
// notice.
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('fetch', (event) => {
  const { url, destination } = event.request;
  if (!DESTINATIONS.includes(destination) || !url.startsWith(`${self.location.origin}/`)) return;
  event.respondWith(fetch(event.request).then(isoler));
});

function isoler(reponse) {
  // A redirection, that the browser follows by itself, cannot be rebuilt.
  if (reponse.status === 0) return reponse;
  try {
    const headers = new Headers(reponse.headers);
    for (const [nom, valeur] of Object.entries(ENTETES)) headers.set(nom, valeur);
    // The body is passed on as it comes, whatever its size.
    return new Response(reponse.body, {
      status: reponse.status,
      statusText: reponse.statusText,
      headers,
    });
  } catch {
    // Better a page without isolation than no page.
    return reponse;
  }
}

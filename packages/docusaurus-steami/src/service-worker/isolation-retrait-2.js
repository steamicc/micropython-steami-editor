// Retrait de l'isolation, second temps, quelques semaines après le premier (voir « Retirer
// l'isolation » dans le README du paquet). Prend la place de static/isolation.js et y reste pour toujours :
// un navigateur peut revenir des mois plus tard. Il s'y désinstalle tout seul.
self.addEventListener('install', () => self.skipWaiting());
// Pas d'écouteur « fetch » : tout vient droit du réseau. Les pages ouvertes restent comme elles sont.
self.addEventListener('activate', (event) => event.waitUntil(self.registration.unregister()));

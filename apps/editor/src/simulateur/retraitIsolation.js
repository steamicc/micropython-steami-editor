// Service worker that takes the place of public/isolation.js to withdraw it (see the
// README): the browsers that have the isolation get rid of it by themselves. Not built:
// copied over public/isolation.js the day it is needed.
self.addEventListener('install', () => self.skipWaiting());
// No 'fetch' listener: from now on every page comes straight from the network. The open
// pages stay as they are.
self.addEventListener('activate', (event) => event.waitUntil(self.registration.unregister()));

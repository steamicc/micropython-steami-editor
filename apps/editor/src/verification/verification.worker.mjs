// The worker of the check: one engine of MicroPython, which only compiles.
// Received: preparer { base }, then verifier { numero, texte, curseur }. base: the absolute
// URL of the folder simulateur/ of the site; only micropython.mjs and its wasm are read there.
// Sent: pret, or echec { message }; then reponse { numero, faute, enCours } (service.mjs).
import { creerCompilateur } from './compilation.mjs';
import { creerService } from './service.mjs';

// Same sizes as the engine of the simulator: a program that runs there compiles here.
const TAS = 4 * 1024 * 1024; // bytes
const PILE = 4096;

async function charger(base) {
  const { loadMicroPython } = await import(
    /* @vite-ignore */ new URL('micropython.mjs', base).href
  );
  const mp = await loadMicroPython({
    heapsize: TAS,
    pystack: PILE,
    linebuffer: false,
    stdout() {},
    stderr() {},
    stdin() {
      throw new Error('no keyboard');
    },
  });
  return creerCompilateur(mp);
}

const recevoir = creerService({ charger, repondre: (message) => self.postMessage(message) });
self.addEventListener('message', ({ data }) => recevoir(data));

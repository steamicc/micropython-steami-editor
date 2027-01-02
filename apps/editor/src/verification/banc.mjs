// The checker in Node, for the tests: the real one, or another adapter, with the types of
// MicroPython and those of an API: a small one, or the one of the board.
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { lirePyright } from '../../scripts/pyright.mjs';
import { typesDe } from '../../scripts/types.mjs';
import { creerMoteurDeVerification } from './moteurDeVerification.mjs';
import { adaptateurPyright } from './pyright/adaptateur.mjs';

const CHEMIN = fileURLToPath(new URL('../../pyright/pyright.worker.js', import.meta.url));

function creerWorker() {
  const thread = new Worker(new URL('./cale.cjs', import.meta.url), { workerData: CHEMIN });
  return {
    postMessage: (message, transfert) => thread.postMessage(message, transfert),
    addEventListener(type, fn) {
      thread.on(type, (recu) => fn(type === 'message' ? { data: recu } : recu));
    },
    terminate: () => thread.terminate(),
  };
}

export const PETITE_API = {
  modules: {
    steami: {
      source: 'lib',
      classes: {
        Led: { methodes: { on: [], off: [] }, constantes: ['RED', 'GREEN', 'BLUE'] },
        Screen: { methodes: { text: [], show: [] } },
      },
    },
    bme280: { source: 'lib', classes: { BME280: { methodes: { temperature: [] } } } },
    jacdac: { source: 'lib' },
  },
};

export async function lireTypes(api = PETITE_API) {
  const { 'micropython.json': micropython } = await lirePyright();
  return typesDe(JSON.parse(micropython), api);
}

export const dansNode = adaptateurPyright({ creerWorker });

// options: those of creerMoteurDeVerification().
export const ouvrirBanc = ({ api, ...options } = {}) =>
  creerMoteurDeVerification({
    demarrer: dansNode,
    lireTypes: () => lireTypes(api),
    delaiMs: 10_000,
    ...options,
  });

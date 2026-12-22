// The room of an extension under Node, for the tests: the same harness and the same messages in
// a worker of Node. It shuts nothing in: only the browser does (piece.js).
import { readFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { creerPair } from '../pair.mjs';
import { creerAppareil } from './appareil.mjs';

const HARNAIS = readFileSync(new URL('./harnais.js', import.meta.url), 'utf8');

const VERS_LE_WEB = `
const { parentPort } = require('node:worker_threads');
globalThis.self = globalThis;
self.addEventListener = (type, fn) => process.on(
  type === 'error' ? 'uncaughtException' : 'unhandledRejection',
  (e) => fn({ error: e, reason: e, preventDefault() {} }),
);
self.importerExtension = (code) => {
  const url = 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
  return { url, module: import(url) };
};
parentPort.once('message', ({ harnais, port, ...data }) => {
  (0, eval)(harnais);
  self.onmessage({ data, ports: [port] });
});`;

const ouvertes = new Set();

export function ouvrirPiece(depart) {
  const worker = new Worker(VERS_LE_WEB, { eval: true });
  ouvertes.add(worker);
  const { port1, port2 } = new MessageChannel();
  worker.postMessage({ harnais: HARNAIS, port: port2, ...depart }, [port2]);
  return {
    port: port1,
    fermer() {
      port1.close();
      ouvertes.delete(worker);
      worker.terminate();
    },
  };
}

// The rooms that a failed test left open.
export const fermerPieces = () => Promise.all([...ouvertes].map((worker) => worker.terminate()));

// Those of creerAppareils() (../appareils.mjs), under Node.
export const modulesDeBanc = async () => ({ creerPair, creerAppareil, ouvrirPiece });

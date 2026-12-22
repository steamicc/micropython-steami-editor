// The room of an extension under Node, for the tests: the same harness and the same messages in
// a worker of Node. It shuts nothing in: only the browser does (piece.js).
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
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

const DEMARRAGE_MS = 20_000;

// Adds an extension of the site (public/extensions/, scripts/extensions.mjs) on the air of a
// board (nouvelAir() of ../banc.mjs), beside this board (adresseCarte) and its program; its
// panel is there. Gives { adresse, nom, appareil, fermer() }.
export async function poserAppareil(id, { air, adresseCarte, fichiers }) {
  const url = new URL(`../../../public/extensions/${id}.mjs`, import.meta.url);
  const code = await readFile(url, 'utf8').catch(() => {
    throw new Error(`no extension ${id} in public/extensions/: see epinglage/extensions.json`);
  });
  const radio = creerPair({ canal: new BroadcastChannel(air) });
  const appareil = creerAppareil({ radio, adresseCarte, code, ouvrirPiece });
  appareil.programme(fichiers);
  const fermer = () => {
    appareil.fermer();
    radio.fermer();
  };
  const limite = Date.now() + DEMARRAGE_MS;
  while (appareil.controles.length === 0) {
    if (appareil.arret || Date.now() > limite) {
      fermer();
      throw new Error(`extension ${id}: ${appareil.arret?.detail ?? 'no panel'}`);
    }
    await new Promise((r) => setTimeout(r, 20));
  }
  return { adresse: radio.adresse, nom: radio.nom, appareil, fermer };
}

// Those of creerAppareils() (../appareils.mjs), under Node.
export const modulesDeBanc = async () => ({ creerPair, creerAppareil, ouvrirPiece });

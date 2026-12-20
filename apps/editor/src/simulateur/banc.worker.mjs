// What a Web Worker has and a worker of Node does not, for moteur.worker.mjs.
import { readFile } from 'node:fs/promises';
import { parentPort } from 'node:worker_threads';

globalThis.self = {
  postMessage: (message) => parentPort.postMessage(message),
  addEventListener: (_type, fn) => parentPort.on('message', (data) => fn({ data })),
};
// fetch() of Node refuses file:.
globalThis.fetch = async (url) => {
  const texte = await readFile(new URL(url), 'utf8').catch(() => null);
  return { ok: texte !== null, status: texte === null ? 404 : 200, json: () => JSON.parse(texte) };
};
// What came before this import ends is kept by the port until then.
await import('./moteur.worker.mjs');

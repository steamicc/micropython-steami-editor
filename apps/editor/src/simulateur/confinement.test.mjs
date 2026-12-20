import assert from 'node:assert/strict';
import test from 'node:test';
import { Worker } from 'node:worker_threads';

// confiner() empties the whole thread: in one of its own, with the names that a Web
// Worker has on its prototypes.
const ESSAI = `
const { parentPort } = await import('node:worker_threads');
const { confiner } = await import(${JSON.stringify(new URL('./confinement.mjs', import.meta.url).href)});
class Portee { get caches() { return 1; } importScripts() {} }
Object.setPrototypeOf(globalThis, Portee.prototype);
globalThis.indexedDB = {};
Object.defineProperty(globalThis, 'fixe', { value: 1 });
const restes = confiner();
const codes = [
  () => (function () {}).constructor('return 1'),
  () => (async () => {}).constructor('return 1'),
  () => (function* () {}).constructor('yield 1'),
  () => (async function* () {}).constructor('yield 1'),
  () => Reflect.construct((() => {}).constructor, ['return 1']),
  () => Object.constructor('return 1'),
].map((f) => { try { f(); return 'code'; } catch (err) { return err.constructor.name; } });
const presents = ['fetch', 'WebSocket', 'indexedDB', 'caches', 'importScripts', 'setTimeout', 'eval',
  'Function', 'Worker', 'BroadcastChannel', 'MessageChannel', 'navigator'].filter((n) => n in globalThis);
parentPort.postMessage({ restes, codes, presents, calcul: Math.max(1, 2), json: JSON.stringify([1]) });
`;

test('a confined thread makes no code from a text, and keeps the language only', async () => {
  const worker = new Worker(new URL(`data:text/javascript,${encodeURIComponent(ESSAI)}`));
  const resultat = await new Promise((resoudre, rejeter) => {
    worker.on('message', resoudre);
    worker.on('error', rejeter);
  });
  await worker.terminate();
  assert.deepEqual(resultat, {
    restes: ['fixe'],
    codes: Array(6).fill('TypeError'),
    presents: [],
    calcul: 2,
    json: '[1]',
  });
});

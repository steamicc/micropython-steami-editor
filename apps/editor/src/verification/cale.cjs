// Runs a classic worker of the browser in a thread of Node, for the tests.
const { readFileSync } = require('node:fs');
const { exit } = require('node:process');
const { parentPort, workerData } = require('node:worker_threads');
const { runInThisContext } = require('node:vm');

const ecoutes = new Set();
globalThis.self = globalThis;
globalThis.addEventListener = (type, fn) => type === 'message' && ecoutes.add(fn);
globalThis.postMessage = (message, transfert) => parentPort.postMessage(message, transfert);
globalThis.close = () => exit();
parentPort.on('message', (data) => {
  for (const fn of ecoutes) fn({ data });
  globalThis.onmessage?.({ data });
});
runInThisContext(readFileSync(workerData, 'utf8'), { filename: workerData });

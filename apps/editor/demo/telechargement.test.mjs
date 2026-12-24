import assert from 'node:assert/strict';
import test from 'node:test';
import { creerTelechargement, creerVeille } from './telechargement.mjs';

const BASE = 'https://wiki.steami.cc/demo/1.2.3/simulateur/';

// Answers whose bytes come when the test wants.
function reseau() {
  const demandes = new Map();
  const recuperer = async (adresse) => {
    let flux;
    const corps = new ReadableStream({ start: (c) => (flux = c) });
    demandes.set(adresse.replace(BASE, ''), flux);
    return new Response(corps);
  };
  return { demandes, recuperer };
}
const tour = () => new Promise((resolve) => setImmediate(resolve));

test('the part that has come, then the files', async () => {
  const { demandes, recuperer } = reseau();
  const parts = [];
  let signes = 0;
  const t = creerTelechargement({
    ...{ base: BASE, tailles: { 'lib.json': 6, 'micropython.wasm': 2 }, recuperer },
    surChangement: () => {
      parts.push(t.part);
      signes += 1;
    },
  });
  assert.equal(t.part, 0);
  await tour();
  demandes.get('lib.json').enqueue(Uint8Array.of(1, 2, 3, 4));
  await tour();
  demandes.get('micropython.wasm').enqueue(Uint8Array.of(9, 8));
  demandes.get('micropython.wasm').close();
  await tour();
  demandes.get('lib.json').enqueue(Uint8Array.of(5, 6));
  demandes.get('lib.json').close();
  assert.deepEqual(await t.fichiers, {
    ...{ 'lib.json': Uint8Array.of(1, 2, 3, 4, 5, 6), 'micropython.wasm': Uint8Array.of(9, 8) },
  });
  assert.deepEqual(parts, [0.5, 0.75, 1]);
  assert.equal(signes, 3);
});

test('a size that is not the expected one: never more than all', async () => {
  const t = creerTelechargement({
    ...{ base: BASE, tailles: { 'lib.json': 1 }, surChangement() {} },
    recuperer: async () => new Response(Uint8Array.of(1, 2, 3)),
  });
  await t.fichiers;
  assert.equal(t.part, 1);
});

test('a file that is not there: an error', async () => {
  const t = creerTelechargement({
    ...{ base: BASE, tailles: { 'lib.json': 1 }, surChangement() {} },
    recuperer: async () => new Response('absent', { status: 404 }),
  });
  await assert.rejects(t.fichiers, /lib\.json: HTTP 404/);
});

test('the watch: a silence only, however long the whole takes', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const { tick } = context.mock.timers;
  const avancer = tick.bind(context.mock.timers);
  let silences = 0;
  const veille = creerVeille({ delai: 20_000, surSilence: () => (silences += 1) });
  // Nothing is awaited yet.
  veille.signe();
  avancer(60_000);
  assert.equal(silences, 0);

  veille.demarrer();
  for (let i = 0; i < 10; i++) {
    avancer(19_000);
    veille.signe();
  }
  assert.equal(silences, 0);
  avancer(19_999);
  assert.equal(silences, 0);
  avancer(1);
  assert.equal(silences, 1);
  // Told once.
  veille.signe();
  avancer(60_000);
  assert.equal(silences, 1);

  veille.demarrer();
  veille.arreter();
  avancer(60_000);
  assert.equal(silences, 1);
});

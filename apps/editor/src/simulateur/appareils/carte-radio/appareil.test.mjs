import assert from 'node:assert/strict';
import test from 'node:test';
import { creerPair } from '../../pair.mjs';
import { MESSAGES_MAX, creerCarteRadio, lireSaisie } from './appareil.mjs';
import { GENRES } from './messages.mjs';

let numero = 0;
// Radio boards on the same air. The first one is, for the others, the board of their tab.
function cartes(n) {
  const nom = `carte-radio-test-${numero++}`;
  const pairs = Array.from({ length: n }, () => creerPair({ canal: new BroadcastChannel(nom) }));
  const appareils = pairs.map((radio) => {
    const changements = { n: 0 };
    const surChangement = () => (changements.n += 1);
    const appareil = creerCarteRadio({ radio, carte: pairs[0].adresse, surChangement });
    return Object.assign(Object.create(appareil), { changements });
  });
  return {
    appareils,
    fermer() {
      appareils.forEach((a) => a.fermer());
      pairs.forEach((p) => p.fermer());
    },
  };
}
async function attendre(condition) {
  for (let i = 0; i < 700; i++) {
    if (condition()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail('not seen');
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const programme = (contenu) => [{ nom: 'main.py', contenu }];
const vus = ({ messages }) => messages.map(({ de, nom, texte }) => [de, nom, texte]);

test('what is typed: a text alone, else a number when it is written as one', () => {
  const lire = (nom, texte) => {
    const { genre, valeur } = lireSaisie(nom, texte);
    return [genre, valeur];
  };
  assert.deepEqual(lire('', '21'), [GENRES.texte, '21']);
  assert.deepEqual(lire('t', '21'), [GENRES.entier, 21n]);
  assert.deepEqual(lire('t', ' -3 '), [GENRES.entier, -3n]);
  assert.deepEqual(lire('t', '+4'), [GENRES.entier, 4n]);
  assert.deepEqual(lire('t', '21.5'), [GENRES.decimal, 21.5]);
  assert.deepEqual(lire('t', '21,5'), [GENRES.decimal, 21.5]);
  assert.deepEqual(lire('t', '1,2,3'), [GENRES.texteNomme, '1,2,3']);
  assert.deepEqual(lire('t', '12 h'), [GENRES.texteNomme, '12 h']);
  assert.deepEqual(lire('t', ''), [GENRES.texteNomme, '']);
});

test('a text and values go from one to the other, once each, in their order', async () => {
  const { appareils, fermer } = cartes(2);
  const [a, b] = appareils;
  try {
    assert.equal(a.envoyer('', 'Zoé'), null);
    assert.equal(a.envoyer('temp', '21,50'), null);
    assert.equal(a.envoyer('temp', '3,0'), null);
    assert.deepEqual(vus(a), [
      [null, null, 'Zoé'],
      [null, 'temp', '21.5'],
      [null, 'temp', '3.0'],
    ]);
    await attendre(() => b.messages.length === 3);
    await pause(700);
    assert.deepEqual(vus(b), [
      [a.nom, null, 'Zoé'],
      [a.nom, 'temp', '21.5'],
      [a.nom, 'temp', '3.0'],
    ]);
    assert.ok(b.changements.n >= 3);
  } finally {
    fermer();
  }
});

test('two devices that send at the same time hear each other', async () => {
  const { appareils, fermer } = cartes(2);
  const [a, b] = appareils;
  try {
    a.envoyer('', 'x'.repeat(60));
    await pause(300);
    b.envoyer('', 'reponse'); // it waits for the end of the other one
    await attendre(() => a.messages.length === 2 && b.messages.length === 2);
    assert.equal(b.messages.at(-1).texte, 'x'.repeat(60));
  } finally {
    fermer();
  }
});

test('too long a message is not sent: its number of bytes', () => {
  const { appareils, fermer } = cartes(1);
  try {
    assert.equal(appareils[0].envoyer('', 'é'.repeat(65)), 130);
    assert.equal(appareils[0].envoyer('nom', 'x'.repeat(125)), 129);
    assert.deepEqual(appareils[0].messages, []);
    assert.equal(appareils[0].envoyer('', 'x'.repeat(128)), null);
  } finally {
    fermer();
  }
});

test('the list keeps the last messages', () => {
  const { appareils, fermer } = cartes(1);
  try {
    for (let i = 0; i < MESSAGES_MAX + 5; i++) appareils[0].envoyer('', `${i}`);
    const { messages } = appareils[0];
    assert.equal(messages.length, MESSAGES_MAX);
    assert.equal(messages.at(-1).texte, `${MESSAGES_MAX + 4}`);
    assert.equal(new Set(messages.map((m) => m.cle)).size, MESSAGES_MAX);
  } finally {
    fermer();
  }
});

test('the group: that of the program, until the pupil chooses one', () => {
  const { appareils, fermer } = cartes(1);
  const [a] = appareils;
  try {
    assert.equal(a.groupe, 0);
    a.programme(programme('radio.set_group(4)'));
    assert.equal(a.groupe, 4);
    a.programme(programme('radio.set_group(x)'));
    assert.equal(a.groupe, 4, 'nobody knows');
    a.programme(programme('radio.receive()'));
    assert.equal(a.groupe, 0);
    a.choisirGroupe(300);
    a.choisirGroupe(1.5);
    assert.equal(a.groupe, 0);
    a.choisirGroupe(9);
    a.programme(programme('radio.set_group(5)'));
    assert.equal(a.groupe, 9);
  } finally {
    fermer();
  }
});

test('the group follows the board of the tab, not another one, which is told', async () => {
  const { appareils, fermer } = cartes(3);
  const [carte, autre, appareil] = appareils;
  try {
    autre.choisirGroupe(7);
    autre.envoyer('', 'ailleurs');
    await attendre(() => appareil.ailleurs !== null);
    assert.deepEqual(appareil.ailleurs, { groupe: 7, de: autre.nom });
    assert.deepEqual([appareil.groupe, appareil.messages.length], [0, 0]);

    carte.choisirGroupe(3);
    carte.envoyer('', 'bonjour');
    await attendre(() => appareil.messages.length === 1);
    assert.deepEqual([appareil.groupe, appareil.ailleurs], [3, null]);
    // The same program read again changes nothing.
    appareil.programme(programme('radio.receive()'));
    appareil.programme(programme('radio.receive()  #'));

    // Once chosen by the pupil, it stays, and says why nothing comes.
    appareil.choisirGroupe(5);
    carte.envoyer('', 'encore');
    await attendre(() => appareil.ailleurs !== null);
    assert.deepEqual(appareil.ailleurs, { groupe: 3, de: carte.nom });
    assert.deepEqual([appareil.groupe, appareil.messages.length], [5, 1]);
    appareil.choisirGroupe(3);
    assert.equal(appareil.ailleurs, null);
  } finally {
    fermer();
  }
});

test('a named advertisement of steami.Radio is not a message', async () => {
  const nom = `carte-radio-test-${numero++}`;
  const balise = creerPair({ canal: new BroadcastChannel(nom) });
  const radio = creerPair({ canal: new BroadcastChannel(nom) });
  const appareil = creerCarteRadio({ radio, carte: balise.adresse, surChangement: () => {} });
  try {
    const annonce = Uint8Array.of(3, 9, 0x41, 0x42, 3, 0xff, 0x1f, 0x01);
    balise.agir((ble) => ble.annoncer(20_000, annonce, null, false));
    await pause(300);
    assert.deepEqual([appareil.messages.length, appareil.ailleurs], [0, null]);
  } finally {
    appareil.fermer();
    balise.fermer();
    radio.fermer();
  }
});

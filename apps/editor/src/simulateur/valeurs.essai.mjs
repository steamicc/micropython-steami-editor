// The values of the extensions (radio.annoncerValeur() and radio.ecouterValeurs(),
// extensions/harnais.js) with the real steami.Radio, both ways.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { after } from 'node:test';
import { hexDe } from './air.mjs';
import { arreterTout, lancerDansWorker, nouvelAir } from './banc.mjs';
import { creerAppareil } from './extensions/appareil.mjs';
import { fermerPieces, ouvrirPiece } from './extensions/piece.banc.mjs';
import { creerPair } from './pair.mjs';

after(arreterTout);
after(fermerPieces);

const INTERFACE = JSON.parse(
  await readFile(new URL('../../public/extensions/interface.json', import.meta.url), 'utf8'),
);

async function attendreQue(condition, message, delai = 15_000) {
  const limite = Date.now() + delai;
  while (!condition()) {
    if (Date.now() > limite) assert.fail(message());
    await new Promise((r) => setTimeout(r, 20));
  }
}

// It announces what is sent to it, and lists what it hears.
const CODE = `export default { interface: 1, nom: 'Valeurs', demarrer({ panneau, radio }) {
  panneau.decrire([
    { type: 'champ', id: 'c', nom: 'C', bouton: 'B',
      action(texte) { radio.annoncerValeur(...JSON.parse(texte)); } },
    { type: 'journal', id: 'j', nom: 'J' },
  ]);
  radio.ecouterValeurs(({ nom, valeur, rssi, deLaCarte }) =>
    panneau.ajouter('j', { texte: JSON.stringify([nom, valeur, rssi, deLaCarte]) }));
} };`;

async function poser(air, carte) {
  const radio = creerPair({ canal: new BroadcastChannel(air) });
  const adresseCarte = hexDe(carte.page.adresse);
  const appareil = creerAppareil({ radio, adresseCarte, code: CODE, ouvrirPiece });
  await attendreQue(
    () => appareil.controles.length > 0,
    () => JSON.stringify(appareil.arret),
  );
  return {
    appareil,
    annoncer: (nom, valeur) => appareil.agir('c', JSON.stringify([nom, valeur]), { envoyer: true }),
    entendus: () => appareil.messages('j').map((m) => JSON.parse(m.texte)),
    fermer() {
      appareil.fermer();
      radio.fermer();
    },
  };
}

test('the frames of interface.json are those of the library', async () => {
  const listes = INTERFACE.valeurs.map(({ nom, valeur }) => [nom, valeur]);
  const carte = await lancerDansWorker(`import json
from steami.radio import _frame
for nom, valeur in json.loads(${JSON.stringify(JSON.stringify(listes))}):
    print(_frame(nom, valeur, 2).hex())
print('fini')
`);
  try {
    await carte.attendreFin();
    const octets = INTERFACE.valeurs.map((v) => v.octets);
    assert.deepEqual(carte.texte.trim().split('\n'), [...octets, 'fini']);
  } finally {
    await carte.arreter();
  }
});

test('a value goes to a board that advertises and listens, and comes back', async () => {
  const air = nouvelAir();
  const carte = await lancerDansWorker(
    `from time import sleep_ms
from steami import Radio
radio = Radio()
radio.listen()
while True:
    valeur = radio.value('STATION')
    if valeur is not None:
        radio.advertise('CARTE', valeur)
    sleep_ms(50)
`,
    { air },
  );
  const station = await poser(air, carte);
  try {
    const valeurs = [20, -5, 32767, -32768, 0, 'gelé à l’est', 'é', 'a', '', 1];
    for (const valeur of valeurs) {
      station.annoncer('STATION', valeur);
      await attendreQue(
        () => station.entendus().at(-1)?.[1] === valeur,
        () => `${JSON.stringify(valeur)}: ${JSON.stringify(station.entendus())}\n${carte.texte}`,
      );
      assert.deepEqual(station.entendus().at(-1), ['CARTE', valeur, -75, true]);
    }
    assert.equal(station.entendus().length, valeurs.length, 'once each');
  } finally {
    station.fermer();
    await carte.arreter();
  }
});

test('two devices and a board: each one hears the two others', async () => {
  const air = nouvelAir();
  const carte = await lancerDansWorker(
    `from time import sleep_ms
from steami import Radio
radio = Radio()
radio.listen()
radio.advertise('CARTE', 'ici')
while True:
    print(radio.value('A'), radio.value('B'))
    sleep_ms(200)
`,
    { air },
  );
  const [a, b] = [await poser(air, carte), await poser(air, carte)];
  try {
    a.annoncer('A', -300);
    b.annoncer('B', 'été');
    const lus = (x) => JSON.stringify(x.entendus().sort());
    const attendus = (autre) => JSON.stringify([autre, ['CARTE', 'ici', -75, true]]);
    await attendreQue(
      () =>
        carte.texte.includes('-300 été\n') &&
        lus(a) === attendus(['B', 'été', -75, false]) &&
        lus(b) === attendus(['A', -300, -75, false]),
      () => `${lus(a)}\n${lus(b)}\n${carte.texte}`,
    );
    // The turns go on: none is silent for 3 s, the age of steami.Radio.
    const avant = carte.texte.length;
    await new Promise((r) => setTimeout(r, 4000));
    assert.deepEqual([a.entendus().length, b.entendus().length], [2, 2]);
    assert.doesNotMatch(carte.texte.slice(avant), /None/);
  } finally {
    a.fermer();
    b.fermer();
    await carte.arreter();
  }
});

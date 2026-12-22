// The devices of « Appareils voisins » with the real engine: a program with the real
// steami.Radio in its worker, and the radio board of the page on the same air.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { creerCarteRadio } from './appareils/carte-radio/appareil.mjs';
import { hexDe } from './air.mjs';
import { arreterTout, lancerDansWorker, nouvelAir } from './banc.mjs';
import { creerPair } from './pair.mjs';

after(arreterTout);

async function attendreQue(condition, message, delai = 20_000) {
  const limite = Date.now() + delai;
  while (!condition()) {
    if (Date.now() > limite) assert.fail(message());
    await new Promise((r) => setTimeout(r, 20));
  }
}

// It prints what it receives, and answers to « ping ».
const PROGRAMME = `from time import sleep_ms
from steami import Radio
radio = Radio()
radio.set_group(4)
radio.receive()
print('pret')
while True:
    recu = radio.receive()
    if recu:
        print('recu', recu)
        if recu[2] == 'ping':
            radio.send('pong ' + 'é' * 40)
            radio.send_value('temperature', 21.5)
            radio.send_value('n', 7)
    sleep_ms(50)
`;

async function banc() {
  const air = nouvelAir();
  const carte = await lancerDansWorker(PROGRAMME, { air });
  const radio = creerPair({ canal: new BroadcastChannel(air) });
  const adresse = hexDe(carte.page.adresse);
  const appareil = creerCarteRadio({ radio, carte: adresse, surChangement: () => {} });
  return {
    ...{ carte, appareil },
    nom: `STeaMi-${adresse.replaceAll(':', '').slice(-4).toUpperCase()}`,
    async fermer() {
      appareil.fermer();
      radio.fermer();
      await carte.arreter();
    },
  };
}

test('the radio board: its texts and values reach the program, and it shows the answers', async () => {
  const { carte, appareil, nom, fermer } = await banc();
  try {
    await carte.attendreTexte('pret\n');
    appareil.programme([{ nom: 'main.py', contenu: PROGRAMME }]);
    const de = appareil.nom.slice(-4);
    const long = 'Un texte de plusieurs trames, avec des lettres accentuées : é, è, à.';
    appareil.envoyer('', long);
    appareil.envoyer('temperature', '21');
    appareil.envoyer('niveau', '2,5');
    appareil.envoyer('nom', 'Zoé');
    appareil.envoyer('', 'ping');
    const attendus = [
      `recu (0, None, '${long}', '${de}')`,
      `recu (1, 'temperature', 21, '${de}')`,
      `recu (2, 'niveau', 2.5, '${de}')`,
      `recu (3, 'nom', 'Zoé', '${de}')`,
      `recu (0, None, 'ping', '${de}')`,
    ];
    await attendreQue(
      () => attendus.every((ligne) => carte.texte.includes(ligne)),
      () => carte.texte,
    );
    assert.equal(carte.texte.match(/recu/g).length, attendus.length, 'once each');
    const recus = () => appareil.messages.filter((m) => m.de !== null);
    await attendreQue(
      () => recus().length === 3,
      () => JSON.stringify(appareil.messages),
    );
    assert.deepEqual(
      recus().map((m) => [m.de, m.nom, m.texte]),
      [
        [nom, null, `pong ${'é'.repeat(40)}`],
        [nom, 'temperature', '21.5'],
        [nom, 'n', '7'],
      ],
    );
  } finally {
    await fermer();
  }
});

test('in another group, the program receives nothing', async () => {
  const { carte, appareil, fermer } = await banc();
  try {
    await carte.attendreTexte('pret\n');
    appareil.choisirGroupe(5);
    appareil.envoyer('', 'perdu');
    appareil.choisirGroupe(4);
    appareil.envoyer('', 'entendu');
    await attendreQue(
      () => carte.texte.includes("'entendu'"),
      () => carte.texte,
    );
    assert.ok(!carte.texte.includes('perdu'), carte.texte);
  } finally {
    await fermer();
  }
});

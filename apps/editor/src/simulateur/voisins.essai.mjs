// The devices of « Appareils voisins » with the real engine: a program with the real
// steami.Radio in its worker, and the radio board on the same air: the extension that
// scripts/extensions.mjs has put in public/extensions/, beside the real harness.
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

const CARTE_RADIO = await readFile(
  new URL('../../public/extensions/carte-radio.mjs', import.meta.url),
  'utf8',
);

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
  const appareil = creerAppareil({
    ...{ radio, adresseCarte: adresse, code: CARTE_RADIO, ouvrirPiece },
  });
  appareil.programme([{ nom: 'main.py', contenu: PROGRAMME }]);
  await attendreQue(
    () => appareil.controles.length > 0,
    () => JSON.stringify(appareil.arret),
  );
  return {
    ...{ carte, appareil },
    nomAppareil: radio.nom,
    messages: () => appareil.messages('messages'),
    // As the pupil: with a name, the group of the value is unfolded.
    envoyer(nom, texte) {
      appareil.agir('avecNom', nom !== '');
      appareil.agir('nom', nom);
      appareil.agir('message', texte, { envoyer: true });
    },
    nom: `STeaMi-${adresse.replaceAll(':', '').slice(-4).toUpperCase()}`,
    async fermer() {
      appareil.fermer();
      radio.fermer();
      await carte.arreter();
    },
  };
}

test('the radio board: its texts and values reach the program, and it shows the answers', async () => {
  const { carte, nomAppareil, messages, envoyer, nom, fermer } = await banc();
  try {
    await carte.attendreTexte('pret\n');
    const de = nomAppareil.slice(-4);
    const long = 'Un texte de plusieurs trames, avec des lettres accentuées : é, è, à.';
    envoyer('', long);
    envoyer('temperature', '21');
    envoyer('niveau', '2,5');
    envoyer('nom', 'Zoé');
    envoyer('', 'ping');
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
    const recus = () => messages().filter((m) => !m.envoye);
    await attendreQue(
      () => recus().length === 3,
      () => JSON.stringify(messages()),
    );
    assert.deepEqual(
      recus().map((m) => [m.de, m.texte]),
      [
        [nom, `pong ${'é'.repeat(40)}`],
        [nom, 'temperature = 21.5'],
        [nom, 'n = 7'],
      ],
    );
  } finally {
    await fermer();
  }
});

test('in another group, the program receives nothing', async () => {
  const { carte, appareil, envoyer, fermer } = await banc();
  try {
    await carte.attendreTexte('pret\n');
    appareil.agir('groupe', 5);
    envoyer('', 'perdu');
    appareil.agir('groupe', 4);
    envoyer('', 'entendu');
    await attendreQue(
      () => carte.texte.includes("'entendu'"),
      () => carte.texte,
    );
    assert.ok(!carte.texte.includes('perdu'), carte.texte);
  } finally {
    await fermer();
  }
});

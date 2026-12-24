// The connections of a device, with the real harness, to a board without an engine.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { creerPair } from '../pair.mjs';
import { creerAppareil } from './appareil.mjs';
import { EN_ATTENTE_MAX, creerConnexions } from './connexions.mjs';
import { DROITS, brancherRadio, fermerPieces, ouvrirPiece, poserCarte } from './piece.banc.mjs';

after(fermerPieces);

let numero = 0;
async function attendre(condition, message = () => 'not seen') {
  for (let i = 0; i < 1500; i++) {
    if (condition()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail(message());
}

const { lire, ecrire, ecrireSansReponse, notifier, indiquer } = DROITS;
const NUS = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const SERVICES = {
  '181a': { '2a6e': lire | notifier, '2a6f': lire | indiquer, '2a19': ecrire },
  [NUS]: { '6e400002-b5a3-f393-e0a9-e50e24dcca9e': ecrireSansReponse },
};

// jouer(corps, async ({ carte, appareil, textes }) => ...): the body of demarrer(), with
// dire(text), ADRESSE and connecter(), beside a board of these services.
async function jouer(corps, fn, { avant = '' } = {}) {
  const nom = `connexions-test-${numero++}`;
  const canal = () => new BroadcastChannel(nom);
  const carte = poserCarte(SERVICES, { canal: canal() });
  const { radio, branchements } = brancherRadio({
    ...{ canal: canal(), adresseCarte: carte.adresse },
  });
  const code = `${avant}
export default { interface: 1, nom: 'Essai', demarrer({ radio, panneau }) {
  panneau.decrire([{ type: 'journal', id: 'j', nom: 'J' }]);
  const dire = (...mots) => panneau.ajouter('j', { texte: mots.join(' ') });
  const echec = (e) => dire(e.message);
  const ADRESSE = '${carte.adresse}';
  const essai = async () => {
${corps}
  };
  return essai();
} };`;
  const appareil = creerAppareil({ branchements, code, ouvrirPiece });
  const textes = () => appareil.messages('j').map((m) => m.texte);
  const etat = () => JSON.stringify([appareil.arret, textes()]);
  const voir = (texte) => attendre(() => textes().includes(texte), etat);
  try {
    await fn({ carte, appareil, radio, textes, voir, etat });
  } finally {
    appareil.fermer();
    radio.fermer();
    carte.fermer();
  }
}

test('a connection: what the board offers, read, written, followed, closed', async () => {
  await jouer(
    `const lien = await radio.connecter(ADRESSE);
    lien.surDepart(() => dire('parti'));
    dire(lien.adresse === ADRESSE, JSON.stringify(lien.services));
    dire('lu', await lien.lire('181A', '2a6e'));
    await lien.suivre('181a', '2a6e', (octets) => dire('suivi', octets));
    await lien.suivre('181a', '2a6f', (octets) => dire('indique', octets));
    await lien.ecrire('181a', '2a19', Uint8Array.of(1, 2));
    await lien.ecrire('${NUS}', '6E400002-B5A3-F393-E0A9-E50E24DCCA9E', Uint8Array.of(3));
    dire('ecrit');
    panneau.changer('j', { nom: 'Fin' });
    setTimeout(async () => {
      await lien.fermer();
      dire('ferme');
      await lien.lire('181a', '2a6e').catch(echec);
      await lien.fermer();
      dire('fini');
    }, 300);`,
    async ({ carte, textes, voir }) => {
      carte.ecrire('2a6e', [7, 8]);
      await voir('ecrit');
      carte.ecrire('2a6e', [9]);
      carte.ecrire('2a6f', [10]);
      await voir('fini');
      const [debut, ...suite] = textes();
      const c = (uuid, champs) => ({
        ...{ uuid, lire: false, ecrire: false, ecrireSansReponse: false, suivre: false },
        ...champs,
      });
      assert.deepEqual(debut.split(/ (.*)/).slice(0, 2), [
        'true',
        JSON.stringify([
          {
            uuid: '181a',
            caracteristiques: [
              c('2a6e', { lire: true, suivre: true }),
              c('2a6f', { lire: true, suivre: true }),
              c('2a19', { ecrire: true }),
            ],
          },
          {
            uuid: NUS,
            caracteristiques: [
              c('6e400002-b5a3-f393-e0a9-e50e24dcca9e', { ecrireSansReponse: true }),
            ],
          },
        ]),
      ]);
      assert.deepEqual(suite, [
        ...['lu 7,8', 'ecrit', 'suivi 9', 'indique 10', 'ferme'],
        ...['La connexion est terminée.', 'fini'],
      ]);
      assert.deepEqual(carte.ecrits, [
        ['2a19', [1, 2]],
        ['6e400002-b5a3-f393-e0a9-e50e24dcca9e', [3]],
      ]);
      assert.equal(carte.connexions, 1);
    },
  );
});

test('the board leaves: said once, even to who asks late, and what waits fails', async () => {
  await jouer(
    `const lien = await radio.connecter(ADRESSE);
    lien.surDepart(() => { dire('parti'); lien.surDepart(() => dire('deja parti')); });
    dire('connecte');
    // Nobody catches these: the board has left, the extension goes on.
    setInterval(() => lien.lire('181a', '2a6e'), 20);
    setTimeout(async () => { await lien.lire('181a', '2a6e'); }, 400);`,
    async ({ carte, appareil, textes, voir }) => {
      await voir('connecte');
      carte.fermer();
      await voir('deja parti');
      await new Promise((r) => setTimeout(r, 500));
      assert.deepEqual(textes(), ['connecte', 'parti', 'deja parti']);
      assert.equal(appareil.arret, null);
    },
  );
});

test('it connects again, the board too when the extension is stopped', async () => {
  await jouer(
    `for (let i = 0; i < 3; i++) {
      const lien = await radio.connecter(ADRESSE);
      await lien.fermer();
    }
    const lien = await radio.connecter(ADRESSE);
    dire('connecte', lien.services.length);`,
    async ({ carte, appareil, voir }) => {
      await voir('connecte 2');
      assert.equal(carte.connexions, 4);
      let parti = false;
      carte.radio.ecouter(({ evenement }) => void (parti ||= evenement === 2));
      appareil.fermer();
      await attendre(() => parti);
    },
  );
});

test('what fails is a sentence: nobody there, no such characteristic, not allowed, too long', async () => {
  await jouer(
    `await radio.connecter('c0:09:09:09:09:09', { delai: 200 }).catch(echec);
    const lien = await radio.connecter(ADRESSE);
    await radio.connecter(ADRESSE).catch(echec);
    await lien.lire('180f', '2a19').catch(echec);
    await lien.lire('181a', '2a00').catch(echec);
    await lien.lire('181a', '2a19').catch(echec);
    await lien.suivre('181a', '2a19', () => {}).catch(echec);
    await lien.ecrire('181a', '2a6e', Uint8Array.of(1)).catch(echec);
    await lien.ecrire('181a', '2a19', Uint8Array.of(1), { reponse: false }).catch(echec);
    await lien.ecrire('181a', '2a19', new Uint8Array(254)).catch(echec);
    await lien.ecrire('181a', '2a19', 'a').catch(echec);
    await lien.suivre('181a', '2a6e').catch(echec);
    dire('fini');`,
    async ({ textes, voir }) => {
      await voir('fini');
      assert.deepEqual(textes(), [
        'Pas de réponse de l’autre appareil.',
        'Déjà connecté à cet appareil.',
        'L’autre appareil n’a pas de service 180f.',
        'L’autre appareil n’a pas de caractéristique 2a00 dans le service 181a.',
        'La caractéristique 2a19 ne se lit pas.',
        'La caractéristique 2a19 n’annonce pas ses changements : la lire.',
        'La caractéristique 2a6e ne s’écrit pas.',
        'La caractéristique 2a19 ne s’écrit qu’avec réponse.',
        'Trop long : 254 octets, 253 au plus.',
        'lien.ecrire : un Uint8Array est attendu',
        'lien.suivre : une fonction est attendue',
        'fini',
      ]);
    },
  );
});

test('a program does not catch: stopped, with the line of its request', async () => {
  await jouer(
    `const lien = await radio.connecter(ADRESSE);
    await lien.lire('180f', '2a19');`,
    async ({ appareil }) => {
      await attendre(() => appareil.arret);
      assert.equal(appareil.arret.detail, 'Error: L’autre appareil n’a pas de service 180f.');
      assert.equal(appareil.arret.ligne, 9);
    },
  );
});

test('many requests at once: in their order, and refused beyond a number', async () => {
  const nom = `connexions-test-${numero++}`;
  const carte = poserCarte(SERVICES, { canal: new BroadcastChannel(nom) });
  const radio = creerPair({ canal: new BroadcastChannel(nom) });
  const connexions = creerConnexions({ radio, surNotification() {}, surDepart() {} });
  radio.ecouter((e) => connexions.evenement(e));
  try {
    const { lien } = await connexions.connecter({ adresse: carte.adresse, delai: 5000 });
    const uuid = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
    const cible = { lien, service: NUS, caracteristique: uuid, reponse: null };
    const essais = await Promise.allSettled(
      Array.from({ length: EN_ATTENTE_MAX + 10 }, (_, i) =>
        connexions.ecrire({ ...cible, octets: Uint8Array.of(i) }),
      ),
    );
    const refus = essais.filter((e) => e.status === 'rejected');
    assert.equal(refus.length, 10);
    assert.match(refus[0].reason.message, /^Trop de demandes à la fois : 50 au plus/);
    await attendre(() => carte.ecrits.length === EN_ATTENTE_MAX);
    const attendus = Array.from({ length: EN_ATTENTE_MAX }, (_, i) => [uuid, [i]]);
    assert.deepEqual(carte.ecrits, attendus);
    // There is room again.
    await connexions.ecrire({ ...cible, octets: Uint8Array.of(99) });
  } finally {
    radio.fermer();
    carte.fermer();
  }
});

test('a scan stops when it connects, and says who accepts a connection', async () => {
  await jouer(
    `await radio.scanner(async ({ adresse, connectable }) => {
      if (adresse !== ADRESSE) return;
      dire('vu', connectable);
      const lien = await radio.connecter(adresse);
      await lien.fermer();
      await radio.annoncer(Uint8Array.of(2, 1, 6));
      dire('annonce');
    });`,
    async ({ textes, voir }) => {
      await voir('annonce');
      assert.deepEqual(textes(), ['vu true', 'annonce']);
    },
  );
});

// The port of the harness, taken by the extension.
const VOLE = `const poster = MessagePort.prototype.postMessage;
let port;
MessagePort.prototype.postMessage = function (m) { port = this; poster.call(this, m); };
const envoyer = (m) => poster.call(port, { type: 'radio', ...m });`;

test('hostile: 100 connections, unknown ones, a flood, 1 MB', async () => {
  await jouer(
    `const essais = await Promise.allSettled(
      Array.from({ length: 100 }, () => radio.connecter(ADRESSE)));
    dire(essais.filter((e) => e.status === 'fulfilled').length,
      new Set(essais.filter((e) => e.reason).map((e) => e.reason.message)).size);
    for (const lien of [99, null, 'x', {}, -1]) {
      for (const action of ['lire', 'suivre', 'fermer']) {
        envoyer({ action, n: 1e6, lien, service: '181a', caracteristique: '2a6e' });
      }
    }
    dire('encore la');`,
    async ({ carte, appareil, textes, voir }) => {
      await voir('encore la');
      assert.deepEqual(textes(), ['1 1', 'encore la']);
      assert.equal(carte.connexions, 1);
      assert.equal(appareil.arret, null);
    },
    { avant: VOLE },
  );
  const cible = "service: '181a', caracteristique: '2a19'";
  for (const [corps, motif] of [
    [
      `for (;;) envoyer({ action: 'ecrire', n: 1, lien: 1, ${cible}, octets: Uint8Array.of(1) });`,
      /trop de messages/,
    ],
    [
      `envoyer({ action: 'ecrire', n: 1, lien: 1, ${cible}, octets: new Uint8Array(1e6) });`,
      /1000000 octets, 512 au plus/,
    ],
    ["envoyer({ action: 'connecter', n: 1, adresse: {}, delai: 1000 });", /une adresse/],
  ]) {
    await jouer(
      `await radio.connecter(ADRESSE);\n${corps}`,
      async ({ carte, appareil }) => {
        await attendre(() => appareil.arret);
        assert.equal(appareil.arret.cause, 'refus');
        assert.match(appareil.arret.detail, motif);
        assert.ok(carte.ecrits.length <= 300);
      },
      { avant: VOLE },
    );
  }
});

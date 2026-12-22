import assert from 'node:assert/strict';
import test from 'node:test';
import { creerAir, hexDe, nomDans, nomParDefaut } from './air.mjs';
import { coteMoteur, creerMemoire } from './memoire.mjs';

let numero = 0;
// Two boards on the same air: { memoire, air, moteur } each, and fermer().
function deuxCartes() {
  const nom = `air-test-${numero++}`;
  const cartes = [0, 1].map(() => {
    const memoire = creerMemoire();
    const air = creerAir({ memoire, canal: new BroadcastChannel(nom), horloge: () => 5000 });
    return { memoire, air, moteur: coteMoteur(memoire.tampon) };
  });
  return { cartes, fermer: () => cartes.forEach(({ air }) => air.fermer()) };
}

// Waits until condition() holds: the channel delivers later.
async function attendre(condition) {
  for (let i = 0; i < 100; i++) {
    if (condition()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.fail('not seen');
}

const NOM = Uint8Array.of(6, 0x09, 0x41, 0x6c, 0x69, 0x63, 0x65); // "Alice"
const etat = (adv, intervalle = 100) => ({
  depuis: 1000,
  intervalle,
  connectable: false,
  adv,
  resp: null,
});

test('the name of an advertisement: complete or short, else null', () => {
  assert.equal(nomDans(NOM, null), 'Alice');
  assert.equal(nomDans(Uint8Array.of(2, 1, 6), Uint8Array.of(3, 0x08, 0x41, 0x42)), 'AB');
  assert.equal(nomDans(Uint8Array.of(2, 1, 6), null), null);
  assert.equal(nomDans(Uint8Array.of(9, 0x09, 0x41), null), null, 'cut');
  assert.equal(hexDe(Uint8Array.of(0xc1, 2, 0xab, 4, 5, 6)), 'c1:02:ab:04:05:06');
});

test('a board without a name has that of the library, from the end of its address', async () => {
  assert.equal(nomParDefaut('d8:49:df:8c:bb:62'), 'STeaMi-BB62');
  const { cartes, fermer } = deuxCartes();
  const [a, b] = cartes;
  try {
    a.air.publier(etat(Uint8Array.of(2, 1, 6)));
    await attendre(() => b.air.voisins.length === 1);
    assert.equal(b.air.voisins[0].nom, nomParDefaut(hexDe(a.memoire.adresse)));
  } finally {
    fermer();
  }
});

test('an advertisement of a board reaches the engine of the other one', async () => {
  const { cartes, fermer } = deuxCartes();
  const [a, b] = cartes;
  try {
    a.air.publier(etat(NOM));
    await attendre(() => b.air.voisins.length === 1);
    assert.deepEqual(b.air.voisins, [
      { adresse: hexDe(a.memoire.adresse), nom: 'Alice', distance: 1, connectee: false },
    ]);
    const [vu] = b.moteur.voisins();
    assert.deepEqual(vu.adresse, a.memoire.adresse);
    assert.deepEqual(vu.etat, etat(NOM));
    assert.deepEqual(a.air.voisins, [], 'not itself');
  } finally {
    fermer();
  }
});

test('a board that stops advertising leaves the list, and keeps its name', async () => {
  const { cartes, fermer } = deuxCartes();
  const [a, b] = cartes;
  try {
    a.air.publier(etat(NOM));
    await attendre(() => b.air.voisins.length === 1);
    a.air.publier(etat(Uint8Array.of(2, 0xff, 1)));
    await attendre(() => b.moteur.voisins().length === 1 && b.air.voisins.length === 1);
    assert.equal(b.air.voisins[0].nom, 'Alice', 'a frame without a name');
    // A pause between two advertisements (steami.Radio listens in between): still there.
    a.air.publier(etat(null, 0));
    await attendre(() => b.moteur.voisins().length === 1);
    assert.equal(b.air.voisins.length, 1);
    a.air.arreter();
    await attendre(() => b.air.voisins.length === 0);
    const [vu] = b.moteur.voisins();
    assert.equal(vu.etat.intervalle, 0);
    assert.equal(vu.etat.depuis, 5000);
  } finally {
    fermer();
  }
});

test('the distance of a pair is the same on both boards', async () => {
  const { cartes, fermer } = deuxCartes();
  const [a, b] = cartes;
  try {
    a.air.publier(etat(NOM));
    b.air.publier(etat(Uint8Array.of(2, 1, 6)));
    await attendre(() => b.air.voisins.length === 1 && a.air.voisins.length === 1);
    b.air.regler(hexDe(a.memoire.adresse), 0.3);
    assert.equal(b.air.voisins[0].distance, 0.3);
    await attendre(() => a.air.voisins[0].distance === 0.3);
    const vus = a.moteur.voisins();
    assert.equal(vus.at(-1).distance, 0.3);
    assert.equal(b.moteur.voisins().at(-1).distance, 0.3);
  } finally {
    fermer();
  }
});

test('a board that comes later learns what the others advertise, and their distances', async () => {
  const nom = `air-test-${numero++}`;
  const premiere = creerMemoire();
  const a = creerAir({ memoire: premiere, canal: new BroadcastChannel(nom) });
  const seconde = creerMemoire();
  try {
    a.publier(etat(NOM));
    a.regler(hexDe(seconde.adresse), 4);
    const b = creerAir({ memoire: seconde, canal: new BroadcastChannel(nom) });
    try {
      await attendre(() => b.voisins.length === 1 && b.voisins[0].distance === 4);
    } finally {
      b.fermer();
    }
  } finally {
    a.fermer();
  }
});

test('a tab that closes stops its board for the others', async () => {
  const { cartes, fermer } = deuxCartes();
  const [a, b] = cartes;
  try {
    a.air.publier(etat(NOM));
    await attendre(() => b.air.voisins.length === 1);
    a.air.fermer();
    await attendre(() => b.air.voisins.length === 0);
  } finally {
    fermer();
  }
});

test('a change of the list is told', async () => {
  const nom = `air-test-${numero++}`;
  let changements = 0;
  const a = creerAir({ memoire: creerMemoire(), canal: new BroadcastChannel(nom) });
  const b = creerAir({
    memoire: creerMemoire(),
    canal: new BroadcastChannel(nom),
    surChangement: () => changements++,
  });
  try {
    a.publier(etat(NOM));
    await attendre(() => changements === 1);
    // The same board, the same name: nothing to tell.
    a.publier({ ...etat(NOM), depuis: 2000 });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(changements, 1);
  } finally {
    a.fermer();
    b.fermer();
  }
});

// a (the central) connects to b, which advertises; both engines have read the messages.
async function connecter(a, b, lien = 5) {
  b.air.publier({ ...etat(NOM), connectable: true });
  await attendre(() => a.air.voisins.length === 1);
  a.air.transmettre(b.memoire.adresse, { type: 'connecter', lien });
  await attendre(() => b.moteur.messages().length === 1);
  b.air.transmettre(a.memoire.adresse, { type: 'accepter', lien });
  await attendre(() => a.moteur.messages().length === 1);
}
const connectees = ({ air }) => air.voisins.map((v) => [v.nom, v.connectee]);

test('a connection: said on both sides, even for a central, which never advertises', async () => {
  const { cartes, fermer } = deuxCartes();
  const [a, b] = cartes;
  try {
    await connecter(a, b);
    assert.deepEqual(connectees(a), [['Alice', true]]);
    assert.deepEqual(connectees(b), [[nomParDefaut(hexDe(a.memoire.adresse)), true]]);
    a.air.transmettre(b.memoire.adresse, { type: 'rompre', lien: 5, a: 0x13 });
    await attendre(() => b.moteur.messages().length === 1);
    assert.deepEqual(connectees(a), [['Alice', false]]);
    assert.deepEqual(connectees(b), []);
  } finally {
    fermer();
  }
});

test('a connection is between two boards: the messages reach only one', async () => {
  const { cartes, fermer } = deuxCartes();
  const [a, b] = cartes;
  const nom = `air-test-${numero - 1}`;
  const memoire = creerMemoire();
  const troisieme = creerAir({ memoire, canal: new BroadcastChannel(nom) });
  try {
    await connecter(a, b);
    await attendre(() => troisieme.voisins.length === 1);
    assert.equal(troisieme.voisins[0].connectee, false);
    assert.deepEqual(coteMoteur(memoire.tampon).messages(), []);
  } finally {
    troisieme.fermer();
    fermer();
  }
});

test('a connect given up is not a connection, whatever comes later', async () => {
  const { cartes, fermer } = deuxCartes();
  const [a, b] = cartes;
  try {
    b.air.publier(etat(NOM));
    await attendre(() => a.air.voisins.length === 1);
    a.air.transmettre(b.memoire.adresse, { type: 'connecter', lien: 5 });
    a.air.transmettre(b.memoire.adresse, { type: 'rompre', lien: 5, a: 0x3e });
    b.air.transmettre(a.memoire.adresse, { type: 'accepter', lien: 5 });
    await attendre(() => a.moteur.messages().length === 1);
    assert.deepEqual(connectees(a), [['Alice', false]]);
  } finally {
    fermer();
  }
});

for (const [quoi, finir, raison] of [
  ['whose program ends', ({ air }) => air.arreter(), 0x13],
  ['whose tab closes', ({ air }) => air.fermer(), 0x08],
]) {
  test(`a board ${quoi} is disconnected for the other one`, async () => {
    for (const parLeCentral of [true, false]) {
      const { cartes, fermer } = deuxCartes();
      const [a, b] = cartes;
      try {
        await connecter(a, b);
        const [fini, autre] = parLeCentral ? [a, b] : [b, a];
        finir(fini);
        let recus = [];
        await attendre(() => (recus = autre.moteur.messages()).length > 0);
        assert.equal(recus.length, 1);
        assert.deepEqual(recus[0].adresse, fini.memoire.adresse);
        const { type, lien, a: motif } = recus[0].message;
        assert.deepEqual([type, lien, motif], ['rompre', 5, raison]);
        assert.deepEqual(autre.air.voisins, []);
      } finally {
        fermer();
      }
    }
  });
}

import assert from 'node:assert/strict';
import test from 'node:test';
import { creerAir, hexDe } from './air.mjs';
import { creerMemoire, coteMoteur } from './memoire.mjs';
import { creerPair } from './pair.mjs';
import { IRQ_SCAN_RESULT } from './puces/ble.mjs';
import { IRQ } from './puces/gatt.mjs';

let numero = 0;
const attendre = async (condition) => {
  for (let i = 0; i < 400; i++) {
    if (condition()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.fail('not seen');
};

// The board of a tab and a device of the same page, each on a channel of its own.
// horloge: that of the device.
function voisinage(horloge) {
  const nom = `pair-test-${numero++}`;
  const canal = () => new BroadcastChannel(nom);
  const memoire = creerMemoire();
  const air = creerAir({ memoire, canal: canal() });
  const pair = creerPair({ canal: canal(), horloge });
  return {
    ...{ memoire, air, pair, canal, moteur: coteMoteur(memoire.tampon) },
    fermer() {
      pair.fermer();
      air.fermer();
    },
  };
}

const NOM = Uint8Array.of(3, 0x09, 0x41, 0x42); // "AB"

test('a device is on the air of the page: listed while silent, heard, then gone', async () => {
  const v = voisinage();
  try {
    await attendre(() => v.air.voisins.length === 1);
    assert.deepEqual(v.air.voisins, [
      { adresse: v.pair.adresse, nom: v.pair.nom, distance: 1, connectee: false },
    ]);
    assert.match(v.pair.nom, /^STeaMi-[0-9A-F]{4}$/);
    v.pair.agir((ble) => ble.annoncer(100_000, NOM, null, false));
    await attendre(() => v.air.voisins[0].nom === 'AB');
    const [vu] = v.moteur.voisins();
    assert.equal(hexDe(vu.adresse), v.pair.adresse);
    assert.deepEqual(vu.etat.adv, NOM);
    v.pair.fermer();
    v.pair.fermer();
    await attendre(() => v.air.voisins.length === 0);
  } finally {
    v.fermer();
  }
});

test('a tab opened later sees the device, silent since long', async () => {
  const v = voisinage();
  const memoire = creerMemoire();
  const air = creerAir({ memoire, canal: v.canal() });
  try {
    await attendre(() => air.voisins.some((x) => x.adresse === v.pair.adresse));
  } finally {
    air.fermer();
    v.fermer();
  }
});

test('a device hears the frames that a busy page gives all at once', async () => {
  let t = 1000;
  const v = voisinage(() => t);
  try {
    await attendre(() => v.air.voisins.length === 1);
    const entendus = [];
    v.pair.ecouter((e) => void entendus.push(e));
    v.pair.agir((ble) => ble.scanner(0, 30_000, 30_000, false));
    v.air.regler(v.pair.adresse, 0.1);
    const etat = { intervalle: 30, connectable: false, resp: null };
    t = 1600;
    v.air.publier({ ...etat, depuis: 1020, adv: Uint8Array.of(2, 0xff, 1) });
    v.air.publier({ ...etat, depuis: 1220, adv: Uint8Array.of(2, 0xff, 2) });
    v.air.publier({ ...etat, depuis: 1420, intervalle: 0, adv: null });
    await attendre(() => entendus.some((e) => e.donnees.donnees[2] === 2));
    assert.ok(entendus.every((e) => e.evenement === IRQ_SCAN_RESULT));
    const nombre = (n) => entendus.filter((e) => e.donnees.donnees[2] === n).length;
    assert.ok(nombre(1) >= 5 && nombre(2) >= 5, `${nombre(1)} and ${nombre(2)}`);
    assert.equal(entendus[0].donnees.rssi, -35);
    assert.equal(hexDe(entendus[0].donnees.adresse), hexDe(v.memoire.adresse));
  } finally {
    v.fermer();
  }
});

test('a device connects to another one, then leaves: the other one is told', async () => {
  const v = voisinage();
  const autre = creerPair({ canal: v.canal() });
  try {
    await attendre(() => v.air.voisins.length === 2);
    v.pair.agir((ble) => ble.annoncer(20_000, NOM, null, true));
    const evenements = [];
    autre.ecouter(({ evenement }) => void evenements.push(evenement));
    const adresse = Uint8Array.from(v.pair.adresse.split(':'), (o) => parseInt(o, 16));
    assert.equal(
      autre.agir((ble) => ble.connecter(1, adresse, 5000)),
      0,
    );
    await attendre(() => evenements.includes(IRQ.peripheriqueConnecte));
    v.pair.fermer();
    await attendre(() => evenements.includes(IRQ.peripheriqueParti));
  } finally {
    autre.fermer();
    v.fermer();
  }
});

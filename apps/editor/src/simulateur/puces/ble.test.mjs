import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ADV_IND,
  ADV_SCAN_IND,
  ERREURS,
  IRQ_SCAN_DONE,
  IRQ_SCAN_RESULT,
  SCAN_RSP,
  creerBle,
  rssiA,
} from './ble.mjs';

const AUTRE = Uint8Array.of(0xc1, 2, 3, 4, 5, 6);
const TROISIEME = Uint8Array.of(0xc7, 7, 7, 7, 7, 7);
const ADV = Uint8Array.of(2, 1, 6);
const RESP = Uint8Array.of(3, 9, 0x41, 0x42);

// A radio whose clock the test sets: { ble, horloge, publiees }.
function radio() {
  const horloge = { t: 0 };
  const publiees = [];
  const ble = creerBle({ maintenant: () => horloge.t, publier: (a) => publiees.push(a) });
  return { ble, horloge, publiees };
}

// Every event up to t.
function lireTout(ble, t) {
  const lus = [];
  while (ble.prochain(t) !== null) lus.push(ble.lire());
  return lus;
}

const etat = (depuis, intervalle, autres = {}) => ({
  depuis,
  intervalle,
  connectable: false,
  adv: ADV,
  resp: null,
  ...autres,
});

test('the RSSI: -75 dBm at 1 m, 40 dB less for each tenfold distance', () => {
  assert.equal(rssiA(1), -75);
  assert.equal(rssiA(10), -115);
  assert.equal(rssiA(0.1), -35);
  assert.equal(rssiA(2), -87);
});

test('an inactive radio refuses to advertise and to scan', () => {
  const { ble } = radio();
  assert.equal(ble.annoncer(100000, ADV, null, false), ERREURS.inactif);
  assert.equal(ble.scanner(1000, 30000, 30000, true), ERREURS.inactif);
  assert.equal(ble.activer(true), true);
  assert.equal(ble.annoncer(100000, ADV, null, false), 0);
});

test('an advertisement is published with its time, and its stop too', () => {
  const { ble, horloge, publiees } = radio();
  ble.activer(true);
  horloge.t = 12;
  ble.annoncer(30000, ADV, RESP, false);
  horloge.t = 40;
  ble.annoncer(null);
  assert.equal(publiees.length, 2);
  assert.deepEqual(publiees[0], {
    depuis: 12,
    intervalle: 30,
    connectable: false,
    adv: ADV,
    resp: RESP,
  });
  assert.equal(publiees[1].depuis, 40);
  assert.equal(publiees[1].intervalle, 0);
});

test('the stack of the WB55 cannot advertise and scan at once', () => {
  const { ble, horloge } = radio();
  ble.activer(true);
  ble.annoncer(100000, ADV, null, false);
  assert.equal(ble.scanner(300, 30000, 30000, true), ERREURS.scanPendantAnnonce);
  ble.annoncer(null);
  assert.equal(ble.scanner(300, 30000, 30000, true), 0);
  assert.equal(ble.scanner(300, 30000, 30000, true), ERREURS.dejaEnCours);
  assert.equal(ble.annoncer(100000, ADV, null, false), ERREURS.annoncePendantScan);
  // Once the scan is over, the advertisement goes.
  horloge.t = 301;
  assert.equal(ble.annoncer(100000, ADV, null, false), 0);
});

test('data longer than 31 bytes is refused', () => {
  const { ble } = radio();
  ble.activer(true);
  assert.equal(ble.annoncer(100000, new Uint8Array(32), null, false), ERREURS.invalide);
});

test('a scan hears each advertising event of another board, then ends', () => {
  const { ble, horloge } = radio();
  ble.activer(true);
  ble.entendre(AUTRE, 1, etat(-1000, 100));
  ble.scanner(1000, 30000, 30000, false);
  horloge.t = 1500;
  const lus = [...lireTout(ble, 900), ...lireTout(ble, horloge.t)];
  const resultats = lus.filter((e) => e.evenement === IRQ_SCAN_RESULT);
  assert.ok(resultats.length >= 9 && resultats.length <= 11, `${resultats.length} results`);
  for (const { temps, donnees } of resultats) {
    assert.ok(temps > 0 && temps <= 1000);
    assert.deepEqual([...donnees.adresse], [...AUTRE]);
    assert.equal(donnees.typeAnnonce, ADV_SCAN_IND);
    assert.equal(donnees.rssi, -75);
    assert.deepEqual([...donnees.donnees], [...ADV]);
  }
  assert.deepEqual(lus.at(-1), { temps: 1000, evenement: IRQ_SCAN_DONE, donnees: null });
  // In the order of time.
  const temps = lus.map((e) => e.temps);
  assert.deepEqual(
    temps,
    [...temps].sort((a, b) => a - b),
  );
});

test('the events are 0 to 10 ms after their time, the same each time', () => {
  const premier = radio();
  const second = radio();
  for (const { ble, horloge } of [premier, second]) {
    ble.activer(true);
    ble.entendre(AUTRE, 1, etat(0, 100));
    ble.scanner(0, 30000, 30000, false);
    horloge.t = 1000;
  }
  const temps = (r) => lireTout(r.ble, 1000).map((e) => e.temps);
  const a = temps(premier);
  assert.deepEqual(a, temps(second));
  a.forEach((t, k) => assert.ok(t - 100 * k >= 0 && t - 100 * k < 10, `${t}`));
  assert.ok(new Set(a.map((t, k) => t - 100 * k)).size > 1, 'not always the same delay');
});

test('an active scan also gets the scan response, even an empty one', () => {
  const { ble } = radio();
  ble.activer(true);
  ble.entendre(AUTRE, 1, etat(0, 100, { resp: RESP }));
  ble.entendre(TROISIEME, 1, etat(0, 100, { connectable: true }));
  ble.scanner(0, 30000, 30000, true);
  const lus = lireTout(ble, 50);
  const de = (adresse) => lus.filter((e) => e.donnees?.adresse[0] === adresse[0]);
  assert.deepEqual(
    de(AUTRE).map((e) => [e.donnees.typeAnnonce, e.donnees.donnees.length]),
    [
      [ADV_SCAN_IND, 3],
      [SCAN_RSP, 4],
    ],
  );
  assert.deepEqual(
    de(TROISIEME).map((e) => [e.donnees.typeAnnonce, e.donnees.donnees.length]),
    [
      [ADV_IND, 3],
      [SCAN_RSP, 0],
    ],
  );
});

test('the scan windows: an event out of them is not heard', () => {
  const { ble } = radio();
  ble.activer(true);
  ble.entendre(AUTRE, 1, etat(0, 20));
  // 10 ms of window every 100 ms: about one event in ten is heard.
  ble.scanner(0, 100000, 10000, false);
  const lus = lireTout(ble, 2000);
  for (const { temps } of lus) assert.ok(temps % 100 < 10, `${temps}`);
  assert.ok(lus.length >= 5 && lus.length <= 25, `${lus.length} results`);
});

test('the advertisement of another board changes: each event has the data of its time', () => {
  const { ble } = radio();
  ble.activer(true);
  ble.scanner(0, 30000, 30000, false);
  ble.entendre(AUTRE, 1, etat(0, 30, { adv: Uint8Array.of(1) }));
  ble.entendre(AUTRE, 1, etat(200, 30, { adv: Uint8Array.of(2) }));
  ble.entendre(AUTRE, 1, etat(400, 0, { adv: null }));
  const lus = lireTout(ble, 1000);
  assert.ok(lus.length > 10);
  for (const { temps, donnees } of lus) {
    assert.ok(temps < 400);
    assert.equal(donnees.donnees[0], temps < 200 ? 1 : 2);
  }
});

test('the RSSI follows the distance of the other board', () => {
  const { ble } = radio();
  ble.activer(true);
  ble.entendre(AUTRE, 0.1, etat(0, 50));
  ble.scanner(0, 30000, 30000, false);
  assert.equal(lireTout(ble, 100)[0].donnees.rssi, -35);
  ble.entendre(AUTRE, 10, null);
  const lus = lireTout(ble, 300);
  assert.ok(lus.length > 0);
  for (const e of lus) assert.equal(e.donnees.rssi, -115);
});

test('stopping a scan gives what it heard, then its end at once', () => {
  const { ble, horloge } = radio();
  ble.activer(true);
  ble.entendre(AUTRE, 1, etat(0, 100));
  ble.scanner(0, 30000, 30000, false);
  horloge.t = 250;
  ble.arreterScan();
  const lus = lireTout(ble, 1000);
  assert.equal(lus.length, 4);
  assert.equal(lus.at(-1).evenement, IRQ_SCAN_DONE);
  assert.equal(lus.at(-1).temps, 250);
  assert.equal(ble.scanne, false);
  // Without a scan, nothing more.
  assert.equal(ble.arreterScan(), 0);
  assert.equal(lireTout(ble, 2000).length, 0);
});

test('alone, a scan hears nothing and ends', () => {
  const { ble } = radio();
  ble.activer(true);
  ble.scanner(300, 30000, 30000, true);
  assert.equal(ble.echeance(), 300);
  assert.deepEqual(lireTout(ble, 400), [{ temps: 300, evenement: IRQ_SCAN_DONE, donnees: null }]);
  assert.equal(ble.echeance(), null);
});

test('echeance: the next event, so that the board wakes up for it', () => {
  const { ble } = radio();
  ble.activer(true);
  ble.entendre(AUTRE, 1, etat(0, 100));
  ble.scanner(0, 30000, 30000, false);
  lireTout(ble, 150);
  const echeance = ble.echeance();
  assert.ok(echeance > 150 && echeance <= 210, `${echeance}`);
  assert.equal(ble.echeance(), echeance);
});

test('stopping the radio stops its advertisement and its scan', () => {
  const { ble, publiees } = radio();
  ble.activer(true);
  ble.annoncer(100000, ADV, null, false);
  ble.activer(false);
  assert.equal(publiees.at(-1).intervalle, 0);
  assert.equal(ble.annonce, null);
  assert.equal(ble.actif, false);
});

test('a program that does not look for long loses the old events, as a full queue', () => {
  const { ble } = radio();
  ble.activer(true);
  ble.entendre(AUTRE, 1, etat(0, 20));
  ble.scanner(0, 30000, 30000, false);
  const lus = lireTout(ble, 60000);
  assert.ok(lus.length <= 64, `${lus.length}`);
  assert.ok(lus[0].temps > 58000);
});

test('an advertisement started in the tick of the end of the one before is heard', () => {
  const { ble, horloge } = radio();
  ble.activer(true);
  ble.scanner(1000, 30000, 30000, false);
  ble.entendre(AUTRE, 1, etat(10, 0));
  ble.entendre(AUTRE, 1, etat(10, 100));
  ble.entendre(AUTRE, 1, etat(10, 100));
  horloge.t = 100;
  assert.equal(lireTout(ble, 100).length, 1);
});

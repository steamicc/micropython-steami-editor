// The connections, between two radios (ble.mjs) on an air that loses nothing: what one says,
// the other hears at once.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ERREURS, IRQ_SCAN_DONE, creerBle } from './ble.mjs';
import {
  ADRESSE_ALEATOIRE,
  EN_VOL,
  ERRNO,
  IRQ,
  PREMIERE_CONNEXION,
  SANS_CONNEXION,
} from './gatt.mjs';

const ADV = Uint8Array.of(2, 1, 6);
const uuid = (n) => Uint8Array.of(n & 0xff, n >> 8);
const LONG = Uint8Array.from({ length: 16 }, (_, i) => i);
const [LECTURE, SANS_REPONSE, ECRITURE, NOTIFICATION, INDICATION] = [2, 4, 8, 16, 32];
const CONN = PREMIERE_CONNEXION;
const octets = (texte) => new TextEncoder().encode(texte);
const VIDE = new Uint8Array(0);

// Radios that hear each other, on one clock: { horloge, creer(first byte of the address) }.
// A radio: { ble, gatt, adresse, tout(repondre) }; tout() gives the events up to now, each
// [number, ...numbers of its tuple, bytes or UUID]; repondre(evenement): what the handler
// returns, for which it may call the radio.
function air() {
  const horloge = { t: 0 };
  const radios = [];
  function creer(premier) {
    const adresse = Uint8Array.of(premier, 2, 3, 4, 5, 6);
    const autres = (fn) => radios.filter((r) => r.adresse !== adresse).forEach(fn);
    const ble = creerBle({
      maintenant: () => horloge.t,
      publier: (etat) => autres((r) => r.ble.entendre(adresse, 1, etat)),
      transmettre(a, message) {
        radios.find((r) => r.adresse[0] === a[0])?.ble.recevoir(adresse, message);
      },
    });
    const radio = { ble, gatt: ble.gatt, adresse };
    radio.tout = (repondre = () => 0) => {
      const lus = [];
      while (ble.prochain(horloge.t) !== null) {
        const { evenement, nombres = [], octets: contenu, uuid: u } = ble.lire();
        const vu = [evenement, ...nombres, ...((contenu ?? u) ? [contenu ?? u] : [])];
        lus.push(vu);
        ble.repondre(repondre(vu) ?? 0);
      }
      return lus;
    };
    radios.push(radio);
    ble.activer(true);
    return radio;
  }
  return { horloge, creer };
}

// Two radios, p with the characteristics of caracteristiques ([uuid, flags]) in a service
// 0x181A, c connected to it: { horloge, p, c, poignees, creer, tours() }. tours(): both read
// their events until none comes, [those of p, those of c].
function connectees(caracteristiques = []) {
  const { horloge, creer } = air();
  const [p, c] = [creer(0xc1), creer(0xc2)];
  assert.equal(p.ble.inscrire(), 0);
  assert.equal(p.gatt.service(uuid(0x181a)), 0);
  const poignees = caracteristiques.map((x) => p.gatt.caracteristique(...x));
  const tours = (parP, parC) => {
    const vus = [[], []];
    for (;;) {
      const [a, b] = [p.tout(parP), c.tout(parC)];
      if (a.length + b.length === 0) return vus;
      vus[0].push(...a);
      vus[1].push(...b);
    }
  };
  p.ble.annoncer(100000, ADV, null, true);
  assert.equal(c.ble.connecter(ADRESSE_ALEATOIRE, p.adresse, 2000), 0);
  horloge.t += 120;
  // The request leaves with an advertisement that c hears.
  c.tout();
  assert.deepEqual(tours(), [
    [[IRQ.centralConnecte, CONN, ADRESSE_ALEATOIRE, c.adresse]],
    [[IRQ.peripheriqueConnecte, CONN, ADRESSE_ALEATOIRE, p.adresse]],
  ]);
  return { horloge, p, c, poignees, creer, tours };
}

test('a connect: both sides hear it, and the advertisement stops', () => {
  const { p, horloge, creer } = connectees();
  assert.equal(p.ble.annonce, null);
  // Another board hears nothing to connect to.
  const autre = creer(0xc3);
  autre.ble.connecter(ADRESSE_ALEATOIRE, p.adresse, 1000);
  horloge.t += 1000;
  assert.deepEqual(autre.tout(), [
    [IRQ.peripheriqueParti, SANS_CONNEXION, 0xff, new Uint8Array(6)],
  ]);
  assert.deepEqual(p.tout(), []);
});

test('a connect waits for a connectable advertisement of that address and type', () => {
  const { horloge, creer } = air();
  const [p, c] = [creer(0xc1), creer(0xc2)];
  p.ble.annoncer(100000, ADV, null, false);
  assert.equal(c.ble.connecter(ADRESSE_ALEATOIRE, p.adresse, 2000), 0);
  assert.equal(c.ble.connecter(ADRESSE_ALEATOIRE, p.adresse, 2000), ERREURS.dejaEnCours);
  assert.equal(c.ble.scanner(100, 30000, 30000, false), ERREURS.occupe);
  horloge.t = 500;
  assert.deepEqual([c.tout(), p.tout()], [[], []]);
  p.ble.annoncer(100000, ADV, null, true);
  // The board wakes up for the next advertisement, then for its end.
  assert.ok(c.ble.echeance() <= 510 && c.ble.echeance() >= 500, `${c.ble.echeance()}`);
  horloge.t = 700;
  c.tout();
  assert.equal(p.tout()[0][0], IRQ.centralConnecte);
  assert.equal(c.tout()[0][0], IRQ.peripheriqueConnecte);
  // An address of the other type is another board.
  const d = creer(0xc4);
  d.ble.annoncer(100000, ADV, null, true);
  c.ble.connecter(0, d.adresse, 300);
  horloge.t = 1100;
  assert.deepEqual(c.tout()[0].slice(0, 3), [IRQ.peripheriqueParti, SANS_CONNEXION, 0xff]);
  assert.ok(d.ble.annonce);
});

test('a connect stops the scan; it is given up with None, or not possible', () => {
  const { horloge, creer } = air();
  const [p, c] = [creer(0xc1), creer(0xc2)];
  c.ble.scanner(0, 30000, 30000, false);
  assert.equal(c.ble.connecter(ADRESSE_ALEATOIRE, p.adresse, 2000), 0);
  assert.equal(c.ble.scanFini, true);
  assert.deepEqual(c.tout(), [[IRQ_SCAN_DONE]]);
  assert.equal(c.ble.annulerConnexion(), 0);
  assert.deepEqual(c.tout(), [[IRQ.peripheriqueParti, SANS_CONNEXION, 0xff, new Uint8Array(6)]]);
  assert.equal(c.ble.annulerConnexion(), ERREURS.dejaEnCours);
  c.ble.activer(false);
  assert.equal(c.ble.connecter(ADRESSE_ALEATOIRE, p.adresse, 2000), ERREURS.inactif);
  assert.equal(c.ble.annulerConnexion(), ERREURS.inactif);
  assert.equal(c.ble.inscrire(), ERREURS.inactif);
  assert.equal(horloge.t, 0);
});

test('an answer too late is not a connection: the peripheral is disconnected', () => {
  const { horloge, creer } = air();
  const [p, c] = [creer(0xc1), creer(0xc2)];
  p.ble.annoncer(100000, ADV, null, true);
  c.ble.connecter(ADRESSE_ALEATOIRE, p.adresse, 300);
  horloge.t = 300;
  // The engine of p was busy: it reads everything now.
  assert.equal(c.tout()[0][0], IRQ.peripheriqueParti);
  assert.deepEqual(
    p.tout().map(([n]) => n),
    [IRQ.centralConnecte, IRQ.centralParti],
  );
  assert.deepEqual(c.tout(), []);
});

test('each side may disconnect: both hear it, and a second connection works', () => {
  for (const parLeCentral of [true, false]) {
    const { p, c, horloge, tours } = connectees();
    const [un, autre] = parLeCentral ? [c, p] : [p, c];
    assert.equal(un.gatt.deconnecter(CONN), 0);
    assert.equal(un.gatt.deconnecter(CONN), ERRNO.dejaEnCours);
    assert.deepEqual(tours(), [
      [[IRQ.centralParti, CONN, ADRESSE_ALEATOIRE, c.adresse]],
      [[IRQ.peripheriqueParti, CONN, ADRESSE_ALEATOIRE, p.adresse]],
    ]);
    assert.equal(un.gatt.deconnecter(CONN), ERRNO.nonConnecte);
    assert.equal(autre.gatt.lireDistant(CONN, 3), ERRNO.nonConnecte);
    p.ble.annoncer(100000, ADV, null, true);
    c.ble.connecter(ADRESSE_ALEATOIRE, p.adresse, 2000);
    horloge.t += 120;
    c.tout();
    const [vusP, vusC] = tours();
    assert.deepEqual([vusP[0][0], vusC[0][0]], [IRQ.centralConnecte, IRQ.peripheriqueConnecte]);
  }
});

test('connected already, and four connections at most', () => {
  const { horloge, creer } = air();
  const c = creer(0xd0);
  const connecter = (rang) => {
    const p = creer(0xc1 + rang);
    p.ble.annoncer(20000, ADV, null, true);
    const erreur = c.ble.connecter(ADRESSE_ALEATOIRE, p.adresse, 1000);
    horloge.t += 50;
    c.tout();
    p.tout();
    return { p, erreur, vus: c.tout() };
  };
  const premiers = [0, 1, 2, 3].map(connecter);
  assert.deepEqual(
    premiers.map(({ vus }) => vus[0].slice(0, 2)),
    [0, 1, 2, 3].map((i) => [IRQ.peripheriqueConnecte, CONN + i]),
  );
  assert.equal(connecter(4).erreur, ERREURS.memoire);
  assert.equal(c.ble.annoncer(100000, ADV, null, true), ERREURS.memoire);
  assert.equal(c.ble.annoncer(100000, ADV, null, false), 0);
  c.gatt.deconnecter(CONN);
  c.tout();
  assert.equal(
    c.ble.connecter(ADRESSE_ALEATOIRE, premiers[1].p.adresse, 1000),
    ERREURS.dejaConnecte,
  );
});

test('the handles: after those of NimBLE, a CCCD just after its value, and they go on', () => {
  const { gatt, ble } = air().creer(0xc1);
  // GAP 1 to 5, GATT 6 to 9 at the start; both again before those of the program.
  assert.equal(ble.inscrire(), 0);
  gatt.service(uuid(0x181a)); // 19
  assert.equal(gatt.caracteristique(uuid(0x2a6e), LECTURE | NOTIFICATION), 21);
  assert.equal(gatt.caracteristique(LONG, ECRITURE), 24, 'after the CCCD 22');
  assert.equal(gatt.descripteur(uuid(0x2901), LECTURE), 25);
  gatt.service(uuid(0x180f));
  assert.equal(gatt.caracteristique(uuid(0x2a19), LECTURE), 28);
  // Registered again: new ones.
  assert.equal(ble.inscrire(), 0);
  gatt.service(uuid(0x181a));
  assert.equal(gatt.caracteristique(uuid(0x2a6e), LECTURE), 40);
  assert.equal(gatt.lireValeur(21), gatt.lireValeur(9999));
  // The radio turned on again starts again.
  ble.activer(true);
  ble.inscrire();
  gatt.service(uuid(0x181a));
  assert.equal(gatt.caracteristique(uuid(0x2a6e), LECTURE), 21);
  for (let i = 0; i < 7; i++) assert.equal(gatt.service(uuid(i)), 0);
  assert.equal(gatt.service(uuid(9)), ERRNO.tropDeServices);
});

test('the services are registered only when the radio does nothing', () => {
  const { p, c } = connectees();
  assert.equal(p.ble.inscrire(), ERRNO.occupe);
  c.gatt.deconnecter(CONN);
  p.tout();
  p.ble.annoncer(100000, ADV, null, false);
  assert.equal(p.ble.inscrire(), ERRNO.occupe);
  p.ble.annoncer(0, null);
  assert.equal(p.ble.inscrire(), 0);
});

test('the values of the program: 20 bytes for the others, a buffer, one that appends', () => {
  const { p, c, poignees, tours } = connectees([[uuid(0x2a00), LECTURE | ECRITURE]]);
  const [h] = poignees;
  assert.deepEqual(p.gatt.lireValeur(h), VIDE);
  // The program may write more than 20 bytes: the buffer grows.
  assert.equal(p.gatt.ecrireValeur(h, new Uint8Array(30)), 0);
  assert.equal(p.gatt.lireValeur(h).length, 30);
  assert.equal(p.gatt.ecrireValeur(9999, VIDE), ERRNO.invalide);
  assert.equal(p.gatt.reglerTampon(9999, 10, false), ERRNO.invalide);
  assert.equal(p.gatt.reglerTampon(h, 5, false), 0);
  c.gatt.ecrireDistant(CONN, h, octets('bonjour'), 1);
  tours();
  assert.deepEqual(p.gatt.lireValeur(h), octets('bonjo'), 'cut to the buffer');
  assert.deepEqual(p.gatt.lireValeur(h), octets('bonjo'), 'still there');
  p.gatt.reglerTampon(h, 10, true);
  for (const texte of ['abcd', 'efgh', 'ijkl']) {
    c.gatt.ecrireDistant(CONN, h, octets(texte), 1);
    tours();
  }
  assert.deepEqual(p.gatt.lireValeur(h), octets('abcdefghij'));
  assert.deepEqual(p.gatt.lireValeur(h), VIDE, 'read once');
});

test('discovery: the services, the characteristics with their last handle, the descriptors', () => {
  const { p, c, tours, poignees } = connectees([
    [uuid(0x2a6e), LECTURE | NOTIFICATION],
    [LONG, ECRITURE],
  ]);
  const [h1, h2] = poignees;
  assert.deepEqual([h1, h2], [21, 24]);
  const demander = (erreur) => {
    assert.equal(erreur, 0);
    const [vusP, vusC] = tours();
    assert.deepEqual(vusP, [], 'the program of the server hears nothing');
    return vusC;
  };
  assert.deepEqual(demander(c.gatt.chercherServices(CONN, null)), [
    [IRQ.service, CONN, 10, 14, uuid(0x1800)],
    [IRQ.service, CONN, 15, 18, uuid(0x1801)],
    [IRQ.service, CONN, 19, 0xffff, uuid(0x181a)],
    [IRQ.servicesFinis, CONN, 0],
  ]);
  assert.deepEqual(demander(c.gatt.chercherServices(CONN, uuid(0x181a))), [
    [IRQ.service, CONN, 19, 24, uuid(0x181a)],
    [IRQ.servicesFinis, CONN, 0],
  ]);
  assert.deepEqual(demander(c.gatt.chercherServices(CONN, uuid(0x1234))), [
    [IRQ.servicesFinis, CONN, 0],
  ]);
  assert.deepEqual(demander(c.gatt.chercherCaracteristiques(CONN, 19, 24, null)), [
    [IRQ.caracteristique, CONN, 22, h1, LECTURE | NOTIFICATION, uuid(0x2a6e)],
    [IRQ.caracteristique, CONN, 24, h2, ECRITURE, LONG],
    [IRQ.caracteristiquesFinies, CONN, 0],
  ]);
  // With a filter, the last handle is the same.
  assert.deepEqual(demander(c.gatt.chercherCaracteristiques(CONN, 19, 0xffff, uuid(0x2a6e))), [
    [IRQ.caracteristique, CONN, 22, h1, LECTURE | NOTIFICATION, uuid(0x2a6e)],
    [IRQ.caracteristiquesFinies, CONN, 0],
  ]);
  assert.deepEqual(demander(c.gatt.chercherDescripteurs(CONN, h1, 22)), [
    [IRQ.descripteur, CONN, 22, uuid(0x2902)],
    [IRQ.descripteursFinis, CONN, 0],
  ]);
  assert.equal(c.gatt.chercherDescripteurs(CONN, h1, h1), ERRNO.invalide);
  assert.equal(c.gatt.chercherCaracteristiques(CONN, 0, 5, null), ERRNO.invalide);
  assert.equal(c.gatt.chercherServices(CONN + 1, null), ERRNO.nonConnecte);
  // One search of characteristics at a time.
  assert.equal(c.gatt.chercherCaracteristiques(CONN, 1, 5, null), 0);
  assert.equal(c.gatt.chercherCaracteristiques(CONN, 1, 5, null), ERRNO.occupe);
  assert.equal(p.ble.annonce, null);
});

test('a read: the handler of the server first, which may write or refuse; cut to MTU - 1', () => {
  const { p, c, tours, poignees } = connectees([
    [uuid(0x2a6e), LECTURE],
    [uuid(0x2a6f), ECRITURE],
    [uuid(0x2a70), LECTURE | 0x0200],
  ]);
  const [h, ecrite, chiffree] = poignees;
  p.gatt.ecrireValeur(h, octets('avant'));
  c.gatt.lireDistant(CONN, h);
  assert.deepEqual(tours(), [
    [[IRQ.demandeLecture, CONN, h]],
    [
      [IRQ.lu, CONN, h, octets('avant')],
      [IRQ.lectureFinie, CONN, h, 0],
    ],
  ]);
  c.gatt.lireDistant(CONN, h);
  const ecrire = () => void p.gatt.ecrireValeur(h, new Uint8Array(40).fill(7));
  assert.deepEqual(tours(ecrire)[1][0], [IRQ.lu, CONN, h, new Uint8Array(22).fill(7)]);
  // MP_BLUETOOTH_GATTS_ERROR_INSUFFICIENT_AUTHORIZATION.
  c.gatt.lireDistant(CONN, h);
  assert.deepEqual(tours(() => 8)[1], [[IRQ.lectureFinie, CONN, h, 0x108]]);
  for (const [poignee, statut] of [
    [ecrite, 0x102],
    [chiffree, 0x105],
    [999, 0x101],
  ]) {
    c.gatt.lireDistant(CONN, poignee);
    assert.deepEqual(tours(), [[], [[IRQ.lectureFinie, CONN, poignee, statut]]]);
  }
  // The name of the board, of the service GAP.
  p.gatt.nommer(octets('MPY NIMBLE'));
  c.gatt.lireDistant(CONN, 12);
  assert.deepEqual(tours()[1][0], [IRQ.lu, CONN, 12, octets('MPY NIMBLE')]);
});

test('a write: with a response or not, each one seen by the program with its value', () => {
  const { p, c, tours, poignees } = connectees([
    [uuid(0x2a6e), ECRITURE | SANS_REPONSE],
    [uuid(0x2a6f), LECTURE],
  ]);
  const [h, lue] = poignees;
  c.gatt.ecrireDistant(CONN, h, octets('un'), 1);
  c.gatt.ecrireDistant(CONN, h, octets('deux'), 0);
  c.gatt.ecrireDistant(CONN, h, new Uint8Array(40), 0);
  const valeurs = [];
  const [vusP, vusC] = tours(() => void valeurs.push(p.gatt.lireValeur(h)));
  assert.deepEqual(vusP, Array(3).fill([IRQ.ecriture, CONN, h]));
  assert.deepEqual(valeurs, [octets('un'), octets('deux'), new Uint8Array(20)]);
  assert.deepEqual(vusC, [[IRQ.ecritureFinie, CONN, h, 0]]);
  c.gatt.ecrireDistant(CONN, lue, VIDE, 1);
  assert.deepEqual(tours(), [[], [[IRQ.ecritureFinie, CONN, lue, 0x103]]]);
  assert.equal(c.gatt.ecrireDistant(CONN, h, VIDE, 2), ERRNO.invalide);
  assert.equal(c.gatt.ecrireDistant(CONN + 1, h, VIDE, 0), ERRNO.nonConnecte);
});

test('send_update tells the subscribed boards only, notify tells anyone', () => {
  const { p, c, tours, poignees } = connectees([[uuid(0x2a6e), LECTURE | NOTIFICATION]]);
  const [h] = poignees;
  const changer = (texte) => {
    p.gatt.ecrireValeur(h, octets(texte));
    p.gatt.changer(h);
    let fois = 0;
    for (; p.gatt.aPrevenir(h); fois++) p.gatt.prevenir(h, false);
    return fois;
  };
  assert.equal(changer('a'), 0);
  assert.equal(p.gatt.notifier(CONN, h, null, false), 0);
  assert.equal(p.gatt.notifier(CONN, h, new Uint8Array(40), false), 0);
  assert.deepEqual(tours()[1], [
    [IRQ.notification, CONN, h, octets('a')],
    [IRQ.notification, CONN, h, new Uint8Array(20)],
  ]);
  // The CCCD: two bytes, the bits that the characteristic allows.
  for (const [valeur, statut] of [
    [[1, 0], 0],
    [[2, 0], 0x106],
    [[1], 0x10d],
  ]) {
    c.gatt.ecrireDistant(CONN, h + 1, Uint8Array.from(valeur), 1);
    assert.deepEqual(tours(), [[], [[IRQ.ecritureFinie, CONN, h + 1, statut]]]);
  }
  c.gatt.lireDistant(CONN, h + 1);
  assert.deepEqual(tours()[1][0], [IRQ.lu, CONN, h + 1, Uint8Array.of(1, 0)]);
  assert.equal(changer('b'), 1);
  assert.deepEqual(tours()[1], [[IRQ.notification, CONN, h, octets('b')]]);
  assert.equal(p.gatt.notifier(CONN + 1, h, null, false), ERRNO.nonConnecte);
  assert.equal(p.gatt.notifier(CONN, 999, null, false), ERRNO.refuse);
  assert.equal(p.gatt.demandee(h) && !p.gatt.demandee(999), true);
});

test('an indication: confirmed, and one at a time for the updates of the values', () => {
  const { p, c, tours, poignees } = connectees([
    [uuid(0x2a6e), INDICATION],
    [uuid(0x2a6f), INDICATION],
  ]);
  const [h1, h2] = poignees;
  assert.equal(p.gatt.notifier(CONN, h1, octets('x'), true), 0);
  assert.deepEqual(tours(), [
    [[IRQ.indicationFinie, CONN, h1, 0]],
    [[IRQ.indication, CONN, h1, octets('x')]],
  ]);
  for (const h of [h1, h2]) c.gatt.ecrireDistant(CONN, h + 1, Uint8Array.of(2, 0), 1);
  tours();
  for (const [h, texte] of [
    [h1, 'un'],
    [h2, 'deux'],
  ]) {
    p.gatt.ecrireValeur(h, octets(texte));
    p.gatt.changer(h);
    if (h === h1) p.gatt.prevenir(h, false);
    else assert.equal(p.gatt.aPrevenir(h), false, 'after the confirmation of the first');
  }
  assert.deepEqual(tours(), [
    [
      [IRQ.indicationFinie, CONN, h1, 0],
      [IRQ.indicationFinie, CONN, h2, 0],
    ],
    [
      [IRQ.indication, CONN, h1, octets('un')],
      [IRQ.indication, CONN, h2, octets('deux')],
    ],
  ]);
});

test('the MTU: 23, then the smaller one, told to both, once', () => {
  const { p, c, tours, poignees } = connectees([[uuid(0x2a6e), LECTURE]]);
  assert.equal(p.gatt.mtu, 256);
  assert.equal(p.gatt.reglerMtu(22), ERRNO.invalide);
  assert.equal(p.gatt.reglerMtu(528), ERRNO.invalide);
  assert.equal(p.gatt.reglerMtu(100), 0);
  assert.equal(c.gatt.echangerMtu(CONN), 0);
  assert.deepEqual(tours(), [[[IRQ.mtu, CONN, 100]], [[IRQ.mtu, CONN, 100]]]);
  assert.equal(c.gatt.echangerMtu(CONN), ERRNO.dejaEnCours);
  assert.equal(p.gatt.echangerMtu(CONN), ERRNO.dejaEnCours);
  p.gatt.notifier(CONN, poignees[0], new Uint8Array(200), false);
  assert.equal(tours()[1][0][3].length, 97);
});

test('a board that does not listen: no buffer after 12 updates, and nothing is lost', () => {
  const { p, tours, poignees } = connectees([[uuid(0x2a6e), NOTIFICATION]]);
  const [h] = poignees;
  const envoyer = (n) => p.gatt.notifier(CONN, h, Uint8Array.of(n), false);
  for (let n = 0; n < EN_VOL; n++) assert.equal(envoyer(n), 0);
  assert.equal(envoyer(99), ERRNO.memoire);
  const [, vus] = tours();
  assert.deepEqual(
    vus.map(([, , , [n]]) => n),
    Array.from({ length: EN_VOL }, (_, n) => n),
  );
  assert.equal(envoyer(1), 0);
});

test('four requests at a time; a disconnection fails those that wait, then is told', () => {
  const { p, c, tours, poignees } = connectees([[uuid(0x2a6e), LECTURE | ECRITURE | INDICATION]]);
  const [h] = poignees;
  c.gatt.lireDistant(CONN, h);
  c.gatt.ecrireDistant(CONN, h, VIDE, 1);
  c.gatt.chercherServices(CONN, null);
  c.gatt.chercherCaracteristiques(CONN, 1, 5, null);
  assert.equal(c.gatt.lireDistant(CONN, h), ERRNO.memoire);
  p.gatt.notifier(CONN, h, octets('x'), true);
  // p leaves before it has read them.
  p.ble.activer(false);
  assert.deepEqual(c.tout(), [
    [IRQ.indication, CONN, h, octets('x')],
    [IRQ.lectureFinie, CONN, 0, ERRNO_BLE.nonConnecte],
    [IRQ.ecritureFinie, CONN, h, ERRNO_BLE.nonConnecte],
    [IRQ.servicesFinis, CONN, ERRNO_BLE.nonConnecte],
    [IRQ.caracteristiquesFinies, CONN, ERRNO_BLE.nonConnecte],
    [IRQ.peripheriqueParti, CONN, ADRESSE_ALEATOIRE, p.adresse],
  ]);
  assert.deepEqual(p.tout(), [], 'its own program hears nothing');
  assert.deepEqual(tours(), [[], []]);
});
const ERRNO_BLE = { nonConnecte: 7, depasse: 13 };

test('an indication that waits fails with the connection', () => {
  const { p, c, poignees } = connectees([[uuid(0x2a6e), INDICATION]]);
  p.gatt.notifier(CONN, poignees[0], octets('x'), true);
  c.ble.activer(false);
  assert.deepEqual(p.tout(), [
    [IRQ.indicationFinie, CONN, poignees[0], ERRNO_BLE.nonConnecte],
    [IRQ.centralParti, CONN, ADRESSE_ALEATOIRE, c.adresse],
  ]);
});

test('a request without an answer for 30 s ends the connection', () => {
  const { p, c, horloge, poignees } = connectees([[uuid(0x2a6e), LECTURE]]);
  c.gatt.lireDistant(CONN, poignees[0]);
  assert.equal(c.ble.echeance(), horloge.t + 30_000);
  horloge.t += 30_000;
  assert.deepEqual(c.tout(), [
    [IRQ.lectureFinie, CONN, 0, ERRNO_BLE.depasse],
    [IRQ.peripheriqueParti, CONN, ADRESSE_ALEATOIRE, p.adresse],
  ]);
});

test('the next message waits until the handler has returned', () => {
  const { p, c, poignees } = connectees([[uuid(0x2a6e), ECRITURE]]);
  const [h] = poignees;
  c.gatt.ecrireDistant(CONN, h, octets('un'), 0);
  c.gatt.ecrireDistant(CONN, h, octets('deux'), 0);
  p.ble.prochain(1000);
  p.ble.lire();
  // The handler looks at the board (a scan, a connect...).
  assert.equal(p.ble.prochain(1000), null);
  assert.deepEqual(p.gatt.lireValeur(h), octets('un'));
  p.ble.repondre(0);
  p.ble.prochain(1000);
  assert.deepEqual(p.gatt.lireValeur(h), octets('deux'));
});

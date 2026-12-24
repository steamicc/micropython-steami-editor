// The radio of a device: what it is asked for, read again, then its place on the air.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { creerAppareil } from '../appareil.mjs';
import { Refus, lireMessage as lire } from '../controle.mjs';
import { fermerPieces, ouvrirPiece } from '../piece.banc.mjs';
import { creerBranchementRadio } from './radio.mjs';

after(fermerPieces);

const lireMessage = (data) => lire(data, { radio: creerBranchementRadio({}) });
const refuse = (fn, motif) =>
  assert.throws(fn, (e) => e instanceof Refus && motif.test(e.message), String(motif));

test('the radio: 31 bytes at most, an interval of the specification', () => {
  const annoncer = (champs) =>
    lireMessage({
      ...{ type: 'radio', action: 'annoncer', n: 1, intervalle: 100 },
      ...champs,
    });
  const lu = annoncer({ donnees: new Uint8Array(31), reponse: null });
  assert.deepEqual([lu.action, lu.n, lu.donnees.length, lu.reponse], ['annoncer', 1, 31, null]);
  refuse(() => annoncer({ donnees: new Uint8Array(32) }), /32 octets, 31 au plus/);
  refuse(() => annoncer({ donnees: [1, 2] }), /un Uint8Array est attendu/);
  refuse(() => annoncer({ donnees: new Uint8Array(1), reponse: new Uint8Array(40) }), /40 octets/);
  refuse(() => annoncer({ donnees: new Uint8Array(1), intervalle: 1 }), /de 20 à/);
  refuse(() => lireMessage({ type: 'radio', action: 'activer' }), /inconnu/);
  refuse(() => lireMessage({ type: 'radio', action: 'toString' }), /inconnu/);
});

test('the connections: an address, a wait, characteristics by their UUID', () => {
  const demander = (action, champs) => lireMessage({ type: 'radio', n: 3, action, ...champs });
  const connecter = (champs) =>
    demander('connecter', { adresse: 'C0:01:02:03:04:0a', delai: 5000, ...champs });
  assert.deepEqual(connecter(), {
    ...{ type: 'radio', action: 'connecter', n: 3, adresse: 'c0:01:02:03:04:0a', delai: 5000 },
  });
  for (const adresse of ['', 'c0:01', 5, null, { toString: null }, 'x'.repeat(1e6)]) {
    refuse(() => connecter({ adresse }), /une adresse est attendue/);
  }
  for (const delai of [0, 1e9]) refuse(() => connecter({ delai }), /delai : de 100/);
  refuse(() => connecter({ delai: 'x' }), /un nombre/);

  const nus = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
  const cible = { lien: 1, service: ' 181A ', caracteristique: nus.toUpperCase() };
  assert.deepEqual(demander('lire', cible), {
    ...{ type: 'radio', action: 'lire', n: 3, lien: 1, service: '181a', caracteristique: nus },
  });
  const long = '00002A6E-0000-1000-8000-00805F9B34FB';
  assert.equal(demander('suivre', { ...cible, service: long }).service, '2a6e');
  for (const service of [undefined, 0x181a, '0x181a', '181', 'x'.repeat(1e6), {}]) {
    refuse(() => demander('lire', { ...cible, service }), /un UUID est attendu/);
  }
  // A strange connection is none: the answer says that it is over.
  for (const lien of [undefined, -1, 1.5, '1', {}]) {
    assert.equal(demander('fermer', { lien }).lien, null);
  }

  const ecrire = (octets, reponse) => demander('ecrire', { ...cible, octets, reponse });
  assert.deepEqual([...ecrire(Uint8Array.of(1, 2)).octets], [1, 2]);
  assert.deepEqual(
    [true, false, null, 'x'].map((r) => ecrire(new Uint8Array(1), r).reponse),
    [true, false, null, null],
  );
  refuse(() => ecrire('texte'), /un Uint8Array/);
  refuse(() => ecrire(new Uint8Array(1e6)), /1000000 octets, 512 au plus/);
});

let numero = 0;
// A device whose radio is opened as in the page, beside another one that notes who is there.
function banc(code) {
  const nom = `radio-test-${numero++}`;
  const canaux = [];
  const ouvrirCanal = () => canaux[canaux.push(new BroadcastChannel(nom)) - 1];
  const presents = new Map(); // address -> what it advertises
  const temoin = new BroadcastChannel(nom);
  temoin.onmessage = ({ data: { type, de, etat } }) => {
    if (type === 'annonce') presents.set(de, etat);
    if (type === 'adieu') presents.delete(de);
  };
  const branchements = { radio: creerBranchementRadio({ ouvrirCanal, adresseCarte: 'x' }) };
  const appareil = creerAppareil({ branchements, code, ouvrirPiece });
  return {
    ...{ appareil, canaux, presents },
    fermer() {
      appareil.fermer();
      temoin.close();
    },
  };
}
async function attendre(condition, message = 'not seen') {
  for (let i = 0; i < 800; i++) {
    if (condition()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail(message);
}
const AVEC = "export default { interface: 1, nom: 'A', demarrer() {} };";
const SANS = "export default { interface: 2, nom: 'S', branchements: [], demarrer() {} };";

test('a device without a radio has no address, and is not on the air', async () => {
  const b = banc(SANS);
  try {
    await b.appareil.demarree;
    assert.deepEqual([b.appareil.etat, b.appareil.adresse], ['marche', null]);
    assert.equal(b.canaux.length, 0);
    // Nothing of the radio can be asked for: a room that tries is stopped.
    b.appareil.relancer(`const envoyer = MessagePort.prototype.postMessage;
      let port;
      MessagePort.prototype.postMessage = function (m) { port = this; envoyer.call(this, m); };
      export default { interface: 2, nom: 'S', branchements: [], demarrer() {
        envoyer.call(port, { type: 'radio', action: 'arreterScan', n: 1 });
      } };`);
    await attendre(() => b.appareil.arret);
    assert.deepEqual(
      [b.appareil.arret.cause, b.appareil.arret.detail],
      [...['refus', 'message inattendu']],
    );
  } finally {
    b.fermer();
  }
});

test('its radio is opened once its code says that it asks for it', async () => {
  const b = banc(AVEC);
  try {
    assert.deepEqual([b.appareil.adresse, b.canaux.length], [null, 0]);
    await b.appareil.demarree;
    await attendre(() => b.presents.size === 1);
    assert.deepEqual([...b.presents.keys()], [b.appareil.adresse]);
    b.appareil.fermer();
    await attendre(() => b.presents.size === 0);
    assert.equal(b.appareil.adresse, null);
  } finally {
    b.fermer();
  }
});

test('stopped, a device is silent, and still on the air', async () => {
  const b = banc(`export default { interface: 1, nom: 'A', demarrer({ radio, panneau }) {
    panneau.decrire([{ type: 'bouton', id: 'b', nom: 'B', action() { throw new Error('oh'); } }]);
    radio.annoncer(Uint8Array.of(2, 1, 6));
  } };`);
  const annonce = () => b.presents.get(b.appareil.adresse)?.adv?.join();
  try {
    await attendre(() => annonce() === '2,1,6');
    b.appareil.agir('b', null);
    await attendre(() => b.appareil.arret);
    await attendre(() => !annonce(), 'it advertises still');
    assert.ok(b.presents.has(b.appareil.adresse));
  } finally {
    b.fermer();
  }
});

test('started again, a device keeps its address', async () => {
  const b = banc(AVEC);
  try {
    await b.appareil.demarree;
    const { adresse } = b.appareil;
    assert.ok(adresse);
    b.appareil.relancer("throw new Error('oh');");
    assert.equal(b.appareil.adresse, adresse, 'at once');
    await attendre(() => b.appareil.arret);
    assert.equal(b.appareil.adresse, adresse, 'stopped');
    b.appareil.relancer(AVEC);
    await b.appareil.demarree;
    assert.deepEqual([b.appareil.etat, b.appareil.adresse], ['marche', adresse]);
    assert.equal(b.canaux.length, 1);
    // Its new code does not ask for a radio any more.
    b.appareil.relancer(SANS);
    await b.appareil.demarree;
    assert.equal(b.appareil.adresse, null);
    await attendre(() => b.presents.size === 0);
  } finally {
    b.fermer();
  }
});

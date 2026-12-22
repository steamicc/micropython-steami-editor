import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PAR_SECONDE,
  RAFALE,
  Refus,
  changerControle,
  creerDebit,
  ligneDe,
  lireMessage,
  lirePanneau,
} from './controle.mjs';

const refuse = (fn, motif) =>
  assert.throws(fn, (e) => e instanceof Refus && motif.test(e.message), String(motif));

test('the panel: every kind of control, with its defaults', () => {
  const [champ, nombre, curseur, bouton, valeur, journal, ligne, groupe] = lirePanneau([
    { type: 'champ', id: 'a', nom: 'Texte', options: [{ type: 'champ', id: 'a2', nom: 'Nom' }] },
    { type: 'nombre', id: 'b', nom: 'Groupe', min: 0, max: 255 },
    { type: 'curseur', id: 'c', nom: 'Température', min: -10, max: 40, pas: 0.1, valeur: 99 },
    { type: 'bouton', id: 'd', nom: 'Appuyer' },
    { type: 'valeur', id: 'e', nom: 'Lu', valeur: 21.5, unite: '°C' },
    { type: 'journal', id: 'f', nom: 'Messages' },
    { type: 'ligne', texte: '<b>gras</b>' },
    { type: 'groupe', id: 'h', nom: 'Plus', contenu: [{ type: 'ligne', id: 'i' }] },
  ]);
  assert.deepEqual(champ, {
    ...{ type: 'champ', id: 'a', nom: 'Texte', valeur: '', bouton: null, nomBouton: null },
    ...{ aide: null, options: [{ ...champ.options[0] }] },
  });
  assert.equal(champ.options[0].id, 'a2');
  assert.deepEqual([nombre.valeur, nombre.pas], [0, 1]);
  assert.equal(curseur.valeur, 40, 'kept between its bounds');
  assert.equal(bouton.nom, 'Appuyer');
  assert.deepEqual([valeur.valeur, valeur.unite], ['21.5', '°C']);
  assert.equal(journal.vide, null);
  assert.equal(ligne.texte, '<b>gras</b>', 'a text, that React shows as it is');
  assert.deepEqual([groupe.valeur, groupe.contenu[0].id], [false, 'i']);
});

test('the panel: what is refused, said for its author', () => {
  const un = (champs) => () => lirePanneau([{ type: 'champ', id: 'a', nom: 'A', ...champs }]);
  refuse(() => lirePanneau('x'), /une liste est attendue/);
  refuse(() => lirePanneau([null]), /un objet est attendu/);
  refuse(un({ type: 'html' }), /type inconnu, « html » : champ, nombre/);
  refuse(un({ type: 'constructor' }), /type inconnu/);
  refuse(un({ id: undefined }), /« id » manque/);
  refuse(un({ id: 'é' }), /sans accent/);
  refuse(un({ id: ['abc'] }), /sans accent/);
  refuse(un({ nom: ' ' }), /« a », nom manque/);
  refuse(un({ nom: { toString: null } }), /un texte est attendu/);
  refuse(un({ nom: 'x'.repeat(81) }), /81 caractères, 80 au plus/);
  refuse(un({ type: 'nombre' }), /min : un nombre est attendu, pas undefined/);
  refuse(un({ type: 'curseur', min: 0, max: NaN }), /max : un nombre/);
  refuse(un({ type: 'curseur', min: 4, max: 4 }), /plus petit/);
  refuse(un({ type: 'curseur', min: 0, max: 4, pas: 0 }), /positif/);
  const n = (combien) =>
    Array.from({ length: combien }, (_, i) => ({ type: 'bouton', id: `b${i}`, nom: 'B' }));
  assert.equal(lirePanneau(n(40)).length, 40);
  refuse(() => lirePanneau(n(41)), /40 au plus/);
  refuse(
    () => lirePanneau([...n(30), { type: 'groupe', id: 'g', nom: 'G', contenu: n(30) }]),
    /deux contrôles ont l’id/,
  );
  let boucle = { type: 'ligne' };
  for (let i = 0; i < 4; i++) boucle = { type: 'groupe', id: `g${i}`, nom: 'G', contenu: [boucle] };
  refuse(() => lirePanneau([boucle]), /trop de groupes/);
});

test('a control changed is checked again, and keeps its kind and what it holds', () => {
  const [groupe, curseur] = lirePanneau([
    { type: 'groupe', id: 'g', nom: 'G', contenu: [{ type: 'ligne', id: 'l' }] },
    { type: 'curseur', id: 'c', nom: 'C', min: 0, max: 10 },
  ]);
  const suite = changerControle(groupe, { type: 'ligne', id: 'x', valeur: true, contenu: [] });
  assert.deepEqual([suite.type, suite.id, suite.valeur], ['groupe', 'g', true]);
  assert.equal(suite.contenu, groupe.contenu);
  assert.equal(changerControle(curseur, { valeur: 12 }).valeur, 10);
  refuse(() => changerControle(curseur, { valeur: '12' }), /un nombre est attendu/);
  refuse(() => changerControle(curseur, null), /un objet est attendu/);
});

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

test('the other messages: unknown, or of the wrong shape', () => {
  for (const data of [null, undefined, 5, 'ouverte', {}, { type: 'valueOf' }, { type: null }]) {
    refuse(() => lireMessage(data), /inconnu/);
  }
  const piege = { toString: null };
  refuse(() => lireMessage({ type: piege }), /inconnu/);
  refuse(() => lireMessage({ type: 'radio', action: piege }), /inconnu/);
  refuse(() => lirePanneau([{ type: piege }]), /type inconnu, un objet/);
  refuse(() => lireMessage({ type: 'pret', nom: piege }), /un texte est attendu, pas un objet/);
  refuse(() => lireMessage({ type: 'pret' }), /nom manque/);
  refuse(() => lireMessage({ type: 'pret', nom: 'x'.repeat(41) }), /40 au plus/);
  assert.deepEqual(lireMessage({ type: 'pret', nom: ' Thermo ', utile: { modules: ['a'] } }), {
    ...{ type: 'pret', nom: 'Thermo', utile: { classes: [], modules: ['a'] } },
  });
  refuse(() => lireMessage({ type: 'pret', nom: 'A', utile: { classes: 'Radio' } }), /liste/);
  refuse(() => lireMessage({ type: 'ajouter', id: 'a', message: { texte: 5 } }), /un texte/);
  refuse(
    () => lireMessage({ type: 'ajouter', id: 'a', message: { texte: 'x'.repeat(501) } }),
    /501/,
  );
  assert.equal(lireMessage({ type: 'erreur', message: 'x'.repeat(9999) }).message.length, 500);
  assert.equal(lireMessage({ type: 'erreur', message: {} }).message, '');
  assert.equal(ligneDe({ ligne: 12 }), 12);
  for (const ligne of [0, -1, 1.5, '3', {}, undefined]) assert.equal(ligneDe({ ligne }), null);
});

test('the rate: a burst, then so many a second', () => {
  let t = 0;
  const debit = creerDebit(() => t);
  for (let i = 0; i < RAFALE; i++) debit();
  refuse(debit, /trop de messages/);
  t = 60_000;
  for (let i = 0; i < RAFALE; i++) debit();
  refuse(debit, /trop de messages/);
  t += 1010;
  for (let i = 0; i < PAR_SECONDE; i++) debit();
  refuse(debit, /trop de messages/);
});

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
    ...{ aide: null, options: [{ ...champ.options[0] }], visible: true },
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

test('a list to choose in: its options, each once, and a choice that is one of them', () => {
  const lire = (champs) => lirePanneau([{ type: 'choix', id: 'a', nom: 'A', ...champs }])[0];
  assert.deepEqual([lire({}).liste, lire({}).valeur], [[], '']);
  const liste = [
    { valeur: 'x', nom: 'Un', autre: 1 },
    { valeur: 'y', nom: 'Deux' },
  ];
  const choix = lire({ liste, valeur: 'y' });
  assert.deepEqual(choix.liste, [
    { valeur: 'x', nom: 'Un' },
    { valeur: 'y', nom: 'Deux' },
  ]);
  assert.equal(choix.valeur, 'y');
  assert.equal(lire({ liste, valeur: 'z' }).valeur, '');
  const plus = [{ valeur: 'z', nom: 'Trois' }, ...liste];
  assert.equal(changerControle(choix, { liste: plus }).valeur, 'y', 'the choice stays');
  assert.equal(changerControle(choix, { liste: plus.slice(0, 2) }).valeur, '', 'gone');
  refuse(() => lire({ liste: 'x' }), /une liste est attendue/);
  refuse(() => lire({ liste: [liste[0], liste[0]] }), /deux fois la valeur « x »/);
  refuse(() => lire({ liste: [{ valeur: 'x' }] }), /nom manque/);
  refuse(() => lire({ liste: [{ valeur: 5, nom: 'A' }] }), /un texte est attendu/);
  const trop = Array.from({ length: 51 }, (_, i) => ({ valeur: `v${i}`, nom: 'V' }));
  refuse(() => lire({ liste: trop }), /51 éléments, 50 au plus/);
});

test('every control may be hidden, and shown again', () => {
  const [ligne, bouton] = lirePanneau([
    { type: 'ligne', id: 'l', visible: false },
    { type: 'bouton', id: 'b', nom: 'B' },
  ]);
  assert.deepEqual([ligne.visible, bouton.visible], [false, true]);
  const cache = changerControle(bouton, { visible: false });
  assert.equal(cache.visible, false);
  assert.equal(changerControle(cache, { nom: 'C' }).visible, false);
  assert.equal(changerControle(cache, { visible: true }).visible, true);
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
    ...{ type: 'pret', nom: 'Thermo', utile: { classes: [], fonctions: [], modules: ['a'] } },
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

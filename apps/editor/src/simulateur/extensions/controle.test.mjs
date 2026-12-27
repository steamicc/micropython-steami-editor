import assert from 'node:assert/strict';
import test from 'node:test';
import { lireVersionsInterface } from '../../../scripts/extensions.mjs';
import {
  VERSIONS_INTERFACE,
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

test('the changes of a turn: each is read again, and says its line', () => {
  const lire = (changements) => lireMessage({ type: 'changer', changements });
  const un = { id: 'a', champs: { texte: 'x' }, ligne: 4, autre: 1 };
  assert.deepEqual(lire([un]).changements, [{ id: 'a', champs: { texte: 'x' }, ligne: 4 }]);
  refuse(() => lire({ length: 1 }), /une liste/);
  refuse(() => lire(Array(41).fill(un)), /41 éléments, 40 au plus/);
  refuse(() => lire([,]), /un texte est attendu/); // eslint-disable-line no-sparse-arrays
  assert.throws(
    () => lire([un, { ...un, champs: null, ligne: 7 }]),
    (e) => e instanceof Refus && e.ligne === 7,
  );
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

test('a dial: a value between two bounds, its speed, at rest or not', () => {
  const lire = (champs) =>
    lirePanneau([{ type: 'cadran', id: 'a', nom: 'Bras', min: 0, max: 180, ...champs }])[0];
  assert.deepEqual(lire({}), {
    ...{ type: 'cadran', id: 'a', visible: true, nom: 'Bras', min: 0, max: 180, valeur: 0 },
    ...{ unite: null, vitesse: null, repos: false },
  });
  const cadran = lire({ valeur: 45.5, unite: '°', vitesse: 400, repos: true });
  assert.deepEqual([cadran.valeur, cadran.vitesse, cadran.repos], [45.5, 400, true]);
  assert.equal(changerControle(cadran, { valeur: 200 }).valeur, 180);
  assert.equal(changerControle(cadran, { repos: false }).repos, false);
  refuse(() => lire({ max: 0 }), /min doit être plus petit que max/);
  refuse(
    () => lire({ min: -1e308, max: 1e308 }),
    /« a » : l’écart entre min et max est trop grand/,
  );
  refuse(() => lire({ vitesse: 0 }), /« a », vitesse : un nombre positif est attendu/);
  refuse(() => lire({ vitesse: 'vite' }), /« a », vitesse : un nombre est attendu/);
  refuse(() => lire({ repos: 1 }), /« a », repos : true ou false est attendu, pas 1/);
  refuse(() => changerControle(cadran, { valeur: '90' }), /un nombre est attendu/);
});

test('a held button: released at first, its value belongs to the pupil', () => {
  const [touche] = lirePanneau([{ type: 'touche', id: 'appui', nom: 'Appuyer', valeur: true }]);
  assert.deepEqual(touche, {
    ...{ type: 'touche', id: 'appui', visible: true, nom: 'Appuyer', valeur: false },
  });
  const phrase = '« appui », valeur : elle ne se change pas, c’est l’élève qui appuie';
  for (const valeur of [true, false, null]) {
    assert.throws(
      () => changerControle(touche, { valeur }),
      (e) => e instanceof Refus && e.message === phrase,
    );
  }
  const tenue = changerControle({ ...touche, valeur: true }, { nom: 'Encore' });
  assert.deepEqual([tenue.nom, tenue.valeur], ['Encore', true]);
  refuse(() => lirePanneau([{ type: 'touche', id: 'a' }]), /« a », nom manque/);
});

test('leds: a strip or a ring, their number, their bytes', () => {
  const lire = (champs) =>
    lirePanneau([{ type: 'leds', id: 'a', nom: 'A', nombre: 8, ...champs }])[0];
  assert.deepEqual(lire({}), {
    ...{ type: 'leds', id: 'a', visible: true, nom: 'A', forme: 'bande', nombre: 8 },
    ...{ valeur: new Uint8Array(0), luminosite: 1 },
  });
  assert.equal(lire({ luminosite: 7 }).luminosite, 1);
  assert.equal(lire({ luminosite: -1 }).luminosite, 0);
  assert.equal(lire({ nombre: 300 }).nombre, 300);
  assert.equal(lire({ forme: 'anneau', nombre: 24 }).nombre, 24);

  // Its value is kept whole, and is not the array of the message.
  const valeur = Uint8Array.of(1, 2, 3, 4, 5, 6);
  const bande = lire({ valeur });
  valeur[0] = 9;
  const courte = changerControle(bande, { nombre: 1 });
  assert.deepEqual([...changerControle(courte, { nombre: 2 }).valeur], [1, 2, 3, 4, 5, 6]);

  for (const [champs, phrase] of [
    [{ nombre: 301 }, '« a », nombre : un entier de 1 à 300 est attendu, pas 301'],
    [{ nombre: 0 }, '« a », nombre : un entier de 1 à 300 est attendu, pas 0'],
    [{ nombre: 1.5 }, '« a », nombre : un entier de 1 à 300 est attendu, pas 1.5'],
    [{ nombre: undefined }, '« a », nombre : un entier de 1 à 300 est attendu, pas undefined'],
    [{ forme: 'anneau', nombre: 25 }, '« a », nombre : un entier de 1 à 24 est attendu, pas 25'],
    [{ forme: 'rond' }, '« a », forme inconnue, « rond » : bande, anneau sont possibles'],
    [{ forme: 'toString' }, '« a », forme inconnue, « toString » : bande, anneau sont possibles'],
    [{ valeur: [255, 0, 0] }, '« a », valeur : un Uint8Array est attendu'],
    [{ valeur: new Uint8Array(901) }, '« a », valeur : 901 octets, 900 au plus'],
    [{ luminosite: 'x' }, '« a », luminosite : un nombre est attendu, pas « x »'],
  ]) {
    assert.throws(
      () => lire(champs),
      (e) => e instanceof Refus && e.message === phrase,
      phrase,
    );
  }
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
  assert.deepEqual(
    lireMessage({ type: 'pret', interface: 1, nom: ' Thermo ', utile: { modules: ['a'] } }),
    {
      ...{ type: 'pret', nom: 'Thermo', utile: { classes: [], fonctions: [], modules: ['a'] } },
      branchements: ['radio'],
    },
  );
  refuse(() => lireMessage({ type: 'pret', nom: 'A', utile: { classes: 'Radio' } }), /liste/);
  const pret = (champs) => () => lireMessage({ type: 'pret', nom: 'A', ...champs });
  for (const version of [undefined, null, 0, 4, '1', piege]) {
    refuse(
      pret({ interface: version, branchements: ['radio'] }),
      /^interface .* : 1, 2 ou 3 attendu$/,
    );
  }
  assert.deepEqual(pret({ interface: 2, branchements: ['a', 'a'] })().branchements, ['a']);
  // eslint-disable-next-line no-sparse-arrays
  for (const branchements of [[,], [undefined], ['radio', null]]) {
    refuse(pret({ interface: 2, branchements }), /^branchements : un texte est attendu, pas /);
  }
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

test('a sign of life: with the number of what it answers, if there is one', () => {
  assert.equal(lireMessage({ type: 'vivant', n: 3 }).n, 3);
  for (const n of [undefined, null, 0, 1.5, '3', {}]) {
    assert.equal(lireMessage({ type: 'vivant', n }).n, null);
  }
});

test('the page and the harness have the same versions of the interface', async () => {
  assert.deepEqual(await lireVersionsInterface(), VERSIONS_INTERFACE);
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

test('one module for each object: true, or nothing', () => {
  const parObjet = (valeur) => () =>
    lireMessage({ type: 'pret', interface: 1, nom: 'A', utile: { parObjet: valeur } });
  assert.deepEqual(parObjet(true)().utile, {
    ...{ classes: [], fonctions: [], modules: [], parObjet: true },
  });
  assert.equal('parObjet' in parObjet(undefined)().utile, false);
  refuse(parObjet('oui'), /^utile\.parObjet : true est attendu, pas « oui »$/);
  refuse(parObjet(false), /^utile\.parObjet : true est attendu/);
  const avec = (valeur) => () =>
    lireMessage({ type: 'pret', interface: 1, nom: 'A', utile: { avec: valeur } });
  assert.deepEqual(avec(['Relay'])().utile.avec, ['Relay']);
  assert.equal('avec' in avec(undefined)().utile, false);
  refuse(avec('Relay'), /^utile\.avec/);
});

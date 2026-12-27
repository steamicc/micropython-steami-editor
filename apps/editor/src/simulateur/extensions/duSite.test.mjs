import assert from 'node:assert/strict';
import test from 'node:test';
import { creerAppareils } from '../appareils.mjs';
import { creerExtensions } from './extensions.mjs';

const entree = (id, nom, classes, branchements = ['jacdac']) => ({
  ...{ id, nom, branchements },
  utile: { classes, fonctions: [], modules: [] },
});
const CATALOGUE = [
  entree('servo', 'Servo', ['Servo']),
  entree('haptic', 'Haptic', ['Haptic']),
  // Of a class of the same name, but not one of jacdac.
  entree('carte-radio', 'Carte radio', ['Relay'], ['radio']),
];

const tours = () => new Promise(setImmediate);

// The list of devices, whose code says that it has started when the test wants it (demarrer()).
// gardees: the extensions kept in this browser.
function banc({ catalogue = CATALOGUE, lireSite = async (id) => `// ${id}`, gardees = [] } = {}) {
  const crees = [];
  const lus = [];
  const creerAppareil = ({ code, surPret }) => {
    let finir;
    const appareil = {
      ...{ code, ferme: false, adresse: null },
      relancer() {
        appareil.enDemarrage = true;
        appareil.demarree = new Promise((resolve) => (finir = resolve));
      },
      programme() {},
      fermer() {
        appareil.ferme = true;
        appareil.demarrer();
      },
      demarrer() {
        appareil.enDemarrage = false;
        finir();
      },
      dire: surPret,
    };
    appareil.relancer();
    crees.push(appareil);
    return appareil;
  };
  const appareils = creerAppareils({
    modules: async () => ({
      ...{ creerBranchementRadio() {}, creerBranchementJacdac() {}, creerAppareil },
    }),
  });
  let changements = 0;
  const extensions = creerExtensions({
    ...{ appareils, catalogue, surChangement: () => (changements += 1) },
    lireSite(id) {
      lus.push(id);
      return lireSite(id);
    },
    gardees: { lister: async () => gardees, garder: async () => {}, oublier: async () => {} },
  });
  // The program of this project, that takes these names from jacdac. nombres: the objects that it
  // makes of them. pret: at once.
  function lancer(noms, projet = 'p1', nombres = undefined) {
    const etat = { pret: null, fini: false };
    const suivi = extensions.suivreProgramme({
      ...{ projet, nombres },
      noms: { classes: [], fonctions: [], modules: ['jacdac'], jacdac: noms },
    });
    etat.pret = suivi.pret;
    etat.renoncer = suivi.renoncer;
    suivi.attendre.then(() => (etat.fini = true));
    return etat;
  }
  const ids = () => appareils.liste.map((a) => a.id);
  const cleDe = (id) => appareils.liste.find((a) => a.id === id).cle;
  return { appareils, extensions, crees, lus, lancer, ids, cleDe, changements: () => changements };
}

test('a module of the site that the program names: plugged alone, once started the wait is over', async () => {
  const b = banc();
  const lancement = b.lancer(['Servo', 'sleep_ms']);
  assert.equal(lancement.pret, false);
  await tours();
  assert.deepEqual(b.ids(), ['servo']);
  const [{ nom, place, origine }] = b.appareils.liste;
  assert.deepEqual([nom, place, origine], ['Servo', 'jacdac', null]);
  assert.equal(lancement.fini, false, 'its code has not started');
  b.crees[0].demarrer();
  await tours();
  assert.equal(lancement.fini, true);
  // The next program finds it there.
  assert.equal(b.lancer(['Servo']).pret, true);
  await tours();
  assert.deepEqual([b.ids(), b.lus], [['servo'], ['servo']]);
});

test('a program that names none does not wait, and loads nothing', async () => {
  const b = banc();
  for (const noms of [[], ['Slider', 'devices'], ['Relay']]) {
    assert.equal(b.lancer(noms).pret, true, noms.join());
  }
  await tours();
  assert.deepEqual([b.ids(), b.lus], [[], []]);
});

test('launched twice while it comes: one module, and both wait for it', async () => {
  const b = banc();
  const un = b.lancer(['Servo']);
  const deux = b.lancer(['Servo']);
  await tours();
  const trois = b.lancer(['Servo']);
  await tours();
  assert.deepEqual(b.ids(), ['servo']);
  assert.deepEqual([un.pret, deux.pret, trois.pret], [false, false, false]);
  b.crees[0].demarrer();
  await tours();
  assert.deepEqual([un.fini, deux.fini, trois.fini], [true, true, true]);
});

test('only those of the site: one that the pupil keeps is never added alone', async () => {
  const b = banc({ catalogue: [] });
  const lire = async () => '// mine';
  await b.extensions.ajouterFichier({ nom: 'mon-servo.mjs', lire }, 'jacdac');
  const dit = { nom: 'Servo', utile: { classes: ['Servo'] }, branchements: ['jacdac'] };
  b.crees[0].dire(dit);
  assert.deepEqual(b.extensions.mes[0].utile, { classes: ['Servo'] });
  b.appareils.retirer(b.appareils.liste[0].cle);
  assert.equal(b.lancer(['Servo']).pret, true);
  await tours();
  assert.deepEqual(b.ids(), []);
});

test('the module of the pupil, already there: that of the site does not come beside it', async () => {
  const b = banc();
  const lire = async () => '// mine';
  await b.extensions.ajouterFichier({ nom: 'mon-servo.mjs', lire }, 'jacdac');
  b.crees[0].dire({ nom: 'Servo', utile: { classes: ['Servo'] }, branchements: ['jacdac'] });
  const lancement = b.lancer(['Servo', 'Haptic']);
  assert.equal(lancement.pret, false);
  await tours();
  assert.deepEqual(b.ids(), ['fichier:mon-servo.mjs', 'haptic']);
  b.crees[1].demarrer();
  await tours();
  assert.equal(lancement.fini, false, 'that of the pupil is starting too');
  b.crees[0].demarrer();
  await tours();
  assert.equal(lancement.fini, true);
});

test('a module that the pupil kept, before its code has said anything: that one, awaited', async () => {
  const mien = {
    ...{ cle: 'fichier:bras.mjs', genre: 'fichier', nom: 'Bras', lieu: 'bras.mjs', adresse: null },
    ...{ utile: { classes: ['Servo'] }, branchements: ['jacdac'], code: '// mine', le: 0 },
  };
  const b = banc({ gardees: [mien] });
  await b.extensions.preparer();
  await b.extensions.ajouterGardee(mien.cle);
  const lancement = b.lancer(['Servo']);
  assert.equal(lancement.pret, false);
  await tours();
  assert.deepEqual([b.ids(), b.lus], [[mien.cle], []]);
  b.crees[0].demarrer();
  await tours();
  assert.equal(lancement.fini, true);
});

test('a module of the pupil that only its name tells: that of the site does not come beside it', async () => {
  const b = banc();
  const lire = async () => '// mine';
  await b.extensions.ajouterFichier({ nom: 'mon-servo.mjs', lire }, 'jacdac');
  const dit = { nom: 'Servo', utile: { modules: ['jacdac'] }, branchements: ['jacdac'] };
  b.crees[0].dire(dit);
  assert.equal(b.lancer(['Servo']).pret, false, 'it is starting');
  await tours();
  assert.deepEqual(b.ids(), ['fichier:mon-servo.mjs']);
  // The same name, without a Jacdac module.
  b.crees[0].dire({ ...dit, branchements: ['radio'] });
  b.lancer(['Servo']);
  await tours();
  assert.deepEqual(b.ids(), ['fichier:mon-servo.mjs', 'servo']);
});

test('an entry of two classes comes as long as one of them is missing', async () => {
  const b = banc({ catalogue: [entree('servo', 'Servo', ['Servo', 'Power'])] });
  const lire = async () => '// mine';
  await b.extensions.ajouterFichier({ nom: 'mon-servo.mjs', lire }, 'jacdac');
  b.crees[0].dire({ nom: 'Bras', utile: { classes: ['Servo'] }, branchements: ['jacdac'] });
  b.lancer(['Servo']);
  await tours();
  assert.deepEqual(b.ids(), ['fichier:mon-servo.mjs']);
  b.lancer(['Servo', 'Power']);
  await tours();
  assert.deepEqual(b.ids(), ['fichier:mon-servo.mjs', 'servo']);
});

test('a device whose start never ends is awaited in vain once, until it is started again', async () => {
  const b = banc();
  b.lancer(['Servo']);
  await tours();
  // Stopped by the pupil, or launched again, before the end of the wait: it counts still.
  const deux = b.lancer(['Servo']);
  assert.equal(deux.pret, false);
  deux.renoncer();
  assert.equal(b.lancer(['Servo']).pret, true);
  b.crees[0].relancer();
  const trois = b.lancer(['Servo']);
  assert.equal(trois.pret, false);
  b.crees[0].demarrer();
  await tours();
  assert.equal(trois.fini, true);
});

test('added alone, it leaves with a program that does not name it; added by hand, it stays', async () => {
  const b = banc();
  b.lancer(['Servo', 'Haptic']);
  await tours();
  assert.deepEqual(b.ids(), ['servo', 'haptic']);
  b.lancer(['Haptic'], 'p2');
  assert.deepEqual(b.ids(), ['haptic'], 'before the program starts');
  assert.ok(b.crees[0].ferme);

  // A second one, by hand.
  await b.extensions.ajouterDuSite('haptic');
  assert.deepEqual(b.ids(), ['haptic', 'haptic']);
  const [, { cle }] = b.appareils.liste;
  b.lancer([]);
  assert.deepEqual(
    b.appareils.liste.map((a) => a.cle),
    [cle],
  );
  b.lancer(['Haptic']);
  await tours();
  assert.deepEqual(b.ids(), ['haptic'], 'there is one');
});

test('named no more before it is there: it does not come', async () => {
  const venues = [];
  const b = banc({ lireSite: () => new Promise((resolve) => venues.push(resolve)) });
  const un = b.lancer(['Servo']);
  b.lancer([]);
  venues[0]('// servo');
  await tours();
  assert.deepEqual(b.ids(), []);
  assert.equal(un.fini, true);

  // Named again meanwhile: once.
  b.lancer(['Servo']);
  b.lancer([]);
  b.lancer(['Servo']);
  venues.slice(1).forEach((venir) => venir('// servo'));
  await tours();
  assert.deepEqual(b.ids(), ['servo']);
});

test('a load that is not wanted any more is not awaited', async () => {
  const venues = [];
  const b = banc({ lireSite: () => new Promise((resolve) => venues.push(resolve)) });
  b.lancer(['Servo']);
  b.lancer([]);
  const lancement = b.lancer(['Servo']);
  venues[1]('// servo');
  await tours();
  b.crees[0].demarrer();
  await tours();
  assert.equal(lancement.fini, true);
});

test('added by hand while it comes alone, or the other way round: one, that stays', async () => {
  for (const avant of ['alone', 'by hand']) {
    const b = banc();
    if (avant === 'alone') b.lancer(['Servo']);
    const ajout = b.extensions.ajouterDuSite('servo');
    const lancement = b.lancer(['Servo']);
    assert.equal(lancement.pret, false, avant);
    await tours();
    assert.deepEqual(b.ids(), ['servo'], avant);
    b.crees[0].demarrer();
    await ajout;
    await tours();
    assert.equal(lancement.fini, true, avant);
    b.lancer([]);
    assert.deepEqual(b.ids(), ['servo'], avant);
  }
});

test('removed by the pupil: it does not come back for this project, but for another one', async () => {
  const b = banc();
  b.lancer(['Servo']);
  await tours();
  b.extensions.retirer(b.cleDe('servo'), 'p1');
  assert.deepEqual(b.ids(), []);
  assert.equal(b.lancer(['Servo']).pret, true);
  await tours();
  assert.deepEqual(b.ids(), []);
  b.lancer(['Servo'], 'p2');
  await tours();
  assert.deepEqual(b.ids(), ['servo']);
  assert.equal(b.lancer(['Servo'], 'p1').pret, true);
  assert.deepEqual(b.ids(), [], 'back to the first project');
  // By hand, it is there, and stays.
  await b.extensions.ajouterDuSite('servo');
  b.crees.at(-1).demarrer();
  assert.equal(b.lancer(['Servo'], 'p1').pret, true);
  assert.deepEqual(b.ids(), ['servo']);
});

test('one of two removed: the other one stays with the program', async () => {
  const b = banc();
  b.lancer(['Servo']);
  await tours();
  await b.extensions.ajouterDuSite('servo');
  b.extensions.retirer(b.appareils.liste[1].cle, 'p1');
  b.lancer(['Servo']);
  await tours();
  assert.deepEqual(b.ids(), ['servo']);
});

test('one that cannot be loaded: the wait is over, its name is told until the next launch', async () => {
  let reseau = false;
  const b = banc({
    lireSite: async (id) => {
      if (!reseau) throw new Error('offline');
      return `// ${id}`;
    },
  });
  const lancement = b.lancer(['Servo']);
  await tours();
  assert.equal(lancement.fini, true);
  assert.deepEqual(b.extensions.absents, ['Servo']);
  assert.ok(b.changements() > 0);
  // By hand: the menu says it itself.
  await assert.rejects(b.extensions.ajouterDuSite('servo'), /offline/);
  assert.deepEqual(b.extensions.absents, []);
  b.lancer(['Servo']);
  await assert.rejects(b.extensions.ajouterDuSite('servo'), /offline/);
  assert.deepEqual(b.extensions.absents, [], 'it was coming alone');
  reseau = true;
  b.lancer(['Servo']);
  await tours();
  assert.deepEqual([b.extensions.absents, b.ids()], [[], ['servo']]);
});

// A power module, that goes with a relay and a servo.
const power = { ...entree('power', 'Power', ['PowerModule']) };
power.utile.avec = ['Servo', 'Relay'];
const AVEC_POWER = [
  entree('servo', 'Servo', ['Servo']),
  entree('relay', 'Relay', ['Relay']),
  power,
];

test('a module that goes with others comes once with them, awaited, and leaves with the last one', async () => {
  const b = banc({ catalogue: AVEC_POWER });
  const lancement = b.lancer(['Servo', 'Relay']);
  await tours();
  assert.deepEqual(b.ids(), ['servo', 'relay', 'power']);
  b.crees[0].demarrer();
  b.crees[1].demarrer();
  await tours();
  assert.equal(lancement.fini, false);
  b.crees[2].demarrer();
  await tours();
  assert.equal(lancement.fini, true);
  b.lancer(['Relay']);
  await tours();
  assert.deepEqual(b.ids(), ['relay', 'power']);
  b.lancer(['PowerModule']);
  await tours();
  assert.deepEqual(b.ids(), ['power']);
  b.lancer([]);
  assert.deepEqual(b.ids(), []);
});

test('a module that goes with others: also with that of the pupil, not beside another of its class', async () => {
  const b = banc({ catalogue: AVEC_POWER });
  const lire = async () => '// mine';
  await b.extensions.ajouterFichier({ nom: 'mon-relais.mjs', lire }, 'jacdac');
  b.crees[0].dire({ nom: 'Relais', utile: { classes: ['Relay'] }, branchements: ['jacdac'] });
  b.lancer(['Relay']);
  await tours();
  assert.deepEqual(b.ids(), ['fichier:mon-relais.mjs', 'power']);
  b.crees[0].dire({
    ...{ nom: 'Relais', branchements: ['jacdac'] },
    utile: { classes: ['Relay', 'PowerModule'] },
  });
  b.lancer([]);
  b.lancer(['Relay']);
  await tours();
  assert.deepEqual(b.ids(), ['fichier:mon-relais.mjs']);
});

test('a module that goes with others, removed by the pupil: it does not come back for this project', async () => {
  const b = banc({ catalogue: AVEC_POWER });
  b.lancer(['Relay']);
  await tours();
  b.extensions.retirer(b.cleDe('power'), 'p1');
  b.lancer(['Relay']);
  await tours();
  assert.deepEqual(b.ids(), ['relay']);
});

test('the classes of the Jacdac modules of the site', () => {
  assert.deepEqual(banc().extensions.classesJacdac, ['Servo', 'Haptic']);
});

// The same, whose devices start afresh (repartir), and have a cursor t. Those of the list muets keep
// their answers until the test gives them: repondre(). arretes: they are stopped.
function bancNeuf(options) {
  const b = banc(options);
  const { crees } = b;
  const neufs = { departs: [], rendus: [], muets: new Set(), arretes: new Set() };
  // The device n, that has just come, as the page has it.
  function armer(n) {
    const appareil = crees[n];
    const reponses = [];
    Object.assign(appareil, {
      ...{ curseur: 0, repondre: () => reponses.splice(0, 1).forEach((repondre) => repondre()) },
      repartir() {
        neufs.departs.push(n);
        if (neufs.arretes.has(n)) return null;
        return neufs.muets.has(n) ? new Promise((r) => reponses.push(r)) : Promise.resolve();
      },
      reglages: () => [['t', appareil.curseur]],
      rendre(reglages) {
        neufs.rendus.push([n, reglages]);
        return neufs.muets.has(n) ? new Promise((r) => reponses.push(r)) : null;
      },
    });
  }
  return Object.assign(b, neufs, {
    armer,
    // The program of this project, whose device n comes and starts.
    async amener(noms, n, projet) {
      const lancement = b.lancer(noms, projet);
      await tours();
      armer(n);
      crees[n].demarrer();
      await tours();
      return lancement;
    },
  });
}

test('added alone, its modules start afresh with each program; added by hand, they do not', async () => {
  const b = bancNeuf();
  await b.amener(['Servo'], 0);
  assert.deepEqual(b.departs, [], 'it has just come');
  b.lancer(['Servo']);
  assert.deepEqual(b.departs, [0], 'in the call: before the state of the modules is read');
  b.lancer(['Servo'], 'p2');
  assert.deepEqual(b.departs, [0, 0]);

  const c = bancNeuf();
  await c.extensions.ajouterDuSite('servo');
  await c.amener(['Servo'], 0);
  assert.equal(c.lancer(['Servo']).pret, true);
  assert.deepEqual(c.departs, []);
});

test('coming alone, then asked for by the pupil: added by hand', async () => {
  const b = bancNeuf();
  const lancement = b.amener(['Servo'], 0);
  b.extensions.ajouterDuSite('servo');
  await lancement;
  b.lancer(['Servo']);
  assert.deepEqual([b.ids(), b.departs], [['servo'], []]);
});

test('coming alone, then asked for by the pupil: it has its settings all the same', async () => {
  const b = bancNeuf();
  await b.amener(['Servo'], 0);
  b.crees[0].curseur = 60;
  b.lancer([]);
  const lancement = b.amener(['Servo'], 1);
  b.extensions.ajouterDuSite('servo');
  await lancement;
  assert.deepEqual(b.rendus, [[1, [['t', 60]]]]);
});

test('the program waits for the answer of an extension that starts afresh', async () => {
  const b = bancNeuf();
  await b.amener(['Servo'], 0);
  b.muets.add(0);
  const lancement = b.lancer(['Servo']);
  await tours();
  assert.deepEqual([lancement.pret, lancement.fini], [false, false]);
  b.crees[0].repondre();
  await tours();
  assert.equal(lancement.fini, true);
});

test('an extension that does not answer is awaited once', async () => {
  const b = bancNeuf();
  await b.amener(['Servo'], 0);
  b.muets.add(0);
  const un = b.lancer(['Servo']);
  assert.equal(un.pret, false);
  un.renoncer();
  assert.equal(b.lancer(['Servo']).pret, true);
  assert.deepEqual(b.departs, [0, 0], 'afresh all the same');
  b.crees[0].repondre();
  await tours();
  assert.equal(b.lancer(['Servo']).pret, true, 'an answer to the one before the last');
  b.crees[0].repondre();
  b.crees[0].repondre();
  await tours();
  assert.equal(b.lancer(['Servo']).pret, false);
});

test('stopped by an error: its modules start afresh, and nobody waits', async () => {
  const b = bancNeuf();
  await b.amener(['Servo'], 0);
  b.arretes.add(0);
  assert.equal(b.lancer(['Servo']).pret, true);
  assert.deepEqual(b.departs, [0]);
});

test('its settings are given back when it comes back, those of each one', async () => {
  const b = bancNeuf();
  await b.amener(['Servo'], 0);
  await b.amener(['Servo', 'Haptic'], 1);
  assert.deepEqual(b.rendus, [], 'none at first');
  b.crees[0].curseur = 60;
  b.crees[1].curseur = 5;
  b.lancer([]);
  assert.deepEqual(b.ids(), []);
  // From another project; one that leaves again before it has started loses nothing.
  b.lancer(['Servo'], 'p2');
  await tours();
  b.lancer([], 'p2');
  await b.amener(['Servo'], 3, 'p2');
  assert.deepEqual(b.rendus, [[3, [['t', 60]]]]);
  await b.amener(['Servo', 'Haptic'], 4);
  assert.deepEqual(b.rendus.slice(1), [[4, [['t', 5]]]]);
  // Moved since: the last value, not the one that it was given.
  b.crees[3].curseur = 90;
  b.lancer([]);
  await b.amener(['Servo'], 5);
  assert.deepEqual(b.rendus.slice(2), [[5, [['t', 90]]]]);
});

test('its settings given back: the program waits for the extension', async () => {
  const b = bancNeuf();
  await b.amener(['Servo'], 0);
  b.lancer([]);
  b.muets.add(1);
  const un = await b.amener(['Servo'], 1);
  assert.deepEqual([b.rendus.length, un.pret, un.fini], [1, false, false]);
  const deux = b.lancer(['Servo']);
  assert.equal(deux.pret, false);
  b.crees[1].repondre();
  b.crees[1].repondre();
  await tours();
  assert.deepEqual([un.fini, deux.fini], [true, true]);
});

test('one whose start never ends: its answer is awaited all the same when it starts afresh', async () => {
  const b = bancNeuf();
  const un = b.lancer(['Servo']);
  await tours();
  un.renoncer();
  b.armer(0);
  b.muets.add(0);
  const deux = b.lancer(['Servo']);
  assert.deepEqual([deux.pret, b.departs], [false, [0]]);
  b.crees[0].repondre();
  await tours();
  assert.equal(deux.fini, true);
});

test('started again by the pupil while a program waits for its answer: its new start is awaited', async () => {
  const b = bancNeuf();
  await b.amener(['Servo'], 0);
  b.muets.add(0);
  const lancement = b.lancer(['Servo']);
  b.crees[0].relancer();
  b.crees[0].repondre(); // as fermerPiece() of appareil.mjs does
  await tours();
  assert.equal(lancement.fini, false);
  b.crees[0].demarrer();
  await tours();
  assert.equal(lancement.fini, true);
});

// One module for each object, as Haptic; and one for all of them.
const PAR_OBJET = CATALOGUE.map((e) =>
  e.id === 'haptic' ? { ...e, utile: { ...e.utile, parObjet: true } } : e,
);

test('two objects: two modules, for one that says so', async () => {
  for (const [catalogue, nombre, attendus] of [
    [PAR_OBJET, 2, ['haptic', 'haptic']],
    [CATALOGUE, 2, ['haptic']],
    [PAR_OBJET, 3, ['haptic', 'haptic']],
    [PAR_OBJET, 1, ['haptic']],
  ]) {
    const b = banc({ catalogue });
    const lancement = b.lancer(['Haptic'], 'p1', { Haptic: nombre });
    assert.equal(lancement.pret, false);
    await tours();
    assert.deepEqual(b.ids(), attendus);
    b.crees[0].demarrer();
    await tours();
    assert.equal(lancement.fini, attendus.length === 1, 'both are awaited');
    b.crees.at(-1).demarrer();
    await tours();
    assert.equal(lancement.fini, true);
    // The same ones for the next program.
    assert.equal(b.lancer(['Haptic'], 'p1', { Haptic: nombre }).pret, true);
    await tours();
    assert.equal(b.crees.length, attendus.length);
  }
});

test('one added by hand, two objects: one more comes', async () => {
  const b = banc({ catalogue: PAR_OBJET });
  await b.extensions.ajouterDuSite('haptic');
  b.lancer(['Haptic'], 'p1', { Haptic: 2 });
  await tours();
  assert.deepEqual(b.ids(), ['haptic', 'haptic']);
  // Asked for by the pupil while two are coming alone: one of these.
  const c = banc({ catalogue: PAR_OBJET });
  c.lancer(['Haptic'], 'p1', { Haptic: 2 });
  await c.extensions.ajouterDuSite('haptic');
  await tours();
  assert.deepEqual(c.ids(), ['haptic', 'haptic']);
  c.lancer([]);
  assert.deepEqual(c.ids(), ['haptic'], 'that of the pupil stays');
});

test('one of two removed: one comes back in this project, two in another one', async () => {
  const b = banc({ catalogue: PAR_OBJET });
  const deux = async (projet, nombre = 2) => {
    b.lancer([], projet);
    b.lancer(['Haptic'], projet, { Haptic: nombre });
    await tours();
    return b.ids().length;
  };
  assert.equal(await deux('p1'), 2);
  b.extensions.retirer(b.cleDe('haptic'), 'p1');
  b.lancer(['Haptic'], 'p1', { Haptic: 2 });
  await tours();
  assert.equal(b.ids().length, 1, 'the other one stays, alone');
  assert.equal(await deux('p1'), 1);
  assert.equal(await deux('p2'), 2);
  assert.equal(await deux('p1', 1), 1, 'one object: the one that the pupil has kept');
  b.extensions.retirer(b.cleDe('haptic'), 'p1');
  assert.equal(await deux('p1', 1), 0);
  assert.equal(await deux('p1'), 1, 'for the object that is new');
});

test('one object less: the last one that came alone leaves', async () => {
  const b = bancNeuf({ catalogue: PAR_OBJET });
  b.lancer(['Haptic'], 'p1', { Haptic: 2 });
  await tours();
  b.armer(0);
  b.armer(1);
  b.crees.forEach((a) => a.demarrer());
  await tours();
  b.lancer(['Haptic'], 'p1', { Haptic: 1 });
  assert.deepEqual(
    b.crees.map((a) => a.ferme),
    [false, true],
  );
  assert.deepEqual(b.departs, [0], 'gone before the others start afresh');
  // One by hand beside it does not make it leave.
  await b.extensions.ajouterDuSite('haptic');
  b.lancer(['Haptic'], 'p1', { Haptic: 1 });
  assert.equal(b.ids().length, 2);
});

test('two of them: numbered in the order they were asked for, whichever is loaded first', async () => {
  const venues = [];
  const b = banc({
    catalogue: PAR_OBJET,
    lireSite: () => new Promise((resolve) => venues.push(resolve)),
  });
  b.lancer(['Haptic'], 'p1', { Haptic: 2 });
  venues[1]('// second');
  await tours();
  venues[0]('// first');
  await tours();
  assert.deepEqual(
    b.appareils.liste.map((a) => [a.numero, a.appareil.code]),
    [
      [1, '// first'],
      [2, '// second'],
    ],
  );
});

test('neither of two can be loaded: its name is told once', async () => {
  const b = banc({ catalogue: PAR_OBJET, lireSite: () => Promise.reject(new Error('offline')) });
  b.lancer(['Haptic'], 'p1', { Haptic: 2 });
  await tours();
  assert.deepEqual(b.extensions.absents, ['Haptic']);
});

test('the first of two cannot be loaded: the other one comes, the next program has both', async () => {
  let lectures = 0;
  const b = banc({
    catalogue: PAR_OBJET,
    async lireSite() {
      lectures += 1;
      if (lectures === 1) throw new Error('offline');
      return '';
    },
  });
  b.lancer(['Haptic'], 'p1', { Haptic: 2 });
  await tours();
  assert.deepEqual([b.ids(), b.extensions.absents], [['haptic'], ['Haptic']]);
  b.lancer(['Haptic'], 'p1', { Haptic: 2 });
  await tours();
  assert.deepEqual([b.ids(), b.extensions.absents], [['haptic', 'haptic'], []]);
});

test('the settings of two of them: to the first one those of the first', async () => {
  const b = bancNeuf({ catalogue: PAR_OBJET });
  const amener = async (nombre, ...nouveaux) => {
    b.lancer(['Haptic'], 'p1', { Haptic: nombre });
    await tours();
    nouveaux.forEach(b.armer);
    // The last one is ready first.
    for (const n of nouveaux.toReversed()) {
      b.crees[n].demarrer();
      await tours();
    }
  };
  await amener(2, 0, 1);
  b.crees[0].curseur = 60;
  b.crees[1].curseur = 5;
  b.lancer([]);
  await amener(2, 2, 3);
  assert.deepEqual(b.rendus.splice(0), [
    [3, [['t', 5]]],
    [2, [['t', 60]]],
  ]);
  // The second one alone leaves, then comes back.
  b.crees[2].curseur = 61;
  b.crees[3].curseur = 6;
  await amener(1);
  await amener(2, 4);
  assert.deepEqual(b.rendus.splice(0), [[4, [['t', 6]]]]);
  // One of them only comes back: the settings of the other one wait for it.
  b.crees[4].curseur = 7;
  b.lancer([]);
  await amener(1, 5);
  await amener(2, 6);
  assert.deepEqual(b.rendus.splice(0), [
    [5, [['t', 61]]],
    [6, [['t', 7]]],
  ]);
});

test('the first of two removed before it has its settings: the other one keeps its own', async () => {
  const b = bancNeuf({ catalogue: PAR_OBJET });
  const deux = async () => {
    b.lancer(['Haptic'], 'p1', { Haptic: 2 });
    await tours();
    const n = b.crees.length;
    b.armer(n - 2);
    b.armer(n - 1);
  };
  await deux();
  b.crees[0].curseur = 60;
  b.crees[1].curseur = 5;
  b.lancer([]);
  await deux();
  b.crees[3].demarrer();
  await tours();
  b.extensions.retirer(b.cleDe('haptic'), 'p2');
  b.crees[3].curseur = 9;
  b.rendus.length = 0;
  b.lancer([]);
  b.lancer(['Haptic'], 'p1', { Haptic: 1 });
  await tours();
  b.armer(4);
  b.crees[4].demarrer();
  await tours();
  assert.deepEqual(b.rendus, [[4, [['t', 9]]]]);
});

// Two of them, whose settings (60 for the first one, 5 for the other) wait for the next ones.
async function deuxRanges() {
  const b = bancNeuf({ catalogue: PAR_OBJET });
  b.lancer(['Haptic'], 'p1', { Haptic: 2 });
  await tours();
  for (const [n, curseur] of [60, 5].entries()) {
    b.armer(n);
    b.crees[n].demarrer();
    b.crees[n].curseur = curseur;
  }
  await tours();
  b.lancer([]);
  return b;
}

test('two that come, one of them asked for by the pupil meanwhile: each one has its settings', async () => {
  const b = await deuxRanges();
  b.lancer(['Haptic'], 'p1', { Haptic: 2 });
  await b.extensions.ajouterDuSite('haptic');
  await tours();
  for (const n of [3, 2]) {
    b.armer(n);
    b.crees[n].demarrer();
    await tours();
  }
  assert.deepEqual(b.rendus, [
    [3, [['t', 5]]],
    [2, [['t', 60]]],
  ]);
});

test('the first of two removed before the other one starts: this one has its own settings', async () => {
  const b = await deuxRanges();
  // Two come, the first one starts, then the pupil removes it.
  const retirerLePremier = async () => {
    b.lancer(['Haptic'], 'p1', { Haptic: 2 });
    await tours();
    const n = b.crees.length - 2;
    b.armer(n);
    b.armer(n + 1);
    b.crees[n].demarrer();
    await tours();
    b.extensions.retirer(b.cleDe('haptic'), 'p2');
  };
  await retirerLePremier();
  // The other one leaves without them: they wait for the next one at its place.
  b.lancer([]);
  await retirerLePremier();
  b.crees[5].demarrer();
  await tours();
  assert.deepEqual(b.rendus, [
    [2, [['t', 60]]],
    [5, [['t', 5]]],
  ]);
});

test('one of two removed while the other one is loading: the other one stays', async () => {
  const venues = [];
  const lireSite = () => new Promise((resolve) => venues.push(resolve));
  const b = banc({ catalogue: PAR_OBJET, lireSite });
  b.lancer(['Haptic'], 'p1', { Haptic: 2 });
  venues[0]('// first');
  await tours();
  b.extensions.retirer(b.cleDe('haptic'), 'p1');
  venues[1]('// second');
  await tours();
  assert.deepEqual(b.ids(), ['haptic']);
  b.lancer(['Haptic'], 'p1', { Haptic: 2 });
  await tours();
  assert.deepEqual([b.ids(), venues.length], [['haptic'], 2]);
});

test('one by hand, the one beside it removed: it does not come back from another project', async () => {
  const b = banc({ catalogue: PAR_OBJET });
  const deux = async (projet) => {
    b.lancer(['Haptic'], projet, { Haptic: 2 });
    await tours();
    return b.ids().length;
  };
  await b.extensions.ajouterDuSite('haptic');
  const main = b.cleDe('haptic');
  assert.equal(await deux('p1'), 2);
  b.extensions.retirer(b.appareils.liste[1].cle, 'p1');
  assert.equal(await deux('p2'), 2);
  assert.equal(await deux('p1'), 1);
  // Without the one by hand, one comes alone, and stays.
  b.extensions.retirer(main, 'p2');
  assert.equal(await deux('p1'), 1);
  const { cle } = b.appareils.liste[0];
  assert.equal(await deux('p1'), 1);
  assert.equal(b.appareils.liste[0].cle, cle);
});

test('one of two removed, one added by hand: the one that came alone stays', async () => {
  const b = banc({ catalogue: PAR_OBJET });
  b.lancer(['Haptic'], 'p1', { Haptic: 2 });
  await tours();
  b.extensions.retirer(b.cleDe('haptic'), 'p1');
  await b.extensions.ajouterDuSite('haptic');
  b.lancer(['Haptic'], 'p1', { Haptic: 2 });
  await tours();
  assert.deepEqual([b.ids().length, b.crees[1].ferme], [2, false]);
});

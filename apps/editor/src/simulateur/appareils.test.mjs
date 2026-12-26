import assert from 'node:assert/strict';
import test from 'node:test';
import { creerAppareils, nomsDesAppareils } from './appareils.mjs';
import { creerBranchementJacdac } from './extensions/branchements/jacdac.mjs';
import { creerBranchementRadio } from './extensions/branchements/radio.mjs';
import { BRANCHEMENTS_CONNUS } from './extensions/controle.mjs';
import { creerMemoire } from './memoire.mjs';
import { creerModulesExternes } from './modulesExternes.mjs';

const CARTE = 'c0:00:00:00:00:01';

// Devices that only remember what they are asked.
function banc(options = {}) {
  const nom = `appareils-test-${Math.random()}`;
  const crees = [];
  let changements = 0;
  const creerAppareil = (args) => {
    const appareil = { args, lus: [], ferme: false };
    appareil.programme = (fichiers) => appareil.lus.push(fichiers);
    appareil.fermer = () => (appareil.ferme = true);
    crees.push(appareil);
    return appareil;
  };
  const appareils = creerAppareils({
    carte: CARTE,
    ouvrirCanal: () => new BroadcastChannel(nom),
    surChangement: () => (changements += 1),
    modules: async () => ({ creerBranchementRadio, creerBranchementJacdac, creerAppareil }),
    ...options,
  });
  const ajouter = (id, surPret) =>
    appareils.ajouter({ id, nom: { a: 'Alpha', b: 'Beta' }[id], code: `// ${id}` }, surPret);
  const noms = () => [...nomsDesAppareils(appareils.liste, (n, i) => `${n} ${i}`).values()];
  return { appareils, ajouter, crees, noms, changements: () => changements };
}

test('a device added: unfolded, with its radio and the program shown', async () => {
  const b = banc();
  try {
    const fichiers = [{ nom: 'main.py', contenu: '' }];
    b.appareils.programme(fichiers);
    await b.ajouter('a');
    const [{ cle, ouvert, adresse }] = b.appareils.liste;
    assert.ok(ouvert);
    assert.equal(adresse, null, 'its code has not asked for a radio yet');
    assert.equal(b.crees[0].args.code, '// a');
    assert.deepEqual(Object.keys(b.crees[0].args.branchements), BRANCHEMENTS_CONNUS);
    const radio = b.crees[0].args.branchements.radio.ouvrir({ envoyer() {} });
    assert.equal(radio.depart.adresseCarte, CARTE);
    b.crees[0].adresse = radio.depart.adresse;
    b.crees[0].args.surPret({ nom: 'Alpha' });
    assert.equal(b.appareils.liste[0].adresse, radio.depart.adresse);
    radio.fermer();
    assert.deepEqual(b.crees[0].lus, [fichiers]);
    b.appareils.programme(fichiers);
    b.appareils.programme([]);
    assert.deepEqual(b.crees[0].lus, [fichiers, []]);
    const avant = b.changements();
    b.crees[0].args.surChangement();
    assert.equal(b.changements(), avant + 1);
    b.appareils.deplier(cle, false);
    assert.equal(b.appareils.liste[0].ouvert, false);
  } finally {
    b.appareils.fermer();
  }
});

test('the names: a number only when there are two of a kind, and it does not move', async () => {
  const b = banc();
  try {
    await b.ajouter('a');
    await b.ajouter('b');
    assert.deepEqual(b.noms(), ['Alpha', 'Beta']);
    await b.ajouter('a');
    await b.ajouter('a');
    assert.deepEqual(b.noms(), ['Alpha 1', 'Beta', 'Alpha 2', 'Alpha 3']);
    b.appareils.retirer(b.appareils.liste[0].cle);
    assert.deepEqual(b.noms(), ['Beta', 'Alpha 2', 'Alpha 3']);
    b.appareils.retirer(b.appareils.liste[1].cle);
    assert.deepEqual(b.noms(), ['Beta', 'Alpha']);
    await b.ajouter('a');
    assert.deepEqual(b.noms(), ['Beta', 'Alpha 1', 'Alpha 2']);
    assert.deepEqual(
      b.crees.map((a) => a.ferme),
      [true, false, true, false, false],
    );
  } finally {
    b.appareils.fermer();
  }
});

test('the name that an extension gives itself reaches its device', async () => {
  const b = banc();
  try {
    await b.ajouter('a', ({ nom }, cle) => b.appareils.modifier(cle, { nom }));
    b.crees[0].args.surPret({ nom: 'Thermomètre' });
    assert.deepEqual(b.noms(), ['Thermomètre']);
  } finally {
    b.appareils.fermer();
  }
});

test('its place: where it was asked for, then that of its connections', async () => {
  const b = banc();
  try {
    await b.appareils.ajouter({ id: 'a', nom: 'Alpha', code: '', place: 'jacdac' });
    await b.ajouter('b');
    const places = () => b.appareils.liste.map((a) => a.place);
    assert.deepEqual(places(), ['jacdac', 'voisins']);
    b.crees[0].args.surPret({ nom: 'Alpha', branchements: ['radio'] });
    b.crees[1].args.surPret({ nom: 'Beta', branchements: ['radio', 'jacdac'] });
    assert.deepEqual(places(), ['voisins', 'jacdac']);
  } finally {
    b.appareils.fermer();
  }
});

test('modules that do not load leave the list as it was', async () => {
  const b = banc({ modules: () => Promise.reject(new Error('network')) });
  await assert.rejects(b.ajouter('a'), /network/);
  assert.deepEqual(b.appareils.liste, []);
  b.appareils.retirer(12);
  assert.equal(b.changements(), 0);
});

test('the page closes: every device ends, and one that was loading does not start', async () => {
  const b = banc();
  await b.ajouter('a');
  const enRoute = b.ajouter('b');
  b.appareils.fermer();
  await enRoute;
  assert.equal(b.crees.length, 1);
  assert.ok(b.crees[0].ferme);
});

// The rank of the only id of the modules plugged, in the order they came.
const rangs = (externes) => externes.etat().map(({ appareils: [{ id }] }) => id[0] - 226);
const MODULE = {
  ...{ action: 'brancher', module: 1, nom: 'M', produit: null, appareils: 1 },
  services: [{ classe: 1, registres: [] }],
};
// A device under « Modules Jacdac », whose code plugs a module when the test wants it: ouvrir().
const jacdac = (b, id = 'a') =>
  b.appareils.ajouter({ id, nom: 'Alpha', code: '', place: 'jacdac' });
function ouvrir(b, n) {
  const ouvert = b.crees[n].args.branchements.jacdac.ouvrir({ envoyer() {} });
  b.crees[n].fermer = ouvert.fermer;
  return ouvert;
}

test('the place of a device: kept when it stops before it plugs its module, given back when it is removed', async () => {
  const externes = creerModulesExternes({ memoire: creerMemoire() });
  const b = banc({ externes });
  try {
    await jacdac(b);
    await jacdac(b);
    await b.ajouter('b');
    assert.deepEqual(
      b.appareils.liste.map((a) => a.rang),
      [0, 1, null],
    );
    const [un, deux, voisin] = [0, 1, 2].map((n) => ouvrir(b, n));
    un.arreter();
    deux.recevoir(MODULE);
    voisin.recevoir(MODULE);
    assert.deepEqual(rangs(externes), [1, 2], 'the neighbour has none kept');
    // Started again, with another module than before.
    un.recevoir(MODULE);
    un.arreter();
    un.recevoir({ ...MODULE, nom: 'N' });
    assert.deepEqual(rangs(externes), [1, 2, 0]);
    un.recevoir({ ...MODULE, module: 2 });
    assert.deepEqual(rangs(externes), [1, 2, 0, 3], 'its second module');
    // The first one leaves: the next one is after the other one, as its number.
    b.appareils.retirer(b.appareils.liste[0].cle);
    await jacdac(b);
    ouvrir(b, 3).recevoir(MODULE);
    assert.deepEqual(rangs(externes), [1, 2, 3]);
    assert.equal(externes.reserver(), 0, 'given back');
  } finally {
    b.appareils.fermer();
  }
});

test('a device that could not be loaded keeps no place', async () => {
  const externes = creerModulesExternes({ memoire: creerMemoire() });
  const b = banc({ externes, modules: () => Promise.reject(new Error('network')) });
  await assert.rejects(jacdac(b), /network/);
  assert.equal(externes.reserver(), 0);
});

test('one place left for two devices: the first one has it, the other one is told', async () => {
  const externes = creerModulesExternes({ memoire: creerMemoire() });
  const b = banc({ externes });
  try {
    externes.poser({ nom: 'N', appareils: 15, services: MODULE.services });
    await jacdac(b);
    await jacdac(b);
    const [un, deux] = [0, 1].map((n) => ouvrir(b, n));
    assert.throws(() => deux.recevoir(MODULE), /16/);
    un.recevoir(MODULE);
    assert.equal(rangs(externes).at(-1), 15);
    // It starts again once the first one has gone.
    b.appareils.retirer(b.appareils.liste[0].cle);
    deux.arreter();
    deux.recevoir(MODULE);
    assert.equal(rangs(externes).at(-1), 15);
  } finally {
    b.appareils.fermer();
  }
});

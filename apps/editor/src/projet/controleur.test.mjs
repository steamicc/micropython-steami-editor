import assert from 'node:assert/strict';
import { test } from 'node:test';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { CLE_SECOURS, creerControleur } from './controleur.mjs';
import { FauxLocks } from './fauxLocks.mjs';
import { ouvrirStockage } from './stockage.mjs';

const attendre = (ms = 25) => new Promise((r) => setTimeout(r, ms));

// Fake timers: nothing fires until avancer() is called.
function fauxMinuteurs() {
  let maintenant = 0;
  let suivant = 1;
  const taches = new Map();
  return {
    set(f, d) {
      const id = suivant++;
      taches.set(id, { f, echeance: maintenant + d });
      return id;
    },
    clear(id) {
      taches.delete(id);
    },
    avancer(ms) {
      maintenant += ms;
      for (const [id, t] of [...taches]) {
        if (t.echeance <= maintenant) {
          taches.delete(id);
          t.f();
        }
      }
    },
    get attente() {
      return taches.size;
    },
  };
}

function fauxStockageLocal(depart = {}) {
  const m = new Map(Object.entries(depart));
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, v),
    removeItem: (k) => m.delete(k),
  };
}

function fauxCanaux() {
  const ouverts = new Set();
  return class {
    constructor(nom) {
      this.nom = nom;
      this.onmessage = null;
      ouverts.add(this);
    }
    postMessage(data) {
      for (const autre of ouverts) {
        if (autre !== this && autre.nom === this.nom) {
          autre.onmessage?.({ data: structuredClone(data) });
        }
      }
    }
    close() {
      ouverts.delete(this);
    }
  };
}

// An "editor tab": a controller on a shared base (factory) and shared locks.
function onglet(options = {}) {
  const fabrique = options.fabrique ?? new IDBFactory();
  const minuteurs = fauxMinuteurs();
  const c = creerControleur({
    ouvrirBase: () => ouvrirStockage(fabrique),
    locks: new FauxLocks(),
    CanalImpl: null,
    secours: fauxStockageLocal(),
    minuteurs,
    persistance: () => {},
    ...options,
  });
  return { c, minuteurs, fabrique };
}

async function lireBase(fabrique, id) {
  const s = await ouvrirStockage(fabrique);
  const p = await s.lire(id);
  s.fermer();
  return p;
}

test('typing is saved 800 ms after the last key', async () => {
  const { c, minuteurs, fabrique } = onglet();
  await c.demarrer();
  assert.equal(c.getEtat().etatEnregistrement, 'enregistre');
  const id = c.getEtat().projet.id;
  c.modifierFichier('main.py', 'a');
  c.modifierFichier('main.py', 'ab');
  assert.equal(c.getEtat().etatEnregistrement, 'enAttente');
  minuteurs.avancer(799);
  await attendre();
  assert.notEqual((await lireBase(fabrique, id)).fichiers[0].contenu, 'ab');
  minuteurs.avancer(1);
  await attendre();
  assert.equal((await lireBase(fabrique, id)).fichiers[0].contenu, 'ab');
  assert.equal(c.getEtat().etatEnregistrement, 'enregistre');
  await c.arreter();
});

test('typing then unmounting still saves', async () => {
  const { c, fabrique } = onglet();
  await c.demarrer();
  const id = c.getEtat().projet.id;
  c.modifierFichier('main.py', 'dernier');
  await c.arreter();
  assert.equal((await lireBase(fabrique, id)).fichiers[0].contenu, 'dernier');
});

test('typing then going read-only saves first', async () => {
  let promouvoir;
  let basculer;
  const { c, fabrique } = onglet({
    fabriqueVerrou: (_id, surChangement) => {
      basculer = surChangement;
      return { initial: Promise.resolve(false), fermer: async () => {} };
    },
  });
  await c.demarrer();
  const id = c.getEtat().projet.id;
  c.modifierFichier('main.py', 'tape avant');
  promouvoir = basculer(true);
  await promouvoir;
  assert.equal(c.getEtat().lectureSeule, true);
  assert.equal((await lireBase(fabrique, id)).fichiers[0].contenu, 'tape avant');
  // Read-only: nothing more is applied.
  c.modifierFichier('main.py', 'refuse');
  assert.equal(c.getEtat().projet.fichiers[0].contenu, 'tape avant');
  await c.arreter();
});

test('a project newer in the base is never overwritten (conflict)', async () => {
  const fabrique = new IDBFactory();
  const sansVerrou = () => ({ initial: Promise.resolve(false), fermer: async () => {} });
  const a = onglet({ fabrique, fabriqueVerrou: sansVerrou });
  await a.c.demarrer();
  const b = onglet({ fabrique, fabriqueVerrou: sansVerrou });
  await b.c.demarrer();
  assert.equal(a.c.getEtat().projet.id, b.c.getEtat().projet.id);
  const id = a.c.getEtat().projet.id;

  a.c.renommerProjet('Travail de A');
  await attendre();
  b.c.renommerProjet('Travail de B');
  await attendre();
  assert.equal(b.c.getEtat().etatEnregistrement, 'conflit');
  assert.equal((await lireBase(fabrique, id)).nom, 'Travail de A');

  // In conflict, edits are refused like in read-only: nothing grows unsaved.
  const avant = b.c.getEtat().projet;
  b.c.modifierFichier('main.py', 'x');
  b.c.renommerProjet('encore');
  assert.equal(b.c.getEtat().projet, avant);
  b.minuteurs.avancer(5000);
  await attendre();
  assert.equal((await lireBase(fabrique, id)).nom, 'Travail de A');

  await b.c.recharger();
  assert.equal(b.c.getEtat().projet.nom, 'Travail de A');
  assert.equal(b.c.getEtat().etatEnregistrement, 'enregistre');
  await a.c.arreter();
  await b.c.arreter();
});

test('an IndexedDB that cannot open leaves the editor working in memory', async () => {
  const { c } = onglet({
    ouvrirBase: () => Promise.reject(new Error('SecurityError')),
  });
  await c.demarrer();
  const e = c.getEtat();
  assert.equal(e.etatEnregistrement, 'erreur');
  assert.ok(e.projet);
  c.modifierFichier('main.py', 'ok');
  assert.equal(c.getEtat().projet.fichiers[0].contenu, 'ok');
  assert.equal(c.getEtat().etatEnregistrement, 'erreur');
});

test('a write error shows as erreur, and the next write retries', async () => {
  const fabrique = new IDBFactory();
  let casse = false;
  const { c, minuteurs } = onglet({
    fabrique,
    ouvrirBase: async () => {
      const base = await ouvrirStockage(fabrique);
      return {
        ...base,
        enregistrerSiAJour: (...args) =>
          casse ? Promise.reject(new Error('QuotaExceeded')) : base.enregistrerSiAJour(...args),
      };
    },
  });
  await c.demarrer();
  const id = c.getEtat().projet.id;
  casse = true;
  c.modifierFichier('main.py', 'v1');
  minuteurs.avancer(800);
  await attendre();
  assert.equal(c.getEtat().etatEnregistrement, 'erreur');
  casse = false;
  c.modifierFichier('main.py', 'v2');
  minuteurs.avancer(800);
  await attendre();
  assert.equal(c.getEtat().etatEnregistrement, 'enregistre');
  assert.equal((await lireBase(fabrique, id)).fichiers[0].contenu, 'v2');
  await c.arreter();
});

test('pagehide keeps the pending project in localStorage, and the next load takes it', async () => {
  const fabrique = new IDBFactory();
  const secours = fauxStockageLocal();
  const a = onglet({ fabrique, secours });
  await a.c.demarrer();
  const id = a.c.getEtat().projet.id;
  a.c.modifierFichier('main.py', 'presque perdu');
  a.c.surDepart();
  const brut = secours.getItem(CLE_SECOURS);
  const copie = JSON.parse(brut);
  assert.equal(copie.id, id);
  assert.equal(copie.modifieLe, a.c.getEtat().projet.modifieLe);
  assert.equal(copie.projet.fichiers[0].contenu, 'presque perdu');

  // The page died before the write ended: simulate with a fresh base state.
  const fabrique2 = new IDBFactory();
  const vieux = await ouvrirStockage(fabrique2);
  const base = await lireBase(fabrique, id);
  await vieux.enregistrer({
    ...base,
    fichiers: [{ nom: 'main.py', contenu: 'ancien' }],
    modifieLe: copie.modifieLe - 1000,
  });
  vieux.fermer();

  // The write of the dying page never finished (it would have cleared the copy).
  await attendre();
  secours.setItem(CLE_SECOURS, brut);
  const b = onglet({ fabrique: fabrique2, secours });
  await b.c.demarrer();
  assert.equal(b.c.getEtat().projet.fichiers[0].contenu, 'presque perdu');
  assert.equal(secours.getItem(CLE_SECOURS), null);
  await attendre();
  assert.equal((await lireBase(fabrique2, id)).fichiers[0].contenu, 'presque perdu');
  await a.c.arreter();
  await b.c.arreter();
});

test('an emergency copy older than the base is dropped', async () => {
  const fabrique = new IDBFactory();
  const a = onglet({ fabrique });
  await a.c.demarrer();
  const p = a.c.getEtat().projet;
  await a.c.arreter();
  const secours = fauxStockageLocal({
    [CLE_SECOURS]: JSON.stringify({
      id: p.id,
      modifieLe: p.modifieLe - 5,
      projet: { ...p, nom: 'perime', modifieLe: p.modifieLe - 5 },
    }),
  });
  const b = onglet({ fabrique, secours });
  await b.c.demarrer();
  assert.equal(b.c.getEtat().projet.nom, p.nom);
  assert.equal(secours.getItem(CLE_SECOURS), null);
  await b.c.arreter();
});

test('with Web Locks the second tab is read-only, then takes over when the first closes', async () => {
  const fabrique = new IDBFactory();
  const locks = new FauxLocks();
  const a = onglet({ fabrique, locks });
  await a.c.demarrer();
  const id = a.c.getEtat().projet.id;
  const b = onglet({ fabrique, locks });
  await b.c.demarrer();
  assert.equal(b.c.getEtat().projet.id, id);
  assert.equal(a.c.getEtat().lectureSeule, false);
  assert.equal(b.c.getEtat().lectureSeule, true);

  a.c.renommerProjet('Fait dans A');
  await a.c.arreter();
  await attendre();
  assert.equal(b.c.getEtat().lectureSeule, false);
  assert.equal(b.c.getEtat().projet.nom, 'Fait dans A', 'reloaded before editing');
  b.c.renommerProjet('Suite dans B');
  await attendre();
  assert.equal((await lireBase(fabrique, id)).nom, 'Suite dans B');
  await b.c.arreter();
});

test('a read-only tab shows what the holder saves', async () => {
  const fabrique = new IDBFactory();
  const locks = new FauxLocks();
  const CanalImpl = fauxCanaux();
  const a = onglet({ fabrique, locks, CanalImpl });
  await a.c.demarrer();
  const b = onglet({ fabrique, locks, CanalImpl });
  await b.c.demarrer();
  a.c.renommerProjet('Vu en direct');
  await attendre();
  assert.equal(b.c.getEtat().lectureSeule, true);
  assert.equal(b.c.getEtat().projet.nom, 'Vu en direct');
  await a.c.arreter();
  await b.c.arreter();
});

test('without Web Locks the BroadcastChannel lock takes over', async () => {
  const fabrique = new IDBFactory();
  const CanalImpl = fauxCanaux();
  const a = onglet({ fabrique, locks: null, CanalImpl });
  await a.c.demarrer();
  await attendre(5); // the older tab holds the project
  const b = onglet({ fabrique, locks: null, CanalImpl });
  await b.c.demarrer();
  await attendre(); // the answer of the holder arrives after the start
  assert.equal(a.c.getEtat().lectureSeule, false);
  assert.equal(b.c.getEtat().lectureSeule, true);
  await a.c.arreter();
  await attendre();
  assert.equal(b.c.getEtat().lectureSeule, false);
  await b.c.arreter();
});

test('ouvrirProjet waits for the pending write, frees the lock, opens the other project', async () => {
  const fabrique = new IDBFactory();
  const locks = new FauxLocks();
  let n = 0;
  const { c } = onglet({
    fabrique,
    locks,
    creerProjet: () => ({
      id: `projet-${++n}`,
      nom: `P${n}`,
      fichiers: [{ nom: 'main.py', contenu: '' }],
      modifieLe: 1000 * n,
    }),
  });
  await c.demarrer();
  assert.equal(c.getEtat().projet.id, 'projet-1');
  // A second project exists in the base.
  const s = await ouvrirStockage(fabrique);
  await s.enregistrer({
    id: 'autre',
    nom: 'Autre',
    fichiers: [{ nom: 'main.py', contenu: 'z' }],
    modifieLe: 5,
  });
  s.fermer();

  c.modifierFichier('main.py', 'pas encore enregistre');
  assert.equal(await c.ouvrirProjet('autre'), true);
  assert.equal(c.getEtat().projet.id, 'autre');
  assert.equal(c.getEtat().etatEnregistrement, 'enregistre');
  assert.equal((await lireBase(fabrique, 'projet-1')).fichiers[0].contenu, 'pas encore enregistre');
  assert.ok(locks.tenus.has('steami-editeur:projet:autre'));
  assert.ok(!locks.tenus.has('steami-editeur:projet:projet-1'));
  assert.equal(await c.ouvrirProjet('absent'), false);
  await c.arreter();
});

test('keeping my version after a conflict makes a copy with this tab content', async () => {
  const fabrique = new IDBFactory();
  const sansVerrou = () => ({ initial: Promise.resolve(false), fermer: async () => {} });
  const a = onglet({ fabrique, fabriqueVerrou: sansVerrou });
  await a.c.demarrer();
  const b = onglet({ fabrique, fabriqueVerrou: sansVerrou });
  await b.c.demarrer();
  const idOrigine = a.c.getEtat().projet.id;
  a.c.renommerProjet('Travail de A');
  await attendre();
  b.c.modifierFichier('main.py', 'contenu de B');
  b.c.renommerProjet('Mon projet');
  await attendre();
  assert.equal(b.c.getEtat().etatEnregistrement, 'conflit');

  await b.c.garderCopie();
  const e = b.c.getEtat();
  assert.equal(e.etatEnregistrement, 'enregistre');
  assert.notEqual(e.projet.id, idOrigine);
  assert.equal(e.projet.nom, 'Mon projet (copie)');
  assert.equal(e.projet.fichiers[0].contenu, 'contenu de B');
  const copie = await lireBase(fabrique, e.projet.id);
  assert.equal(copie.fichiers[0].contenu, 'contenu de B');
  const origine = await lireBase(fabrique, idOrigine);
  assert.equal(origine.nom, 'Travail de A');
  assert.notEqual(origine.fichiers[0].contenu, 'contenu de B');
  // The copy can be edited and saved.
  b.c.renommerProjet('Suite');
  await attendre();
  assert.equal((await lireBase(fabrique, e.projet.id)).nom, 'Suite');
  await a.c.arreter();
  await b.c.arreter();
});

test('taking over reads the emergency copy of the project when it is newer', async () => {
  const fabrique = new IDBFactory();
  const locks = new FauxLocks();
  const secours = fauxStockageLocal();
  const a = onglet({ fabrique, locks, secours });
  await a.c.demarrer();
  const id = a.c.getEtat().projet.id;
  const b = onglet({ fabrique, locks, secours });
  await b.c.demarrer();
  assert.equal(b.c.getEtat().lectureSeule, true);
  // A leaves with keystrokes only in the emergency copy (its write was lost).
  const p = a.c.getEtat().projet;
  const perdu = {
    ...p,
    fichiers: [{ nom: 'main.py', contenu: 'seulement en secours' }],
    modifieLe: p.modifieLe + 50,
  };
  secours.setItem(CLE_SECOURS, JSON.stringify({ id, modifieLe: perdu.modifieLe, projet: perdu }));
  await a.c.arreter();
  await attendre();
  assert.equal(b.c.getEtat().lectureSeule, false);
  assert.equal(b.c.getEtat().projet.fichiers[0].contenu, 'seulement en secours');
  assert.equal((await lireBase(fabrique, id)).fichiers[0].contenu, 'seulement en secours');
  assert.equal(secours.getItem(CLE_SECOURS), null);
  await b.c.arreter();
});

test('with an unusable IndexedDB the emergency copy is still shown, in erreur', async () => {
  const p = {
    id: 'secours-1',
    nom: 'Sauvé',
    fichiers: [{ nom: 'main.py', contenu: 'a sauver' }],
    modifieLe: 42,
  };
  const secours = fauxStockageLocal({
    [CLE_SECOURS]: JSON.stringify({ id: p.id, modifieLe: 42, projet: p }),
  });
  const { c } = onglet({ secours, ouvrirBase: () => Promise.reject(new Error('SecurityError')) });
  await c.demarrer();
  assert.equal(c.getEtat().etatEnregistrement, 'erreur');
  assert.deepEqual(c.getEtat().projet, p);
});

test('leaving while a project is loading leaves no emergency copy', async () => {
  const fabrique = new IDBFactory();
  const secours = fauxStockageLocal();
  let liberer;
  const verrouLent = () => ({
    initial: Promise.resolve(false),
    fermer: () =>
      new Promise((resolve) => {
        liberer = resolve;
      }),
  });
  const a = onglet({ fabrique, secours, fabriqueVerrou: verrouLent });
  await a.c.demarrer();
  const b = onglet({ fabrique, secours, fabriqueVerrou: verrouLent });
  await b.c.demarrer();
  a.c.renommerProjet('Travail de A');
  await attendre();
  b.c.renommerProjet('Travail de B');
  await attendre();
  assert.equal(b.c.getEtat().etatEnregistrement, 'conflit');

  const swap = b.c.garderCopie(); // waits for the lock to be freed
  assert.equal(b.c.getEtat().etatEnregistrement, 'chargement');
  b.c.surDepart();
  assert.equal(secours.getItem(CLE_SECOURS), null);
  await attendre();
  liberer?.();
  await swap;
});

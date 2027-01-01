import assert from 'node:assert/strict';
import { test } from 'node:test';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { CLE_SECOURS, cleSecours, creerControleur, reconcilierSecours } from './controleur.mjs';
import { FauxLocks } from './fauxLocks.mjs';
import { ouvrirStockage } from './stockage.mjs';

// The base of the tests (fake-indexeddb) goes on by turns of the event loop, not by the clock:
// a loaded machine makes few of them in 25 ms. Hence both.
const TOURS = 200;
async function attendre(ms = 25) {
  await new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < TOURS; i++) await new Promise(setImmediate);
}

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
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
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
  const brut = secours.getItem(cleSecours(id));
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
  secours.setItem(cleSecours(id), brut);
  const b = onglet({ fabrique: fabrique2, secours });
  await b.c.demarrer();
  assert.equal(b.c.getEtat().projet.fichiers[0].contenu, 'presque perdu');
  assert.equal(secours.getItem(cleSecours(id)), null);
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
    [cleSecours(p.id)]: JSON.stringify({
      id: p.id,
      modifieLe: p.modifieLe - 5,
      projet: { ...p, nom: 'perime', modifieLe: p.modifieLe - 5 },
    }),
  });
  const b = onglet({ fabrique, secours });
  await b.c.demarrer();
  assert.equal(b.c.getEtat().projet.nom, p.nom);
  assert.equal(secours.getItem(cleSecours(p.id)), null);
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

test('a read-only tab that changes project during a read keeps the new project', async () => {
  const fabrique = new IDBFactory();
  const locks = new FauxLocks();
  const CanalImpl = fauxCanaux();
  const a = onglet({ fabrique, locks, CanalImpl });
  await a.c.demarrer();
  const partage = a.c.getEtat().projet.id;
  const s = await ouvrirStockage(fabrique);
  const fichiers = [{ nom: 'main.py', contenu: 'z' }];
  await s.enregistrer({ id: 'autre', nom: 'Autre', fichiers, modifieLe: 5 });
  s.fermer();
  let retenir = false;
  let relacher;
  const b = onglet({
    fabrique,
    locks,
    CanalImpl,
    ouvrirBase: async () => {
      const base = await ouvrirStockage(fabrique);
      return {
        ...base,
        async lire(id) {
          const lu = await base.lire(id);
          if (retenir && id === partage) await new Promise((resolve) => (relacher = resolve));
          return lu;
        },
      };
    },
  });
  await b.c.demarrer();
  assert.equal(b.c.getEtat().projet.id, partage);
  assert.equal(b.c.getEtat().lectureSeule, true);
  // The holder saves: B reads the project again, slowly, and changes project meanwhile.
  retenir = true;
  a.c.renommerProjet('Enregistre par A');
  while (!relacher) await attendre(1);
  assert.equal(await b.c.ouvrirProjet('autre'), 'ok');
  relacher();
  await attendre();
  b.c.modifierFichier('main.py', 'dans le nouveau projet');
  assert.equal(b.c.getEtat().projet.id, 'autre');
  assert.equal(b.c.getEtat().projet.fichiers[0].contenu, 'dans le nouveau projet');
  await a.c.arreter();
  await b.c.arreter();
});

test('a tab that opens read-only takes a save made while it waited for the lock', async () => {
  const fabrique = new IDBFactory();
  const CanalImpl = fauxCanaux();
  const sansVerrou = () => ({ initial: Promise.resolve(false), fermer: async () => {} });
  const a = onglet({ fabrique, CanalImpl, fabriqueVerrou: sansVerrou });
  await a.c.demarrer();
  // B reads the base, then waits for the lock: its channel is not open yet.
  let repondre;
  const b = onglet({
    fabrique,
    CanalImpl,
    fabriqueVerrou: () => ({
      initial: new Promise((resolve) => {
        repondre = resolve;
      }),
      fermer: async () => {},
    }),
  });
  const demarrage = b.c.demarrer();
  while (!repondre) await attendre(1);
  a.c.renommerProjet('Tape pendant l’ouverture');
  await attendre();
  repondre(true);
  await demarrage;
  await attendre();
  assert.equal(b.c.getEtat().lectureSeule, true);
  assert.equal(b.c.getEtat().projet.nom, 'Tape pendant l’ouverture');
  await a.c.arreter();
  await b.c.arreter();
});

test('a tab that goes read-only takes a save it ignored while it could edit', async () => {
  const fabrique = new IDBFactory();
  const CanalImpl = fauxCanaux();
  const sansVerrou = () => ({ initial: Promise.resolve(false), fermer: async () => {} });
  let basculer;
  const b = onglet({
    fabrique,
    CanalImpl,
    fabriqueVerrou: (_id, surChangement) => {
      basculer = surChangement;
      return { initial: Promise.resolve(false), fermer: async () => {} };
    },
  });
  await b.c.demarrer();
  const a = onglet({ fabrique, CanalImpl, fabriqueVerrou: sansVerrou });
  await a.c.demarrer();
  // Both believed they held the project (BroadcastChannel lock, before the answers).
  a.c.renommerProjet('Enregistre par A');
  await attendre();
  await basculer(true);
  await attendre();
  assert.equal(b.c.getEtat().lectureSeule, true);
  assert.equal(b.c.getEtat().projet.nom, 'Enregistre par A');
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
  assert.equal(await c.ouvrirProjet('autre'), 'ok');
  assert.equal(c.getEtat().projet.id, 'autre');
  assert.equal(c.getEtat().etatEnregistrement, 'enregistre');
  assert.equal((await lireBase(fabrique, 'projet-1')).fichiers[0].contenu, 'pas encore enregistre');
  assert.ok(locks.tenus.has('steami-editeur:projet:autre'));
  assert.ok(!locks.tenus.has('steami-editeur:projet:projet-1'));
  assert.equal(await c.ouvrirProjet('absent'), 'absent');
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
  secours.setItem(
    cleSecours(id),
    JSON.stringify({ id, modifieLe: perdu.modifieLe, projet: perdu }),
  );
  await a.c.arreter();
  await attendre();
  assert.equal(b.c.getEtat().lectureSeule, false);
  assert.equal(b.c.getEtat().projet.fichiers[0].contenu, 'seulement en secours');
  assert.equal((await lireBase(fabrique, id)).fichiers[0].contenu, 'seulement en secours');
  assert.equal(secours.getItem(cleSecours(id)), null);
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
    [cleSecours(p.id)]: JSON.stringify({ id: p.id, modifieLe: 42, projet: p }),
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
  assert.equal(secours.length, 0);
  await attendre();
  liberer?.();
  await swap;
});

// --- step 2, task 5: changing project, link, deletion, emergency copies ---

function projetDe(id, nom, contenu, modifieLe) {
  return { id, nom, fichiers: [{ nom: 'main.py', contenu }], modifieLe };
}

async function remplirBase(fabrique, projets) {
  const s = await ouvrirStockage(fabrique);
  for (const p of projets) await s.enregistrer(p);
  s.fermer();
}

// A base whose writes can be made to fail.
function baseCassable(fabrique, etat) {
  return async () => {
    const base = await ouvrirStockage(fabrique);
    return {
      ...base,
      enregistrerSiAJour: (...args) =>
        etat.casse ? Promise.reject(new Error('QuotaExceeded')) : base.enregistrerSiAJour(...args),
    };
  };
}

test('a keystroke followed at once by a new project is found in the old one', async () => {
  const fabrique = new IDBFactory();
  const locks = new FauxLocks();
  const { c } = onglet({ fabrique, locks });
  await c.demarrer();
  const ancien = c.getEtat().projet.id;
  c.modifierFichier('main.py', 'tape juste avant');
  assert.equal(await c.creerEtOuvrir(), 'ok');
  const nouveau = c.getEtat().projet;
  assert.notEqual(nouveau.id, ancien);
  assert.equal(c.getEtat().etatEnregistrement, 'enregistre');
  assert.equal((await lireBase(fabrique, ancien)).fichiers[0].contenu, 'tape juste avant');
  assert.ok(!locks.tenus.has(`steami-editeur:projet:${ancien}`));
  assert.ok(locks.tenus.has(`steami-editeur:projet:${nouveau.id}`));
  assert.equal((await c.listerProjets()).length, 2);
  await c.arreter();
});

test('a new project with a name and files never overwrites the current one', async () => {
  const fabrique = new IDBFactory();
  const { c } = onglet({ fabrique });
  await c.demarrer();
  const ancien = c.getEtat().projet;
  const fichiers = [
    { nom: 'main.py', contenu: 'a' },
    { nom: 'b.py', contenu: 'b' },
  ];
  await c.creerEtOuvrir({ nom: 'Importé', fichiers });
  const e = c.getEtat();
  assert.equal(e.projet.nom, 'Importé');
  assert.deepEqual(e.projet.fichiers, fichiers);
  assert.notEqual(e.projet.id, ancien.id);
  await attendre();
  assert.deepEqual(await lireBase(fabrique, ancien.id), ancien);
  assert.deepEqual((await lireBase(fabrique, e.projet.id)).fichiers, fichiers);
  await c.arreter();
});

test('a name that another project has gets a number; the starter project keeps its own', async () => {
  const fabrique = new IDBFactory();
  const { c } = onglet({ fabrique });
  await c.demarrer();
  const fichiers = [{ nom: 'main.py', contenu: 'a' }];
  const noms = [];
  for (const nom of ['Montre', 'Montre', 'Montre', 'Montre (2)']) {
    assert.equal(await c.creerEtOuvrir({ nom, fichiers }), 'ok');
    noms.push(c.getEtat().projet.nom);
  }
  assert.deepEqual(noms, ['Montre', 'Montre (2)', 'Montre (3)', 'Montre (4)']);
  // A rename not saved yet counts, and frees the name it replaces.
  c.renommerProjet('Boussole');
  await c.creerEtOuvrir({ nom: 'Boussole', fichiers });
  assert.equal(c.getEtat().projet.nom, 'Boussole (2)');
  await c.creerEtOuvrir({ nom: 'Montre (4)', fichiers });
  assert.equal(c.getEtat().projet.nom, 'Montre (4)');
  const depart = (await c.creerEtOuvrir(), c.getEtat().projet.nom);
  await c.creerEtOuvrir();
  assert.equal(c.getEtat().projet.nom, depart);
  await c.arreter();
  // A link too.
  const { c: d } = onglet({ fabrique });
  await d.demarrer({ lien: Promise.resolve({ nom: 'Montre', fichiers }) });
  assert.equal(d.getEtat().projet.nom, 'Montre (5)');
  await d.arreter();
});

test('leaving a project in error asks first, and nothing is lost until the student chooses', async () => {
  const fabrique = new IDBFactory();
  const etat = { casse: false };
  const { c, minuteurs } = onglet({ fabrique, ouvrirBase: baseCassable(fabrique, etat) });
  await c.demarrer();
  const id = c.getEtat().projet.id;
  etat.casse = true;
  c.modifierFichier('main.py', 'pas enregistre');
  minuteurs.avancer(800);
  await attendre();
  assert.equal(c.getEtat().etatEnregistrement, 'erreur');
  assert.equal(c.getEtat().nonEnregistre, true);

  assert.equal(await c.creerEtOuvrir(), 'bloque');
  assert.equal(await c.ouvrirProjet(id), 'ok', 'the displayed project is not a change');
  assert.equal(c.getEtat().projet.id, id);
  assert.equal(c.getEtat().projet.fichiers[0].contenu, 'pas enregistre');
  assert.equal(c.getEtat().etatEnregistrement, 'erreur');

  // Writing works again: the retry before leaving saves it, no question asked.
  etat.casse = false;
  assert.equal(await c.creerEtOuvrir(), 'ok');
  assert.equal((await lireBase(fabrique, id)).fichiers[0].contenu, 'pas enregistre');
  await c.arreter();
});

test('leaving a project in error can be forced', async () => {
  const fabrique = new IDBFactory();
  const etat = { casse: false };
  const { c, minuteurs } = onglet({ fabrique, ouvrirBase: baseCassable(fabrique, etat) });
  await c.demarrer();
  const id = c.getEtat().projet.id;
  etat.casse = true;
  c.modifierFichier('main.py', 'perdu volontairement');
  minuteurs.avancer(800);
  await attendre();
  assert.equal(await c.creerEtOuvrir(undefined, { quitterSansEnregistrer: true }), 'ok');
  assert.notEqual(c.getEtat().projet.id, id);
  assert.equal(c.getEtat().etatEnregistrement, 'erreur', 'the writes still fail');
  await c.arreter();
});

test('leaving a project in conflict asks first; nothing is written over the other version', async () => {
  const fabrique = new IDBFactory();
  const sansVerrou = () => ({ initial: Promise.resolve(false), fermer: async () => {} });
  const a = onglet({ fabrique, fabriqueVerrou: sansVerrou });
  await a.c.demarrer();
  const b = onglet({ fabrique, fabriqueVerrou: sansVerrou });
  await b.c.demarrer();
  const id = a.c.getEtat().projet.id;
  a.c.renommerProjet('Travail de A');
  await attendre();
  b.c.renommerProjet('Travail de B');
  await attendre();
  assert.equal(b.c.getEtat().etatEnregistrement, 'conflit');

  assert.equal(await b.c.creerEtOuvrir(), 'bloque');
  assert.equal(await b.c.ouvrirProjet(id), 'ok');
  assert.equal(b.c.getEtat().etatEnregistrement, 'conflit');
  assert.equal(b.c.getEtat().projet.nom, 'Travail de B');
  assert.equal((await lireBase(fabrique, id)).nom, 'Travail de A');

  assert.equal(await b.c.creerEtOuvrir(undefined, { quitterSansEnregistrer: true }), 'ok');
  assert.equal((await lireBase(fabrique, id)).nom, 'Travail de A');
  await a.c.arreter();
  await b.c.arreter();
});

test('without IndexedDB, a new project is free until something is typed', async () => {
  const { c } = onglet({ ouvrirBase: () => Promise.reject(new Error('SecurityError')) });
  await c.demarrer();
  assert.equal(c.getEtat().etatEnregistrement, 'erreur');
  assert.equal(c.getEtat().nonEnregistre, false, 'nothing typed: closing the tab loses nothing');
  assert.equal(await c.creerEtOuvrir(), 'ok');
  assert.equal(c.getEtat().etatEnregistrement, 'erreur');
  c.modifierFichier('main.py', 'tape');
  assert.equal(c.getEtat().nonEnregistre, true);
  assert.equal(await c.creerEtOuvrir(), 'bloque');
  assert.equal(c.getEtat().projet.fichiers[0].contenu, 'tape');
  assert.equal(await c.creerEtOuvrir(undefined, { quitterSansEnregistrer: true }), 'ok');
  assert.equal(c.getEtat().nonEnregistre, false);
});

test('a second change of project while one is under way is refused', async () => {
  const { c } = onglet();
  await c.demarrer();
  const premier = c.creerEtOuvrir();
  assert.equal(await c.creerEtOuvrir(), 'occupe');
  assert.equal(await premier, 'ok');
  await c.arreter();
});

test('reloading a project that was deleted opens the most recent one', async () => {
  const fabrique = new IDBFactory();
  const sansVerrou = () => ({ initial: Promise.resolve(false), fermer: async () => {} });
  await remplirBase(fabrique, [
    projetDe('a', 'A', 'a', 100),
    projetDe('b', 'B', 'b', 200),
    projetDe('c', 'C', 'c', 300),
  ]);
  const { c } = onglet({ fabrique, fabriqueVerrou: sansVerrou });
  await c.demarrer();
  assert.equal(c.getEtat().projet.id, 'c');
  // Deleted elsewhere, then this tab is told to reload.
  const s = await ouvrirStockage(fabrique);
  await s.supprimer('c');
  s.fermer();
  await c.recharger();
  assert.equal(c.getEtat().projet.id, 'b');
  assert.equal(c.getEtat().etatEnregistrement, 'enregistre');
  await c.arreter();
});

test('reloading a deleted project when nothing remains opens a new one', async () => {
  const fabrique = new IDBFactory();
  const { c } = onglet({ fabrique });
  await c.demarrer();
  const id = c.getEtat().projet.id;
  const s = await ouvrirStockage(fabrique);
  await s.supprimer(id);
  s.fermer();
  await c.recharger();
  assert.notEqual(c.getEtat().projet.id, id);
  assert.equal(c.getEtat().etatEnregistrement, 'enregistre');
  await attendre();
  assert.equal((await lireBase(fabrique, c.getEtat().projet.id)).nom, c.getEtat().projet.nom);
  await c.arreter();
});

test('deleting the displayed project opens the most recent that remains', async () => {
  const fabrique = new IDBFactory();
  const locks = new FauxLocks();
  await remplirBase(fabrique, [projetDe('a', 'A', 'a', 100), projetDe('b', 'B', 'b', 200)]);
  const { c } = onglet({ fabrique, locks });
  await c.demarrer();
  assert.equal(c.getEtat().projet.id, 'b');
  c.modifierFichier('main.py', 'a ne pas ressusciter');
  assert.equal(await c.supprimerProjet('b'), 'ok');
  assert.equal(c.getEtat().projet.id, 'a');
  await attendre();
  assert.equal(await lireBase(fabrique, 'b'), undefined, 'the pending write did not revive it');
  assert.ok(!locks.tenus.has('steami-editeur:projet:b'));
  // Deleting the last one opens a new project.
  assert.equal(await c.supprimerProjet('a'), 'ok');
  assert.notEqual(c.getEtat().projet.id, 'a');
  assert.equal((await c.listerProjets()).length, 1);
  await c.arreter();
});

test('a project open in another tab cannot be deleted', async () => {
  const fabrique = new IDBFactory();
  const locks = new FauxLocks();
  await remplirBase(fabrique, [projetDe('a', 'A', 'a', 100), projetDe('b', 'B', 'b', 200)]);
  const a = onglet({ fabrique, locks });
  await a.c.demarrer(); // holds b
  const b = onglet({ fabrique, locks });
  await b.c.demarrer(); // read-only on b
  assert.equal(b.c.getEtat().lectureSeule, true);
  assert.equal(await b.c.supprimerProjet('b'), 'verrouille');
  assert.ok(await lireBase(fabrique, 'b'));
  assert.equal(b.c.getEtat().projet.id, 'b');
  // 'a' is free: it can be deleted from any tab.
  assert.equal(await b.c.supprimerProjet('a'), 'ok');
  assert.equal(await lireBase(fabrique, 'a'), undefined);
  assert.equal((await b.c.listerProjets()).length, 1);
  await a.c.arreter();
  await b.c.arreter();
});

test('a share link opens a new project before the last one, which stays untouched', async () => {
  const fabrique = new IDBFactory();
  await remplirBase(fabrique, [projetDe('a', 'A', 'a', 100)]);
  const lien = Promise.resolve({
    nom: 'Reçu (partagé)',
    fichiers: [{ nom: 'main.py', contenu: 'partage' }],
  });
  const { c } = onglet({ fabrique });
  await c.demarrer({ lien });
  const e = c.getEtat();
  assert.equal(e.projet.nom, 'Reçu (partagé)');
  assert.notEqual(e.projet.id, 'a');
  await attendre();
  assert.equal((await lireBase(fabrique, e.projet.id)).fichiers[0].contenu, 'partage');
  assert.equal((await lireBase(fabrique, 'a')).fichiers[0].contenu, 'a');
  await c.arreter();
});

test('an unreadable link (null) opens the last project as usual', async () => {
  const fabrique = new IDBFactory();
  await remplirBase(fabrique, [projetDe('a', 'A', 'a', 100)]);
  const { c } = onglet({ fabrique });
  await c.demarrer({ lien: Promise.resolve(null) });
  assert.equal(c.getEtat().projet.id, 'a');
  await c.arreter();
});

test('opening the same link twice makes two projects', async () => {
  const fabrique = new IDBFactory();
  const lien = () =>
    Promise.resolve({ nom: 'X (partagé)', fichiers: [{ nom: 'main.py', contenu: 'x' }] });
  const a = onglet({ fabrique });
  await a.c.demarrer({ lien: lien() });
  await a.c.arreter();
  const b = onglet({ fabrique });
  await b.c.demarrer({ lien: lien() });
  const s = await ouvrirStockage(fabrique);
  assert.equal((await s.lister()).length, 2);
  s.fermer();
});

test('each project has its own emergency copy', async () => {
  const fabrique = new IDBFactory();
  const secours = fauxStockageLocal();
  const locks = new FauxLocks();
  // Writes fail, so the first copy is not erased by a successful save.
  const a = onglet({
    fabrique,
    secours,
    locks,
    ouvrirBase: baseCassable(fabrique, { casse: true }),
  });
  await a.c.demarrer();
  const premier = a.c.getEtat().projet.id;
  a.c.modifierFichier('main.py', 'un');
  a.c.surDepart();
  const cle1 = cleSecours(premier);
  assert.ok(secours.getItem(cle1));
  // Another project in the same tab: the first copy stays.
  await a.c.creerEtOuvrir(undefined, { quitterSansEnregistrer: true });
  const second = a.c.getEtat().projet.id;
  assert.notEqual(second, premier);
  a.c.modifierFichier('main.py', 'deux');
  a.c.surDepart();
  assert.ok(secours.getItem(cle1));
  const copie2 = JSON.parse(secours.getItem(cleSecours(second)));
  assert.equal(copie2.projet.fichiers[0].contenu, 'deux');
  assert.equal(typeof copie2.base, 'number');
  await a.c.arreter();
});

test('the old single emergency key is read, moved to its project key, then removed', async () => {
  const fabrique = new IDBFactory();
  await remplirBase(fabrique, [projetDe('a', 'A', 'ancien', 100)]);
  const perdu = projetDe('a', 'A', 'repris depuis l’ancienne clé', 500);
  const secours = fauxStockageLocal({
    [CLE_SECOURS]: JSON.stringify({ id: 'a', modifieLe: 500, projet: perdu }),
  });
  const { c } = onglet({ fabrique, secours });
  await c.demarrer();
  assert.equal(c.getEtat().projet.fichiers[0].contenu, 'repris depuis l’ancienne clé');
  assert.equal(secours.getItem(CLE_SECOURS), null);
  await attendre();
  assert.equal((await lireBase(fabrique, 'a')).fichiers[0].contenu, 'repris depuis l’ancienne clé');
  assert.equal(secours.getItem(cleSecours('a')), null, 'erased once saved');
  await c.arreter();
});

test('a copy taken from an older base than the one now stored opens as a separate project', async () => {
  const fabrique = new IDBFactory();
  // Base: another tab saved version 900 meanwhile.
  await remplirBase(fabrique, [projetDe('a', 'Mon projet', 'version de l’autre onglet', 900)]);
  const copie = projetDe('a', 'Mon projet', 'frappes de la copie', 1000);
  const secours = fauxStockageLocal({
    [cleSecours('a')]: JSON.stringify({ id: 'a', modifieLe: 1000, base: 500, projet: copie }),
  });
  const { c } = onglet({ fabrique, secours });
  await c.demarrer();
  const e = c.getEtat();
  assert.notEqual(e.projet.id, 'a');
  assert.equal(e.projet.nom, 'Mon projet (récupéré)');
  assert.equal(e.projet.fichiers[0].contenu, 'frappes de la copie');
  await attendre();
  assert.equal((await lireBase(fabrique, 'a')).fichiers[0].contenu, 'version de l’autre onglet');
  assert.equal((await lireBase(fabrique, e.projet.id)).fichiers[0].contenu, 'frappes de la copie');
  assert.equal(
    secours.getItem(cleSecours('a')),
    null,
    'the copy is erased once the new project is saved',
  );
  await c.arreter();
});

test('a copy whose base did not move is still taken as the project', async () => {
  const fabrique = new IDBFactory();
  await remplirBase(fabrique, [projetDe('a', 'A', 'v500', 500)]);
  const copie = projetDe('a', 'A', 'v1000', 1000);
  const secours = fauxStockageLocal({
    [cleSecours('a')]: JSON.stringify({ id: 'a', modifieLe: 1000, base: 500, projet: copie }),
  });
  const { c } = onglet({ fabrique, secours });
  await c.demarrer();
  assert.equal(c.getEtat().projet.id, 'a');
  assert.equal(c.getEtat().projet.fichiers[0].contenu, 'v1000');
  await c.arreter();
});

test('with several copies, the newest opens and the others go to the base', async () => {
  const fabrique = new IDBFactory();
  await remplirBase(fabrique, [projetDe('a', 'A', 'a0', 100), projetDe('b', 'B', 'b0', 200)]);
  const secours = fauxStockageLocal({
    [cleSecours('a')]: JSON.stringify({
      id: 'a',
      modifieLe: 400,
      base: 100,
      projet: projetDe('a', 'A', 'a1', 400),
    }),
    [cleSecours('b')]: JSON.stringify({
      id: 'b',
      modifieLe: 300,
      base: 200,
      projet: projetDe('b', 'B', 'b1', 300),
    }),
  });
  const { c } = onglet({ fabrique, secours });
  await c.demarrer();
  assert.equal(c.getEtat().projet.id, 'a');
  await attendre();
  assert.equal((await lireBase(fabrique, 'a')).fichiers[0].contenu, 'a1');
  assert.equal((await lireBase(fabrique, 'b')).fichiers[0].contenu, 'b1');
  assert.equal(secours.length, 0);
  await c.arreter();
});

test('a taking over ignores a copy whose base is older than the one just read', async () => {
  const fabrique = new IDBFactory();
  const locks = new FauxLocks();
  const secours = fauxStockageLocal();
  const a = onglet({ fabrique, locks, secours });
  await a.c.demarrer();
  const id = a.c.getEtat().projet.id;
  const b = onglet({ fabrique, locks, secours });
  await b.c.demarrer();
  assert.equal(b.c.getEtat().lectureSeule, true);
  const p = a.c.getEtat().projet;
  // The base holds a newer version than the one the copy started from.
  a.c.renommerProjet('Dans la base');
  await attendre();
  const dedans = (await lireBase(fabrique, id)).modifieLe;
  const copie = { ...p, nom: 'Copie ancienne', modifieLe: dedans + 100 };
  secours.setItem(
    cleSecours(id),
    JSON.stringify({ id, modifieLe: copie.modifieLe, base: p.modifieLe, projet: copie }),
  );
  await a.c.arreter();
  await attendre();
  assert.equal(b.c.getEtat().lectureSeule, false);
  assert.equal(b.c.getEtat().projet.nom, 'Dans la base');
  assert.ok(secours.getItem(cleSecours(id)), 'kept for the next load');
  await b.c.arreter();
});

test('a last project out of bounds is not reopened: a new one opens instead', async () => {
  const fabrique = new IDBFactory();
  const enorme = {
    id: 'piege',
    nom: 'Piège',
    fichiers: Array.from({ length: 1500 }, (_, i) => ({ nom: `f${i}.py`, contenu: '' })),
    modifieLe: 5000,
  };
  await remplirBase(fabrique, [projetDe('a', 'A', 'a', 100), enorme]);
  const { c } = onglet({ fabrique });
  await c.demarrer();
  const e = c.getEtat();
  assert.notEqual(e.projet.id, 'piege');
  assert.ok(e.projet.fichiers.length <= 50);
  assert.deepEqual(e.info, { type: 'projetTropGros', nom: 'Piège' });
  await attendre();
  // The new project is now the most recent: the next start does not come back to the trap.
  const liste = await (await ouvrirStockage(fabrique)).lister();
  assert.equal(liste[0].id, e.projet.id);
  await c.arreter();
});

test('a copy older than the base, but taken from a base that moved on, is not dropped', async () => {
  // Review scenario 1: T worked from a copy (base 0) while U saved more recently.
  const fabrique = new IDBFactory();
  await remplirBase(fabrique, [projetDe('a', 'Projet', 'travail de U', 1005)]);
  const secours = fauxStockageLocal({
    [cleSecours('a')]: JSON.stringify({
      id: 'a',
      modifieLe: 1000,
      base: 0,
      projet: projetDe('a', 'Projet', 'frappes de T', 1000),
    }),
  });
  const { c } = onglet({ fabrique, secours });
  await c.demarrer();
  assert.equal(c.getEtat().projet.nom, 'Projet (récupéré)');
  assert.equal(c.getEtat().projet.fichiers[0].contenu, 'frappes de T');
  await attendre();
  assert.equal((await lireBase(fabrique, 'a')).fichiers[0].contenu, 'travail de U');
  assert.equal(secours.length, 0, 'erased once the recovered project is saved');
  await c.arreter();
});

test('a copy already in the base, with the same content, is erased', async () => {
  const fabrique = new IDBFactory();
  await remplirBase(fabrique, [projetDe('a', 'A', 'meme', 2000)]);
  const secours = fauxStockageLocal({
    [cleSecours('a')]: JSON.stringify({
      id: 'a',
      modifieLe: 1000,
      base: 0,
      projet: projetDe('a', 'A', 'meme', 1000),
    }),
  });
  const { c } = onglet({ fabrique, secours });
  await c.demarrer();
  assert.equal(c.getEtat().projet.id, 'a');
  assert.equal(secours.length, 0);
  await c.arreter();
});

test('opening a project from the list judges its emergency copy: separate when the base moved', async () => {
  // Review scenario 2: the copy of A is older than what B saved since.
  const fabrique = new IDBFactory();
  const locks = new FauxLocks();
  await remplirBase(fabrique, [
    projetDe('x', 'X', 'version de B', 900),
    projetDe('z', 'Z', 'z', 2000),
  ]);
  const secours = fauxStockageLocal();
  const { c } = onglet({ fabrique, locks, secours });
  await c.demarrer();
  assert.equal(c.getEtat().projet.id, 'z');
  secours.setItem(
    cleSecours('x'),
    JSON.stringify({
      id: 'x',
      modifieLe: 800,
      base: 500,
      projet: projetDe('x', 'X', 'frappes de A', 800),
    }),
  );
  assert.equal(await c.ouvrirProjet('x'), 'ok');
  assert.equal(c.getEtat().projet.nom, 'X (récupéré)');
  assert.equal(c.getEtat().projet.fichiers[0].contenu, 'frappes de A');
  await attendre();
  assert.equal((await lireBase(fabrique, 'x')).fichiers[0].contenu, 'version de B');
  assert.equal(secours.getItem(cleSecours('x')), null);
  await c.arreter();
});

test('opening a project from the list takes its newer copy when the base did not move', async () => {
  const fabrique = new IDBFactory();
  await remplirBase(fabrique, [projetDe('x', 'X', 'v500', 500), projetDe('z', 'Z', 'z', 2000)]);
  const secours = fauxStockageLocal();
  const { c } = onglet({ fabrique, secours });
  await c.demarrer();
  secours.setItem(
    cleSecours('x'),
    JSON.stringify({ id: 'x', modifieLe: 800, base: 500, projet: projetDe('x', 'X', 'v800', 800) }),
  );
  assert.equal(await c.ouvrirProjet('x'), 'ok');
  assert.equal(c.getEtat().projet.id, 'x');
  assert.equal(c.getEtat().projet.fichiers[0].contenu, 'v800');
  await attendre();
  assert.equal((await lireBase(fabrique, 'x')).fichiers[0].contenu, 'v800');
  assert.equal(secours.getItem(cleSecours('x')), null);
  await c.arreter();
});

test('without Web Locks, a project held by another tab cannot be deleted', async () => {
  const fabrique = new IDBFactory();
  const CanalImpl = fauxCanaux();
  await remplirBase(fabrique, [projetDe('a', 'A', 'a', 100), projetDe('b', 'B', 'b', 200)]);
  const options = { fabrique, locks: null, CanalImpl, delaiSonde: 40 };
  const a = onglet(options);
  await a.c.demarrer(); // holds b
  assert.equal(await a.c.ouvrirProjet('a'), 'ok'); // now holds a, frees b
  await attendre(5);
  const b = onglet(options);
  await b.c.demarrer(); // takes b
  assert.equal(b.c.getEtat().projet.id, 'b');
  assert.equal(await b.c.supprimerProjet('a'), 'verrouille');
  assert.ok(await lireBase(fabrique, 'a'));
  // Once A leaves it, the project is free.
  assert.equal(await a.c.ouvrirProjet('b'), 'ok');
  await attendre(5);
  assert.equal(await b.c.supprimerProjet('a'), 'ok');
  assert.equal(await lireBase(fabrique, 'a'), undefined);
  await a.c.arreter();
  await b.c.arreter();
});

test('a share link opened without IndexedDB is protected: it only exists in memory', async () => {
  const { c } = onglet({ ouvrirBase: () => Promise.reject(new Error('SecurityError')) });
  await c.demarrer({
    lien: Promise.resolve({ nom: 'Reçu (partagé)', fichiers: [{ nom: 'main.py', contenu: 'x' }] }),
  });
  assert.equal(c.getEtat().projet.nom, 'Reçu (partagé)');
  assert.equal(c.getEtat().nonEnregistre, true);
});

test('a deleted project is deleted under its own lock, before it is freed', async () => {
  const fabrique = new IDBFactory();
  const locks = new FauxLocks();
  await remplirBase(fabrique, [projetDe('a', 'A', 'a', 100), projetDe('b', 'B', 'b', 200)]);
  const { c } = onglet({
    fabrique,
    locks,
    ouvrirBase: async () => {
      const base = await ouvrirStockage(fabrique);
      return {
        ...base,
        supprimer: async (id) => {
          assert.ok(locks.tenus.has(`steami-editeur:projet:${id}`), 'lock still held');
          await base.supprimer(id);
        },
      };
    },
  });
  await c.demarrer();
  assert.equal(await c.supprimerProjet('b'), 'ok');
  assert.equal(c.getEtat().projet.id, 'a');
  await c.arreter();
});

test('a project of 60 files, which the editor itself never makes, is no longer replaced at start', async () => {
  const fabrique = new IDBFactory();
  const gros = {
    id: 'g',
    nom: 'Gros',
    fichiers: Array.from({ length: 60 }, (_, i) => ({ nom: `f${i}.py`, contenu: 'x' })),
    modifieLe: 500,
  };
  await remplirBase(fabrique, [gros]);
  const { c } = onglet({ fabrique });
  await c.demarrer();
  assert.equal(c.getEtat().projet.id, 'g');
  assert.equal(c.getEtat().info, null);
  await c.arreter();
});

test('an emergency copy out of bounds is not opened, goes to the base, and says so', async () => {
  const fabrique = new IDBFactory();
  await remplirBase(fabrique, [projetDe('a', 'A', 'a', 100)]);
  const enorme = {
    ...projetDe('b', 'Énorme', '', 900),
    fichiers: Array.from({ length: 1200 }, (_, i) => ({ nom: `f${i}.py`, contenu: '' })),
  };
  const secours = fauxStockageLocal({
    [cleSecours('b')]: JSON.stringify({ id: 'b', modifieLe: 900, base: 0, projet: enorme }),
  });
  const { c } = onglet({ fabrique, secours });
  await c.demarrer();
  assert.equal(c.getEtat().projet.id, 'a', 'not an empty project');
  assert.deepEqual(c.getEtat().info, { type: 'copieIgnoree' });
  await attendre();
  assert.equal((await lireBase(fabrique, 'b')).fichiers.length, 1200);
  assert.equal(secours.length, 0, 'not chosen again at every start');
  await c.arreter();
  const { c: suivant } = onglet({ fabrique, secours });
  await suivant.demarrer();
  // The copy is in the list now, as the most recent project: told, not opened.
  assert.deepEqual(suivant.getEtat().info, { type: 'projetTropGros', nom: 'Énorme' });
  assert.notEqual(suivant.getEtat().projet.id, 'b');
  await suivant.arreter();
});

test('a recovered copy opened in place of the chosen project says so', async () => {
  const fabrique = new IDBFactory();
  await remplirBase(fabrique, [
    projetDe('x', 'X', 'version de B', 900),
    projetDe('z', 'Z', 'z', 2000),
  ]);
  const secours = fauxStockageLocal();
  const { c } = onglet({ fabrique, secours });
  await c.demarrer();
  assert.equal(c.getEtat().info, null);
  secours.setItem(
    cleSecours('x'),
    JSON.stringify({
      id: 'x',
      modifieLe: 800,
      base: 500,
      projet: projetDe('x', 'X', 'frappes', 800),
    }),
  );
  await c.ouvrirProjet('x');
  assert.deepEqual(c.getEtat().info, { type: 'copieRecuperee', nom: 'X (récupéré)' });
  // The notice does not follow the next project.
  await c.creerEtOuvrir();
  assert.equal(c.getEtat().info, null);
  await c.arreter();
});

test('copies and recovered projects keep their name within 100 characters', async () => {
  const fabrique = new IDBFactory();
  const nom = 'n'.repeat(100);
  await remplirBase(fabrique, [projetDe('a', nom, 'base', 900)]);
  const secours = fauxStockageLocal({
    [cleSecours('a')]: JSON.stringify({
      id: 'a',
      modifieLe: 800,
      base: 0,
      projet: projetDe('a', nom, 'frappes', 800),
    }),
  });
  const { c } = onglet({ fabrique, secours, suffixeCopie: '(copie)' });
  await c.demarrer();
  assert.equal(c.getEtat().projet.nom.length, 100);
  assert.ok(c.getEtat().projet.nom.endsWith(' (récupéré)'));
  await c.arreter();
});

test('ajouterFichier says whether the file was taken: false before the project is ready', async () => {
  const { c } = onglet();
  assert.equal(c.ajouterFichier('mesures.csv', '1;2'), false);
  await c.demarrer();
  assert.equal(c.ajouterFichier('mesures.csv', '1;2'), true);
  assert.equal(c.getEtat().projet.fichiers.at(-1).contenu, '1;2');
});

test('reconcilierSecours decides whether to erase, re-anchor or keep the emergency copy', () => {
  assert.deepEqual(reconcilierSecours(null, { revision: 100, basePrecedente: 50 }), {
    action: 'rien',
  });
  assert.deepEqual(
    reconcilierSecours(
      { id: 'a', modifieLe: 100, base: 50 },
      { revision: 100, basePrecedente: 50 },
    ),
    { action: 'effacer' },
  );
  assert.deepEqual(
    reconcilierSecours(
      { id: 'a', modifieLe: 101, base: 50, projet: { id: 'a' } },
      { revision: 100, basePrecedente: 50 },
    ),
    {
      action: 'reancrer',
      copie: { id: 'a', modifieLe: 101, base: 100, projet: { id: 'a' } },
    },
  );
  assert.deepEqual(
    reconcilierSecours(
      { id: 'a', modifieLe: 101, base: 80, projet: { id: 'a' } },
      { revision: 100, basePrecedente: 50 },
    ),
    { action: 'conserver' },
  );
});

test('a slow first IndexedDB write finishing after pagehide never erases a newer emergency copy', async () => {
  const fabrique = new IDBFactory();
  const secours = fauxStockageLocal();
  const locks = new FauxLocks();
  const enAttente = [];
  let suspendre = false;
  const { c, minuteurs } = onglet({
    fabrique,
    secours,
    locks,
    ouvrirBase: async () => {
      const base = await ouvrirStockage(fabrique);
      return {
        ...base,
        enregistrerSiAJour: (p, attendu) => {
          if (!suspendre) return base.enregistrerSiAJour(p, attendu);
          let relacher;
          const barriere = new Promise((resolve) => {
            relacher = resolve;
          });
          enAttente.push({ p, attendu, relacher });
          return barriere.then(() => base.enregistrerSiAJour(p, attendu));
        },
      };
    },
  });
  await c.demarrer();
  const id = c.getEtat().projet.id;

  // 1. First edit starts an IndexedDB write that stays suspended.
  suspendre = true;
  c.modifierFichier('main.py', 'premiere frappe');
  minuteurs.avancer(800);
  await attendre();
  assert.equal(enAttente.length, 1);

  // 2. Second edit arrives, then pagehide saves the emergency copy and queues write #2.
  c.modifierFichier('main.py', 'derniere frappe');
  c.surDepart();
  const rev2 = c.getEtat().projet.modifieLe;
  const copieAvant = JSON.parse(secours.getItem(cleSecours(id)));
  assert.equal(copieAvant.modifieLe, rev2);
  assert.equal(copieAvant.projet.fichiers[0].contenu, 'derniere frappe');

  // 3. First write finishes while the second write stays suspended.
  const ecriture1 = enAttente[0];
  ecriture1.relacher();
  await attendre();
  assert.equal(enAttente.length, 2, 'second write is queued and still suspended');
  assert.equal(c.getEtat().etatEnregistrement, 'enAttente');
  assert.equal((await lireBase(fabrique, id)).fichiers[0].contenu, 'premiere frappe');

  // The emergency copy must still hold the latest keystroke, re-anchored to write #1.
  const copieApres1 = JSON.parse(secours.getItem(cleSecours(id)));
  assert.ok(copieApres1, 'newer emergency copy was not erased by write #1');
  assert.equal(copieApres1.modifieLe, rev2);
  assert.equal(copieApres1.base, ecriture1.p.modifieLe);
  assert.equal(copieApres1.projet.fichiers[0].contenu, 'derniere frappe');

  // 4. If the tab died here, a fresh tab restores the latest keystroke without duplication.
  const secoursReload = fauxStockageLocal({ [cleSecours(id)]: secours.getItem(cleSecours(id)) });
  const fabriqueReload = new IDBFactory();
  await remplirBase(fabriqueReload, [await lireBase(fabrique, id)]);
  const b = onglet({ fabrique: fabriqueReload, secours: secoursReload });
  await b.c.demarrer();
  assert.equal(b.c.getEtat().projet.id, id);
  assert.equal(b.c.getEtat().projet.fichiers[0].contenu, 'derniere frappe');
  assert.equal(b.c.getEtat().info, null);
  await b.c.arreter();

  // 5. Once write #2 finishes, the emergency copy is finally cleaned up.
  enAttente[1].relacher();
  await attendre();
  assert.equal(c.getEtat().etatEnregistrement, 'enregistre');
  assert.equal(secours.getItem(cleSecours(id)), null);
  assert.equal((await lireBase(fabrique, id)).fichiers[0].contenu, 'derniere frappe');
  suspendre = false;
  await c.arreter();
});

test('saving a recovered copy does not erase a newer emergency copy on the source project', async () => {
  const fabrique = new IDBFactory();
  await remplirBase(fabrique, [projetDe('a', 'Mon projet', 'version en base', 900)]);
  const secours = fauxStockageLocal({
    [cleSecours('a')]: JSON.stringify({
      id: 'a',
      modifieLe: 1000,
      base: 500,
      projet: projetDe('a', 'Mon projet', 'ancienne copie', 1000),
    }),
  });
  let relacher;
  const barriere = new Promise((resolve) => {
    relacher = resolve;
  });
  let premierEcrit = true;
  const { c } = onglet({
    fabrique,
    secours,
    ouvrirBase: async () => {
      const base = await ouvrirStockage(fabrique);
      return {
        ...base,
        enregistrerSiAJour: async (p, attendu) => {
          if (premierEcrit) {
            premierEcrit = false;
            await barriere;
          }
          return base.enregistrerSiAJour(p, attendu);
        },
      };
    },
  });
  const demarrage = c.demarrer();
  await attendre();
  // While the recovered copy save is in flight, a newer emergency copy lands on 'a'.
  secours.setItem(
    cleSecours('a'),
    JSON.stringify({
      id: 'a',
      modifieLe: 2000,
      base: 900,
      projet: projetDe('a', 'Mon projet', 'plus recent sur a', 2000),
    }),
  );
  relacher();
  await demarrage;
  const restant = JSON.parse(secours.getItem(cleSecours('a')));
  assert.ok(restant);
  assert.equal(restant.modifieLe, 2000);
  await c.arreter();
});

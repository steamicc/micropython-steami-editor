import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLE_SERIE, coordonnerSerie, creerSerie, stockageLocal } from './serie.mjs';
import { FauxLocks } from '../projet/fauxLocks.mjs';

function faux(initial = null) {
  const s = {
    contenu: initial,
    lire: () => s.contenu,
    ecrire: (o) => {
      s.contenu = o === null ? null : JSON.parse(JSON.stringify(o));
    },
  };
  return s;
}
const V = {
  daplink: '2026-11-29.5',
  pile: '1.20.0',
  micropython: 'v0.50.0',
  revision: null,
  pilotes: null,
};
const W = {
  daplink: '2026-12-01.1',
  pile: '1.20.0',
  micropython: 'v0.51.0',
  revision: '131',
  pilotes: 'v0.80.0',
};

test('a new board gets a line, a plugged-back one resumes it', () => {
  const serie = creerSerie(faux());
  serie.commencer();
  assert.equal(serie.carteBranchee('A1'), 'nouvelle');
  assert.equal(serie.etat.enCours, 'A1');
  serie.noterBilan('A1', V);
  serie.noterEtape('A1', 'daplink');
  serie.carteQuittee('A1');
  assert.equal(serie.etat.enCours, null);
  assert.equal(serie.etat.cartes[0].resultat, 'inachevee');
  assert.equal(serie.etat.cartes[0].etape, 'daplink');
  assert.equal(serie.carteBranchee('A1'), 'reprise');
  assert.equal(serie.etat.cartes.length, 1);
  assert.deepEqual(serie.etat.cartes[0].avant, V);
});

test('a board already ready is recognised and left untouched', () => {
  const serie = creerSerie(faux());
  serie.carteBranchee('A1');
  serie.noterResultat('A1', { resultat: 'prete', raison: null, versionsApres: W });
  serie.carteQuittee('A1');
  assert.equal(serie.carteBranchee('A1'), 'deja-preparee');
  assert.equal(serie.etat.enCours, 'A1');
  assert.equal(serie.etat.cartes.length, 1);
  assert.equal(serie.etat.cartes[0].resultat, 'prete');
  assert.deepEqual(serie.etat.cartes[0].apres, W);
});

test('plugging another board marks the unfinished one', () => {
  const serie = creerSerie(faux());
  serie.carteBranchee('A1');
  serie.noterEtape('A1', 'pile');
  assert.equal(serie.carteBranchee('A2'), 'nouvelle');
  assert.equal(serie.etat.enCours, 'A2');
  assert.equal(serie.etat.cartes[0].resultat, 'inachevee');
  assert.equal(serie.etat.cartes[0].etape, 'pile');
});

test('unplugging a finished board keeps its result', () => {
  const serie = creerSerie(faux());
  serie.carteBranchee('A1');
  serie.noterResultat('A1', {
    resultat: 'a-mettre-de-cote',
    raison: 'USB; cassé',
    versionsApres: null,
  });
  serie.carteQuittee('A1');
  assert.equal(serie.etat.cartes[0].resultat, 'a-mettre-de-cote');
  assert.equal(serie.etat.cartes[0].raison, 'USB; cassé');
  assert.equal(serie.etat.cartes[0].apres.daplink, null);
});

test('a failed board plugged back is retried on the same line', () => {
  const serie = creerSerie(faux());
  serie.carteBranchee('A1');
  serie.noterResultat('A1', { resultat: 'echec', raison: 'x', versionsApres: null });
  assert.equal(serie.carteBranchee('A1'), 'reprise');
  assert.equal(serie.etat.cartes.length, 1);
  assert.equal(serie.etat.cartes[0].raison, null);
});

test('reload: the boards are found, the one in progress is marked unfinished', () => {
  const stockage = faux();
  const a = creerSerie(stockage);
  a.commencer();
  a.carteBranchee('A1');
  a.noterResultat('A1', { resultat: 'prete', raison: null, versionsApres: W });
  a.carteBranchee('A2');
  a.noterBilan('A2', V);
  a.noterEtape('A2', 'daplink');
  const b = creerSerie(stockage);
  assert.equal(b.etat.commencee, true);
  assert.equal(b.etat.enCours, null);
  assert.equal(b.etat.cartes.length, 2);
  assert.equal(b.etat.cartes[0].resultat, 'prete');
  assert.equal(b.etat.cartes[1].resultat, 'inachevee');
  assert.equal(b.etat.cartes[1].etape, 'daplink');
  assert.deepEqual(b.etat.cartes[1].avant, V);
});

test('nouvelleSerie empties the series and the storage', () => {
  const stockage = faux();
  const serie = creerSerie(stockage);
  serie.commencer();
  serie.carteBranchee('A1');
  serie.nouvelleSerie();
  assert.deepEqual(serie.etat, { commencee: false, enCours: null, cartes: [] });
  assert.equal(creerSerie(stockage).etat.cartes.length, 0);
});

test('every change is written and announced', () => {
  const stockage = faux();
  const serie = creerSerie(stockage);
  const vus = [];
  const desabonner = serie.abonner((e) => vus.push(e));
  serie.carteBranchee('A1');
  assert.equal(vus.length, 1);
  assert.equal(stockage.contenu.cartes[0].numeroSerie, 'A1');
  desabonner();
  serie.carteQuittee('A1');
  assert.equal(vus.length, 1);
});

test('corrupt or foreign stored data starts empty, never throws', () => {
  const vide = { commencee: false, enCours: null, cartes: [] };
  for (const mauvais of [
    42,
    'x',
    [],
    {},
    { cartes: 'x' },
    { version: 9, cartes: [{ numeroSerie: 'A' }] },
    { version: 1, cartes: [null, 3, { numeroSerie: 5 }] },
  ]) {
    assert.deepEqual(creerSerie(faux(mauvais)).etat, vide, JSON.stringify(mauvais));
  }
  const lecteurCasse = {
    lire: () => {
      throw new Error('boom');
    },
    ecrire: () => {
      throw new Error('boom');
    },
  };
  const serie = creerSerie(lecteurCasse);
  assert.deepEqual(serie.etat, vide);
  assert.doesNotThrow(() => serie.carteBranchee('A1'));
  assert.equal(serie.etat.cartes.length, 1);
});

test('the local storage uses the versioned key and tolerates bad JSON', () => {
  const m = new Map();
  const ls = {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, v),
    removeItem: (k) => m.delete(k),
  };
  const s = stockageLocal(ls);
  assert.equal(CLE_SERIE, 'steami-preparer-serie-v1');
  assert.equal(s.lire(), null);
  s.ecrire({ a: 1 });
  assert.deepEqual(JSON.parse(m.get(CLE_SERIE)), { a: 1 });
  assert.deepEqual(s.lire(), { a: 1 });
  m.set(CLE_SERIE, '{pas du json');
  assert.equal(s.lire(), null);
  s.ecrire(null);
  assert.equal(m.has(CLE_SERIE), false);
});

test('recommencer: a ready board prepared again is no longer ready until its new outcome', () => {
  const serie = creerSerie(faux());
  serie.carteBranchee('A1');
  serie.noterResultat('A1', { resultat: 'prete', versionsApres: W });
  serie.carteQuittee('A1');
  assert.equal(serie.carteBranchee('A1'), 'deja-preparee');
  serie.recommencer('A1');
  assert.equal(serie.etat.cartes[0].resultat, null);
  serie.carteQuittee('A1');
  assert.equal(serie.etat.cartes[0].resultat, 'inachevee');
});

test('two tabs sharing storage: second tab is read-only, follows live updates, and takes over on close', async () => {
  const stockage = faux();
  const locks = new FauxLocks();
  const ouverts = new Set();
  class FauxCanal {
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
  }

  // Tab 1 holds the lock and starts preparing board A.
  const un = coordonnerSerie({ stockage, locks, CanalImpl: FauxCanal });
  assert.equal(await un.pret, false);
  assert.equal(un.serie.lectureSeule, false);
  un.serie.commencer();
  un.serie.carteBranchee('A1');
  un.serie.noterEtape('A1', 'micropython');

  // Tab 2 opens while A1 is in progress: must NOT mark A1 unfinished and stays read-only.
  const deux = coordonnerSerie({ stockage, locks, CanalImpl: FauxCanal });
  assert.equal(await deux.pret, true);
  assert.equal(deux.serie.lectureSeule, true);
  assert.equal(deux.serie.etat.cartes[0].resultat, null);
  assert.equal(stockage.contenu.cartes[0].resultat, null);
  // Read-only mutations are refused and never overwrite storage.
  assert.equal(deux.serie.carteBranchee('B2'), null);
  assert.equal(stockage.contenu.cartes.length, 1);

  // Tab 1 finishes A1 as 'prete': Tab 2 sees the update live.
  un.serie.noterResultat('A1', { resultat: 'prete', versionsApres: W });
  assert.equal(deux.serie.etat.cartes[0].resultat, 'prete');

  // Tab 1 starts B2, then closes abruptly while B2 is still in progress.
  un.serie.carteBranchee('B2');
  un.serie.noterEtape('B2', 'pile');
  await un.fermer();
  await new Promise((r) => setTimeout(r, 10));

  // Tab 2 is promoted: A1 stays 'prete', and the abandoned B2 is now marked 'inachevee'.
  assert.equal(deux.serie.lectureSeule, false);
  assert.equal(deux.serie.etat.cartes[0].resultat, 'prete');
  assert.equal(deux.serie.etat.cartes[1].numeroSerie, 'B2');
  assert.equal(deux.serie.etat.cartes[1].resultat, 'inachevee');
  assert.equal(deux.serie.etat.cartes[1].etape, 'pile');

  // Tab 2 prepares C3 without clobbering A1.
  deux.serie.carteBranchee('C3');
  deux.serie.noterResultat('C3', { resultat: 'prete', versionsApres: W });
  assert.equal(creerSerie(stockage).etat.cartes[0].resultat, 'prete');
  await deux.fermer();
});

test('old lock holder cannot overwrite storage after closing and handing over the lock', async () => {
  const stockage = faux();
  let detenteur = null;
  const attente = [];
  let lectureSeuleAvantLiberation = null;
  const fabriqueVerrou = (_id, surChangement) => {
    const entree = { surChangement };
    const occupe = detenteur !== null;
    if (!occupe) detenteur = entree;
    else attente.push(entree);
    return {
      initial: Promise.resolve(occupe),
      async fermer() {
        if (detenteur === entree) {
          lectureSeuleAvantLiberation = un.serie.lectureSeule;
          detenteur = attente.shift() ?? null;
          if (detenteur) detenteur.surChangement(false);
        }
      },
    };
  };

  const un = coordonnerSerie({ stockage, locks: undefined, CanalImpl: undefined, fabriqueVerrou });
  assert.equal(await un.pret, false);
  un.serie.commencer();
  un.serie.carteBranchee('A1');

  const deux = coordonnerSerie({
    stockage,
    locks: undefined,
    CanalImpl: undefined,
    fabriqueVerrou,
  });
  assert.equal(await deux.pret, true);

  // Controller 1 closes: write permission is revoked BEFORE releasing the lock.
  await un.fermer();
  assert.equal(lectureSeuleAvantLiberation, true);
  assert.equal(un.serie.lectureSeule, true);

  // Controller 2 takes over and marks B2 ready.
  assert.equal(deux.serie.lectureSeule, false);
  deux.serie.carteBranchee('B2');
  deux.serie.noterResultat('B2', { resultat: 'prete', versionsApres: W });

  // A late async response from controller 1 must not clobber B2 in storage.
  un.serie.noterResultat('A1', { resultat: 'prete', versionsApres: W });
  un.serie.carteQuittee('A1');
  un.serie.nouvelleSerie();

  assert.deepEqual(
    stockage.contenu.cartes.map((c) => [c.numeroSerie, c.resultat]),
    [
      ['A1', 'inachevee'],
      ['B2', 'prete'],
    ],
  );
  await deux.fermer();
});

test('without Web Locks, absence of exclusivity keeps the series read-only and never alters storage', async () => {
  // Pre-existing storage with an active board A1 in progress (e.g. held by a slow tab).
  const stockage = faux({
    version: 1,
    commencee: true,
    enCours: 'A1',
    cartes: [
      {
        numeroSerie: 'A1',
        avant: { daplink: null, pile: null, micropython: null, revision: null },
        apres: { daplink: null, pile: null, micropython: null, revision: null },
        resultat: null,
        raison: null,
        etape: 'micropython',
        installees: [],
      },
    ],
  });
  const ouverts = new Set();
  class FauxCanalLent {
    constructor(nom) {
      this.nom = nom;
      this.onmessage = null;
      ouverts.add(this);
    }
    postMessage(data) {
      const copie = structuredClone(data);
      for (const autre of [...ouverts]) {
        if (autre !== this && autre.nom === this.nom) {
          autre.onmessage?.({ data: copie });
        }
      }
    }
    close() {
      ouverts.delete(this);
    }
  }

  // Even with no reply at all (or a reply delayed beyond any timeout), a tab
  // without Web Locks stays read-only and never marks A1 unfinished.
  const seul = coordonnerSerie({
    stockage,
    locks: null,
    CanalImpl: FauxCanalLent,
  });
  assert.equal(seul.exclusiviteInconnue, true);
  assert.equal(await seul.pret, true);
  assert.equal(seul.serie.lectureSeule, true);
  assert.equal(seul.serie.etat.cartes[0].resultat, null);
  assert.equal(stockage.contenu.cartes[0].resultat, null);
  assert.equal(seul.serie.carteBranchee('B2'), null);
  assert.equal(stockage.contenu.cartes.length, 1);

  // Live updates announced on the channel are still reflected in read-only mode.
  stockage.contenu = {
    ...stockage.contenu,
    enCours: null,
    cartes: [{ ...stockage.contenu.cartes[0], resultat: 'prete', etape: null }],
  };
  const emetteur = new FauxCanalLent('steami-editeur:preparer-serie');
  emetteur.postMessage({ type: 'maj' });
  assert.equal(seul.serie.etat.cartes[0].resultat, 'prete');
  emetteur.close();
  await seul.fermer();

  // Without BroadcastChannel either, exclusivity is still indeterminate -> read-only.
  const sansCanal = coordonnerSerie({
    stockage,
    locks: null,
    CanalImpl: null,
  });
  assert.equal(sansCanal.exclusiviteInconnue, true);
  assert.equal(await sansCanal.pret, true);
  assert.equal(sansCanal.serie.lectureSeule, true);
  await sansCanal.fermer();
});

test('when Web Locks rejects or throws SecurityError, the series stays read-only and never writes', async () => {
  for (const locksRefuses of [
    { request: () => Promise.reject(new DOMException('denied', 'SecurityError')) },
    {
      request() {
        throw new DOMException('denied', 'SecurityError');
      },
    },
  ]) {
    const stockage = faux({
      version: 1,
      commencee: true,
      enCours: 'A1',
      cartes: [
        {
          numeroSerie: 'A1',
          avant: { daplink: null, pile: null, micropython: null, revision: null },
          apres: { daplink: null, pile: null, micropython: null, revision: null },
          resultat: null,
          raison: null,
          etape: 'micropython',
          installees: [],
        },
      ],
    });
    const c = coordonnerSerie({ stockage, locks: locksRefuses, CanalImpl: null });
    assert.equal(await c.pret, true);
    assert.equal(c.exclusiviteInconnue, true);
    assert.equal(c.serie.lectureSeule, true);
    assert.equal(c.serie.carteBranchee('B2'), null);
    assert.equal(stockage.contenu.cartes.length, 1);
    assert.equal(stockage.contenu.cartes[0].resultat, null);
    await c.fermer();
  }
});

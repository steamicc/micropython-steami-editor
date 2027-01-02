import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { pourTelechargement } from '../projet/archive.mjs';
import { cleSecours, creerControleur } from '../projet/controleur.mjs';
import { compresserProjet, ErreurPartage, lireProjetCompresse } from '../projet/partage.mjs';
import { ouvrirStockage } from '../projet/stockage.mjs';
import { dechiffrer, deriver, empreinte, slugValide } from '@steamicc/partage/chiffrement';
import { ouvrirCopies } from '@steamicc/partage/copies';
import { creerPartage as creerPartageBrut } from '@steamicc/partage/operations';
import {
  creerPartage,
  envoyerCopie,
  preparerCopie,
  supprimerCopie,
  supprimerCopiesDuProjet,
} from './operations.mjs';
import { ErreurService } from '@steamicc/partage/service';

const projetDe = (contenu = 'print("21,5 °C 🌡")\n', id = 'p1') => ({
  id,
  nom: 'Station météo',
  fichiers: [{ nom: 'main.py', contenu }],
  modifieLe: 1,
});

// The service, in memory. `panne`: the code of the next failures; `perdue`: the
// copy is stored but the answer is lost; `avant`: waited before every answer.
function fauxService() {
  const service = {
    rangees: new Map(),
    supprimees: new Set(),
    demandes: [],
    panne: null,
    perdue: false,
    avant: async () => {},
    async ranger(id, octets, empreinteJeton) {
      service.demandes.push(['ranger', id]);
      await service.avant();
      if (service.panne) throw new ErreurService(service.panne);
      if (service.supprimees.has(id)) throw new ErreurService('supprimee');
      const creee = !service.rangees.has(id);
      if (creee) service.rangees.set(id, { octets, empreinteJeton });
      if (service.perdue) throw new ErreurService('reseau');
      return { creee };
    },
    async supprimer(id, jeton) {
      service.demandes.push(['supprimer', id]);
      await service.avant();
      if (service.panne) throw new ErreurService(service.panne);
      if (service.supprimees.has(id)) throw new ErreurService('supprimee');
      const rangee = service.rangees.get(id);
      if (!rangee) throw new ErreurService('introuvable');
      if (rangee.empreinteJeton !== (await empreinte(jeton))) throw new ErreurService('panne');
      service.rangees.delete(id);
      service.supprimees.add(id);
    },
  };
  return service;
}

const refusees = {
  garder: () => Promise.reject(new Error('refused')),
  duProjet: () => Promise.reject(new Error('refused')),
  oublier: () => Promise.reject(new Error('refused')),
};

async function lire(client, { id, slug }) {
  return lireProjetCompresse(await dechiffrer(slug, client.rangees.get(id).octets));
}

// --- the base of the copies ---

test('they live in their own base: the one of the projects does not hold them', async () => {
  const fabrique = new IDBFactory();
  const copies = await ouvrirCopies(fabrique);
  await copies.garder({ id: 'a', projet: 'p1', creeLe: 1, etat: 'en-ligne' });
  const projets = await ouvrirStockage(fabrique);
  assert.deepEqual(await projets.lister(), []);
  assert.deepEqual((await fabrique.databases()).map((b) => b.name).sort(), [
    'steami-copies',
    'steami-editeur',
  ]);
});

// --- the four operations ---

test('a prepared copy opens with its slug, and its number comes from it', async () => {
  const p = await preparerCopie(projetDe());
  assert.ok(slugValide(p.slug));
  assert.match(p.jeton, /^[0-9a-f]{32}$/);
  assert.equal(p.id, (await deriver(p.slug)).id);
  const lu = await lireProjetCompresse(await dechiffrer(p.slug, p.octets));
  assert.equal(lu.nom, 'Station météo');
  assert.deepEqual(lu.fichiers, projetDe().fichiers);
});

test('a project that could not be opened again is refused before anything is sent', async () => {
  await assert.rejects(preparerCopie(projetDe('é'.repeat(600_000))), ErreurPartage);
  const double = projetDe();
  double.fichiers.push({ nom: 'MAIN.py', contenu: '' });
  await assert.rejects(preparerCopie(double));
});

test('the copy is kept as waiting before it is sent, then as online', async () => {
  const copies = await ouvrirCopies(new IDBFactory());
  const client = fauxService();
  let pendant;
  client.avant = async () => {
    pendant = await copies.duProjet('p1');
  };
  const preparee = await preparerCopie(projetDe());
  const r = await envoyerCopie({ preparee, projet: projetDe(), client, copies, creeLe: 42 });
  const { id, slug, jeton } = preparee;
  const attendue = { id, slug, jeton, projet: 'p1', creeLe: 42 };
  assert.deepEqual(pendant, [{ ...attendue, etat: 'attente', issueInconnue: true }]);
  assert.deepEqual(r, { copie: { ...attendue, etat: 'en-ligne' }, gardee: true });
  assert.deepEqual(await copies.duProjet('p1'), [r.copie]);
});

test('a lost answer, then a new try with the same number: a single copy', async () => {
  const copies = await ouvrirCopies(new IDBFactory());
  const client = fauxService();
  client.perdue = true;
  const preparee = await preparerCopie(projetDe());
  const envoi = { preparee, projet: projetDe(), client, copies };
  await assert.rejects(envoyerCopie(envoi), { code: 'reseau' });
  assert.equal((await copies.duProjet('p1'))[0].etat, 'attente');
  client.perdue = false;
  await envoyerCopie(envoi);
  assert.equal(client.rangees.size, 1);
  assert.deepEqual(
    (await copies.duProjet('p1')).map((c) => [c.id, c.etat]),
    [[preparee.id, 'en-ligne']],
  );
});

test('a base that refuses does not prevent the link, and it is told', async () => {
  for (const copies of [null, refusees]) {
    const client = fauxService();
    const preparee = await preparerCopie(projetDe());
    const r = await envoyerCopie({ preparee, projet: projetDe(), client, copies });
    assert.equal(r.gardee, false);
    assert.equal(client.rangees.size, 1);
  }
});

test('a deletion forgets the copy, also when the service does not have it any more', async () => {
  for (const code of [null, 'introuvable', 'supprimee']) {
    const copies = await ouvrirCopies(new IDBFactory());
    const client = fauxService();
    const preparee = await preparerCopie(projetDe());
    const { copie } = await envoyerCopie({ preparee, projet: projetDe(), client, copies });
    client.panne = code;
    await supprimerCopie({ copie, client, copies });
    assert.deepEqual(await copies.duProjet('p1'), []);
  }
});

test('a failed deletion keeps the copy', async () => {
  const copies = await ouvrirCopies(new IDBFactory());
  const client = fauxService();
  const preparee = await preparerCopie(projetDe());
  const { copie } = await envoyerCopie({ preparee, projet: projetDe(), client, copies });
  client.panne = 'reseau';
  await assert.rejects(supprimerCopie({ copie, client, copies }), { code: 'reseau' });
  assert.equal((await copies.duProjet('p1')).length, 1);
});

test('the copies of a project: all deleted, or counted and kept for the next try', async () => {
  const copies = await ouvrirCopies(new IDBFactory());
  const client = fauxService();
  for (let i = 0; i < 3; i += 1) {
    const preparee = await preparerCopie(projetDe());
    await envoyerCopie({ preparee, projet: projetDe(), client, copies });
  }
  client.panne = 'reseau';
  client.demandes = [];
  const options = { idProjet: 'p1', client, copies };
  assert.deepEqual(await supprimerCopiesDuProjet(options), { restantes: 3 });
  // Without network the others would fail too: one request is enough.
  assert.equal(client.demandes.length, 1);
  assert.equal((await copies.aSupprimer()).length, 3);
  client.panne = null;
  assert.deepEqual(await supprimerCopiesDuProjet(options), { restantes: 0 });
  assert.deepEqual(await copies.aSupprimer(), []);
  assert.equal(client.rangees.size, 0);
});

// --- the sharing of the editor: one sending at a time for a project ---

const verrousParBase = new WeakMap();

function locksPour(fabrique) {
  let locks = verrousParBase.get(fabrique);
  if (!locks) {
    locks = fauxLocks();
    verrousParBase.set(fabrique, locks);
  }
  return locks;
}

async function partageDe(
  client = fauxService(),
  fabrique = new IDBFactory(),
  locks = locksPour(fabrique),
) {
  const partage = creerPartage({ client, ouvrir: () => ouvrirCopies(fabrique), locks });
  return { client, partage };
}

test('two clicks at once: a single copy', async () => {
  const { client, partage } = await partageDe();
  const p = projetDe();
  const [a, b] = await Promise.all([partage.creer(p), partage.creer(p)]);
  assert.equal(a, b);
  assert.equal(client.rangees.size, 1);
  assert.equal((await partage.duProjet('p1')).length, 1);
  assert.equal(partage.enCours('p1'), undefined);
  // The next click makes another copy.
  await partage.creer(p);
  assert.equal(client.rangees.size, 2);
});

test('a program changed during the sending: the copy is the one of the click', async () => {
  const { client, partage } = await partageDe();
  const p = projetDe('avant = 1\n');
  client.avant = async () => {
    p.fichiers[0].contenu = 'apres = 1\n';
  };
  const envoi = partage.creer(p);
  p.fichiers = [{ nom: 'main.py', contenu: 'pendant = 1\n' }];
  const { copie } = await envoi;
  assert.equal((await lire(client, copie)).fichiers[0].contenu, 'avant = 1\n');
});

test('a failure gives its code and what to send again, under the same number', async () => {
  const { client, partage } = await partageDe();
  client.perdue = true;
  const echec = await partage.creer(projetDe());
  assert.equal(echec.code, 'reseau');
  client.perdue = false;
  const r = await partage.creer(projetDe('autre = 1\n'), echec.reprise);
  assert.equal(r.copie.id, echec.reprise.preparee.id);
  assert.equal(client.rangees.size, 1);
  assert.equal((await partage.duProjet('p1')).length, 1);
});

test('a project out of bounds: told as such, nothing sent nor kept', async () => {
  const { client, partage } = await partageDe();
  const r = await partage.creer(projetDe('é'.repeat(600_000)));
  assert.equal(r.code, 'trop-grand');
  assert.deepEqual(client.demandes, []);
  assert.deepEqual(await partage.duProjet('p1'), []);
});

test('a waiting copy tried again from the list: deleted, then a new copy of now', async () => {
  for (const arrivee of [true, false]) {
    const { client, partage } = await partageDe();
    if (arrivee) client.perdue = true;
    else client.panne = 'panne';
    await partage.creer(projetDe('ancien = 1\n'));
    client.perdue = false;
    client.panne = null;
    const [attente] = await partage.duProjet('p1');
    const r = await partage.creer(projetDe('actuel = 1\n'), { remplacee: attente });
    assert.notEqual(r.copie.id, attente.id);
    assert.deepEqual([...client.rangees.keys()], [r.copie.id]);
    assert.equal((await lire(client, r.copie)).fichiers[0].contenu, 'actuel = 1\n');
    assert.deepEqual(
      (await partage.duProjet('p1')).map((c) => c.id),
      [r.copie.id],
    );
  }
});

test('the waiting copy cannot be deleted: kept, nothing sent; the next try goes on', async () => {
  const { client, partage } = await partageDe();
  client.perdue = true;
  await partage.creer(projetDe());
  client.perdue = false;
  client.panne = 'reseau';
  client.demandes = [];
  const [attente] = await partage.duProjet('p1');
  const echec = await partage.creer(projetDe('actuel = 1\n'), { remplacee: attente });
  assert.equal(echec.code, 'reseau');
  assert.deepEqual(client.demandes, [['supprimer', attente.id]]);
  assert.deepEqual(await partage.duProjet('p1'), [attente]);
  client.panne = null;
  const r = await partage.creer(projetDe('plus tard = 1\n'), echec.reprise);
  assert.equal((await lire(client, r.copie)).fichiers[0].contenu, 'actuel = 1\n');
  assert.deepEqual([...client.rangees.keys()], [r.copie.id]);
});

test('a waiting copy deleted meanwhile is forgotten: its number cannot serve again', async () => {
  const { client, partage } = await partageDe();
  client.panne = 'reseau';
  const echec = await partage.creer(projetDe());
  client.panne = 'supprimee';
  const r = await partage.creer(projetDe(), echec.reprise);
  assert.equal(r.code, 'supprimee');
  assert.equal(r.reprise, null);
  assert.deepEqual(await partage.duProjet('p1'), []);
});

test('a project deleted during the sending: its copy is deleted after it, or forgotten', async () => {
  for (const avecCopies of [true, false]) {
    const { client, partage } = await partageDe();
    let liberer;
    client.avant = () => new Promise((r) => (liberer = r));
    const envoi = partage.creer(projetDe());
    while (!liberer) await new Promise((r) => setTimeout(r));
    const fin = partage.projetSupprime('p1', avecCopies);
    client.avant = async () => {};
    liberer();
    await envoi;
    assert.deepEqual(await fin, { restantes: 0, oubliees: true });
    assert.equal(client.rangees.size, avecCopies ? 0 : 1);
    assert.deepEqual(await partage.duProjet('p1'), []);
  }
});

test('the copies left online after a deletion are offered again, others are not', async () => {
  const { client, partage } = await partageDe();
  await partage.creer(projetDe());
  await partage.creer(projetDe('x = 1\n', 'p2'));
  client.panne = 'panne';
  assert.deepEqual(await partage.projetSupprime('p1', true), { restantes: 1, oubliees: true });
  assert.equal(await partage.restantes(), 1);
  assert.equal(await partage.restantesEnPage(), false);
  assert.deepEqual(await partage.supprimerRestantes(), { restantes: 1 });
  client.panne = null;
  assert.deepEqual(await partage.supprimerRestantes(), { restantes: 0 });
  assert.equal(await partage.restantes(), 0);
  assert.equal((await partage.duProjet('p2')).length, 1);
  assert.equal(client.rangees.size, 1);
});

test('without storage: the page remembers the copies, and it is told', async () => {
  const client = fauxService();
  let essais = 0;
  const ouvrir = () => {
    essais += 1;
    return Promise.reject(new Error('refused'));
  };
  const partage = creerPartage({ client, ouvrir });
  const r = await partage.creer(projetDe());
  assert.equal(r.gardee, false);
  assert.deepEqual(await partage.duProjet('p1'), [{ ...r.copie, enPage: true }]);
  // Refused once: not waited for again.
  assert.equal(essais, 1);
  client.panne = 'reseau';
  assert.equal((await partage.projetSupprime('p1', true)).restantes, 1);
  assert.equal(await partage.restantes(), 1);
  client.panne = null;
  assert.deepEqual(await partage.supprimerRestantes(), { restantes: 0 });
  assert.equal(client.rangees.size, 0);
  assert.equal(await partage.restantes(), 0);
  // A project never shared: nothing to forget, so nothing to say.
  assert.equal((await partage.projetSupprime('p2', false)).oubliees, true);
});

// A base whose writes of one kind fail, as when the storage is full.
async function partagePlein(methode) {
  const fabrique = new IDBFactory();
  const client = fauxService();
  const ouvrir = async () => ({
    ...(await ouvrirCopies(fabrique)),
    [methode]: () => Promise.reject(new DOMException('full', 'QuotaExceededError')),
  });
  return { client, partage: creerPartage({ client, ouvrir }) };
}

test('the marking fails: the copies are deleted all the same, or counted', async () => {
  for (const panne of [null, 'reseau']) {
    const { client, partage } = await partagePlein('marquerProjet');
    await partage.creer(projetDe());
    client.panne = panne;
    const { restantes } = await partage.projetSupprime('p1', true);
    assert.equal(restantes, panne ? 1 : 0);
    assert.equal(await partage.restantes(), restantes);
    // Not marked in the browser: another visit would not offer them.
    assert.equal(await partage.restantesEnPage(), restantes > 0);
    client.panne = null;
    assert.deepEqual(await partage.supprimerRestantes(), { restantes: 0 });
    assert.equal(client.rangees.size, 0);
  }
});

test('only the waiting entry was written: the link is not said to be kept', async () => {
  const fabrique = new IDBFactory();
  const base = await ouvrirCopies(fabrique);
  const garder = (copie) =>
    copie.etat === 'en-ligne'
      ? Promise.reject(new DOMException('full', 'QuotaExceededError'))
      : base.garder(copie);
  const partage = creerPartage({
    client: fauxService(),
    ouvrir: async () => ({ ...base, garder }),
  });
  const r = await partage.creer(projetDe());
  assert.equal(r.gardee, false);
  // The list says it too, with the link as long as the page is there.
  assert.deepEqual(await partage.duProjet('p1'), [{ ...r.copie, enPage: true }]);
  assert.equal((await base.duProjet('p1'))[0].etat, 'attente');
});

test('copies that the browser could not forget: it is told', async () => {
  const { partage } = await partagePlein('oublierProjet');
  await partage.creer(projetDe());
  assert.deepEqual(await partage.projetSupprime('p1', false), { restantes: 0, oubliees: false });
});

test('the tab closed while a deletion waits for a sending: offered at the next opening', async () => {
  const fabrique = new IDBFactory();
  // Separate locks: the first tab closes abruptly, releasing its locks before the next visit.
  const { client, partage } = await partageDe(fauxService(), fabrique, fauxLocks());
  let parti;
  const envoye = new Promise((r) => (parti = r));
  client.avant = () => {
    parti();
    return new Promise(() => {});
  };
  partage.creer(projetDe());
  await envoye;
  partage.projetSupprime('p1', true);
  const suivante = (await partageDe(client, fabrique)).partage;
  await assert.doesNotReject(async () => {
    for (let i = 0; i < 50 && (await suivante.restantes()) === 0; i += 1) {
      await new Promise((r) => setTimeout(r, 1));
    }
  });
  assert.equal(await suivante.restantes(), 1);
});

function fauxLocks() {
  const tenus = new Map();
  return {
    async request(nom, options, fn) {
      const opts = typeof options === 'function' ? {} : options;
      const cb = typeof options === 'function' ? options : fn;
      if (opts.ifAvailable) {
        if (tenus.has(nom)) return cb(null);
        tenus.set(nom, true);
        try {
          return await cb({ name: nom });
        } finally {
          tenus.delete(nom);
        }
      }
      while (tenus.has(nom)) await tenus.get(nom);
      let liberer;
      const promesse = new Promise((r) => (liberer = r));
      tenus.set(nom, promesse);
      try {
        return await cb({ name: nom });
      } finally {
        tenus.delete(nom);
        liberer();
      }
    },
  };
}

test('a project deleted in another tab during the sending: pending until the upload finishes, never published', async () => {
  for (const avecCopies of [true, false]) {
    const fabrique = new IDBFactory();
    const locks = fauxLocks();
    const client = fauxService();
    const ouvrir = () => ouvrirCopies(fabrique);
    const un = creerPartage({ client, ouvrir, locks });
    const deux = creerPartage({ client, ouvrir, locks });
    let liberer;
    let parti;
    const envoye = new Promise((r) => (parti = r));
    client.avant = () => {
      parti();
      client.avant = async () => {};
      return new Promise((r) => (liberer = r));
    };
    const envoi = un.creer(projetDe());
    await envoye;
    const bilan = await deux.projetSupprime('p1', avecCopies);
    // While the upload is still in flight, deletion with copies stays pending
    // rather than confirming 0 remaining.
    assert.equal(bilan.restantes, avecCopies ? 1 : 0);
    liberer();
    const resultat = await envoi;
    assert.deepEqual(resultat, { code: 'supprimee', reprise: null });
    // With online deletion, the late 201 copy is deleted immediately on the
    // server and forgotten locally; without it, it stays online but forgotten.
    assert.equal(client.rangees.size, avecCopies ? 0 : 1);
    assert.equal(await deux.restantes(), 0);
    assert.deepEqual(await deux.duProjet('p1'), []);
    // The project is back (its rescue save) and shared again: an ordinary copy.
    const suivant = await deux.creer(projetDe());
    assert.ok(suivant.copie);
    assert.equal(await deux.restantes(), 0);
    assert.equal((await deux.duProjet('p1')).length, 1);
  }
});

test('a late 201 whose immediate cleanup fails stays pending for retry and never shows a link', async () => {
  const fabrique = new IDBFactory();
  const locks = fauxLocks();
  const client = fauxService();
  const ouvrir = () => ouvrirCopies(fabrique);
  const un = creerPartage({ client, ouvrir, locks });
  const deux = creerPartage({ client, ouvrir, locks });
  let liberer;
  let parti;
  const envoye = new Promise((r) => (parti = r));
  client.avant = () => {
    parti();
    client.avant = async () => {};
    return new Promise((r) => (liberer = r));
  };
  const envoi = un.creer(projetDe());
  await envoye;
  const bilan = await deux.projetSupprime('p1', true);
  assert.equal(bilan.restantes, 1);
  // Server accepts the PUT (201), then network drops on the cleanup DELETE.
  const supprimerOriginal = client.supprimer.bind(client);
  client.supprimer = async () => {
    throw new ErreurService('reseau');
  };
  liberer();
  const resultat = await envoi;
  assert.deepEqual(resultat, { code: 'supprimee', reprise: null });
  assert.equal(client.rangees.size, 1);
  assert.equal(await deux.restantes(), 1);
  // Retry once the network is back removes the copy completely.
  client.supprimer = supprimerOriginal;
  assert.deepEqual(await deux.supprimerRestantes(), { restantes: 0 });
  assert.equal(client.rangees.size, 0);
});

test('a lost PUT response followed by 404 keeps the deletion pending until the delayed write is removed', async () => {
  const fabrique = new IDBFactory();
  const locks = fauxLocks();
  const client = fauxService();
  const ouvrir = () => ouvrirCopies(fabrique);
  const un = creerPartage({ client, ouvrir, locks });
  const deux = creerPartage({ client, ouvrir, locks });
  let libererServeur;
  let parti;
  let argsServeur;
  const envoye = new Promise((r) => (parti = r));
  const rangerOriginal = client.ranger.bind(client);
  let premiere = true;
  client.ranger = async (...args) => {
    if (!premiere) throw new ErreurService('reseau');
    premiere = false;
    argsServeur = args;
    parti();
    // Simulate a lost network response on the client while the write is still
    // suspended on the service (not stored yet when DELETE arrives -> 404).
    await new Promise((r) => (libererServeur = r));
    throw new ErreurService('reseau');
  };

  const envoi = un.creer(projetDe());
  await envoye;
  const bilan = await deux.projetSupprime('p1', true);
  assert.equal(bilan.restantes, 1);

  // Client loses the PUT response; immediate cleanup DELETE gets 404 because
  // the suspended write has not hit storage yet. Copy must NOT be forgotten.
  libererServeur();
  const resultat = await envoi;
  assert.deepEqual(resultat, { code: 'supprimee', reprise: null });
  assert.equal(await deux.restantes(), 1);

  // The suspended write now finishes on the service: the copy becomes stored,
  // and because the browser kept it pending, retry deletes it completely.
  await rangerOriginal(...argsServeur);
  assert.equal(client.rangees.size, 1);
  assert.deepEqual(await deux.supprimerRestantes(), { restantes: 0 });
  assert.equal(client.rangees.size, 0);
  assert.equal(await deux.restantes(), 0);
});

test('individual delete and replacement of an unknown-outcome copy tombstone 404 or keep tracking', async () => {
  // 1) Individual delete: when the service accepts tombstoning on 404, a delayed PUT gets 410.
  {
    const client = fauxService();
    const { partage } = await partageDe(client);
    let argsRetardes;
    const rangerReel = client.ranger.bind(client);
    client.ranger = async (...args) => {
      argsRetardes = args;
      throw new ErreurService('reseau');
    };
    assert.equal((await partage.creer(projetDe())).code, 'reseau');
    const [copie] = await partage.duProjet('p1');
    assert.equal(copie.issueInconnue, true);

    client.ranger = rangerReel;
    await partage.supprimer(copie);
    assert.deepEqual(await partage.duProjet('p1'), []);
    await assert.rejects(() => rangerReel(...argsRetardes), { code: 'supprimee' });
    assert.equal(client.rangees.size, 0);
  }

  // 2) Individual delete: if tombstoning after 404 cannot complete, keep tracking the copy.
  {
    const client = fauxService();
    const { partage } = await partageDe(client);
    client.panne = 'reseau';
    assert.equal((await partage.creer(projetDe())).code, 'reseau');
    const [copie] = await partage.duProjet('p1');
    assert.equal(copie.issueInconnue, true);

    client.panne = null;
    client.ranger = async () => {
      throw new ErreurService('plein');
    };
    await assert.rejects(() => partage.supprimer(copie), { code: 'plein' });
    assert.equal((await partage.duProjet('p1')).length, 1);
  }

  // 3) Replacement (`remplacee`): tombstones the old id so a delayed PUT cannot publish it,
  //    and keeps the old waiting copy if tombstoning fails.
  {
    const client = fauxService();
    const { partage } = await partageDe(client);
    let argsRetardes;
    const rangerReel = client.ranger.bind(client);
    client.ranger = async (...args) => {
      argsRetardes = args;
      throw new ErreurService('reseau');
    };
    assert.equal((await partage.creer(projetDe('v1\n'))).code, 'reseau');
    const [ancienne] = await partage.duProjet('p1');
    assert.equal(ancienne.issueInconnue, true);

    client.ranger = async () => {
      throw new ErreurService('plein');
    };
    const refus = await partage.creer(projetDe('v2\n'), { remplacee: ancienne });
    assert.equal(refus.code, 'plein');
    assert.equal((await partage.duProjet('p1'))[0].id, ancienne.id);

    client.ranger = rangerReel;
    const ok = await partage.creer(projetDe('v2\n'), { remplacee: ancienne });
    assert.ok(ok.copie);
    await assert.rejects(() => rangerReel(...argsRetardes), { code: 'supprimee' });
    assert.deepEqual([...client.rangees.keys()], [ok.copie.id]);
  }
});

test('crashed sender tab or legacy waiting entry: deletion blocks a delayed PUT with 410', async () => {
  // 1) Sender tab crashes before PUT finishes (Web Lock released, catch never runs).
  {
    const fabrique = new IDBFactory();
    const client = fauxService();
    const rangerReel = client.ranger.bind(client);
    let argsRetardes;
    let parti;
    const envoye = new Promise((r) => (parti = r));
    client.ranger = async (...args) => {
      argsRetardes = args;
      parti();
      return new Promise(() => {});
    };
    const ouvrir = () => ouvrirCopies(fabrique);
    // Separate lock instance models the crashed sender tab whose locks were freed.
    const un = creerPartage({ client, ouvrir, locks: fauxLocks() });
    un.creer(projetDe());
    await envoye;

    // Waiting entry already carries issueInconnue: true before PUT ever resolved.
    const [attente] = await (await ouvrir()).duProjet('p1');
    assert.equal(attente.etat, 'attente');
    assert.equal(attente.issueInconnue, true);

    client.ranger = rangerReel;
    const deux = creerPartage({ client, ouvrir, locks: fauxLocks() });
    assert.deepEqual(await deux.projetSupprime('p1', true), { restantes: 0, oubliees: true });
    assert.deepEqual(await deux.duProjet('p1'), []);
    await assert.rejects(() => rangerReel(...argsRetardes), { code: 'supprimee' });
    assert.equal(client.rangees.size, 0);
  }

  // 2) Legacy waiting entry without `issueInconnue` is still treated as uncertain.
  {
    const fabrique = new IDBFactory();
    const client = fauxService();
    const preparee = await preparerCopie(projetDe());
    const base = await ouvrirCopies(fabrique);
    await base.garder({
      id: preparee.id,
      slug: preparee.slug,
      jeton: preparee.jeton,
      projet: 'p1',
      creeLe: 1,
      etat: 'attente',
    });
    const deux = creerPartage({ client, ouvrir: () => ouvrirCopies(fabrique), locks: fauxLocks() });
    assert.deepEqual(await deux.projetSupprime('p1', true), { restantes: 0, oubliees: true });
    const empreinteJeton = await empreinte(preparee.jeton);
    await assert.rejects(() => client.ranger(preparee.id, preparee.octets, empreinteJeton), {
      code: 'supprimee',
    });
    assert.equal(client.rangees.size, 0);
  }
});

test('a project deleted in another tab before the network request never publishes a copy', async () => {
  for (const avecCopies of [true, false]) {
    const fabrique = new IDBFactory();
    const client = fauxService();
    let liberer;
    let enPreparation;
    const pret = new Promise((r) => (enPreparation = r));
    const formatLent = {
      async compresser(projet) {
        enPreparation();
        await new Promise((r) => (liberer = r));
        return compresserProjet(projet);
      },
      lire: lireProjetCompresse,
    };
    const ouvrir = () => ouvrirCopies(fabrique);
    const locks = locksPour(fabrique);
    const un = creerPartageBrut({ client, ouvrir, format: formatLent, locks });
    const deux = creerPartage({ client, ouvrir, locks });

    const envoi = un.creer(projetDe());
    await pret;
    await deux.projetSupprime('p1', avecCopies);
    liberer();
    const resultat = await envoi;
    assert.deepEqual(resultat, { code: 'supprimee', reprise: null });
    assert.equal(client.rangees.size, 0, 'nothing was uploaded to the service');
    assert.equal(await deux.restantes(), 0);
    assert.deepEqual(await deux.duProjet('p1'), []);

    // The deletion choice in IndexedDB stayed intact (not erased by the resumed creation).
    const base = await ouvrirCopies(fabrique);
    assert.equal(await base.choixDe('p1'), avecCopies ? 'supprimer' : 'oublier');
  }
});

test('retrying a failed share after the project was deleted in another tab never publishes it', async () => {
  const fabrique = new IDBFactory();
  const client = fauxService();
  client.ranger = () => Promise.reject(new ErreurService('reseau'));
  const un = (await partageDe(client, fabrique)).partage;
  const deux = (await partageDe(client, fabrique)).partage;
  const echec = await un.creer(projetDe());
  assert.equal(echec.code, 'reseau');
  assert.ok(echec.reprise);

  const vraiService = fauxService();
  client.ranger = vraiService.ranger;
  client.supprimer = vraiService.supprimer;
  await deux.projetSupprime('p1', true);
  const reprise = await un.creer(projetDe(), echec.reprise);
  assert.deepEqual(reprise, { code: 'supprimee', reprise: null });
  assert.equal(vraiService.rangees.size, 0);
});

test('an error of the browser is not taken for an answer of the service', async () => {
  const { client, partage } = await partageDe();
  client.ranger = () => Promise.reject(new DOMException('no', 'DataError'));
  assert.equal((await partage.creer(projetDe())).code, 'echec');
});

test('export, copy and rescue save of a shared project hold neither slug nor token', async () => {
  const fabrique = new IDBFactory();
  const { partage } = await partageDe(fauxService(), fabrique);
  const secours = new Map();
  const c = creerControleur({
    ouvrirBase: () => ouvrirStockage(fabrique),
    locks: undefined,
    CanalImpl: undefined,
    fabriqueVerrou: () => ({ initial: Promise.resolve(false), fermer: async () => {} }),
    secours: {
      getItem: (k) => secours.get(k) ?? null,
      setItem: (k, v) => secours.set(k, v),
      removeItem: (k) => secours.delete(k),
      key: (i) => [...secours.keys()][i] ?? null,
      get length() {
        return secours.size;
      },
    },
    persistance: () => {},
  });
  await c.demarrer();
  const { copie } = await partage.creer(c.getEtat().projet);
  c.modifierFichier('main.py', 'x = 2\n');
  c.surDepart();
  const projet = c.getEtat().projet;
  const brut = secours.get(cleSecours(projet.id));
  assert.ok(brut);
  c.ajouterFichier('b.py');
  const zip = unzipSync(pourTelechargement(c.getEtat().projet).octets);
  const exporte = Object.values(zip)
    .map((o) => strFromU8(o))
    .join('\n');
  await c.creerEtOuvrir({ nom: 'Double', fichiers: projet.fichiers });
  await c.arreter();
  const base = await ouvrirStockage(fabrique);
  const enBase = [];
  for (const { id } of await base.lister()) enBase.push(await base.lire(id));
  assert.equal(enBase.length, 2);
  const tout = [brut, exporte, JSON.stringify(enBase)].join('\n');
  for (const secret of [copie.slug, copie.jeton, copie.id]) assert.ok(!tout.includes(secret));
});

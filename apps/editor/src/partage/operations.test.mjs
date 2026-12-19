import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { pourTelechargement } from '../projet/archive.mjs';
import { cleSecours, creerControleur } from '../projet/controleur.mjs';
import { ErreurPartage, lireProjetCompresse } from '../projet/partage.mjs';
import { ouvrirStockage } from '../projet/stockage.mjs';
import { dechiffrer, deriver, empreinte, slugValide } from './chiffrement.mjs';
import { ouvrirCopies } from './copies.mjs';
import {
  creerPartage,
  envoyerCopie,
  preparerCopie,
  supprimerCopie,
  supprimerCopiesDuProjet,
} from './operations.mjs';
import { ErreurService } from './service.mjs';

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
    demandes: [],
    panne: null,
    perdue: false,
    avant: async () => {},
    async ranger(id, octets, empreinteJeton) {
      service.demandes.push(['ranger', id]);
      await service.avant();
      if (service.panne) throw new ErreurService(service.panne);
      const creee = !service.rangees.has(id);
      if (creee) service.rangees.set(id, { octets, empreinteJeton });
      if (service.perdue) throw new ErreurService('reseau');
      return { creee };
    },
    async supprimer(id, jeton) {
      service.demandes.push(['supprimer', id]);
      await service.avant();
      if (service.panne) throw new ErreurService(service.panne);
      const rangee = service.rangees.get(id);
      if (!rangee) throw new ErreurService('introuvable');
      if (rangee.empreinteJeton !== (await empreinte(jeton))) throw new ErreurService('panne');
      service.rangees.delete(id);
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
  assert.deepEqual(pendant, [{ ...attendue, etat: 'attente' }]);
  assert.deepEqual(r, {
    copie: { ...attendue, etat: 'en-ligne' },
    gardee: true,
    dejaEnLigne: false,
  });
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

async function partageDe(client = fauxService(), fabrique = new IDBFactory()) {
  const partage = creerPartage({ client, ouvrir: () => ouvrirCopies(fabrique) });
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

test('a waiting copy sent again later: the project of now, or the copy already there', async () => {
  const { client, partage } = await partageDe();
  client.panne = 'panne';
  await partage.creer(projetDe('ancien = 1\n'));
  client.panne = null;
  let [attente] = await partage.duProjet('p1');
  let r = await partage.creer(projetDe('actuel = 1\n'), { ancienne: attente });
  assert.equal(r.dejaEnLigne, false);
  assert.equal(r.copie.id, attente.id);
  assert.equal((await lire(client, r.copie)).fichiers[0].contenu, 'actuel = 1\n');

  client.perdue = true;
  await partage.creer(projetDe('ancien = 1\n', 'p2'));
  client.perdue = false;
  [attente] = await partage.duProjet('p2');
  r = await partage.creer(projetDe('actuel = 1\n', 'p2'), { ancienne: attente });
  assert.equal(r.dejaEnLigne, true);
  assert.equal(r.copie.creeLe, attente.creeLe);
  assert.equal((await lire(client, r.copie)).fichiers[0].contenu, 'ancien = 1\n');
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
    assert.deepEqual(await fin, { restantes: 0 });
    assert.equal(client.rangees.size, avecCopies ? 0 : 1);
    assert.deepEqual(await partage.duProjet('p1'), []);
  }
});

test('the copies left online after a deletion are offered again, others are not', async () => {
  const { client, partage } = await partageDe();
  await partage.creer(projetDe());
  await partage.creer(projetDe('x = 1\n', 'p2'));
  client.panne = 'panne';
  assert.deepEqual(await partage.projetSupprime('p1', true), { restantes: 1 });
  assert.equal(await partage.restantes(), 1);
  assert.deepEqual(await partage.supprimerRestantes(), { restantes: 1 });
  client.panne = null;
  assert.deepEqual(await partage.supprimerRestantes(), { restantes: 0 });
  assert.equal(await partage.restantes(), 0);
  assert.equal((await partage.duProjet('p2')).length, 1);
  assert.equal(client.rangees.size, 1);
});

test('without storage in the browser: no list, the link is made and it is told', async () => {
  const client = fauxService();
  const partage = creerPartage({ client, ouvrir: () => Promise.reject(new Error('refused')) });
  assert.deepEqual(await partage.duProjet('p1'), []);
  const r = await partage.creer(projetDe());
  assert.equal(r.gardee, false);
  // Still possible while the link is on screen.
  await partage.supprimer(r.copie);
  assert.equal(client.rangees.size, 0);
  assert.deepEqual(await partage.projetSupprime('p1', true), { restantes: 0 });
  assert.equal(await partage.restantes(), 0);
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

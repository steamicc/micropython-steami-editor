import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compresserProjet } from '../projet/partage.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { chiffrer, deriver, tirerSlug } from '@steamicc/partage/chiffrement';
import { avisOuverture, creerOuverture, lireCopie } from './ouverture.mjs';
import { ErreurService } from '@steamicc/partage/service';

const T = TEXTES.partage.ouverture;
const FICHIERS = [{ nom: 'main.py', contenu: 'print("21,5 °C")\n' }];

// The service, in memory. `panne`: the code of the next failures; `avant(id)`:
// waited before every answer.
function fauxClient() {
  const client = {
    copies: new Map(),
    demandes: [],
    panne: null,
    avant: async () => {},
    async lire(id, { signal } = {}) {
      client.demandes.push(id);
      await client.avant(id);
      if (signal?.aborted) throw new ErreurService('annule');
      if (client.panne) throw new ErreurService(client.panne);
      if (!client.copies.has(id)) throw new ErreurService('introuvable');
      return client.copies.get(id);
    },
    async poser(nom = 'Station', fichiers = FICHIERS) {
      const slug = tirerSlug();
      const { id } = await deriver(slug);
      client.copies.set(id, await chiffrer(slug, await compresserProjet({ nom, fichiers })));
      return { hash: `#p=${slug}`, id, slug };
    },
  };
  return client;
}

// --- reading a copy ---

test('a copy is read: the project « (partagé) », asked by its number only', async () => {
  const client = fauxClient();
  const { hash, id, slug } = await client.poser();
  for (const h of [hash, `${hash}.`, `${hash}%20`]) {
    assert.deepEqual(await lireCopie({ hash: h, client }), {
      projet: { nom: 'Station (partagé)', fichiers: FICHIERS },
      ignores: [],
    });
  }
  assert.deepEqual(client.demandes, [id, id, id]);
  assert.ok(!id.includes(slug));
});

test('the files left out are named', async () => {
  const client = fauxClient();
  const slug = tirerSlug();
  const { id } = await deriver(slug);
  const json = JSON.stringify({
    v: 1,
    nom: 'A',
    fichiers: [
      ['main.py', ''],
      ['boot.py', 'x'],
    ],
  });
  const flux = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const octets = new Uint8Array(await new Response(flux).arrayBuffer());
  client.copies.set(id, await chiffrer(slug, octets));
  assert.deepEqual((await lireCopie({ hash: `#p=${slug}`, client })).ignores, ['boot.py']);
});

test('the definitive errors, and those that keep the link', async () => {
  const client = fauxClient();
  for (const n of [21, 23]) {
    const r = await lireCopie({ hash: `#p=${'a'.repeat(n)}`, client });
    assert.deepEqual(r, { erreur: 'incomplet', definitive: true });
  }
  assert.deepEqual(client.demandes, []);
  const { hash, id } = await client.poser();
  for (const [panne, definitive] of [
    ['introuvable', true],
    ['supprimee', true],
    ['trop-grand', true],
    ['reseau', false],
    ['panne', false],
    ['trop', false],
    ['annule', false],
  ]) {
    client.panne = panne;
    assert.deepEqual(await lireCopie({ hash, client }), { erreur: panne, definitive });
  }
  client.panne = null;
  client.copies.set(id, new Uint8Array(40).fill(1));
  assert.deepEqual(await lireCopie({ hash, client }), { erreur: 'illisible', definitive: true });
  client.copies.set(id, new Uint8Array(40).fill(2));
  assert.deepEqual(await lireCopie({ hash, client }), { erreur: 'version', definitive: true });
  // An error of the browser says nothing about the copy.
  client.lire = () => Promise.reject(new TypeError('no'));
  assert.deepEqual(await lireCopie({ hash, client }), { erreur: 'echec', definitive: false });
});

test('a readable encryption of something else than a project is unreadable', async () => {
  const client = fauxClient();
  const slug = tirerSlug();
  const { id } = await deriver(slug);
  client.copies.set(id, await chiffrer(slug, new TextEncoder().encode('not a project')));
  const r = await lireCopie({ hash: `#p=${slug}`, client });
  assert.deepEqual(r, { erreur: 'illisible', definitive: true });
});

test('a copy of too many files is too large, not damaged', async () => {
  const client = fauxClient();
  const slug = tirerSlug();
  const { id } = await deriver(slug);
  const fichiers = Array.from({ length: 51 }, (_, i) => [i ? `f${i}.py` : 'main.py', '']);
  const flux = new Blob([JSON.stringify({ v: 1, nom: 'A', fichiers })])
    .stream()
    .pipeThrough(new CompressionStream('deflate-raw'));
  const octets = new Uint8Array(await new Response(flux).arrayBuffer());
  client.copies.set(id, await chiffrer(slug, octets));
  const r = await lireCopie({ hash: `#p=${slug}`, client });
  assert.deepEqual(r, { erreur: 'trop-grand', definitive: true });
});

test('the service is closed: said, and the link is kept', async () => {
  const r = await lireCopie({ hash: `#p=${tirerSlug()}`, client: null });
  assert.deepEqual(r, { erreur: 'desactive', definitive: false });
});

// --- following the address ---

// The address bar, and a project that opens what it is given.
function montage(client, { enLigne = () => true } = {}) {
  const location = { hash: '', pathname: '/', search: '' };
  const history = {
    state: null,
    replaceState: (_etat, _titre, adresse) => {
      location.hash = adresse.includes('#') ? adresse.slice(adresse.indexOf('#')) : '';
    },
  };
  const ouverture = creerOuverture({ client, location, history, enLigne });
  const ouverts = [];
  return {
    ouverture,
    location,
    ouverts,
    coller(hash) {
      location.hash = hash;
      return ouverture.suivre();
    },
    ouvrir: () =>
      ouverture.ouvrir((projet, { reussi }) => {
        ouverts.push(projet.nom);
        assert.equal(reussi(), true);
      }),
    async attendre(phase) {
      for (let i = 0; i < 500 && ouverture.getEtat()?.phase !== phase; i += 1) {
        await new Promise((r) => setTimeout(r, 1));
      }
      assert.equal(ouverture.getEtat()?.phase, phase);
    },
  };
}

test('the link stays in the address until the project is open', async () => {
  const client = fauxClient();
  const m = montage(client);
  const { hash } = await client.poser();
  assert.equal(m.coller(hash), true);
  assert.equal(m.ouverture.getEtat().phase, 'lecture');
  await m.attendre('lue');
  assert.equal(m.location.hash, hash);
  m.ouvrir();
  assert.deepEqual(m.ouverts, ['Station (partagé)']);
  assert.equal(m.ouverture.getEtat(), null);
  assert.equal(m.location.hash, '');
  // Only once.
  m.ouvrir();
  assert.equal(m.ouverts.length, 1);
});

test('an address without a short link is left alone', async () => {
  const m = montage(fauxClient());
  for (const hash of ['', '#preparer', '#projet=abc']) {
    assert.equal(m.coller(hash), false);
    assert.equal(m.ouverture.getEtat(), null);
    assert.equal(m.location.hash, hash);
  }
});

test('a definitive error takes the link away, another one keeps it and can be tried again', async () => {
  const client = fauxClient();
  const m = montage(client, { enLigne: () => false });
  const { hash } = await client.poser();
  client.panne = 'reseau';
  m.coller(hash);
  await m.attendre('erreur');
  assert.equal(m.ouverture.getEtat().erreur, 'reseau');
  assert.equal(m.location.hash, hash);
  client.panne = null;
  m.ouverture.reessayer();
  await m.attendre('lue');
  m.ouvrir();
  assert.equal(m.location.hash, '');

  client.panne = 'supprimee';
  m.coller(hash);
  await m.attendre('erreur');
  assert.equal(m.location.hash, '');
  m.ouverture.fermer();
  assert.equal(m.ouverture.getEtat(), null);
});

test('no answer while the browser has a network: the service is the one to blame', async () => {
  const client = fauxClient();
  const m = montage(client);
  client.panne = 'reseau';
  m.coller((await client.poser()).hash);
  await m.attendre('erreur');
  assert.equal(m.ouverture.getEtat().erreur, 'panne');
});

test('cancelled: the link is kept, and the late answer opens nothing', async () => {
  const client = fauxClient();
  const m = montage(client);
  const { hash } = await client.poser();
  let liberer;
  client.avant = () => new Promise((r) => (liberer = r));
  m.coller(hash);
  while (!liberer) await new Promise((r) => setTimeout(r));
  m.ouverture.annuler();
  assert.equal(m.ouverture.getEtat().erreur, 'annule');
  liberer();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(m.ouverture.getEtat().erreur, 'annule');
  m.ouvrir();
  assert.deepEqual(m.ouverts, []);
  assert.equal(m.location.hash, hash);
});

test('two links one after the other: only the last one opens, whatever comes first', async () => {
  const client = fauxClient();
  const m = montage(client);
  const un = await client.poser('Un');
  const deux = await client.poser('Deux');
  const liberer = {};
  client.avant = (id) => new Promise((r) => (liberer[id] = r));
  m.coller(un.hash);
  while (!liberer[un.id]) await new Promise((r) => setTimeout(r));
  m.coller(deux.hash);
  while (!liberer[deux.id]) await new Promise((r) => setTimeout(r));
  liberer[deux.id]();
  await m.attendre('lue');
  liberer[un.id]();
  await new Promise((r) => setTimeout(r, 20));
  m.ouvrir();
  assert.deepEqual(m.ouverts, ['Deux (partagé)']);
});

test('another address during the reading: it is given up', async () => {
  const client = fauxClient();
  const m = montage(client);
  for (const suivante of ['#projet=abc', '#preparer', '']) {
    m.coller((await client.poser()).hash);
    m.coller(suivante);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(m.ouverture.getEtat(), null);
    assert.equal(m.location.hash, suivante);
  }
});

test('the project on screen is not left: the link is kept, and the next try works', async () => {
  const client = fauxClient();
  for (const [suite, erreur] of [
    ['annule', 'annule'],
    ['echoue', 'echec'],
  ]) {
    const m = montage(client);
    const { hash } = await client.poser();
    m.coller(hash);
    await m.attendre('lue');
    m.ouverture.ouvrir((_projet, suites) => suites[suite]());
    assert.equal(m.ouverture.getEtat().erreur, erreur);
    assert.equal(m.location.hash, hash);
    m.ouverture.reessayer();
    await m.attendre('lue');
    m.ouvrir();
    assert.equal(m.ouverts.length, 1);
  }
});

test('a link pasted while the question about the first is asked: the first is given up', async () => {
  const client = fauxClient();
  const m = montage(client);
  m.coller((await client.poser('Un')).hash);
  await m.attendre('lue');
  let premier;
  m.ouverture.ouvrir((_projet, suites) => (premier = suites));
  const deux = await client.poser('Deux');
  m.coller(deux.hash);
  assert.equal(premier.signal.aborted, true);
  // What the first one still says changes nothing.
  assert.equal(premier.reussi(), false);
  premier.annule();
  assert.equal(m.ouverture.getEtat().phase, 'lecture');
  assert.equal(m.location.hash, deux.hash);
  await m.attendre('lue');
});

// --- the messages ---

test('the messages: those of the mock-up, a new try only where it can help', () => {
  const de = (erreur, definitive) => avisOuverture({ phase: 'erreur', erreur, definitive });
  assert.equal(avisOuverture(null), null);
  for (const phase of ['lecture', 'lue', 'ouverture']) {
    const avis = avisOuverture({ phase });
    assert.equal(avis.texte, 'Ouverture du projet partagé…');
    // Too late to cancel once the project is changing.
    assert.equal(avis.annulable, phase !== 'ouverture');
  }
  for (const [erreur, definitive, reessayer] of [
    ['reseau', false, true],
    ['panne', false, true],
    ['trop', false, true],
    ['echec', false, true],
    ['annule', false, true],
    ['desactive', false, false],
    ['incomplet', true, false],
    ['supprimee', true, false],
    ['introuvable', true, false],
    ['illisible', true, false],
    ['version', true, false],
    ['trop-grand', true, false],
  ]) {
    const avis = de(erreur, definitive);
    assert.equal(avis.texte, T.erreurs[erreur]);
    assert.ok(avis.texte, erreur);
    assert.equal(avis.reessayer, reessayer, erreur);
    // The text says where the link is whenever it is still there.
    assert.equal(avis.texte.includes('toujours dans l’adresse'), !definitive, erreur);
  }
  // A cancellation was asked for: not an error.
  assert.equal(de('annule', false).erreur, false);
  assert.equal(de('reseau', false).erreur, true);
});

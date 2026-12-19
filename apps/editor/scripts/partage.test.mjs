import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { lireReglagePartage, lireReglagePartageFichier } from './partage.mjs';

const sansAvis = () => {};

const VIDE = { adresse: null, responsable: null, contact: null, joursJournaux: null };
const REMPLI = {
  adresse: 'https://partage.steami.cc',
  responsable: 'Association LetsSTeam',
  contact: 'contact@example.org',
  joursJournaux: 7,
};

test('empty setting: the service is closed', () => {
  assert.equal(lireReglagePartage(VIDE), null);
  assert.equal(lireReglagePartage({ ...VIDE, adresse: '' }), null);
});

test('complete setting is returned as is', () => {
  assert.deepEqual(lireReglagePartage(REMPLI), REMPLI);
});

test('a setting that is not an object is an error', () => {
  for (const v of [undefined, null, [], 'x', 3]) {
    assert.throws(() => lireReglagePartage(v), /object/, String(v));
  }
});

test('an unknown or a missing field is an error that names it', () => {
  assert.throws(() => lireReglagePartage({ ...REMPLI, autre: 1 }), /autre/);
  assert.throws(() => lireReglagePartage({ ...VIDE, adrese: 'x' }), /adrese/);
  const sans = { ...REMPLI };
  delete sans.contact;
  assert.throws(() => lireReglagePartage(sans), /contact/);
  assert.throws(() => lireReglagePartage({}), /adresse/);
});

for (const champ of ['responsable', 'contact', 'joursJournaux']) {
  test(`address without ${champ}: the error names it`, () => {
    assert.throws(() => lireReglagePartage({ ...REMPLI, [champ]: null }), new RegExp(champ));
    assert.throws(() => lireReglagePartage({ ...REMPLI, [champ]: '' }), new RegExp(champ));
  });
}

for (const champ of ['responsable', 'contact', 'joursJournaux']) {
  test(`${champ} without address: the error names the address`, () => {
    assert.throws(() => lireReglagePartage({ ...VIDE, [champ]: REMPLI[champ] }), /adresse/);
  });
}

test('joursJournaux must be a positive integer', () => {
  for (const v of [0, -1, 1.5, '7', NaN, 366, 1000]) {
    assert.throws(() => lireReglagePartage({ ...REMPLI, joursJournaux: v }), /joursJournaux/);
  }
});

test('joursJournaux: 1 and 365 are accepted', () => {
  for (const v of [1, 365]) {
    assert.equal(lireReglagePartage({ ...REMPLI, joursJournaux: v }).joursJournaux, v);
  }
});

test('address: https, or http on localhost only', () => {
  assert.equal(
    lireReglagePartage({ ...REMPLI, adresse: 'http://localhost:8091' }).adresse,
    'http://localhost:8091',
  );
  assert.equal(
    lireReglagePartage({ ...REMPLI, adresse: 'https://localhost:8091' }).adresse,
    'https://localhost:8091',
  );
  for (const a of ['http://partage.steami.cc', 'ftp://partage.steami.cc', 'partage.steami.cc']) {
    assert.throws(() => lireReglagePartage({ ...REMPLI, adresse: a }), /adresse/);
  }
});

test('address: an origin only, without a final slash', () => {
  for (const a of [
    'https://partage.steami.cc/',
    'https://partage.steami.cc/v1',
    'https://partage.steami.cc?x=1',
    'https://partage.steami.cc#x',
    'https://nom:mdp@partage.steami.cc',
    'https://partage.steami.cc ',
    42,
  ]) {
    assert.throws(() => lireReglagePartage({ ...REMPLI, adresse: a }), /adresse/, String(a));
  }
});

test('the file of the setting is read, PARTAGE_REGLAGE replaces it and warns', async () => {
  const dossier = await mkdtemp(join(tmpdir(), 'partage-'));
  try {
    const essai = join(dossier, 'essai.json');
    await writeFile(essai, JSON.stringify(REMPLI));
    const avis = [];
    const env = { PARTAGE_REGLAGE: essai };
    assert.deepEqual(
      lireReglagePartageFichier(env, (m) => avis.push(m)),
      REMPLI,
    );
    assert.equal(avis.length, 1);
    assert.match(avis[0], /PARTAGE_REGLAGE/);
    // A closed setting too: the first site of the e2e tests.
    await writeFile(essai, JSON.stringify(VIDE));
    assert.equal(lireReglagePartageFichier(env, sansAvis), null);
    await writeFile(essai, '{ pas du json');
    assert.throws(() => lireReglagePartageFichier(env, sansAvis), /essai\.json/);
  } finally {
    await rm(dossier, { recursive: true, force: true });
  }
});

// Closed or open: filling it is how the service is opened, it must not break the CI.
test('the pinned file is valid, closed or with its four fields, and read without a warning', () => {
  const epingle = JSON.parse(
    readFileSync(new URL('../epinglage/partage.json', import.meta.url), 'utf8'),
  );
  const avis = [];
  const lu = lireReglagePartageFichier({}, (m) => avis.push(m));
  assert.deepEqual(avis, []);
  if (epingle.adresse === null) assert.equal(lu, null);
  else {
    assert.deepEqual(lu, epingle);
    // http://localhost is for the trials (PARTAGE_REGLAGE).
    assert.match(lu.adresse, /^https:/);
  }
});

test('PARTAGE_REGLAGE is refused in a workflow other than CI', () => {
  const env = (GITHUB_WORKFLOW) => ({
    PARTAGE_REGLAGE: '/nulle/part.json',
    GITHUB_ACTIONS: 'true',
    GITHUB_WORKFLOW,
  });
  for (const w of ['Deploy', 'Release', undefined]) {
    assert.throws(() => lireReglagePartageFichier(env(w), sansAvis), /PARTAGE_REGLAGE/, String(w));
  }
  // CI (the trials) gets past the guard: the error is then about the missing file.
  assert.throws(() => lireReglagePartageFichier(env('CI'), sansAvis), /part\.json: unreadable/);
});

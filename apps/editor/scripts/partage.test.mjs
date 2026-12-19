import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { lireReglagePartage, lireReglagePartageFichier } from './partage.mjs';

const VIDE = { adresse: null, responsable: null, contact: null, joursJournaux: null };
const REMPLI = {
  adresse: 'https://partage.steami.cc',
  responsable: 'Association LetsSTeam',
  contact: 'contact@example.org',
  joursJournaux: 7,
};

test('empty setting: the service is closed', () => {
  assert.equal(lireReglagePartage(VIDE), null);
  assert.equal(lireReglagePartage({}), null);
  assert.equal(lireReglagePartage(undefined), null);
  assert.equal(lireReglagePartage({ ...VIDE, adresse: '' }), null);
});

test('complete setting is returned as is', () => {
  assert.deepEqual(lireReglagePartage(REMPLI), REMPLI);
});

test('an unknown field is ignored, the four are returned', () => {
  assert.deepEqual(lireReglagePartage({ ...REMPLI, autre: 1 }), REMPLI);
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
  for (const v of [0, -1, 1.5, '7', NaN]) {
    assert.throws(() => lireReglagePartage({ ...REMPLI, joursJournaux: v }), /joursJournaux/);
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

test('the file of the setting is read, PARTAGE_REGLAGE replaces it', async () => {
  const dossier = await mkdtemp(join(tmpdir(), 'partage-'));
  try {
    const essai = join(dossier, 'essai.json');
    await writeFile(essai, JSON.stringify(REMPLI));
    assert.deepEqual(lireReglagePartageFichier({ PARTAGE_REGLAGE: essai }), REMPLI);
    // Without the variable: the pinned file, closed in the repository.
    assert.equal(lireReglagePartageFichier({}), null);
    await writeFile(essai, '{ pas du json');
    assert.throws(() => lireReglagePartageFichier({ PARTAGE_REGLAGE: essai }), /essai\.json/);
  } finally {
    await rm(dossier, { recursive: true, force: true });
  }
});

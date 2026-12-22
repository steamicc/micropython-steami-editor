import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AUCUN_GROUPE,
  basculerGroupe,
  groupeOuvert,
  groupesDefaut,
  ouvrirGroupe,
  toutRouvrir,
} from './groupes.mjs';

const INDEX = {
  entrees: [{ cle: 'apprendre' }, { cle: 'explorer' }],
  groupes: [
    { cle: 'ecran', entree: 'explorer' },
    { cle: 'premiers', entree: 'apprendre' },
    { cle: 'bases', entree: 'apprendre' },
  ],
};
const DEFAUT = groupesDefaut(INDEX);

test('at first only the first group of the first entry is open', () => {
  const ouverts = ['apprendre', 'premiers', 'bases', 'explorer', 'ecran'].filter((cle) =>
    groupeOuvert(DEFAUT, cle, false),
  );
  assert.deepEqual(ouverts, ['apprendre', 'premiers']);
  assert.equal(groupeOuvert(AUCUN_GROUPE, 'apprendre', false), false);
});

test('a group opens and closes, without touching the original nor the others', () => {
  const ouvert = basculerGroupe(DEFAUT, 'ecran', false);
  assert.equal(groupeOuvert(ouvert, 'ecran', false), true);
  assert.equal(groupeOuvert(ouvert, 'premiers', false), true);
  assert.equal(groupeOuvert(DEFAUT, 'ecran', false), false);
  assert.equal(groupeOuvert(basculerGroupe(ouvert, 'ecran', false), 'ecran', false), false);
});

test('during a search every group is open, and one can be closed', () => {
  assert.equal(groupeOuvert(DEFAUT, 'ecran', true), true);
  const ferme = basculerGroupe(DEFAUT, 'ecran', true);
  assert.equal(groupeOuvert(ferme, 'ecran', true), false);
  assert.equal(groupeOuvert(ferme, 'io', true), true);
  assert.equal(groupeOuvert(basculerGroupe(ferme, 'ecran', true), 'ecran', true), true);
});

test('what a search closes or opens changes nothing outside the search', () => {
  const ouvert = basculerGroupe(DEFAUT, 'ecran', false);
  const apres = basculerGroupe(basculerGroupe(ouvert, 'ecran', true), 'io', true);
  assert.equal(groupeOuvert(apres, 'ecran', false), true);
  assert.equal(groupeOuvert(apres, 'io', false), false);
});

test('another search opens every group found again', () => {
  const ferme = basculerGroupe(basculerGroupe(DEFAUT, 'ecran', false), 'io', true);
  const apres = toutRouvrir(ferme);
  assert.equal(groupeOuvert(apres, 'io', true), true);
  assert.equal(groupeOuvert(apres, 'ecran', false), true);
});

test('the entry and the group of an example asked for open, or stay open', () => {
  const apres = ouvrirGroupe(DEFAUT, { cle: 'ecran', entree: 'explorer' });
  for (const cle of ['explorer', 'ecran', 'apprendre', 'premiers']) {
    assert.equal(groupeOuvert(apres, cle, false), true, cle);
  }
  assert.equal(ouvrirGroupe(apres, { cle: 'ecran', entree: 'explorer' }), apres);
});

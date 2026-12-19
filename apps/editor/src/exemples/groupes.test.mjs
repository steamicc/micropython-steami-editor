import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLE_DEBUT } from './catalogue.mjs';
import {
  GROUPES_DEFAUT,
  basculerGroupe,
  groupeOuvert,
  ouvrirGroupe,
  toutRouvrir,
} from './groupes.mjs';

test('at first only the starting section is open', () => {
  assert.equal(groupeOuvert(GROUPES_DEFAUT, CLE_DEBUT, false), true);
  assert.equal(groupeOuvert(GROUPES_DEFAUT, 'ecran', false), false);
});

test('a group opens and closes, without touching the original nor the others', () => {
  const ouvert = basculerGroupe(GROUPES_DEFAUT, 'ecran', false);
  assert.equal(groupeOuvert(ouvert, 'ecran', false), true);
  assert.equal(groupeOuvert(ouvert, CLE_DEBUT, false), true);
  assert.equal(groupeOuvert(GROUPES_DEFAUT, 'ecran', false), false);
  assert.equal(groupeOuvert(basculerGroupe(ouvert, 'ecran', false), 'ecran', false), false);
});

test('during a search every group is open, and one can be closed', () => {
  assert.equal(groupeOuvert(GROUPES_DEFAUT, 'ecran', true), true);
  const ferme = basculerGroupe(GROUPES_DEFAUT, 'ecran', true);
  assert.equal(groupeOuvert(ferme, 'ecran', true), false);
  assert.equal(groupeOuvert(ferme, 'io', true), true);
  assert.equal(groupeOuvert(basculerGroupe(ferme, 'ecran', true), 'ecran', true), true);
});

test('what a search closes or opens changes nothing outside the search', () => {
  const ouvert = basculerGroupe(GROUPES_DEFAUT, 'ecran', false);
  const apres = basculerGroupe(basculerGroupe(ouvert, 'ecran', true), 'io', true);
  assert.equal(groupeOuvert(apres, 'ecran', false), true);
  assert.equal(groupeOuvert(apres, 'io', false), false);
});

test('another search opens every group found again', () => {
  const ferme = basculerGroupe(basculerGroupe(GROUPES_DEFAUT, 'ecran', false), 'io', true);
  const apres = toutRouvrir(ferme);
  assert.equal(groupeOuvert(apres, 'io', true), true);
  assert.equal(groupeOuvert(apres, 'ecran', false), true);
});

test('the group of an example asked for opens, or stays open', () => {
  const apres = ouvrirGroupe(GROUPES_DEFAUT, 'ecran');
  assert.equal(groupeOuvert(apres, 'ecran', false), true);
  assert.equal(groupeOuvert(apres, CLE_DEBUT, false), true);
  assert.equal(ouvrirGroupe(apres, 'ecran'), apres);
});

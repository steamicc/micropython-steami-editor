import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fermesApres, messageAffiche } from './messages.mjs';

test('no message: nothing shown', () => {
  assert.equal(messageAffiche({}), null);
});

test('one message at a time, the most important first', () => {
  const tous = {
    conseil: true,
    lectureSeule: true,
    erreur: true,
    conflit: true,
    avis: true,
  };
  assert.equal(messageAffiche(tous), 'conflit');
  assert.equal(messageAffiche({ ...tous, conflit: false }), 'erreur');
  assert.equal(messageAffiche({ ...tous, conflit: false, erreur: false }), 'avis');
  assert.equal(messageAffiche({ conseil: true, lectureSeule: true }), 'lectureSeule');
  assert.equal(messageAffiche({ conseil: true }), 'conseil');
});

const CAUSES = { lectureSeule: true, etatEnregistrement: 'erreur', idProjet: 'a' };

test('a closed save error stays closed while saves keep failing', () => {
  const fermes = { lectureSeule: false, erreur: true };
  const attente = { ...CAUSES, etatEnregistrement: 'enAttente' };
  assert.deepEqual(fermesApres(fermes, CAUSES, attente), fermes);
  assert.deepEqual(fermesApres(fermes, attente, CAUSES), fermes);
});

test('a closed save error comes back after a save that worked, or in another project', () => {
  const fermes = { lectureSeule: false, erreur: true };
  assert.equal(
    fermesApres(fermes, CAUSES, { ...CAUSES, etatEnregistrement: 'enregistre' }).erreur,
    false,
  );
  assert.equal(fermesApres(fermes, CAUSES, { ...CAUSES, idProjet: 'b' }).erreur, false);
});

test('a closed read-only notice comes back when the project is read-only again', () => {
  const fermes = { lectureSeule: true, erreur: false };
  assert.equal(
    fermesApres(fermes, CAUSES, { ...CAUSES, etatEnregistrement: 'enAttente' }).lectureSeule,
    true,
  );
  const libre = { ...CAUSES, lectureSeule: false };
  const apres = fermesApres(fermes, CAUSES, libre);
  assert.equal(apres.lectureSeule, false);
  assert.equal(fermesApres(apres, libre, CAUSES).lectureSeule, false);
});

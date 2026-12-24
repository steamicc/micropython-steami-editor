import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fermesApres, premierMessage } from './messages.mjs';

test('no message: nothing shown', () => {
  assert.equal(premierMessage({}), null);
  assert.equal(premierMessage({ avis: null, erreur: false, conseil: undefined }), null);
});

test('one message at a time, the most important first, with its own way to close', () => {
  const restent = {};
  for (const cle of ['conseil', 'avis', 'lectureSeule', 'exemple', 'info', 'ouverture', 'conflit'])
    restent[cle] = { fermer: () => delete restent[cle] };
  restent.lien = { avis: { texte: 'x' }, fermer: () => delete restent.lien };
  restent.erreur = { fermer: () => delete restent.erreur };
  const vus = [];
  for (let message = premierMessage(restent); message; message = premierMessage(restent)) {
    vus.push(message.cle);
    if (message.cle === 'lien') assert.deepEqual(message.avis, { texte: 'x' });
    message.fermer();
  }
  // The work at stake, then the short messages, then what lasts.
  assert.deepEqual(vus, [
    ...['conflit', 'erreur'],
    ...['avis', 'ouverture', 'info', 'lien', 'exemple'],
    ...['lectureSeule', 'conseil'],
  ]);
});

test('a message that nobody has put in the order is a mistake of ours', () => {
  assert.throws(() => premierMessage({ nouveau: {} }), /nouveau/);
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

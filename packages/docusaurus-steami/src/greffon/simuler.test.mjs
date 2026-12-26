import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { lireSimulation } from '../simuler/cadre.mjs';
import greffon from './simuler.cjs';

const { pourSimuler, refusSimuler, chargerLecture, direSimulation } = greffon;

test('refusSimuler : une consigne, une barre de boutons, et pas norun', () => {
  const consigne = 'Voir.';
  assert.equal(refusSimuler({ run: true }), null);
  assert.equal(refusSimuler({ simuler: true, consigne, run: true }), null);
  assert.equal(refusSimuler({ simuler: true, consigne }, { avecBarre: true }), null);
  assert.match(refusSimuler({ simuler: true, run: true }), /demande une consigne/);
  assert.match(refusSimuler({ simuler: true, consigne: '', run: true }), /demande une consigne/);
  assert.match(refusSimuler({ consigne, run: true }), /va avec `simuler`/);
  assert.match(refusSimuler({ simuler: true, consigne, norun: true }), /se contredisent/);
  assert.match(refusSimuler({ simuler: true, consigne }), /demande aussi `run`/);
});

test('pourSimuler : la marque ou sa consigne seule, pour la refuser', () => {
  assert.equal(pourSimuler({ run: true }), false);
  assert.equal(pourSimuler({ simuler: true }), true);
  assert.equal(pourSimuler({ consigne: '' }), true);
});

test('chargerLecture et direSimulation : l’outil de l’archive, main.py en tête', async (t) => {
  const racine = await mkdtemp(path.join(tmpdir(), 'greffon-'));
  t.after(() => rm(racine, { recursive: true }));
  await assert.rejects(chargerLecture(racine), /steami-recuperer-demo/);

  const dossier = path.join(racine, '.external/steami-demo/outils');
  await mkdir(dossier, { recursive: true });
  await writeFile(
    path.join(dossier, 'lecture.mjs'),
    'export const lireProgramme = (fichiers) => ({ noms: fichiers.map(({ nom }) => nom) });\n',
  );
  const lireProgramme = await chargerLecture(racine);
  const fichiers = [{ nom: 'aide.py', contenu: 'X = 1' }];
  const texte = direSimulation({ consigne: 'Voir.', code: 'import aide', fichiers, lireProgramme });
  // Ce que relit le composant.
  assert.deepEqual(lireSimulation(texte), {
    consigne: 'Voir.',
    lecture: { noms: ['main.py', 'aide.py'] },
  });
});

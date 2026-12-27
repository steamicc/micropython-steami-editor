// « Ouvrir dans STeaMi Python » of the wikis: their links are made at build time by
// @steamicc/docusaurus-steami, which writes the format of partage.mjs on its own. The editor must
// open them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as greffon from '../../../../packages/docusaurus-steami/src/greffon/projet-editeur.cjs';
import { lienProjet } from '../../../../packages/docusaurus-steami/src/essayer-micropython/logique.mjs';
import { LIMITE_LIEN, decoderPartage } from './partage.mjs';
import { LONGUEUR_MAX_NOM } from './projet.mjs';

const ouvrir = (projet) => decoderPartage(new URL(lienProjet(projet)).hash);

test('the editor opens a link of the wiki: name, program, other files', async () => {
  const code = "print('Température : 21 °C 🌡')\n";
  const annexe = { nom: 'capteurs.py', contenu: 'SEUIL = 3\n' };
  assert.deepEqual(await ouvrir(greffon.encoderProjet('Lire l’été', code, [annexe])), {
    nom: 'Lire l’été',
    fichiers: [{ nom: 'main.py', contenu: code }, annexe],
    ignores: [],
  });
});

test('a long title of a page is cut to a name that the editor takes', async () => {
  const { nom } = await ouvrir(greffon.encoderProjet('n'.repeat(300), 'x = 1'));
  assert.equal(nom, 'n'.repeat(LONGUEUR_MAX_NOM));
});

test('the same limits as the editor', () => {
  assert.equal(greffon.LIMITE_LIEN, LIMITE_LIEN);
  assert.equal(greffon.LONGUEUR_MAX_NOM, LONGUEUR_MAX_NOM);
});

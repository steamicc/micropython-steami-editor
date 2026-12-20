import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEXTES } from '../textes/fr.mjs';
import { avertissementBref, avisCopie, projetApercu, refusEssai } from './apercu.mjs';

const FICHIERS = [{ nom: 'main.py', contenu: 'x = 1' }];

test('the project of a preview: an id of no project, the title, the confirmation if any', () => {
  const exemple = { id: 'ecran/montre', titre: 'La montre' };
  assert.deepEqual(projetApercu(exemple, FICHIERS), {
    id: 'exemple:ecran/montre',
    nom: 'La montre',
    fichiers: FICHIERS,
  });
  assert.equal(
    projetApercu({ ...exemple, confirmation: 'Efface tout' }, FICHIERS).confirmation,
    'Efface tout',
  );
});

test('an example that cannot be tried: a sentence for each reason, nothing otherwise', () => {
  assert.equal(refusEssai({ essai: 'taille' }, 'carte'), TEXTES.exempleSansEssai.taille);
  assert.equal(refusEssai({}, 'carte'), null);
});

test('files too large for the board only can be tried in the simulator', () => {
  assert.equal(refusEssai({ essai: 'taille' }, 'simulateur'), null);
  assert.equal(avertissementBref({ essai: 'taille' }, 'simulateur'), null);
  const deux = { essai: 'taille', revisions: ['V1a'] };
  assert.equal(
    avertissementBref(deux, 'simulateur'),
    TEXTES.exempleAvertissementBref(deux.revisions),
  );
  assert.equal(refusEssai({ essai: 'nouveau' }, 'simulateur'), TEXTES.exempleSansEssaiAutre);
});

test('a reason added after this page was opened refuses the try as well', () => {
  for (const essai of ['nouveau', 'jacdac', 'toString', '']) {
    assert.equal(refusEssai({ essai }, 'carte'), TEXTES.exempleSansEssaiAutre, essai);
    assert.equal(avertissementBref({ essai }), TEXTES.exempleSansEssaiAutreBref, essai);
  }
  assert.ok(TEXTES.exempleSansEssaiAutre && TEXTES.exempleSansEssaiAutreBref);
});

test('the notice of a copy goes back to the project left, only if the browser has it', () => {
  const vus = [];
  const projets = [
    { id: 'b', nom: 'La montre' },
    { id: 'a', nom: 'Mon projet' },
  ];
  const avis = avisCopie({
    nom: 'La montre',
    quitte: 'a',
    projets,
    revenir: (id) => vus.push(id),
  });
  assert.equal(avis.texte, TEXTES.exempleCopie('La montre', 'Mon projet'));
  assert.equal(avis.action.libelle, TEXTES.exempleRevenir('Mon projet'));
  avis.action.executer();
  assert.deepEqual(vus, ['a']);

  // Left without being saved, or no storage: nothing to go back to.
  const seul = avisCopie({ nom: 'La montre', quitte: 'a', projets: [], revenir: () => {} });
  assert.equal(seul.texte, TEXTES.exempleCopieSeule('La montre'));
  assert.equal(seul.action, undefined);
});

test('what must be known before a try has a short form, for each reason', () => {
  for (const essai of Object.keys(TEXTES.exempleSansEssai)) {
    assert.ok(TEXTES.exempleSansEssaiBref[essai], essai);
    assert.equal(avertissementBref({ essai }), TEXTES.exempleSansEssaiBref[essai]);
  }
  assert.equal(avertissementBref({ revisions: ['V1a', 'V1b'] }), 'Carte V1a ou V1b seulement');
  assert.equal(avertissementBref({}), null);
});

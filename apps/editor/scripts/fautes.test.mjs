import assert from 'node:assert/strict';
import test from 'node:test';
import { fausseApi } from '../src/reference/fausseApi.mjs';
import { completerApi } from '../src/reference/micropython.mjs';
import { glisserFautes } from './fautes.mjs';

const api = completerApi(fausseApi());
const CONTENU =
  'from steami import Led, Screen\nled = Led()\necran = Screen()\nled.on(Led.RED)\necran.title("a")\necran.compte = 3\necran.show()\n';
const projets = [{ fichiers: [{ nom: 'main.py', contenu: CONTENU }] }];

test('the same mistakes for the same seed', () => {
  const une = glisserFautes(projets, api, { graine: 3 });
  assert.ok(une.length > 2);
  assert.deepEqual(glisserFautes(projets, api, { graine: 3 }), une);
  assert.notDeepEqual(glisserFautes(projets, api, { graine: 4 }), une);
});

test('one letter of one name after a dot, that the program does not give', () => {
  for (const { fichier, contenu, nom, mis, fichiers } of glisserFautes(projets, api)) {
    assert.equal(fichier, 'main.py');
    assert.notEqual(mis, nom);
    assert.ok(['title', 'show', 'RED'].includes(nom), nom);
    assert.ok(Math.abs(mis.length - nom.length) <= 1);
    assert.equal(contenu.replace(`.${mis}`, `.${nom}`), CONTENU);
    assert.equal(fichiers.find((f) => f.nom === fichier).contenu, contenu);
  }
});

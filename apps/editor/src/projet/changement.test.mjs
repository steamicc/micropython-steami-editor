import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEXTES } from '../textes/fr.mjs';
import { creerChangement } from './changement.mjs';

const ECHEC = { texte: TEXTES.operationEchouee, erreur: true };

// reponses: what the controller answers, in turn; an Error is thrown.
function monter(...reponses) {
  const appels = [];
  const messages = [];
  const suivi = [];
  const repondre = (nom) => async (cible, options) => {
    appels.push([nom, cible, options]);
    const r = reponses.shift();
    if (r instanceof Error) throw r;
    return typeof r === 'function' ? r() : r;
  };
  const changement = creerChangement({
    ouvrirProjet: repondre('ouvrir'),
    creerEtOuvrir: repondre('creer'),
    dire: (m) => messages.push(m),
  });
  const note = (nom) => () => suivi.push(nom);
  const suites = {
    apres: note('apres'),
    siAnnule: note('annule'),
    siEchec: note('echec'),
    siOccupe: note('occupe'),
  };
  return { changement, appels, messages, suivi, suites };
}

test('a project is opened or made, then what follows is done', async () => {
  const { changement, appels, messages, suivi, suites } = monter('ok', 'ok', 'ok');
  const nouveau = { nom: 'Exemple', fichiers: [] };
  await changement.ouvrir('a', suites);
  await changement.creer(nouveau, suites);
  await changement.creer();
  assert.deepEqual(appels, [
    ['ouvrir', 'a', {}],
    ['creer', nouveau, {}],
    ['creer', undefined, {}],
  ]);
  assert.deepEqual(suivi, ['apres', 'apres']);
  assert.deepEqual(messages, []);
  assert.equal(changement.getEtat(), null);
});

test('work that is not saved: nothing is left before the answer', async () => {
  const { changement, appels, suivi, suites } = monter('bloque', 'ok');
  let avertis = 0;
  const partir = changement.abonner(() => (avertis += 1));
  await changement.ouvrir('a', suites);
  assert.deepEqual(changement.getEtat(), { question: true });
  assert.equal(changement.getEtat(), changement.getEtat(), 'the same object for React');
  assert.deepEqual(suivi, []);
  assert.equal(avertis, 1);

  await changement.quitter();
  assert.equal(changement.getEtat(), null);
  assert.deepEqual(appels[1], ['ouvrir', 'a', { quitterSansEnregistrer: true }]);
  assert.deepEqual(suivi, ['apres']);
  assert.equal(avertis, 2);
  partir();
});

test('staying tells it, opens nothing, and an answer counts once', async () => {
  const { changement, appels, suivi, suites } = monter('bloque');
  await changement.creer(undefined, suites);
  changement.rester();
  changement.rester();
  await changement.quitter();
  assert.equal(changement.getEtat(), null);
  assert.deepEqual(suivi, ['annule']);
  assert.equal(appels.length, 1);
});

test('a failure, a project that is gone, a change under way: each is told', async () => {
  const { changement, messages } = monter(new Error('base'), 'absent', 'occupe');
  await changement.ouvrir('a');
  await changement.ouvrir('a');
  await changement.ouvrir('a');
  assert.deepEqual(messages, [ECHEC, { texte: TEXTES.projetIntrouvable, erreur: true }, ECHEC]);
});

test('the caller may tell a failure and a change under way in its own way', async () => {
  const { changement, messages, suivi, suites } = monter(new Error('base'), 'occupe', 'occupe');
  await changement.creer(undefined, suites);
  await changement.creer(undefined, suites);
  await changement.creer(undefined, { siEchec: suites.siEchec });
  assert.deepEqual(suivi, ['echec', 'occupe', 'echec']);
  assert.deepEqual(messages, []);
});

test('after the answer too, what happens is told', async () => {
  const { changement, messages, suivi, suites } = monter(
    'bloque',
    new Error('base'),
    'bloque',
    'occupe',
    'bloque',
    'absent',
  );
  for (let i = 0; i < 3; i += 1) {
    await changement.ouvrir('a', suites);
    await changement.quitter();
  }
  assert.deepEqual(suivi, ['echec', 'occupe']);
  assert.deepEqual(messages, [{ texte: TEXTES.projetIntrouvable, erreur: true }]);
  assert.equal(changement.getEtat(), null);
});

test('given up: nothing is opened, or the question goes away without an answer', async () => {
  const { changement, appels, suivi, suites } = monter('bloque');
  await changement.creer(undefined, { ...suites, signal: AbortSignal.abort() });
  assert.equal(appels.length, 0);

  const controleur = new AbortController();
  await changement.creer(undefined, { ...suites, signal: controleur.signal });
  assert.deepEqual(changement.getEtat(), { question: true });
  controleur.abort();
  assert.equal(changement.getEtat(), null);
  assert.deepEqual(suivi, []);
});

test('given up while the controller works: no question', async () => {
  const controleur = new AbortController();
  const { changement, suites } = monter(() => {
    controleur.abort();
    return 'bloque';
  });
  await changement.creer(undefined, { ...suites, signal: controleur.signal });
  assert.equal(changement.getEtat(), null);
});

test('a question replaced by another: giving up the first leaves the second', async () => {
  const { changement, appels, suites } = monter('bloque', 'bloque', 'ok');
  const premier = new AbortController();
  await changement.creer({ nom: '1' }, { ...suites, signal: premier.signal });
  await changement.ouvrir('b', suites);
  premier.abort();
  assert.deepEqual(changement.getEtat(), { question: true });
  await changement.quitter();
  assert.deepEqual(appels[2], ['ouvrir', 'b', { quitterSansEnregistrer: true }]);
});

test('once given up, the answers do nothing', async () => {
  const controleur = new AbortController();
  const { changement, appels, suivi, suites } = monter('bloque');
  await changement.creer(undefined, { ...suites, signal: controleur.signal });
  controleur.abort();
  changement.rester();
  await changement.quitter();
  assert.equal(appels.length, 1);
  assert.deepEqual(suivi, []);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TEXTE_REMPLACE,
  adresseSimulateur,
  cadrePossible,
  creerChoix,
  creerCompilateur,
  lienMakeCode,
  questionAvantEnvoi,
} from './makecode.mjs';

test('adresses de MakeCode', () => {
  assert.equal(
    lienMakeCode('bases/et-ou-non'),
    'https://makecode.steami.cc/#example:/examples/bases-et-ou-non',
  );
  assert.match(adresseSimulateur('a = "&?"'), /&code=a%20%3D%20%22%26%3F%22$/);
});

test('creerChoix : MakeCode par défaut, choix gardé et annoncé', () => {
  const garde = new Map();
  const localStorage = { getItem: (c) => garde.get(c) ?? null, setItem: (c, v) => garde.set(c, v) };
  const choix = creerChoix({ localStorage });
  assert.equal(choix.editeur, 'makecode');
  let appels = 0;
  const quitter = choix.abonner(() => (appels += 1));
  choix.choisir('vittascience');
  quitter();
  choix.choisir('vittascience');
  assert.equal(appels, 1);
  assert.equal(creerChoix({ localStorage }).editeur, 'vittascience');
});

test('creerChoix : sans stockage, le choix vaut pour la page', () => {
  const fenetre = {
    get localStorage() {
      throw new Error('refusé');
    },
  };
  const choix = creerChoix(fenetre);
  assert.equal(choix.editeur, 'makecode');
  choix.choisir('vittascience');
  assert.equal(choix.editeur, 'vittascience');
});

test('cadrePossible : refusé seulement dans une page isolée sans credentialless', () => {
  const page = (isolee, proto) => ({
    crossOriginIsolated: isolee,
    HTMLIFrameElement: { prototype: proto },
  });
  assert.equal(cadrePossible(page(false, {})), true);
  assert.equal(cadrePossible(page(true, { credentialless: false })), true);
  assert.equal(cadrePossible(page(true, {})), false);
});

test('questionAvantEnvoi : MicroPython effacé dit une fois, le programme chaque fois', () => {
  assert.equal(questionAvantEnvoi(undefined, false), TEXTE_REMPLACE);
  assert.equal(questionAvantEnvoi(undefined, true), undefined);
  assert.equal(questionAvantEnvoi('Efface.', false), `Efface. ${TEXTE_REMPLACE}`);
  assert.equal(questionAvantEnvoi('Efface.', true), 'Efface.');
});

// Une page dont les cadres répondent comme compile.html. repondre(message) rend la réponse, ou rien.
function fausseFenetre(repondre) {
  const ecouteurs = new Set();
  const envoyer = (source, data) => [...ecouteurs].forEach((fn) => fn({ source, data }));
  const cadres = [];
  return {
    cadres,
    envoyer,
    setTimeout: (...a) => setTimeout(...a),
    clearTimeout: (...a) => clearTimeout(...a),
    addEventListener: (_, fn) => ecouteurs.add(fn),
    removeEventListener: (_, fn) => ecouteurs.delete(fn),
    document: {
      createElement: () => {
        const cadre = { remove: () => (cadre.retire = true) };
        cadre.contentWindow = {
          postMessage(message) {
            const reponse = repondre(message);
            if (reponse) queueMicrotask(() => envoyer(cadre.contentWindow, reponse));
          },
        };
        return cadre;
      },
      body: {
        append(cadre) {
          cadres.push(cadre);
          queueMicrotask(() => envoyer(cadre.contentWindow, { type: 'steami-compile-ready' }));
        },
      },
    },
  };
}
const compile = ({ id, code }) => ({ type: 'steami-compiled', id, hex: `:${code}` });

test('creerCompilateur : un seul cadre, et à chacun sa réponse', async () => {
  const fenetre = fausseFenetre(compile);
  const compiler = creerCompilateur({ fenetre });
  assert.deepEqual(await Promise.all([compiler('a'), compiler('b')]), [':a', ':b']);
  assert.equal(await compiler('c'), ':c');
  assert.equal(fenetre.cadres.length, 1);
  assert.equal(fenetre.cadres[0].credentialless, true);
});

test('creerCompilateur : une erreur de compilation est dite', async () => {
  const fenetre = fausseFenetre(({ id }) => ({ type: 'steami-compiled', id, error: 'cassé' }));
  await assert.rejects(creerCompilateur({ fenetre })('a'), /n’a pas pu compiler.*cassé/);
});

test('creerCompilateur : un message d’une autre source ne compte pas', async () => {
  const fenetre = fausseFenetre((message) => {
    fenetre.envoyer({}, { type: 'steami-compiled', id: message.id, hex: ':faux' });
    return compile(message);
  });
  assert.equal(await creerCompilateur({ fenetre })('a'), ':a');
});

test('creerCompilateur : après un silence, le cadre est refait', async () => {
  let muet = true;
  const fenetre = fausseFenetre((message) => (muet ? null : compile(message)));
  const compiler = creerCompilateur({ fenetre, attente: 20 });
  await assert.rejects(compiler('a'), /ne répond pas/);
  assert.equal(fenetre.cadres[0].retire, true);
  muet = false;
  assert.equal(await compiler('a'), ':a');
  assert.equal(fenetre.cadres.length, 2);
});

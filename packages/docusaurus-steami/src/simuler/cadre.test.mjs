import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defilement, direProgramme, direTheme, lireMessage, lireSimulation } from './cadre.mjs';

test('lireMessage : seulement la page de démo du cadre, sur le même site', () => {
  const cadre = {};
  const location = { origin: 'https://wiki' };
  const lire = (data, { origin = location.origin, source = cadre } = {}) =>
    lireMessage({ data, origin, source }, { cadre, location });
  const prete = { type: 'steami-demo:prete', contrat: 1, isolation: 'ok' };
  assert.deepEqual(lire(prete), { type: 'prete' });
  assert.equal(lire(prete, { origin: 'https://ailleurs' }), null);
  assert.equal(lire(prete, { source: {} }), null);
  assert.equal(lire(null), null);
  assert.equal(lire({ type: 'steami-demo:etat', etat: 'marche' }), null);
  // Une page d'un autre contrat ne comprendrait pas le programme.
  assert.deepEqual(lire({ ...prete, contrat: 2 }), { type: 'echec', code: 'contrat' });
  assert.deepEqual(lire({ type: 'steami-demo:echec', code: 'isolation' }), {
    type: 'echec',
    code: 'isolation',
  });
});

test('lireMessage : sans cadre, rien ne vient de lui', () => {
  const location = { origin: 'https://wiki' };
  const message = { data: { type: 'steami-demo:prete' }, origin: 'https://wiki', source: null };
  assert.equal(lireMessage(message, { cadre: undefined, location }), null);
});

test('direProgramme et direTheme : le contrat 1, main.py en tête, le thème traduit', () => {
  const lecture = { capteurs: [] };
  const annexes = [{ nom: 'aide.py', contenu: 'X = 1' }];
  assert.deepEqual(
    direProgramme({
      ...{ id: 'a', code: 'import aide', fichiers: annexes, theme: 'dark', clavier: true },
      simulation: { consigne: 'Voir.', lecture },
    }),
    {
      type: 'steami-demo:programme',
      contrat: 1,
      id: 'a',
      fichiers: [{ nom: 'main.py', contenu: 'import aide' }, ...annexes],
      lecture,
      consigne: 'Voir.',
      theme: 'sombre',
      clavier: true,
    },
  );
  assert.deepEqual(direTheme('light'), { type: 'steami-demo:theme', theme: 'clair' });
});

test('lireSimulation : l’attribut du bloc, null s’il manque ou est illisible', () => {
  assert.deepEqual(lireSimulation('{"consigne":"Voir."}'), { consigne: 'Voir.' });
  assert.equal(lireSimulation(undefined), null);
  assert.equal(lireSimulation('{'), null);
});

test('defilement : la barre garde sa place si le cadre est entier à l’écran', () => {
  // haut : du bloc ; debut : du cadre dans le bloc ; libre : sous ce qui reste collé en haut.
  const commun = { debut: 55, hauteur: 470, fenetre: 800, libre: 115 };
  assert.equal(defilement({ ...commun, haut: 200, voulu: 200 }), 0);
  // Au retour du rechargement : revenir où elle était.
  assert.equal(defilement({ ...commun, haut: 700, voulu: 150 }), 550);
});

test('defilement : le strict nécessaire si le cadre dépasse, son début d’abord', () => {
  const commun = { debut: 55, hauteur: 470, fenetre: 800, libre: 115 };
  // Barre en bas de la fenêtre : le cadre remonte jusqu'à y tenir.
  assert.equal(defilement({ ...commun, haut: 700, voulu: 700 }), 700 - (800 - 55 - 470));
  // Barre collée au milieu d'un long programme : le cadre s'ouvre au début du bloc.
  assert.equal(defilement({ ...commun, haut: -900, voulu: -900 }), -960);
  // Fenêtre trop basse pour le cadre.
  assert.equal(defilement({ ...commun, fenetre: 500, haut: 200, voulu: 200 }), 140);
});

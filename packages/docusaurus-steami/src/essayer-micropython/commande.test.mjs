import assert from 'node:assert/strict';
import { test } from 'node:test';
import { creerSession } from '@steamicc/board-connection/deroulement';
import {
  codeCommande,
  commander,
  echo,
  etatSaisie,
  nettoyerTrace,
  suiteDeBloc,
} from './commande.mjs';

const CONNECTEE = { connectee: true, occupee: false, connexion: false };

// Une session dont le programme vient de finir, et une carte qui répond.
function monter({ executer, etatCarte = CONNECTEE } = {}) {
  const session = creerSession({ planifier: (fn) => fn() });
  const jeton = session.commencer('bloc');
  session.ajouterSortie(jeton, 'fini\r\n');
  session.changer(jeton, { etape: 'fini', message: 'Programme terminé.' });
  const recus = [];
  const creerRepl = () => ({
    executer: async (code, options) => {
      recus.push(code);
      return executer ? executer(code, options, session) : { erreur: null, arrete: false };
    },
  });
  return { session, recus, dependances: { carte: { etat: etatCarte }, session, creerRepl } };
}

test('une ligne montre sa valeur, plusieurs lignes sont exécutées ensemble', () => {
  assert.equal(codeCommande('20 + 22'), `exec(compile("20 + 22\\n", '<console>', 'single'))`);
  assert.equal(
    codeCommande('a = 1\nb = 2'),
    `exec(compile("a = 1\\nb = 2\\n", '<console>', 'exec'))`,
  );
  assert.equal(
    codeCommande(`print("é\\n")`),
    `exec(compile("print(\\"é\\\\n\\")\\n", '<console>', 'single'))`,
  );
});

test("l'écho a les invites de MicroPython", () => {
  assert.equal(echo('x'), '>>> x\n');
  assert.equal(echo('if x:\n    y'), '>>> if x:\n...     y\n');
});

test("la ligne de l'exec disparaît du traceback, les autres restent", () => {
  const trace = (l) => `Traceback (most recent call last):\r\n${l}NameError: x\r\n`;
  const exec = '  File "<stdin>", line 1, in <module>\r\n';
  const vraie = '  File "<console>", line 1, in <module>\r\n';
  const programme = '  File "<stdin>", line 12, in jouer\r\n';
  assert.equal(nettoyerTrace(trace(exec + vraie + programme)), trace(vraie + programme));
});

test('un bloc attend une ligne vide', () => {
  assert.equal(suiteDeBloc('20 + 22'), null);
  assert.equal(suiteDeBloc('for i in range(3):'), '\n    ');
  assert.equal(suiteDeBloc('for i in range(3):  # trois'), '\n    ');
  assert.equal(suiteDeBloc('for i in range(3):\n    print(i)'), '\n    ');
  assert.equal(suiteDeBloc('for i in range(3):\n    if i:'), '\n        ');
  assert.equal(suiteDeBloc('for i in range(3):\n    print(i)\n    '), null);
  // Des deux-points dans un commentaire n'ouvrent pas de bloc.
  assert.equal(suiteDeBloc('x = 1  # à noter :'), null);
});

test('le résultat suit la sortie du programme', async () => {
  const { session, recus, dependances } = monter({
    executer: (code, { surSortie }) => {
      surSortie('42\r\n');
      return { erreur: null, arrete: false };
    },
  });
  assert.equal(await commander('20 + 22\n', dependances), true);
  assert.deepEqual(recus, [codeCommande('20 + 22')]);
  assert.equal(session.etat.sortie, 'fini\r\n>>> 20 + 22\n42\r\n');
  assert.equal(session.etat.etape, 'fini');
  assert.equal(session.etat.commande, false);
  assert.equal(session.etat.message, null);
  assert.equal(session.etat.programmeLance, true);
});

test("l'erreur s'affiche, puis reste au-dessus de la commande suivante", async () => {
  let erreur = 'Traceback:\r\nNameError: a\r\n';
  const { session, dependances } = monter({ executer: () => ({ erreur, arrete: false }) });
  await commander('a', dependances);
  assert.equal(session.etat.traceback, erreur);
  const attendue = `fini\r\n>>> a\n${erreur}>>> b\n`;
  erreur = null;
  await commander('b', dependances);
  assert.equal(session.etat.sortie, attendue);
  assert.equal(session.etat.traceback, null);
});

test("l'invite commence toujours une ligne", async () => {
  const { session, dependances } = monter();
  session.ajouterSortie(session.jeton, 'sans fin');
  await commander('a', dependances);
  assert.equal(session.etat.sortie, 'fini\r\nsans fin\n>>> a\n');
});

test('rien ne part vers une carte occupée ou absente', async () => {
  const absente = monter({ etatCarte: { ...CONNECTEE, connectee: false } });
  assert.equal(await commander('a', absente.dependances), false);
  const occupee = monter();
  occupee.session.changer(occupee.session.jeton, { etape: 'programme' });
  assert.equal(await commander('a', occupee.dependances), false);
  const pile = monter();
  assert.equal(await commander('a', { ...pile.dependances, pileOccupee: () => true }), false);
  const vide = monter();
  assert.equal(await commander('  \n', vide.dependances), false);
  for (const m of [absente, occupee, pile, vide]) assert.deepEqual(m.recus, []);
});

test('deux envois à la suite : le second attend la fin du premier', async () => {
  const { recus, dependances } = monter();
  const [un, deux] = await Promise.all([commander('a', dependances), commander('b', dependances)]);
  assert.deepEqual([un, deux], [true, false]);
  assert.equal(recus.length, 1);
});

test("un autre essai lancé pendant la commande garde l'affichage", async () => {
  const { session, dependances } = monter({
    executer: (code, options, s) => {
      s.commencer('autre');
      options.surSortie('trop tard');
      return { erreur: null, arrete: true };
    },
  });
  await commander('a', dependances);
  assert.equal(session.etat.actif, 'autre');
  assert.equal(session.etat.etape, 'preparation');
  assert.equal(session.etat.sortie, '');
  assert.equal(session.etat.commande, false);
});

test('une erreur de liaison est dite, et la ligne redevient libre', async () => {
  const { session, dependances } = monter({
    executer: () => {
      throw new Error('USB');
    },
  });
  await commander('a', dependances);
  assert.ok(session.etat.erreur);
  assert.equal(
    etatSaisie({ etatCarte: CONNECTEE, etat: session.etat, pileOccupee: false }),
    'prete',
  );
});

test('la ligne dit pourquoi elle attend', () => {
  const etat = monter().session.etat;
  const dire = (partie, carte = CONNECTEE) =>
    etatSaisie({ etatCarte: carte, etat: { ...etat, ...partie }, pileOccupee: false });
  assert.equal(dire({}), 'prete');
  assert.equal(dire({ etape: 'programme' }), 'programme');
  assert.equal(dire({ etape: 'programme', commande: true }), 'commande');
  assert.equal(dire({ etape: 'arret' }), 'occupee');
  assert.equal(dire({}, { ...CONNECTEE, connectee: false }), 'deconnectee');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { ErreurLecteur } from '@steamicc/board-connection/carte-logique';
import { TEXTE_FLASH_PLEINE } from '@steamicc/board-connection/repl';
import { envoyerProjet, envoyerSurCarte, repriseEnvoi } from './envoi.mjs';
import { arreterEssai, essayerProjet, signalerPerte } from './essai.mjs';
import { listerCarte } from './fichiersCarte.mjs';
import { BANNIERE, differee, fauxRepl, jusqua, preparerCarte } from './fauxFlash.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { creerSuiviCarte } from './radio.mjs';

const PROJET = {
  id: 'p1',
  nom: 'Distance',
  fichiers: [
    { nom: 'main.py', contenu: 'import capteurs' },
    { nom: 'capteurs.py', contenu: 'SEUIL = "°"' },
  ],
};
const avecMainPy = (contenu) => ({
  ...PROJET,
  fichiers: [{ nom: 'main.py', contenu }, PROJET.fichiers[1]],
});
const ecritures = (repl) => repl.journal.filter((l) => l.startsWith('ecrire'));
const fini = { sortie: `${BANNIERE}` };

test('the other files go before main.py, then the board restarts', async () => {
  const repl = fauxRepl();
  const etapes = [];
  assert.equal(await envoyerProjet(PROJET, repl, { surEtape: (n) => etapes.push(n) }), 'envoye');
  assert.deepEqual(repl.journal, ['ecrire capteurs.py', 'ecrire main.py', 'redemarrer']);
  assert.deepEqual(etapes, ['capteurs.py', 'main.py']);
  assert.equal(repl.flash.get('capteurs.py'), 'SEUIL = "°"');
});

test('a write that fails: main.py is not written, the board does not restart', async () => {
  const repl = fauxRepl({
    avant: async (action, nom) => {
      if (nom === 'capteurs.py') throw new ErreurLecteur('refus');
    },
  });
  const erreurs = [];
  const r = await envoyerProjet(PROJET, repl, { surErreur: (e) => erreurs.push(e.message) });
  assert.equal(r, 'echec');
  assert.deepEqual(repl.journal, []);
  assert.deepEqual(erreurs, ['refus']);
});

test('sent: the output of the program restarted is followed until its end', async () => {
  const { dependances, journal, questions, repl, session } = preparerCarte({
    fichiers: { 'donnees.csv': '1' },
    sortie: `bonjour\r\n${BANNIERE}`,
  });
  journal.ajouter('avant\n');
  await envoyerSurCarte(PROJET, dependances);
  assert.deepEqual(questions, []);
  assert.deepEqual([...repl.flash.keys()], ['donnees.csv', 'capteurs.py', 'main.py']);
  // The list is read once the files are there, before the program starts.
  assert.deepEqual(
    session.etat.flash.liste.map((f) => f.nom),
    ['capteurs.py', 'donnees.csv', 'main.py'],
  );
  assert.equal(repl.journal.at(-1), 'redemarrer');
  assert.equal(journal.texte, 'bonjour\n');
  assert.equal(session.etat.etape, 'fini');
  assert.equal(session.etat.message, 'Programme terminé.');
});

test('a Python error of the program sent is shown as one', async () => {
  const trace =
    'Traceback (most recent call last):\r\n  File "main.py", line 1, in <module>\r\nNameError: x\r\n';
  const { dependances, journal, session } = preparerCarte({ sortie: `a\r\n${trace}${BANNIERE}` });
  await envoyerSurCarte(PROJET, dependances);
  assert.equal(journal.texte, 'a\n');
  assert.equal(session.etat.traceback, trace);
});

test('what was sent is kept for the errors of the program, once it is on the board', async () => {
  const { dependances, session } = preparerCarte({
    fichiers: { 'main.py': 'autre' },
    sortie: BANNIERE,
  });
  await envoyerSurCarte(PROJET, dependances); // the question gets a "no"
  assert.equal(session.etat.lancement, undefined);
  // An empty main.py is not sent: the one that runs is not the one of the project.
  const vide = {
    ...PROJET,
    fichiers: [
      { nom: 'a.py', contenu: '1' },
      { nom: 'main.py', contenu: '' },
    ],
  };
  await envoyerSurCarte(vide, dependances);
  assert.deepEqual(session.etat.lancement, {
    projet: 'p1',
    fichiers: ['a.py'],
    sources: [{ nom: 'a.py', contenu: '1' }],
    enMemoire: false,
    clavier: false,
    carte: 'A1',
  });
});

test('Arrêter stops the program sent', async () => {
  const { dependances, ecouteurs, repl, session } = preparerCarte({ sortie: 'tour\r\n' });
  const envoi = envoyerSurCarte(PROJET, dependances);
  await jusqua(() => repl.journal.includes('redemarrer'));
  assert.equal(await arreterEssai(session, { delai: 0 }), true);
  await envoi;
  assert.equal(session.etat.message, 'Programme arrêté.');
  assert.equal(ecouteurs.size, 0);
});

test('just after the restart, the stop waits for the board to listen', async () => {
  const { dependances, repl, session } = preparerCarte({ sortie: 'tour\r\n' });
  dependances.delais.programme = 60;
  const envoi = envoyerSurCarte(PROJET, dependances);
  await jusqua(() => repl.journal.includes('redemarrer'));
  const { depuis } = session.etat.tache;
  let delai = null;
  const { arreter } = repl;
  repl.arreter = () => {
    delai ??= Date.now() - depuis;
    return arreter();
  };
  // Essayer, twice: one run only, after the program was stopped.
  repl.ecrireFichierRam = async () => {};
  repl.executer = async () => ({ erreur: null, arrete: false });
  const fins = await Promise.all([
    essayerProjet(PROJET, dependances),
    essayerProjet(PROJET, dependances),
  ]);
  await envoi;
  assert.ok(delai >= 55, `${delai} ms`);
  // Either of the two: their waits end in the same millisecond or so.
  assert.deepEqual(fins.map((f) => f.fin).sort(), ['lance', 'occupe']);
  assert.equal(session.etat.message, 'Programme terminé.');
});

test('every file that would be replaced is named; refused, nothing is written', async () => {
  const { dependances, questions, repl, session } = preparerCarte({
    fichiers: { 'MAIN.py': 'autre', 'Capteurs.py': 'SEUIL = "°"', 'donnees.csv': '1' },
  });
  await envoyerSurCarte(PROJET, dependances);
  assert.equal(questions.length, 1);
  assert.equal(questions[0].type, 'remplacement');
  assert.deepEqual(
    questions[0].donnees.fichiers.map((f) => [f.nom, new TextDecoder().decode(f.octets)]),
    [['MAIN.py', 'autre']],
  );
  assert.deepEqual(ecritures(repl), []);
  assert.equal(session.etat.message, TEXTES.envoiAnnule);
});

test('the main.py of a new /flash is replaced without a question', async () => {
  for (const contenu of ['# main.py -- put your code here!\r\n', '\n']) {
    const { dependances, questions, repl } = preparerCarte({
      fichiers: { 'main.py': contenu },
      ...fini,
    });
    await envoyerSurCarte(PROJET, dependances);
    assert.deepEqual(questions, []);
    assert.equal(
      repl.flash.get('main.py'),
      PROJET.fichiers.find((f) => f.nom === 'main.py').contenu,
    );
  }
  // With a line of the student, it is asked.
  const { dependances, questions } = preparerCarte({
    fichiers: { 'main.py': '# main.py -- put your code here!\r\nprint(1)\r\n' },
  });
  await envoyerSurCarte(PROJET, dependances);
  assert.equal(questions.length, 1);
});

test('accepted: the files are replaced, the others stay', async () => {
  const { dependances, questions, repl } = preparerCarte({
    fichiers: { 'main.py': 'autre', 'CAPTEURS.PY': 'autre', 'donnees.csv': '1' },
    reponse: 'oui',
    ...fini,
  });
  await envoyerSurCarte(PROJET, dependances);
  assert.deepEqual(
    questions[0].donnees.fichiers.map((f) => f.nom),
    ['CAPTEURS.PY', 'main.py'],
  );
  assert.deepEqual(Object.fromEntries(repl.flash), {
    'donnees.csv': '1',
    'capteurs.py': 'SEUIL = "°"',
    'main.py': 'import capteurs',
  });
});

test('identical files: no question, and they are not written again', async () => {
  const { dependances, questions, repl, session } = preparerCarte({
    fichiers: { 'main.py': 'import capteurs' },
    ...fini,
  });
  await envoyerSurCarte(PROJET, dependances);
  assert.deepEqual(questions, []);
  assert.deepEqual(ecritures(repl), ['ecrire capteurs.py']);
  assert.equal(repl.journal.at(-1), 'redemarrer');
  // Both are the project's on the board, for the errors of its program.
  assert.deepEqual(session.etat.lancement.fichiers, ['capteurs.py', 'main.py']);
  // Kept as sent by the project: changed next, it is replaced without a question.
  await envoyerSurCarte(avecMainPy('v2'), dependances);
  assert.deepEqual(questions, []);
  assert.equal(repl.flash.get('main.py'), 'v2');
});

test('sent again unchanged: nothing is written, the board restarts, and it is said', async () => {
  const { dependances, repl, session } = preparerCarte({
    fichiers: { 'main.py': 'import capteurs', 'capteurs.py': 'SEUIL = "°"' },
    sortie: 'tour\r\n',
  });
  const envoi = envoyerSurCarte(PROJET, dependances);
  await jusqua(() => repl.journal.includes('redemarrer'));
  assert.deepEqual(ecritures(repl), []);
  assert.equal(session.etat.message, TEXTES.carteRedemarre);
  // Shown beside the messages of the program, until the next action.
  assert.equal(session.etat.tache.dejaSurCarte, true);
  assert.deepEqual(session.etat.lancement.fichiers, ['capteurs.py', 'main.py']);
  await arreterEssai(session, { delai: 0 });
  await envoi;
});

test('one file changed: only that one is written, and counted alone', async () => {
  const { dependances, questions, repl, session } = preparerCarte({
    fichiers: { 'main.py': 'import capteurs', 'capteurs.py': 'SEUIL = "°"' },
    reponse: 'oui',
    ...fini,
  });
  const etapes = [];
  const { changer } = session;
  session.changer = (jeton, partie) => {
    if (partie.message?.startsWith('Envoi de')) etapes.push(partie.message);
    return changer.call(session, jeton, partie);
  };
  await envoyerSurCarte(avecMainPy('print(2)'), dependances);
  // The identical one is not named among the replaced ones.
  assert.deepEqual(
    questions.map((q) => q.donnees.fichiers.map((f) => f.nom)),
    [['main.py']],
  );
  assert.deepEqual(ecritures(repl), ['ecrire main.py']);
  assert.deepEqual(etapes, [TEXTES.envoiEnCours('main.py', 1, 1)]);
  assert.equal(session.etat.tache.dejaSurCarte ?? false, false);
  assert.equal(repl.flash.get('main.py'), 'print(2)');
});

test('the same content under another case: written, as before', async () => {
  const { dependances, questions, repl } = preparerCarte({
    fichiers: { 'main.py': 'import capteurs', 'Capteurs.py': 'SEUIL = "°"' },
    ...fini,
  });
  await envoyerSurCarte(PROJET, dependances);
  assert.deepEqual(questions, []);
  assert.deepEqual(ecritures(repl), ['ecrire capteurs.py']);
  assert.deepEqual(Object.fromEntries(repl.flash), {
    'main.py': 'import capteurs',
    'capteurs.py': 'SEUIL = "°"',
  });
});

test('a file of the board that cannot be read is never taken as identical', async () => {
  const { dependances, repl, session } = preparerCarte({
    fichiers: { 'main.py': 'import capteurs', 'capteurs.py': 'SEUIL = "°"' },
    avant: async (action, nom) => {
      if (action === 'lire' && nom === 'capteurs.py') throw new ErreurLecteur('illisible');
    },
    ...fini,
  });
  await envoyerSurCarte(avecMainPy('print(2)'), dependances);
  // Nothing is skipped on a doubt: the send stops before any write, and says so.
  assert.deepEqual(ecritures(repl), []);
  assert.ok(!repl.journal.includes('redemarrer'));
  assert.ok(session.etat.erreur.includes('illisible'));
});

test('sent again after a change: no question, unless the board changed meanwhile', async () => {
  const { carte, dependances, questions, repl } = preparerCarte({ ...fini, reponse: 'oui' });
  await envoyerSurCarte(PROJET, dependances);
  await envoyerSurCarte(avecMainPy('v2'), dependances);
  assert.deepEqual(questions, []);

  // Another project sends its own: each is asked about the files of the other.
  await envoyerSurCarte({ ...avecMainPy('autre'), id: 'p2' }, dependances);
  assert.equal(questions.length, 1);
  await envoyerSurCarte(avecMainPy('v3'), dependances);
  assert.equal(questions.length, 2);

  // Changed on the board by something else.
  repl.flash.set('main.py', 'à la main');
  await envoyerSurCarte(avecMainPy('v4'), dependances);
  assert.equal(questions.length, 3);

  // What was sent to one board says nothing about another one.
  carte.numeroSerie = 'B2';
  await envoyerSurCarte(avecMainPy('v5'), dependances);
  assert.equal(questions.length, 4);
});

test('no storage: the question is asked each time', async () => {
  const { dependances, questions } = preparerCarte({ ...fini, reponse: 'oui' });
  dependances.stockage = null;
  await envoyerSurCarte(PROJET, dependances);
  await envoyerSurCarte(avecMainPy('v2'), dependances);
  assert.equal(questions.length, 1);
});

test('an empty main.py never replaces the program of the board: the rest goes', async () => {
  const { dependances, questions, repl, session } = preparerCarte({
    fichiers: { 'MAIN.py': 'programme', 'capteurs.py': 'ancien' },
    reponse: 'oui',
    sortie: BANNIERE,
  });
  await envoyerSurCarte(avecMainPy(' \n\t\n'), dependances);
  // Not named in the question either.
  assert.deepEqual(
    questions.map((q) => q.donnees.fichiers.map((f) => f.nom)),
    [['capteurs.py']],
  );
  assert.deepEqual(Object.fromEntries(repl.flash), {
    'MAIN.py': 'programme',
    'capteurs.py': 'SEUIL = "°"',
  });
  assert.equal(repl.journal.at(-1), 'redemarrer');
  // Still said once its program is over.
  assert.equal(session.etat.message, 'Programme terminé.');
  assert.equal(session.etat.tache.principalConserve, true);
});

test('an empty main.py alone: nothing is sent, and it is not said to be', async () => {
  const { dependances, repl, session } = preparerCarte({
    fichiers: { 'main.py': 'programme' },
    sortie: 'tour\r\n',
  });
  const envoi = envoyerSurCarte(
    { ...PROJET, fichiers: [{ nom: 'main.py', contenu: '' }] },
    dependances,
  );
  await jusqua(() => repl.journal.includes('redemarrer'));
  assert.equal(session.etat.message, TEXTES.carteRedemarre);
  assert.deepEqual(ecritures(repl), []);
  await arreterEssai(session, { delai: 0 });
  await envoi;
});

test('an empty main.py goes to a board without a program', async () => {
  const { dependances, repl, session } = preparerCarte({ ...fini });
  await envoyerSurCarte(avecMainPy(''), dependances);
  assert.equal(repl.flash.get('main.py'), '');
  assert.equal(session.etat.tache.principalConserve ?? false, false);
});

test('a file reduced to its backup: put back, then asked about', async () => {
  const { dependances, questions, repl } = preparerCarte({
    fichiers: { 'main.py.steami-bak': 'programme', 'main.py.steami-tmp': 'à moitié' },
  });
  await envoyerSurCarte(PROJET, dependances);
  assert.deepEqual(
    questions.map((q) => q.donnees.fichiers.map((f) => f.nom)),
    [['main.py']],
  );
  assert.deepEqual(Object.fromEntries(repl.flash), { 'main.py': 'programme' });
});

test('two names that differ by their case only: refused, the board is not touched', async () => {
  const { dependances, repl, session } = preparerCarte({ ...fini });
  const fichiers = [...PROJET.fichiers, { nom: 'Main.py', contenu: 'le vrai' }];
  await envoyerSurCarte({ ...PROJET, fichiers }, dependances);
  assert.deepEqual(repl.journal, []);
  assert.equal(session.etat.erreur, TEXTES.envoiDoublon('main.py', 'Main.py'));
});

test('a folder with the name of a file: refused before any write', async () => {
  const { dependances, repl, session } = preparerCarte({ dossiers: ['Capteurs.py'] });
  await envoyerSurCarte(PROJET, dependances);
  assert.deepEqual(ecritures(repl), []);
  assert.ok(session.etat.erreur.includes(TEXTES.envoiDossier('Capteurs.py')));
});

test('an older MicroPython: the install is offered, then the project is sent', async () => {
  let installe = false;
  const { dependances, questions, repl } = preparerCarte({ ...fini, reponse: 'oui' });
  repl.lireVersion = async () => (installe ? 'v0.74.0' : 'v0.73.0');
  dependances.carte.flasherFirmware = async () => (installe = true);
  await envoyerSurCarte(PROJET, dependances);
  assert.deepEqual(
    questions.map((q) => q.type),
    ['installation'],
  );
  assert.equal(repl.flash.get('main.py'), 'import capteurs');
});

test('an older MicroPython, « Continuer sans mettre à jour »: the project is sent, nothing installed', async () => {
  let flashe = false;
  const { dependances, questions, repl, session } = preparerCarte({
    ...fini,
    reponse: 'sans-mise-a-jour',
  });
  repl.lireVersion = async () => 'v0.73.0';
  dependances.carte.flasherFirmware = async () => (flashe = true);
  await envoyerSurCarte(PROJET, dependances);
  assert.equal(questions[0].donnees.raison, 'ancien');
  assert.equal(flashe, false);
  assert.equal(repl.flash.get('main.py'), 'import capteurs');
  assert.equal(session.etat.installationReportee, true);

  // Remembered for this board: a second send does not ask again.
  await envoyerSurCarte(avecMainPy('print(2)'), dependances);
  assert.equal(questions.filter((q) => q.type === 'installation').length, 1);
  assert.equal(flashe, false);
  assert.equal(repl.flash.get('main.py'), 'print(2)');
});

test('Arrêter during a write: that file ends, main.py is not written, and it is said', async () => {
  const attente = differee();
  const { dependances, repl, session } = preparerCarte({
    avant: (action) => (action === 'ecrire' ? attente.promesse : undefined),
  });
  const envoi = envoyerSurCarte(PROJET, dependances);
  await jusqua(() => session.etat.message === TEXTES.envoiEnCours('capteurs.py', 1, 2));
  await arreterEssai(session);
  // No Ctrl-C: it could fall between the two renames of the file.
  assert.ok(!repl.journal.includes('arreter'));
  assert.equal(session.etat.message, TEXTES.envoiArretDemande);
  attente.resoudre();
  await envoi;
  assert.deepEqual(ecritures(repl), ['ecrire capteurs.py']);
  assert.ok(!repl.journal.includes('redemarrer'));
  assert.equal(
    session.etat.message,
    `${TEXTES.envoiArrete} ${TEXTES.envoiBilan({ envoyes: ['capteurs.py'], restants: ['main.py'] })}`,
  );
  assert.equal(session.etat.flash.aJour, true);
});

test('Arrêter during the last file: everything is sent, the board does not restart', async () => {
  const attente = differee();
  const { dependances, repl, session } = preparerCarte({
    avant: (action, nom) =>
      action === 'ecrire' && nom === 'main.py' ? attente.promesse : undefined,
  });
  const envoi = envoyerSurCarte(PROJET, dependances);
  await jusqua(() => session.etat.message === TEXTES.envoiEnCours('main.py', 2, 2));
  await arreterEssai(session);
  attente.resoudre();
  await envoi;
  assert.equal(ecritures(repl).length, 2);
  assert.ok(!repl.journal.includes('redemarrer'));
  assert.equal(session.etat.message, TEXTES.envoiCompletSansRedemarrage);
});

test('a full board: the reason, and what was sent or not', async () => {
  const { dependances, repl, session } = preparerCarte({
    avant: async (action, nom) => {
      if (action === 'ecrire' && nom === 'main.py') throw new ErreurLecteur(TEXTE_FLASH_PLEINE);
    },
  });
  await envoyerSurCarte(PROJET, dependances);
  assert.equal(
    session.etat.erreur,
    `${TEXTE_FLASH_PLEINE} ${TEXTES.envoiBilan({ envoyes: ['capteurs.py'], restants: ['main.py'] })}`,
  );
  assert.ok(!repl.journal.includes('redemarrer'));
  // The list shows what is there now, and the board is free again.
  assert.deepEqual(
    session.etat.flash.liste.map((f) => f.nom),
    ['capteurs.py'],
  );
  assert.equal(session.etat.etape, 'fini');
});

test('the board unplugged during a write: what is sent, and what is not known', async () => {
  const attente = differee();
  const { carte, dependances, repl, session } = preparerCarte({
    avant: (action, nom) =>
      action === 'ecrire' && nom === 'main.py' ? attente.promesse : undefined,
  });
  const envoi = envoyerSurCarte(PROJET, dependances);
  await jusqua(() => session.etat.message === TEXTES.envoiEnCours('main.py', 2, 2));
  carte.etat = { ...carte.etat, connectee: false };
  signalerPerte(session);
  const attendu = `${TEXTES.envoiPerdu} ${TEXTES.envoiBilan({
    envoyes: ['capteurs.py'],
    restants: [],
    enCours: 'main.py',
  })}`;
  assert.equal(session.etat.erreur, attendu);
  attente.resoudre();
  await envoi;
  // The end of the old exchange changes nothing any more.
  assert.equal(session.etat.erreur, attendu);
  assert.equal(session.etat.flash, null);
  assert.ok(!repl.journal.includes('redemarrer'));
});

test('unplugged while the only file is written: never « no file was sent »', async () => {
  const attente = differee();
  const projet = { ...PROJET, fichiers: PROJET.fichiers.filter((f) => f.nom === 'main.py') };
  const { carte, dependances, session } = preparerCarte({
    avant: (action, nom) =>
      action === 'ecrire' && nom === 'main.py' ? attente.promesse : undefined,
  });
  const envoi = envoyerSurCarte(projet, dependances);
  await jusqua(() => session.etat.message === TEXTES.envoiEnCours('main.py', 1, 1));
  carte.etat = { ...carte.etat, connectee: false };
  signalerPerte(session);
  assert.equal(
    session.etat.erreur,
    `${TEXTES.envoiPerdu} ${TEXTES.envoiBilan({ envoyes: [], restants: [], enCours: 'main.py' })}`,
  );
  assert.ok(!session.etat.erreur.includes('Aucun fichier'));
  attente.resoudre();
  await envoi;
});

test('unplugged after the send: the program is on the board, it is not an error', async () => {
  const { carte, dependances, repl, session } = preparerCarte({ sortie: 'tour\r\n' });
  const envoi = envoyerSurCarte(PROJET, dependances);
  await jusqua(() => repl.journal.includes('redemarrer'));
  carte.etat = { ...carte.etat, connectee: false };
  signalerPerte(session);
  await envoi;
  assert.equal(session.etat.message, TEXTES.envoiDeconnecte);
  assert.equal(session.etat.erreur, null);
});

test('a board that does not restart is said: the files are there', async () => {
  const { dependances, repl, session } = preparerCarte();
  repl.redemarrerLogiciel = async () => false;
  await envoyerSurCarte(PROJET, dependances);
  assert.equal(session.etat.erreur, TEXTES.envoiSansRedemarrage);
});

test('Essayer is refused while the files are on their way', async () => {
  const attente = differee();
  const { dependances, repl, session } = preparerCarte({
    avant: (action) => (action === 'ecrire' ? attente.promesse : undefined),
    ...fini,
  });
  const envoi = envoyerSurCarte(PROJET, dependances);
  await jusqua(() => session.etat.message === TEXTES.envoiEnCours('capteurs.py', 1, 2));
  assert.equal((await essayerProjet({ ...PROJET, id: 'p2' }, dependances)).fin, 'occupe');
  assert.equal((await envoyerSurCarte(PROJET, dependances)).fin, 'occupe');
  attente.resoudre();
  await envoi;
  assert.equal(ecritures(repl).length, 2);
});

test('the repair fails: the only copy of a file is never replaced in silence', async () => {
  const { dependances, questions, repl, session } = preparerCarte({
    fichiers: { 'MAIN.py.steami-bak': 'programme' },
    reparationRatee: true,
    reponse: 'oui',
    ...fini,
  });
  await envoyerSurCarte(PROJET, dependances);
  assert.deepEqual(ecritures(repl), []);
  assert.deepEqual(questions, []);
  assert.ok(session.etat.erreur.startsWith(TEXTES.envoiSauvegarde('MAIN.py')));
  assert.equal(repl.flash.get('MAIN.py.steami-bak'), 'programme');
});

test('the repair fails for a file that is not in the project: it is sent', async () => {
  const { dependances, repl, session } = preparerCarte({
    fichiers: { 'autre.py.steami-bak': 'x', 'main.py': 'import capteurs' },
    reparationRatee: true,
    ...fini,
  });
  await envoyerSurCarte(PROJET, dependances);
  assert.equal(session.etat.message, 'Programme terminé.');
  assert.equal(repl.flash.get('autre.py.steami-bak'), 'x');
  assert.equal(repl.flash.get('capteurs.py'), 'SEUIL = "°"');
});

// --- The radio of the board (radio.mjs) ----------------------------------------

function suiviSteami() {
  const suivi = creerSuiviCarte({
    daplink: { release: '2026-11-29.5', numero: 5, date: 20261129 },
    pile: { version: '1.20.0', secteurs: 20 },
  });
  suivi.connecter('0839000012345678');
  return suivi;
}
const RADIO_1_13 = 'FUS (1, 2, 0, 0, 0)\r\nPILE (1, 13, 0, 0, 2)\r\n';
// After MicroPython was looked for (interrompre), the first thing done.
const premiere = (repl) => repl.journal.filter((l) => l !== 'interrompre')[0];

test('the first Envoyer reads the radio, before anything else of the board', async () => {
  const suivi = suiviSteami();
  const { dependances, repl } = preparerCarte({ suivi, radio: RADIO_1_13, sortie: BANNIERE });
  await envoyerSurCarte(PROJET, dependances);
  assert.equal(premiere(repl), 'radio');
  assert.deepEqual(suivi.avertissements, ['pile-radio']);
  await envoyerSurCarte(avecMainPy('print(2)'), dependances);
  assert.equal(repl.journal.filter((l) => l === 'radio').length, 1);
});

test('the files of the board read no radio', async () => {
  const suivi = suiviSteami();
  const { dependances, repl } = preparerCarte({ suivi, radio: RADIO_1_13 });
  await listerCarte(dependances);
  assert.ok(!repl.journal.includes('radio'));
  assert.equal(suivi.etat.radioDemandee, false);
});

test('a MicroPython without the radio reading: sent all the same, no radio stack line', async () => {
  const suivi = suiviSteami();
  const { dependances, repl } = preparerCarte({ suivi, sortie: BANNIERE });
  await envoyerSurCarte(PROJET, dependances);
  assert.equal(premiere(repl), 'radio');
  assert.ok(repl.journal.includes('redemarrer'));
  assert.deepEqual(suivi.avertissements, []);
});

test('the summary of a cut send names the file being copied and how to check it', () => {
  const texte = TEXTES.envoiBilan({ envoyes: ['a.py'], restants: ['main.py'], enCours: 'b.csv' });
  assert.match(texte, /Fichiers envoyés : a\.py\./);
  assert.match(texte, /b\.csv/);
  assert.match(texte, /« Lire les fichiers »/);
  assert.match(texte, /Non envoyés : main\.py\./);
});

test('repriseEnvoi only matches the same project and connected board serial number', () => {
  const interrompu = {
    projet: 'p1',
    carte: 'A1',
    envoyes: ['capteurs.py'],
    restants: ['main.py'],
    enCours: null,
  };
  assert.equal(
    repriseEnvoi(interrompu, { projet: { id: 'p1' }, numeroSerie: 'A1', connectee: true }),
    interrompu,
  );
  assert.equal(
    repriseEnvoi(interrompu, { projet: { id: 'p1' }, numeroSerie: 'A1', connectee: false }),
    null,
  );
  assert.equal(
    repriseEnvoi(interrompu, { projet: { id: 'p1' }, numeroSerie: 'B2', connectee: true }),
    null,
  );
  assert.equal(
    repriseEnvoi(interrompu, { projet: { id: 'p2' }, numeroSerie: 'A1', connectee: true }),
    null,
  );
});

test('interrupted send records resume state, and resuming skips already-written files then clears it', async () => {
  const attente = differee();
  let bloquer = true;
  const { carte, dependances, repl, session } = preparerCarte({
    sortie: BANNIERE,
    avant: async (action, nom) => {
      if (bloquer && action === 'ecrire' && nom === 'capteurs.py') await attente.promesse;
    },
  });
  const premier = envoyerSurCarte(PROJET, dependances);
  await jusqua(() => session.etat.tache?.enCours === 'capteurs.py');
  await arreterEssai(session);
  attente.resoudre();
  await premier;
  assert.deepEqual(session.etat.envoiInterrompu, {
    projet: PROJET.id,
    carte: 'A1',
    envoyes: ['capteurs.py'],
    restants: ['main.py'],
    enCours: null,
  });
  assert.ok(
    repriseEnvoi(session.etat.envoiInterrompu, {
      projet: PROJET,
      numeroSerie: carte.numeroSerie,
      connectee: true,
    }),
  );

  // Resume: capteurs.py is already identical on the board, only main.py is written.
  bloquer = false;
  repl.journal.length = 0;
  await envoyerSurCarte(PROJET, dependances);
  assert.deepEqual(
    repl.journal.filter((l) => l.startsWith('ecrire ')),
    ['ecrire main.py'],
  );
  assert.equal(session.etat.envoiInterrompu, null);
});

test('unplugged during send keeps resume info for reconnection on the same board', async () => {
  const attente = differee();
  const { carte, dependances, session } = preparerCarte({
    avant: async (action, nom) => {
      if (action === 'ecrire' && nom === 'main.py') await attente.promesse;
    },
  });
  const envoi = envoyerSurCarte(PROJET, dependances);
  await jusqua(() => session.etat.tache?.enCours === 'main.py');
  carte.etat = { ...carte.etat, connectee: false };
  signalerPerte(session);
  attente.resoudre();
  await envoi;
  assert.deepEqual(session.etat.envoiInterrompu, {
    projet: PROJET.id,
    carte: 'A1',
    envoyes: ['capteurs.py'],
    restants: [],
    enCours: 'main.py',
  });
  assert.equal(
    repriseEnvoi(session.etat.envoiInterrompu, {
      projet: PROJET,
      numeroSerie: 'A1',
      connectee: false,
    }),
    null,
  );
  const offre = repriseEnvoi(session.etat.envoiInterrompu, {
    projet: PROJET,
    numeroSerie: 'A1',
    connectee: true,
  });
  assert.ok(offre);
  assert.match(TEXTES.envoiReprise(offre), /capteurs\.py/);
  assert.match(TEXTES.envoiReprise(offre), /main\.py/);
});

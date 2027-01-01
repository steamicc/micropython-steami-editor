import assert from 'node:assert/strict';
import test from 'node:test';
import { unzipSync } from 'fflate';
import {
  estTexte,
  listerCarte,
  lireDeLaCarte,
  projetDepuisCarte,
  restaurerCarte,
  supprimerDeLaCarte,
  tailleLisible,
  toutLire,
} from './fichiersCarte.mjs';
import { lireArchiveCarte, visibles } from './sauvegarde.mjs';
import { differee, jusqua, preparerCarte } from './fauxFlash.mjs';
import { arreterEssai, signalerPerte } from './essai.mjs';
import { etatBoutons, peutArreterEssai } from './situation.mjs';
import { depuisFichier, versZip } from '../projet/archive.mjs';
import { decoderPartage, encoderPartage } from '../projet/partage.mjs';
import { TEXTES } from '../textes/fr.mjs';

const octets = (t) => new TextEncoder().encode(t);

test('a text file: known extension and valid UTF-8', () => {
  assert.equal(estTexte('jacdac.mpy', octets('abc')), false);
  assert.equal(estTexte('a.py', Uint8Array.from([0x70, 0xe9, 0x28])), false);
  assert.equal(estTexte('a.py', 'print("°")'), true);
  assert.equal(estTexte('a.py', octets('print("°")')), true);
  for (const nom of ['a.txt', 'a.json', 'DATA.CSV']) assert.equal(estTexte(nom, octets('1')), true);
  assert.equal(estTexte('sans_extension', octets('1')), false);
});

test('sizes as the student reads them', () => {
  assert.equal(tailleLisible(0), '0 o');
  assert.equal(tailleLisible(412), '412 o');
  assert.equal(tailleLisible(1234), '1,2 ko');
  assert.equal(tailleLisible(18_200), '18 ko');
  assert.equal(tailleLisible(9_990), '10 ko');
});

test('the working files are hidden, whatever their case', () => {
  const liste = [
    { nom: 'main.py', taille: 1, dossier: false },
    { nom: 'main.py.steami-tmp', taille: 1, dossier: false },
    { nom: 'MAIN.PY.STEAMI-BAK', taille: 1, dossier: false },
    { nom: 'main.py.bak', taille: 1, dossier: false },
  ];
  assert.deepEqual(
    visibles(liste).map((f) => f.nom),
    ['main.py', 'main.py.bak'],
  );
});

test('a file of the board becomes a new project, named after it', () => {
  assert.deepEqual(projetDepuisCarte('main.py', octets('print("°")')), {
    nom: 'main.py (carte)',
    fichiers: [{ nom: 'main.py', contenu: 'print("°")' }],
  });
  // Any case of main.py is the program.
  assert.deepEqual(projetDepuisCarte('MAIN.PY', octets('x')).fichiers, [
    { nom: 'main.py', contenu: 'x' },
  ]);
  assert.deepEqual(projetDepuisCarte('donnees.csv', octets('1;2')), {
    nom: 'donnees.csv (carte)',
    fichiers: [
      { nom: 'main.py', contenu: '' },
      { nom: 'donnees.csv', contenu: '1;2' },
    ],
  });
});

test('what is not text, or would be lost by Enregistrer, is refused with a reason', () => {
  assert.throws(() => projetDepuisCarte('a.py', Uint8Array.from([0xff])), {
    message: TEXTES.carteFichierBinaire('a.py'),
  });
  assert.throws(() => projetDepuisCarte('projet.json', octets('{}')), {
    message: TEXTES.carteFichierNom('projet.json'),
  });
  assert.throws(() => projetDepuisCarte('boot.py', octets('import os')), {
    message: TEXTES.carteFichierNom('boot.py'),
  });
});

test('such a project keeps its data file in a link and in an archive', async () => {
  const projet = { id: 'p', ...projetDepuisCarte('mes-donnees.csv', octets('1;2 °')) };
  assert.deepEqual((await decoderPartage(await encoderPartage(projet))).fichiers, projet.fichiers);
  const relu = depuisFichier('x.zip', versZip(projet));
  assert.deepEqual(relu.fichiers, projet.fichiers);
  assert.deepEqual(relu.ignores, []);
});

test('the list is read, kept in the session, and nothing is installed', async () => {
  // An old version without steami.version: its files can still be read.
  const { dependances, questions, session } = preparerCarte({
    fichiers: { 'main.py': 'a', 'x.py.steami-tmp': 'b' },
    version: null,
  });
  await listerCarte(dependances);
  assert.deepEqual(session.etat.flash, {
    liste: [{ nom: 'main.py', taille: 1, dossier: false }],
    aJour: true,
  });
  assert.equal(session.etat.etape, 'fini');
  assert.equal(session.etat.erreur, null);
  assert.deepEqual(questions, []);
});

test('the console keeps its text and its error while the files are read', async () => {
  const { dependances, journal, session } = preparerCarte();
  journal.ajouter('sortie\n');
  session.retenir({ traceback: 'Traceback' });
  await listerCarte(dependances);
  assert.equal(journal.texte, 'sortie\n');
  assert.equal(session.etat.traceback, 'Traceback');
});

test('no MicroPython: said, without offering to erase the board', async () => {
  const { dependances, questions, session } = preparerCarte({ muette: true });
  await listerCarte(dependances);
  assert.deepEqual(questions, []);
  assert.equal(session.etat.erreur, TEXTES.carteSansReponse);
  assert.equal(session.etat.flash ?? null, null);
});

test('a refresh that fails leaves the old list marked as old', async () => {
  let echouer = false;
  const { dependances, session } = preparerCarte({
    fichiers: { 'a.py': 'a' },
    avant: async () => {
      if (echouer) throw new Error('la carte ne répond plus');
    },
  });
  await listerCarte(dependances);
  echouer = true;
  await listerCarte(dependances);
  assert.equal(session.etat.flash.aJour, false);
  assert.match(session.etat.erreur, /ne répond plus/);
  echouer = false;
  await listerCarte(dependances);
  assert.equal(session.etat.flash.aJour, true);
  assert.equal(session.etat.erreur, null);
});

test('a file is read as it is, and handed over', async () => {
  const { dependances, session } = preparerCarte({ fichiers: { 'a.py': 'é' } });
  assert.deepEqual(await lireDeLaCarte('a.py', dependances), octets('é'));
  assert.equal(session.etat.etape, 'fini');
  assert.equal(session.etat.message, null);
});

test('a file deleted: the list is read again', async () => {
  const { dependances, repl, session } = preparerCarte({ fichiers: { 'a.py': 'a', 'b.py': 'b' } });
  await listerCarte(dependances);
  await supprimerDeLaCarte('a.py', dependances);
  assert.deepEqual([...repl.flash.keys()], ['b.py']);
  assert.deepEqual(
    session.etat.flash.liste.map((f) => f.nom),
    ['b.py'],
  );
  assert.equal(session.etat.message, TEXTES.carteSupprime('a.py'));
});

test('a deletion never connects a board: it could be another one', async () => {
  const { dependances, repl, session } = preparerCarte({
    fichiers: { 'a.py': 'a' },
    connectee: false,
  });
  await supprimerDeLaCarte('a.py', dependances);
  assert.deepEqual(repl.journal, []);
  assert.equal(session.etat.erreur, TEXTES.actionPerdue);
  assert.ok(repl.flash.has('a.py'));
});

test('a file reduced to its backup shows again, and is in the archive', async () => {
  const fichiers = { 'main.py.steami-bak': 'programme', 'b.py.steami-tmp': 'reste' };
  const { dependances, repl, session } = preparerCarte({ fichiers });
  await listerCarte(dependances);
  assert.deepEqual(
    session.etat.flash.liste.map((f) => f.nom),
    ['main.py'],
  );
  assert.deepEqual(Object.fromEntries(repl.flash), { 'main.py': 'programme' });
  const autre = preparerCarte({ fichiers });
  const { zip } = await toutLire(autre.dependances);
  assert.deepEqual(Object.keys(unzipSync(zip)), ['main.py']);
});

test('a deletion refused by the board: its message, and the list is read again', async () => {
  const { dependances, session } = preparerCarte({
    fichiers: { 'a.py': 'a' },
    avant: async (action) => {
      if (action === 'supprimer') throw new Error('refus');
    },
  });
  await supprimerDeLaCarte('a.py', dependances);
  assert.match(session.etat.erreur, /refus/);
  assert.equal(session.etat.flash.aJour, true);
});

test('every file in one archive, without the working files', async () => {
  const { dependances } = preparerCarte({
    fichiers: { 'a.py': 'a', 'a.py.steami-bak': 'vieux', 'mes notes.txt': 'n' },
  });
  const { zip, ignores } = await toutLire(dependances);
  assert.deepEqual(Object.keys(unzipSync(zip)), ['a.py']);
  assert.deepEqual(ignores, ['mes notes.txt']);
});

test('one action at a time: a second one is refused and sends nothing', async () => {
  const attente = differee();
  const { carte, dependances, repl, session } = preparerCarte({
    fichiers: { 'a.py': 'a' },
    avant: (action) => (action === 'lister' ? attente.promesse : undefined),
  });
  const liste = listerCarte(dependances);
  await jusqua(() => session.etat.etape === 'programme');
  const b = etatBoutons({
    webusb: true,
    etatCarte: carte.etat,
    etatSession: session.etat,
    arretPossible: peutArreterEssai(session),
  });
  assert.deepEqual(b, {
    essayer: false,
    envoyer: false,
    arreter: true,
    connecter: false,
    deconnecter: false,
    fichiers: false,
    saisie: false,
  });
  assert.equal(await lireDeLaCarte('a.py', dependances), null);
  attente.resoudre();
  await liste;
  assert.deepEqual(
    repl.journal.filter((l) => /^(lire|lister)/.test(l)),
    ['lister'],
  );
});

test('a running program is never stopped by the files', async () => {
  const { dependances, repl, session } = preparerCarte();
  session.commencer('editeur');
  session.retenir({ etape: 'programme' });
  await listerCarte(dependances);
  assert.deepEqual(repl.journal, []);
  assert.equal(session.etat.etape, 'programme');
});

test('Arrêter during a read: cancelled, not "program stopped"', async () => {
  const attente = differee();
  const { dependances, repl, session } = preparerCarte({
    fichiers: { 'a.py': 'a' },
    avant: () => attente.promesse,
  });
  const arreter = repl.arreter;
  repl.arreter = () => {
    attente.resoudre(Promise.reject(Object.assign(new Error('arret'), { name: 'ArretDemande' })));
    return arreter();
  };
  const lecture = lireDeLaCarte('a.py', dependances);
  await jusqua(() => session.etat.etape === 'programme');
  assert.equal(await arreterEssai(session), true);
  assert.equal(await lecture, null);
  assert.equal(session.etat.message, TEXTES.actionAnnulee);
});

test('the board unplugged during a read: said, and the list is gone', async () => {
  const attente = differee();
  const { carte, dependances, session } = preparerCarte({
    fichiers: { 'a.py': 'a' },
    avant: (action) => (action === 'lire' ? attente.promesse : undefined),
  });
  await listerCarte(dependances);
  const lecture = lireDeLaCarte('a.py', dependances);
  await jusqua(() => session.etat.etape === 'programme');
  carte.etat = { ...carte.etat, connectee: false };
  signalerPerte(session);
  attente.resoudre();
  assert.equal(await lecture, null);
  assert.equal(session.etat.flash, null);
  assert.equal(session.etat.erreur, TEXTES.actionPerdue);
  assert.equal(session.etat.etape, 'fini');
});

test('the repair fails: the files are still listed, copied and deleted', async () => {
  const { dependances, repl, session } = preparerCarte({
    fichiers: {
      'a.py': 'a',
      'a.py.steami-bak': 'vieux',
      'b.py': 'b',
      'main.py.steami-bak': 'seule copie',
      'c.py.steami-tmp': 'reste',
    },
    reparationRatee: true,
  });
  await listerCarte(dependances);
  assert.equal(session.etat.erreur, null);
  // The backup that is the only copy of its file shows, the others do not.
  assert.deepEqual(
    session.etat.flash.liste.map((f) => f.nom),
    ['a.py', 'b.py', 'main.py.steami-bak'],
  );
  const { zip, ignores } = await toutLire(dependances);
  assert.deepEqual(Object.keys(unzipSync(zip)), ['a.py', 'b.py']);
  assert.deepEqual(ignores, ['main.py.steami-bak']);
  await supprimerDeLaCarte('b.py', dependances);
  assert.equal(session.etat.message, TEXTES.carteSupprime('b.py'));
  assert.equal(repl.flash.has('b.py'), false);
});

test('the files put back are told once, until the next action', async () => {
  const { dependances, session } = preparerCarte({
    fichiers: { 'essai.py.steami-bak': 'a', 'b.py.steami-bak': 'b', 'c.py.steami-tmp': 'c' },
  });
  await listerCarte(dependances);
  assert.deepEqual(session.etat.remis, ['essai.py', 'b.py']);
  await listerCarte(dependances);
  assert.deepEqual(session.etat.remis ?? [], []);
});

test('recursive backup -> erase -> verifiable restore puts root files and lib/ back on /flash', async () => {
  const { dependances, repl, session } = preparerCarte({
    fichiers: { 'main.py': 'print("°")', 'donnees/releves.csv': '1;2' },
    lib: { 'jacdac.mpy': Uint8Array.of(0x4d, 0x06) },
  });
  const { zip, ignores } = await toutLire(dependances);
  assert.deepEqual(ignores, []);
  const { fichiers } = lireArchiveCarte(zip);
  assert.deepEqual(fichiers.map((f) => f.nom).sort(), [
    'donnees/releves.csv',
    'lib/jacdac.mpy',
    'main.py',
  ]);

  // Simulate a destructive firmware install erasing /flash.
  repl.vider();
  await listerCarte(dependances);
  assert.deepEqual(session.etat.flash.liste, []);

  // Restore the backup and verify every file came back.
  await restaurerCarte(fichiers, dependances);
  assert.equal(session.etat.erreur, null);
  assert.equal(session.etat.message, TEXTES.carteRestauree(3));
  assert.equal(repl.flash.get('main.py'), 'print("°")');
  assert.deepEqual(repl.bibliotheques.get('jacdac.mpy'), Uint8Array.of(0x4d, 0x06));
  assert.deepEqual(
    await repl.lireFichier('/flash/donnees/releves.csv'),
    new TextEncoder().encode('1;2'),
  );
  assert.equal(session.etat.flash.aJour, true);
});

test('restaurerCarte refuses to write when another board serial number is connected', async () => {
  const { carte, dependances, repl, session } = preparerCarte({ fichiers: {} });
  carte.numeroSerie = 'CARTE-2';
  await restaurerCarte([{ nom: 'main.py', octets: octets('print(1)') }], dependances, {
    numeroSerie: 'CARTE-1',
  });
  assert.equal(session.etat.erreur, TEXTES.actionPerdue);
  assert.deepEqual(repl.journal, []);
  assert.equal(repl.flash.has('main.py'), false);
});

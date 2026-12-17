// The editor side of "Essayer", with the real sequence of the package
// (essayer, creerSession) over a fake board and a fake REPL, as in the tests
// of the package.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ETAT_INITIAL } from '@steamicc/board-connection/carte';
import {
  SESSION_INITIALE,
  TEXTE_CARTE_PERDUE,
  arreter,
  creerSession,
} from '@steamicc/board-connection/deroulement';
import { texteInstallation } from '@steamicc/board-connection/micropython-logique';
import {
  ID_EDITEUR,
  adapterTexte,
  dependancesEssai,
  essayerProjet,
  etatBoutons,
  partiesDuProjet,
  statutBandeau,
} from './essai.mjs';

const URLS = {
  dapjs: '/vendor/dap.umd.js',
  firmware: '/firmware/steami-micropython-firmware-v0.74.0.bin',
};

const PROJET = {
  id: 'p1',
  nom: 'Distance',
  fichiers: [
    { nom: 'capteurs.py', contenu: 'SEUIL = 3' },
    { nom: 'main.py', contenu: 'import capteurs\nprint("°", capteurs.SEUIL)' },
  ],
};

function differee() {
  let resoudre;
  const promesse = new Promise((r) => {
    resoudre = r;
  });
  return { promesse, resoudre };
}

// A board already connected (connectee) or not, which answers or not.
function fausseCarte(journal, { connectee = true, connexionReussie = true } = {}) {
  const carte = {
    etat: { ...ETAT_INITIAL, connectee },
    async connecter(id, url) {
      journal.push(`connecter ${id} ${url}`);
      if (connexionReussie) carte.etat = { ...carte.etat, connectee: true };
      else carte.etat = { ...carte.etat, erreur: 'Aucune carte choisie.' };
    },
    async lireVersionDaplink() {
      journal.push('lireVersionDaplink');
      return null;
    },
    async flasherFirmware(id, url) {
      journal.push(`flasherFirmware ${id} ${url}`);
      return false;
    },
    async redemarrer() {
      journal.push('redemarrer');
    },
    ecouterSerie() {
      return () => {};
    },
  };
  return carte;
}

// version: what steami.version gives (null: MicroPython without it);
// muette: MicroPython does not answer (no firmware). bloquer: the program
// runs until arreter().
function fauxRepl(journal, { version = 'v0.74.0', muette = false, bloquer = false } = {}) {
  let enCours = null;
  return {
    async interrompre() {
      journal.push('interrompre');
      return !muette;
    },
    async lireVersion() {
      journal.push('lireVersion');
      return version;
    },
    async arreter() {
      journal.push('arreter');
      enCours?.resoudre({ erreur: null, arrete: true });
      return true;
    },
    async ecrireFichierRam(nom, contenu) {
      journal.push(`ecrireFichierRam ${nom} ${contenu}`);
    },
    async executer(code, { surSortie }) {
      journal.push(`executer ${code}`);
      surSortie('° 3\r\n');
      if (!bloquer) return { erreur: null, arrete: false };
      enCours = differee();
      return enCours.promesse;
    },
  };
}

function preparer({ carte: optionsCarte, repl: optionsRepl, reponse = 'non' } = {}) {
  const journal = [];
  const questions = [];
  const carte = fausseCarte(journal, optionsCarte);
  const repl = fauxRepl(journal, optionsRepl);
  const session = creerSession({ planifier: (fn) => fn() });
  const dependances = {
    ...dependancesEssai({ carte, session, creerRepl: () => repl, version: 'v0.74.0', urls: URLS }),
    demander: async (type, donnees) => {
      questions.push({ type, donnees });
      return reponse;
    },
    delais: { demarrage: 20, relance: 1, redemarrage: 20 },
  };
  return { journal, questions, carte, session, dependances };
}

test('main.py goes as the code, the other files as the files of the run', () => {
  assert.deepEqual(partiesDuProjet(PROJET), {
    code: 'import capteurs\nprint("°", capteurs.SEUIL)',
    fichiers: [{ nom: 'capteurs.py', contenu: 'SEUIL = 3' }],
  });
});

test('the pins of the editor: the firmware of firmware.json, no DAPLink check', async () => {
  const deps = dependancesEssai({
    carte: {},
    session: creerSession(),
    creerRepl: () => null,
    version: 'v0.74.0',
    urls: URLS,
  });
  assert.deepEqual(await deps.epingles(), { micropython: { version: 'v0.74.0' }, daplink: null });
  assert.deepEqual(deps.urls, URLS);
});

test('Essayer sends the project shown and its output reaches the session', async () => {
  const { journal, session, dependances } = preparer();
  const r = await essayerProjet(PROJET, dependances);
  assert.equal(r.fin, 'lance');
  assert.ok(journal.includes('ecrireFichierRam capteurs.py SEUIL = 3'));
  assert.ok(journal.includes('executer import capteurs\nprint("°", capteurs.SEUIL)'));
  assert.ok(!journal.includes('lireVersionDaplink'));
  assert.equal(session.etat.actif, ID_EDITEUR);
  assert.equal(session.etat.sortie, '° 3\r\n');
});

test('Essayer connects first, with the vendored DAP.js', async () => {
  const { journal, dependances } = preparer({ carte: { connectee: false } });
  await essayerProjet(PROJET, dependances);
  assert.equal(journal[0], `connecter ${ID_EDITEUR} /vendor/dap.umd.js`);
});

test('no board chosen: nothing runs', async () => {
  const { journal, dependances } = preparer({
    carte: { connectee: false, connexionReussie: false },
  });
  const r = await essayerProjet(PROJET, dependances);
  assert.equal(r.fin, 'connexion');
  assert.deepEqual(journal, [`connecter ${ID_EDITEUR} /vendor/dap.umd.js`]);
});

test('a board without MicroPython: the install is asked, refused, nothing is flashed', async () => {
  const { journal, questions, dependances } = preparer({ repl: { muette: true } });
  const r = await essayerProjet(PROJET, dependances);
  assert.equal(r.fin, 'annule');
  assert.equal(questions.length, 1);
  assert.equal(questions[0].type, 'installation');
  assert.equal(questions[0].donnees.version, 'v0.74.0');
  assert.equal(questions[0].donnees.raison, 'absent');
  assert.ok(!journal.some((l) => l.startsWith('flasherFirmware')));
  assert.ok(!journal.some((l) => l.startsWith('executer')));
});

test('an older MicroPython: the install of the pinned .bin is offered and run on yes', async () => {
  const { journal, questions, dependances } = preparer({
    repl: { version: 'v0.73.0' },
    reponse: 'oui',
  });
  await essayerProjet(PROJET, dependances);
  assert.equal(questions[0].donnees.raison, 'ancien');
  assert.ok(journal.includes(`flasherFirmware ${ID_EDITEUR} ${URLS.firmware}`));
});

test('Arrêter stops the program that runs', async () => {
  const { session, dependances } = preparer({ repl: { bloquer: true } });
  const essai = essayerProjet(PROJET, dependances);
  while (session.etat.etape !== 'programme') await new Promise((r) => setTimeout(r, 1));
  assert.equal(
    etatBoutons({
      webusb: true,
      etatCarte: { ...ETAT_INITIAL, connectee: true },
      etatSession: session.etat,
    }).arreter,
    true,
  );
  assert.equal(await arreter({ session }), true);
  assert.equal((await essai).fin, 'arrete');
  assert.equal(session.etat.etape, 'fini');
  assert.equal(session.etat.message, 'Programme arrêté.');
});

test('without WebUSB, no board button can be used', () => {
  const b = etatBoutons({ webusb: false, etatCarte: ETAT_INITIAL, etatSession: SESSION_INITIALE });
  assert.deepEqual(b, { essayer: false, arreter: false, connecter: false, deconnecter: false });
});

test('at rest, Essayer and Connecter can be used, Arrêter cannot', () => {
  const b = etatBoutons({ webusb: true, etatCarte: ETAT_INITIAL, etatSession: SESSION_INITIALE });
  assert.deepEqual(b, { essayer: true, arreter: false, connecter: true, deconnecter: false });
});

test('during an install, nothing can be clicked', () => {
  const b = etatBoutons({
    webusb: true,
    etatCarte: { ...ETAT_INITIAL, connectee: true, occupee: true },
    etatSession: { ...SESSION_INITIALE, etape: 'installation' },
  });
  assert.deepEqual(b, { essayer: false, arreter: false, connecter: false, deconnecter: false });
});

test('the header pill follows the board and the program', () => {
  const connectee = { ...ETAT_INITIAL, connectee: true };
  assert.equal(statutBandeau(ETAT_INITIAL, SESSION_INITIALE), 'deconnectee');
  assert.equal(statutBandeau(connectee, SESSION_INITIALE), 'connectee');
  assert.equal(
    statutBandeau(connectee, { ...SESSION_INITIALE, actif: ID_EDITEUR, etape: 'programme' }),
    'programme',
  );
  assert.equal(statutBandeau({ ...connectee, occupee: true }, SESSION_INITIALE), 'televersement');
  assert.equal(statutBandeau({ ...ETAT_INITIAL, connexion: true }, SESSION_INITIALE), 'connexion');
});

test('the texts of the package use the words of the editor', () => {
  assert.match(adapterTexte(TEXTE_CARTE_PERDUE), /cliquer de nouveau sur « Essayer »\./);
  assert.match(
    adapterTexte(texteInstallation('v0.74.0', 'absent')),
    /Installer MicroPython v0\.74\.0 pour essayer ce programme\./,
  );
  assert.equal(adapterTexte(null), null);
});

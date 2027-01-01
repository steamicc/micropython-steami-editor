// The editor side of "Essayer", with the real sequence of the package
// (travaillerSurCarte, creerSession) over a fake board and a fake REPL, as in the tests
// of the package.
import assert from 'node:assert/strict';
import test from 'node:test';
import { creerObservation } from '../observation/observation.mjs';
import { ETAT_INITIAL } from '@steamicc/board-connection/carte';
import { ErreurLecteur } from '@steamicc/board-connection/carte-logique';
import {
  SESSION_INITIALE,
  creerSession,
  messageSession,
} from '@steamicc/board-connection/deroulement';
import { BLOCS_RAM } from '@steamicc/board-connection/repl';
import {
  ID_EDITEUR,
  arreterEssai,
  deconnecterCarte,
  dependancesEssai,
  essayerProjet,
  partiesDuProjet,
  replSuivi,
} from './essai.mjs';
import {
  arretEnCours,
  avertissementFirmware,
  carteOccupee,
  etatBoutons,
  peutArreterEssai,
  statutBandeau,
} from './situation.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { COMMANDE_RADIO } from '@steamicc/board-connection/radio-repl';
import { creerSuiviCarte } from './radio.mjs';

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
function fauxRepl(
  journal,
  {
    version = 'v0.74.0',
    muette = false,
    bloquer = false,
    pendantInterne,
    disquePlein = false,
  } = {},
) {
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
      // The text of the package does not matter: only its code.
      if (disquePlein) throw new ErreurLecteur('Impossible d’écrire.', 'disque-plein');
    },
    async executer(code, { surSortie, interne = false }) {
      journal.push(`${interne ? 'interne' : 'executer'} ${code}`);
      if (interne) return pendantInterne?.() ?? { erreur: null, arrete: false };
      surSortie('° 3\r\n');
      if (!bloquer) return { erreur: null, arrete: false };
      enCours = differee();
      return enCours.promesse;
    },
  };
}

function preparer({ carte: optionsCarte, repl: optionsRepl, reponse = 'non', suivi } = {}) {
  const journal = [];
  const questions = [];
  const carte = fausseCarte(journal, optionsCarte);
  const repl = fauxRepl(journal, optionsRepl);
  const session = creerSession({ planifier: (fn) => fn() });
  const dependances = {
    ...dependancesEssai({
      carte,
      session,
      creerRepl: () => repl,
      version: 'v0.74.0',
      urls: URLS,
      suivi,
    }),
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

test('a project too big for the RAM disk is refused before anything, console kept', async () => {
  const { journal, session, dependances } = preparer();
  session.retenir({ sortie: 'avant\r\n' });
  const gros = {
    ...PROJET,
    fichiers: [...PROJET.fichiers, { nom: 'donnees.csv', contenu: 'é'.repeat(16_380) }],
  };
  const r = await essayerProjet(gros, dependances);
  assert.equal(r.fin, 'trop-gros');
  assert.deepEqual(journal, []);
  assert.equal(session.etat.sortie, 'avant\r\n');
  assert.equal(session.etat.erreur, TEXTES.essaiTropGros(32));
  // Just under the limit (bytes, not characters): the run goes on.
  const juste = {
    ...PROJET,
    fichiers: [...PROJET.fichiers, { nom: 'donnees.csv', contenu: 'é'.repeat(16_379) }],
  };
  assert.equal((await essayerProjet(juste, dependances)).fin, 'lance');
});

test('an empty main.py is not run: the student is told what to do', async () => {
  const { journal, session, dependances } = preparer();
  const vide = { ...PROJET, fichiers: [{ nom: 'main.py', contenu: '  \n' }] };
  const r = await essayerProjet(vide, dependances);
  assert.equal(r.fin, 'vide');
  assert.deepEqual(journal, []);
  assert.equal(session.etat.message, TEXTES.mainVide);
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

test('an older MicroPython, « Continuer sans mettre à jour »: run without install, not asked again', async () => {
  const { journal, questions, session, dependances } = preparer({
    repl: { version: 'v0.73.0' },
    reponse: 'sans-mise-a-jour',
  });
  assert.equal((await essayerProjet(PROJET, dependances)).fin, 'lance');
  assert.equal(questions[0].donnees.raison, 'ancien');
  assert.ok(!journal.some((l) => l.startsWith('flasherFirmware')));
  assert.ok(journal.some((l) => l.startsWith('executer import capteurs')));
  assert.equal(session.etat.installationReportee, true);
  assert.equal((await essayerProjet(PROJET, dependances)).fin, 'lance');
  assert.equal(questions.length, 1);
});

test('the warning of an older MicroPython: while the choice applies, on a connected board', () => {
  const connectee = { ...ETAT_INITIAL, connectee: true };
  const reportee = { ...SESSION_INITIALE, installationReportee: true };
  assert.equal(
    avertissementFirmware({ etatCarte: connectee, etatSession: reportee }),
    TEXTES.firmwareAncien,
  );
  assert.equal(
    avertissementFirmware({ etatCarte: connectee, etatSession: SESSION_INITIALE }),
    null,
  );
  assert.equal(avertissementFirmware({ etatCarte: ETAT_INITIAL, etatSession: reportee }), null);
});

test('Déconnecter forgets « Continuer sans mettre à jour »: the question comes back', async () => {
  const { carte, questions, session, dependances } = preparer({
    repl: { version: 'v0.73.0' },
    reponse: 'sans-mise-a-jour',
  });
  await essayerProjet(PROJET, dependances);
  carte.deconnecter = () => {
    carte.etat = { ...carte.etat, connectee: false };
    return Promise.resolve();
  };
  await deconnecterCarte({ carte, session });
  assert.equal(session.etat.installationReportee, false);
  await essayerProjet(PROJET, dependances);
  assert.equal(questions.length, 2);
});

test('Arrêter stops the program that runs', async () => {
  const { session, dependances } = preparer({ repl: { bloquer: true } });
  const essai = essayerProjet(PROJET, dependances);
  while (session.etat.etape !== 'programme') await new Promise((r) => setTimeout(r, 1));
  assert.equal(
    etatBoutons({
      webusb: true,
      arretPossible: peutArreterEssai(session),
      etatCarte: { ...ETAT_INITIAL, connectee: true },
      etatSession: session.etat,
    }).arreter,
    true,
  );
  assert.equal(await arreterEssai(session), true);
  assert.equal((await essai).fin, 'arrete');
  assert.equal(session.etat.etape, 'fini');
  assert.equal(session.etat.message, 'Programme arrêté.');
});

test('Essayer during the stop asked for: it waits for the stop, then runs', async () => {
  const { journal, session, dependances } = preparer({ repl: { bloquer: true } });
  const repl = dependances.creerRepl();
  const arret = repl.arreter;
  const remise = differee();
  repl.arreter = async () => {
    await remise.promesse;
    return arret();
  };
  const premier = essayerProjet(PROJET, dependances);
  await etape(session, 'programme');
  const stop = arreterEssai(session);
  await etape(session, 'arret');
  assert.equal(arretEnCours(session), true);
  const boutons = etatBoutons({
    webusb: true,
    arretPossible: peutArreterEssai(session),
    arretEnCours: arretEnCours(session),
    etatCarte: { ...ETAT_INITIAL, connectee: true },
    etatSession: session.etat,
  });
  assert.equal(boutons.essayer, true);
  assert.equal(boutons.envoyer, false);
  journal.length = 0;
  const second = essayerProjet(PROJET, dependances);
  remise.resoudre();
  assert.equal(await stop, true);
  assert.equal((await premier).fin, 'arrete');
  const limite = new Promise((_, refuser) =>
    setTimeout(() => refuser(new Error('never ran')), 1000),
  );
  await Promise.race([etape(session, 'programme'), limite]);
  assert.ok(journal.includes(`executer ${PROJET.fichiers[1].contenu}`));
  repl.arreter = arret;
  await arreterEssai(session);
  assert.equal((await second).fin, 'arrete');
});

test('the reset before a launch is not a stop asked for: Essayer stays greyed', async () => {
  const { session, dependances } = preparer({ carte: { connectee: false } });
  const remise = differee();
  const repl = dependances.creerRepl();
  dependances.creerRepl = () => ({
    ...repl,
    arreter: async () => {
      await remise.promesse;
      return true;
    },
  });
  const essai = essayerProjet(PROJET, dependances);
  await etape(session, 'arret');
  assert.equal(arretEnCours(session), false);
  const boutons = etatBoutons({
    webusb: true,
    arretEnCours: arretEnCours(session),
    etatCarte: { ...ETAT_INITIAL, connectee: true },
    etatSession: session.etat,
  });
  assert.equal(boutons.essayer, false);
  remise.resoudre();
  await essai;
});

test('without WebUSB, no board button can be used', () => {
  const b = etatBoutons({ webusb: false, etatCarte: ETAT_INITIAL, etatSession: SESSION_INITIALE });
  assert.ok(Object.values(b).every((v) => v === false));
});

const AU_REPOS = peutArreterEssai(creerSession());

test('at rest, the actions and Connecter can be used, Arrêter cannot', () => {
  const b = etatBoutons({
    webusb: true,
    etatCarte: ETAT_INITIAL,
    etatSession: SESSION_INITIALE,
    arretPossible: AU_REPOS,
  });
  assert.deepEqual(b, {
    essayer: true,
    envoyer: true,
    arreter: false,
    connecter: true,
    deconnecter: false,
    fichiers: true, // reading them connects the board
    saisie: false,
  });
});

test('during an install, nothing can be clicked', () => {
  const b = etatBoutons({
    webusb: true,
    etatCarte: { ...ETAT_INITIAL, connectee: true, occupee: true },
    etatSession: { ...SESSION_INITIALE, etape: 'installation' },
    arretPossible: false,
  });
  assert.ok(Object.values(b).every((v) => v === false));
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

test('the dialog that offers to install MicroPython: a sentence for each reason', () => {
  // The package gives the first two; the last one is ours (dependancesEssai).
  for (const raison of ['absent', 'ancien', 'boucle']) {
    const phrase = TEXTES.installationProposee[raison]('v0.74.0');
    assert.match(phrase, /v0\.74\.0/);
    // « Envoyer sur la carte » opens it too.
    assert.doesNotMatch(phrase, /(?<!ré)essayer/i);
  }
});

// Waits for a stage of the run.
async function etape(session, nom) {
  while (session.etat.etape !== nom) await new Promise((r) => setTimeout(r, 1));
}

test('Arrêter before the program starts: it never starts', async () => {
  const { journal, session, dependances } = preparer({ carte: { connectee: false } });
  const remise = differee();
  const repl = dependances.creerRepl();
  dependances.creerRepl = () => ({
    ...repl,
    arreter: async () => {
      await remise.promesse;
      return true;
    },
  });
  const essai = essayerProjet(PROJET, dependances);
  await etape(session, 'arret'); // the reset before the launch
  assert.equal(peutArreterEssai(session), true);
  assert.equal(await arreterEssai(session), true);
  remise.resoudre();
  assert.equal((await essai).fin, 'abandonne');
  assert.equal(session.etat.message, 'Essai annulé.');
  assert.ok(!journal.some((l) => /^(executer|ecrireFichierRam)/.test(l)));
});

test('Arrêter on a silent board: no install is offered', async () => {
  const { questions, session, dependances } = preparer({ repl: { muette: true } });
  const essai = essayerProjet(PROJET, dependances);
  await etape(session, 'diagnostic');
  await arreterEssai(session);
  assert.equal((await essai).fin, 'abandonne');
  assert.deepEqual(questions, []);
});

test('the install cannot be cancelled', async () => {
  const { carte, session, dependances } = preparer({
    repl: { version: 'v0.73.0' },
    reponse: 'oui',
  });
  const flash = differee();
  carte.flasherFirmware = () => flash.promesse;
  const essai = essayerProjet(PROJET, dependances);
  await etape(session, 'installation');
  assert.equal(peutArreterEssai(session), false);
  assert.equal(await arreterEssai(session), null);
  assert.equal(session.etat.etape, 'installation');
  flash.resoudre(false);
  await essai;
});

test('the project run is kept with the session, not one refused meanwhile', async () => {
  const { session, dependances } = preparer();
  const essai = essayerProjet(PROJET, dependances);
  const refuse = await essayerProjet({ ...PROJET, id: 'p2', nom: 'B' }, dependances);
  assert.equal(refuse.fin, 'occupe');
  await essai;
  assert.equal(session.etat.lancement.projet, 'p1');
});

test('what was run, and where its files are, is kept for its errors', async () => {
  const { carte, session, dependances } = preparer({ carte: { connectee: false } });
  // The board is only known once it is connected.
  let serie = null;
  Object.defineProperty(carte, 'numeroSerie', { get: () => serie });
  const { connecter } = carte;
  carte.connecter = async (...args) => {
    await connecter(...args);
    serie = 'A1';
  };
  await essayerProjet(PROJET, dependances);
  assert.deepEqual(session.etat.lancement, {
    projet: 'p1',
    fichiers: ['capteurs.py', 'main.py'],
    sources: PROJET.fichiers,
    enMemoire: true,
    clavier: false,
    carte: 'A1',
  });
});

// A run whose REPL is the real one, over a board that only records the bytes:
// after the pasted code, the single Ctrl-D is what starts it.
test('the start of the program is the Ctrl-D that ends its code', async () => {
  const session = creerSession();
  session.retenir({ programmeParti: false });
  let ecouteur;
  const ecrits = [];
  const repl = replSuivi(
    {
      ecrire: async (octets) => {
        ecrits.push([...octets]);
        const recu = [...octets].join();
        const repondre = (texte) =>
          setTimeout(() => ecouteur(Uint8Array.from(texte, (c) => c.charCodeAt(0))));
        if (recu === '3,1') repondre('raw REPL; CTRL-B to exit\r\n>');
        if (recu === '5,65,1') repondre('R\x01\x80\x00');
        if (recu === '4') repondre('\x04\x04\x04>');
        // The code itself does not start anything.
        else assert.equal(session.etat.programmeParti, false);
      },
      ecouter: (fn) => {
        ecouteur = fn;
        return () => {};
      },
    },
    session,
  );
  await repl.executer('x = 1');
  assert.deepEqual(ecrits.at(-1), [4]);
  assert.equal(session.etat.programmeParti, true);

  // Code of the editor itself is not the program.
  session.retenir({ programmeParti: false });
  await repl.executer('x = 1', { interne: true });
  assert.equal(session.etat.programmeParti, false);
});

// The DAPLink dropped the end of the program: the board is asked for it (repl.mjs), but
// a program that reads the keyboard would receive that byte.
test('a lost end is looked for, unless the program reads the keyboard', async () => {
  const demander = async (main, observer) => {
    const { dependances } = preparer();
    const demandes = [];
    const { creerRepl } = dependances;
    dependances.creerRepl = (...args) => {
      const repl = creerRepl(...args);
      return {
        ...repl,
        executer(code, options) {
          if (!options.interne) demandes.push([code, options.retrouverFin]);
          return repl.executer(code, options);
        },
      };
    };
    const projet = { ...PROJET, fichiers: [{ nom: 'main.py', contenu: main }] };
    const observation = observer ? creerObservation() : null;
    await essayerProjet(projet, dependances, { observation, ligne: observer ? 1 : null });
    return demandes;
  };
  assert.deepEqual(await demander('print(1)'), [['print(1)', true]]);
  assert.deepEqual(await demander('n = input()'), [['n = input()', false]]);
  // Not marked: the observer of the fake board says nothing.
  assert.deepEqual(await demander('print(1)', true), [['print(1)', true]]);
});

test('the bus of the view goes to the observation, I2C without one', async () => {
  for (const [bus, attendu] of [
    ['serie', 'serie'],
    [undefined, 'i2c'],
  ]) {
    const observation = creerObservation();
    const { dependances } = preparer();
    await essayerProjet(PROJET, dependances, { observation, ligne: 1, bus });
    assert.equal(observation.etat.bus, attendu);
  }
});

test('stopped before the program left: the run is cancelled, not the program stopped', async () => {
  for (const [programmeParti, message] of [
    [false, 'Essai annulé.'],
    [true, 'Programme arrêté.'],
    [undefined, 'Programme arrêté.'], // unknown
  ]) {
    const { session, dependances } = preparer({ repl: { bloquer: true } });
    const essai = essayerProjet(PROJET, dependances);
    await etape(session, 'programme');
    session.retenir({ programmeParti });
    assert.equal(await arreterEssai(session), true);
    await essai;
    assert.equal(session.etat.message, message);
  }
});

test('Déconnecter clears the status, even during a program; a board that leaves does not', () => {
  for (const etat of [
    { etape: 'fini', message: 'Programme terminé.' },
    { etape: 'fini', erreur: 'Erreur.' },
    { etape: 'programme' },
  ]) {
    const session = creerSession();
    session.commencer(ID_EDITEUR);
    session.retenir(etat);
    const carte = {
      etat: { connectee: true },
      async deconnecter() {
        carte.etat = { connectee: false };
      },
    };
    deconnecterCarte({ carte, session });
    assert.equal(messageSession(session.etat), null);
    assert.equal(session.etat.erreur, null);
    assert.equal(session.etat.etape, 'fini');
  }
  // Refused (a flash under way): nothing changes.
  const session = creerSession();
  session.retenir({ etape: 'fini', message: 'Programme terminé.' });
  deconnecterCarte({ carte: { etat: { connectee: true }, async deconnecter() {} }, session });
  assert.equal(session.etat.message, 'Programme terminé.');
});

test('a RAM disk too small is said in the words of the student, by its code', async () => {
  const { session, dependances } = preparer({ repl: { disquePlein: true } });
  const resultat = await essayerProjet(PROJET, dependances);
  assert.equal(resultat.raison, 'disque-plein');
  assert.equal(session.etat.erreur, TEXTES.essaiTropGros(BLOCS_RAM / 2));
});

const AVEC_DONNEES = {
  ...PROJET,
  fichiers: [...PROJET.fichiers, { nom: 'donnees.csv', contenu: '1;2' }],
};
const CHDIR = "interne __import__('os').chdir('/ram')";

test('a data file in the project: the program starts in /ram, its lines unchanged', async () => {
  const { journal, dependances } = preparer();
  assert.equal((await essayerProjet(AVEC_DONNEES, dependances)).fin, 'lance');
  assert.deepEqual(journal.slice(-2), [CHDIR, `executer ${PROJET.fichiers[1].contenu}`]);
  // Nothing new without one.
  const sans = preparer();
  await essayerProjet(PROJET, sans.dependances);
  assert.ok(!sans.journal.some((l) => l.startsWith('interne')));
});

test('stopped between this setting and the program: cancelled, then a reset', async () => {
  let arret;
  const p = preparer({
    repl: {
      // The setting itself ends as usual: the stop came just after it.
      pendantInterne() {
        arret = arreterEssai(p.session);
        return null;
      },
    },
  });
  p.session.retenir({ programmeParti: false });
  const { fin } = await essayerProjet(AVEC_DONNEES, p.dependances);
  await arret;
  assert.equal(fin, 'arrete');
  assert.equal(p.session.etat.message, 'Essai annulé.');
  assert.ok(!p.journal.some((l) => l.startsWith('executer')));
  // repl.arreter() resets MicroPython, which goes back to /flash.
  assert.equal(p.journal.at(-1), 'arreter');
});

test('the folder cannot be set: its error ends the run, the program does not start', async () => {
  const p = preparer({
    repl: { pendantInterne: () => ({ erreur: 'OSError: [Errno 2] ENOENT', arrete: false }) },
  });
  assert.equal((await essayerProjet(AVEC_DONNEES, p.dependances)).fin, 'erreur-python');
  assert.equal(p.session.etat.traceback, 'OSError: [Errno 2] ENOENT');
  assert.ok(!p.journal.some((l) => l.startsWith('executer')));
});

test('a board in a loop is not reset by the sequence of the package', async () => {
  const { journal, session, dependances } = preparer();
  await dependances.carte.redemarrer();
  session.retenir({ boucle: true });
  await dependances.carte.redemarrer();
  assert.deepEqual(journal, ['redemarrer']);
});

// --- The radio of the board (radio.mjs) ----------------------------------------

const EPINGLES_CARTE = {
  daplink: { release: '2026-11-29.5', numero: 5, date: 20261129 },
  pile: { version: '1.20.0', secteurs: 20 },
};

function suiviSteami() {
  const suivi = creerSuiviCarte(EPINGLES_CARTE);
  suivi.connecter('0839000012345678');
  return suivi;
}

test('the first Essayer reads the radio, as code of the editor, just before the program', async () => {
  const suivi = suiviSteami();
  const { journal, dependances } = preparer({ suivi });
  assert.equal((await essayerProjet(PROJET, dependances)).fin, 'lance');
  const radio = journal.indexOf(`interne ${COMMANDE_RADIO}`);
  const programme = journal.indexOf('executer import capteurs\nprint("°", capteurs.SEUIL)');
  assert.ok(radio >= 0 && programme > radio);
  // The board was at rest and MicroPython checked: after the firmware decision.
  assert.ok(journal.indexOf('lireVersion') < radio);
  assert.equal(suivi.etat.radioDemandee, true);
});

test('the radio is read once per connection, not at every Essayer', async () => {
  const suivi = suiviSteami();
  const { journal, dependances } = preparer({ suivi });
  await essayerProjet(PROJET, dependances);
  await essayerProjet(PROJET, dependances);
  assert.equal(journal.filter((l) => l === `interne ${COMMANDE_RADIO}`).length, 1);
});

test('the radio is read before the folder of a run with data files', async () => {
  const { journal, dependances } = preparer({ suivi: suiviSteami() });
  await essayerProjet(AVEC_DONNEES, dependances);
  const internes = journal.filter((l) => l.startsWith('interne'));
  assert.equal(internes[0], `interne ${COMMANDE_RADIO}`);
});

test('Arrêter during the reading of the radio: the program never starts', async () => {
  let arret = null;
  const p = preparer({
    suivi: suiviSteami(),
    repl: {
      pendantInterne() {
        arret ??= arreterEssai(p.session);
        return null;
      },
    },
  });
  p.session.retenir({ programmeParti: false });
  // With a data file: its folder is not set after the stop either.
  const { fin } = await essayerProjet(AVEC_DONNEES, p.dependances);
  await arret;
  assert.equal(fin, 'arrete');
  assert.ok(!p.journal.includes(CHDIR));
  assert.ok(!p.journal.some((l) => l.startsWith('executer')));
});

test('a mute board is not read: the install is asked, nothing runs', async () => {
  const suivi = suiviSteami();
  const { journal, dependances } = preparer({ suivi, repl: { muette: true } });
  await essayerProjet(PROJET, dependances);
  assert.ok(!journal.includes(`interne ${COMMANDE_RADIO}`));
  assert.equal(suivi.etat.radio, undefined);
});

test('a radio reading that does not answer: given up, and Essayer goes on', async () => {
  const suivi = creerSuiviCarte(EPINGLES_CARTE, { delaiRadio: 20 });
  suivi.connecter('0839000012345678');
  let muette = null;
  const p = preparer({
    suivi,
    repl: {
      pendantInterne() {
        muette = differee();
        return muette.promesse;
      },
    },
  });
  const repl = p.dependances.creerRepl();
  const arreter = repl.arreter;
  repl.arreter = async () => {
    muette?.resoudre({ erreur: null, arrete: true });
    return arreter();
  };
  const { fin } = await essayerProjet(PROJET, p.dependances);
  assert.equal(fin, 'lance');
  assert.ok(
    p.journal.indexOf('arreter') < p.journal.indexOf(`executer ${PROJET.fichiers[1].contenu}`),
  );
  assert.ok(p.journal.includes(`executer ${PROJET.fichiers[1].contenu}`));
  assert.equal(suivi.etat.radio, null);
  assert.deepEqual(suivi.avertissements, []);
});

test('a project without a confirmation is run without any question', async () => {
  const { questions, dependances } = preparer();
  assert.equal((await essayerProjet(PROJET, dependances)).fin, 'lance');
  assert.deepEqual(questions, []);
});

test('a confirmation refused: the board gets nothing, the last run stays the one kept', async () => {
  const { journal, questions, session, dependances } = preparer();
  await essayerProjet(PROJET, dependances);
  journal.length = 0;
  const exemple = { ...PROJET, id: 'exemple:a/b', nom: 'Journal', confirmation: 'Efface tout' };
  assert.equal((await essayerProjet(exemple, dependances)).fin, 'annule');
  assert.deepEqual(questions, [
    { type: 'confirmation', donnees: { id: ID_EDITEUR, texte: 'Efface tout' } },
  ]);
  assert.deepEqual(journal, []);
  assert.equal(session.etat.lancement.projet, 'p1');
});

test('a confirmation refused after an error: the status says the run was cancelled', async () => {
  const { session, dependances } = preparer();
  session.retenir({ message: TEXTES.programmeErreur, erreur: 'E' });
  const exemple = { ...PROJET, id: 'exemple:a/b', nom: 'Journal', confirmation: 'Efface tout' };
  assert.equal((await essayerProjet(exemple, dependances)).fin, 'annule');
  assert.equal(session.etat.message, TEXTES.essaiAnnule);
  assert.equal(session.etat.erreur, null);
});

test('a confirmation refused while a program runs: its status stays', async () => {
  const { session, dependances } = preparer();
  const jeton = session.commencer(ID_EDITEUR);
  session.changer(jeton, { etape: 'programme', message: 'Programme en cours.' });
  const exemple = { ...PROJET, id: 'exemple:a/b', nom: 'Journal', confirmation: 'Efface tout' };
  assert.equal((await essayerProjet(exemple, dependances)).fin, 'annule');
  assert.equal(session.etat.message, 'Programme en cours.');
});

test('a confirmation accepted: the run is the one of the example', async () => {
  const { session, dependances } = preparer({ reponse: 'oui' });
  const exemple = { ...PROJET, id: 'exemple:a/b', nom: 'Journal', confirmation: 'Efface tout' };
  assert.equal((await essayerProjet(exemple, dependances)).fin, 'lance');
  assert.equal(session.etat.lancement.projet, 'exemple:a/b');
});

test('the board is taken while a confirmation waits: no other action starts', async () => {
  const { session, dependances } = preparer();
  dependances.demander = (type, donnees) => session.demander(type, donnees);
  const essai = essayerProjet({ ...PROJET, confirmation: 'Efface tout' }, dependances);
  const etats = { etatCarte: dependances.carte.etat, etatSession: session.etat };
  assert.equal(carteOccupee(etats), true);
  assert.equal((await essayerProjet(PROJET, dependances)).fin, 'occupe');
  session.repondre('non');
  assert.equal((await essai).fin, 'annule');
  assert.equal(carteOccupee({ ...etats, etatSession: session.etat }), false);
});

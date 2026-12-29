// Tests du déroulement du bouton « Essayer sur la carte » (MicroPython), avec
// une carte et un REPL simulés : aucun navigateur, aucune carte.
// Lancer : node --test src/components/EssayerMicroPython/deroulement.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import {
  TEXTE_ACCES_REFUSE_MICROPYTHON,
  TEXTE_APRES_INSTALLATION,
  TEXTE_CARTE_PERDUE,
  TEXTE_CARTE_PRISE,
  TEXTE_DECONNECTEE,
  TEXTE_RESET,
  abandonnerBloc,
  arreter,
  chargerEpingles,
  creerSession,
  ditDeLaCarte,
  ditDeSession,
  essayer,
  erreurCarteAffichee,
  estOccupee,
  finirProgramme,
  lancerProgramme,
  lireFichiers,
  messageSession,
  peutArreter,
  sessionMicroPython,
  signalerDeconnexion,
  statutPastille,
  texteConsole,
  traduireMessageCarte,
  travaillerSurCarte,
} from './deroulement.mjs';
import { TEXTE_CARTE_OCCUPEE } from './micropython-logique.mjs';
import { ArretDemande, TEXTE_FLASH_PLEINE } from './repl.mjs';
import {
  ErreurLecteur,
  MESSAGE_DAPJS_INTROUVABLE,
  MESSAGE_DEBRANCHEE,
  MESSAGE_FLASH_EN_COURS,
  MESSAGE_SANS_CARTE,
  erreurPour,
  messageErreur,
  messageFrancais,
} from './carte-logique.mjs';
import { CODES_DITS, dire, texteDe } from './dits.mjs';

const BANNIERE = 'MicroPython v1.29.0 on 2026-11-26; STeaMi with STM32WB55RGV6\r\n>>> ';
const EPINGLES = {
  micropython: { version: 'v0.29.0' },
  daplink: { release: '2026-11-25.3', numero: 3, date: 20261125 },
};

// Laisse passer les promesses et minuteries en attente.
const tic = (ms = 0) => new Promise((resoudre) => setTimeout(resoudre, ms));

const sha256 = (contenu) => createHash('sha256').update(contenu).digest('hex');

// Promesse résolue de l'extérieur.
function differee() {
  let resoudre;
  const promesse = new Promise((r) => {
    resoudre = r;
  });
  return { promesse, resoudre };
}

// Carte simulée : chaque appel est noté dans le journal commun.
// Après un flash réussi, la carte redémarre : MicroPython ne répond pas
// (demarree faux) avant sa bannière, émise banniereApresFlash ms après la fin
// du flash ('pendant' : avant la fin du flash, comme quand la console reprend
// dans carte.mjs ; null : bannière perdue, la carte répond quand même après
// pretApres ms, ou jamais si pretApres est null).
function fausseCarte(journal, options = {}) {
  const {
    connectee = true,
    connexionReussie = true,
    daplink = { numero: 3, date: 20261125 },
    banniere = false,
    flash = true,
    banniereApresFlash = 10,
    pretApres = 5,
  } = options;
  const ecouteurs = new Set();
  const emettre = (texte) => {
    const octets = new TextEncoder().encode(texte);
    for (const fn of [...ecouteurs]) fn(octets);
  };
  const demarrer = () => {
    journal.push('banniere');
    carte.demarree = true;
    emettre(BANNIERE);
  };
  const carte = {
    etat: { connectee, occupee: false, erreur: null },
    demarree: true,
    instants: { finFlash: null, interrompre: [] },
    async connecter(id) {
      journal.push(`connecter ${id}`);
      if (connexionReussie) carte.etat = { ...carte.etat, connectee: true };
      else carte.etat = { ...carte.etat, erreur: 'Aucune carte choisie.' };
    },
    async lireVersionDaplink() {
      journal.push('lireVersionDaplink');
      return daplink;
    },
    async flasherFirmware(id, url) {
      journal.push(`flasherFirmware ${url}`);
      if (!flash) return false;
      carte.demarree = false;
      if (banniereApresFlash === 'pendant') demarrer();
      else if (banniereApresFlash !== null) setTimeout(demarrer, banniereApresFlash);
      else if (pretApres !== null) {
        setTimeout(() => {
          carte.demarree = true;
        }, pretApres);
      }
      carte.instants.finFlash = Date.now();
      return true;
    },
    async redemarrer() {
      journal.push('redemarrer');
      if (banniere) setTimeout(() => emettre(BANNIERE), 1);
    },
    ecouterSerie(fn) {
      ecouteurs.add(fn);
      return () => ecouteurs.delete(fn);
    },
    async ecrireSerie() {
      journal.push('ecrireSerie');
    },
    emettre,
  };
  return carte;
}

// REPL simulé : invites et versions successives (MicroPython ne répond pas
// tant que la carte redémarre) ; executer renvoie le résultat donné, ou
// attend arreter() si bloquer est vrai. fichiersBloques : l'écriture d'un
// fichier attend arreter(), puis se termine normalement ('resout' : Ctrl-C
// arrivé après la commande) ou échoue comme repl.mjs avant la correction
// ('rejette' : KeyboardInterrupt pendant la commande). lib : contenu de
// /flash/lib ; ecritureLib(nom) : appelée avant chaque écriture dans ce dossier.
function fauxRepl(journal, options = {}) {
  const {
    carte,
    invites = [true],
    versions = ['v0.29.0'],
    resultat = { erreur: null, arrete: false },
    sortie = '2\r\n',
    arreterRepond = true,
    bloquer = false,
    fichiersBloques = null,
    perdreAuSondage = false,
    lib = {},
    ecritureLib,
    v1ab = [false],
  } = options;
  let enCours = null;
  let ecriture = null;
  return {
    async interrompre() {
      journal.push('interrompre');
      carte?.instants.interrompre.push(Date.now());
      if (perdreAuSondage) {
        carte.etat = { ...carte.etat, connectee: false };
        return false;
      }
      if (carte && !carte.demarree) return false;
      return invites.length ? invites.shift() : false;
    },
    async lireVersion() {
      journal.push('lireVersion');
      return versions.length ? versions.shift() : null;
    },
    async ecrireFichierRam(nom, contenu) {
      journal.push(`ecrireFichierRam ${nom} ${contenu}`);
      if (!fichiersBloques) return;
      ecriture = differee();
      await ecriture.promesse;
      if (fichiersBloques === 'rejette') {
        throw new ErreurLecteur(`Impossible de écrire ${nom} sur la carte (KeyboardInterrupt: ).`);
      }
    },
    async estV1ab() {
      journal.push('estV1ab');
      const reponse = v1ab.length ? v1ab.shift() : false;
      if (reponse instanceof Error) throw reponse;
      return reponse;
    },
    async empreintesLib(noms) {
      journal.push(`empreintesLib ${noms.join(',')}`);
      return Object.fromEntries(noms.map((n) => [n, n in lib ? sha256(lib[n]) : null]));
    },
    async ecrireFichier(chemin, contenu) {
      journal.push(`ecrireFichier ${chemin}`);
      const nom = chemin.slice('/flash/lib/'.length);
      await ecritureLib?.(nom);
      lib[nom] = contenu;
    },
    async executer(code, { surSortie } = {}) {
      journal.push(`executer ${code}`);
      surSortie?.(sortie);
      if (!bloquer) return resultat;
      enCours = differee();
      return enCours.promesse;
    },
    async arreter() {
      journal.push('arreter');
      enCours?.resoudre({ erreur: null, arrete: true });
      enCours = null;
      ecriture?.resoudre();
      ecriture = null;
      return arreterRepond;
    },
  };
}

// Dépendances du déroulement ; reponses : réponse à chaque type d'encart.
// Phrases posées sans leur dit, dans tous les essais de ce fichier : celles des hôtes.
const sansDit = new Set();
function verifierDits(etat) {
  for (const [phrase, dit] of [
    [etat.message, etat.messageDit],
    [etat.erreur, etat.erreurDite],
  ]) {
    if (dit) assert.equal(texteDe(dit), phrase);
    else if (phrase) sansDit.add(phrase);
  }
}

function preparer(options = {}) {
  const journal = [];
  const questions = [];
  const carte = options.carte ?? fausseCarte(journal, options);
  const repl = fauxRepl(journal, { carte, ...options });
  const session = options.session ?? creerSession({ planifier: (fn) => fn() });
  session.abonner(verifierDits);
  const reponses = options.reponses ?? {};
  const dependances = {
    carte,
    creerRepl: () => repl,
    session,
    demander: options.demander
      ? options.demander
      : async (type, donnees) => {
          journal.push(`demander ${type}`);
          questions.push({ type, donnees });
          return reponses[type] ?? 'non';
        },
    epingles: async () => options.epingles ?? EPINGLES,
    urls: { dapjs: '/dap.js', firmware: '/micropython/firmware.bin' },
    delais: { demarrage: 30, relance: 2, redemarrage: 30, ...options.delais },
  };
  return { journal, questions, carte, repl, session, dependances };
}

const BLOC = { id: 'page#1', code: 'print(1+1)' };

// Journal sans les répétitions consécutives (Ctrl-C renvoyé pendant la
// fenêtre de démarrage).
const sansRepetition = (journal) => journal.filter((l, i) => l !== journal[i - 1]);

// --- Étape 0 : confirmation -------------------------------------------------

test("bloc confirm : rien n'est envoyé si l'utilisateur annule", async () => {
  const { journal, questions, dependances, session } = preparer({
    reponses: { confirmation: 'non' },
  });
  const r = await essayer({ ...BLOC, confirmation: 'Efface la flash externe.' }, dependances);
  assert.equal(r.fin, 'annule');
  assert.deepEqual(journal, ['demander confirmation']);
  assert.deepEqual(questions[0].donnees, { id: 'page#1', texte: 'Efface la flash externe.' });
  assert.equal(session.etat.etape, 'repos');
});

test('bloc confirm : rien ne part tant que « Lancer quand même » n’est pas cliqué', async () => {
  const reponse = differee();
  const { journal, dependances } = preparer({
    demander: (type) => {
      journal.push(`demander ${type}`);
      return reponse.promesse;
    },
  });
  const fin = essayer({ ...BLOC, confirmation: 'Remplace la configuration.' }, dependances);
  await tic(20);
  assert.deepEqual(journal, ['demander confirmation']);
  reponse.resoudre('oui');
  const r = await fin;
  assert.equal(r.fin, 'lance');
  assert.ok(journal.includes('executer print(1+1)'));
});

// --- Étape 1 : connexion et DAPLink -----------------------------------------

test('carte non connectée : connexion, puis essai', async () => {
  const { journal, dependances } = preparer({ connectee: false });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'lance');
  assert.equal(journal[0], 'connecter page#1');
});

test('connexion échouée : rien d’autre', async () => {
  const { journal, dependances } = preparer({ connectee: false, connexionReussie: false });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'connexion');
  assert.deepEqual(journal, ['connecter page#1']);
});

test('DAPLink ancien, « plus tard » : l’essai continue', async () => {
  const { journal, questions, dependances, session } = preparer({
    daplink: { numero: 1, date: 20250101 },
    reponses: { daplink: 'plus-tard' },
  });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'lance');
  assert.deepEqual(questions[0], {
    type: 'daplink',
    donnees: { id: 'page#1', release: '2026-11-25.3' },
  });
  assert.ok(journal.includes('executer print(1+1)'));
  assert.equal(session.etat.daplinkReporte, true);

  // Retenu pour la page : plus de question au clic suivant.
  journal.length = 0;
  await essayer(BLOC, dependances);
  assert.ok(!journal.includes('demander daplink'));
  assert.ok(!journal.includes('lireVersionDaplink'));
});

test('DAPLink ancien, « mettre à jour » : étapes affichées, rien n’est lancé', async () => {
  const { journal, dependances, session } = preparer({
    daplink: null,
    reponses: { daplink: 'oui' },
  });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'daplink');
  assert.deepEqual(session.etat.daplink, { release: '2026-11-25.3' });
  assert.ok(!journal.includes('interrompre'));
  assert.ok(!journal.some((l) => l.startsWith('executer')));
});

test('DAPLink à jour ou épinglage illisible : pas de question', async () => {
  const a = preparer();
  await essayer(BLOC, a.dependances);
  assert.ok(!a.journal.includes('demander daplink'));
  const b = preparer({ daplink: null, epingles: { ...EPINGLES, daplink: null } });
  await essayer(BLOC, b.dependances);
  assert.ok(!b.journal.includes('demander daplink'));
  assert.ok(b.journal.includes('executer print(1+1)'));
});

// --- Étapes 2 et 3 : sondage, firmware --------------------------------------

test('firmware à jour : lancé directement, sans question', async () => {
  const { journal, questions, dependances } = preparer();
  await essayer(BLOC, dependances);
  assert.deepEqual(questions, []);
  assert.deepEqual(journal, [
    'lireVersionDaplink',
    'interrompre',
    'lireVersion',
    'executer print(1+1)',
  ]);
});

test('firmware ancien, « non » : rien n’est flashé, rien n’est lancé', async () => {
  const { journal, questions, dependances } = preparer({
    versions: ['v0.28.2'],
    reponses: { installation: 'non' },
  });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'annule');
  assert.equal(questions[0].type, 'installation');
  assert.equal(questions[0].donnees.version, 'v0.29.0');
  assert.equal(questions[0].donnees.autreCause, false);
  assert.equal(questions[0].donnees.raison, 'ancien');
  assert.ok(!journal.some((l) => l.startsWith('flasherFirmware')));
  assert.ok(!journal.some((l) => l.startsWith('executer')));
  assert.ok(!journal.some((l) => l.startsWith('ecrireFichierRam')));
});

test('firmware ancien : rien n’est flashé tant que « Installer » n’est pas cliqué', async () => {
  const reponse = differee();
  const { journal, dependances } = preparer({
    versions: ['v0.28.2', 'v0.29.0'],
    invites: [true, true],
    demander: (type) => {
      journal.push(`demander ${type}`);
      return reponse.promesse;
    },
  });
  const fin = essayer(BLOC, dependances);
  await tic(20);
  assert.equal(journal.at(-1), 'demander installation');
  assert.ok(!journal.some((l) => l.startsWith('flasherFirmware')));
  reponse.resoudre('oui');
  assert.equal((await fin).fin, 'lance');
});

test('firmware ancien, « oui » : flash, nouveau sondage, puis lancement', async () => {
  const { journal, dependances, session } = preparer({
    invites: [true, true],
    versions: ['v0.28.2', 'v0.29.0'],
    reponses: { installation: 'oui' },
  });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'lance');
  assert.deepEqual(journal, [
    'lireVersionDaplink',
    'interrompre',
    'lireVersion',
    'demander installation',
    'flasherFirmware /micropython/firmware.bin',
    'banniere',
    'interrompre',
    'lireVersion',
    'executer print(1+1)',
  ]);
  assert.equal(session.etat.etape, 'fini');
});

test('firmware ancien, « sans mise à jour » : lancé sans flash, retenu pour la connexion', async () => {
  const { journal, questions, dependances, session } = preparer({
    invites: [true, true],
    versions: ['v0.28.2', 'v0.28.2'],
    reponses: { installation: 'sans-mise-a-jour' },
  });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'lance');
  assert.equal(questions[0].donnees.raison, 'ancien');
  assert.ok(!journal.some((l) => l.startsWith('flasherFirmware')));
  assert.ok(journal.includes('executer print(1+1)'));
  assert.equal(session.etat.installationReportee, true);

  // Retenu : plus de question au clic suivant, le programme part quand même.
  journal.length = 0;
  const r2 = await essayer(BLOC, dependances);
  assert.equal(r2.fin, 'lance');
  assert.ok(!journal.includes('demander installation'));
  assert.ok(!journal.some((l) => l.startsWith('flasherFirmware')));
  assert.ok(journal.includes('executer print(1+1)'));
});

test('firmware ancien, « sans mise à jour » sur une nouvelle connexion : remise à zéro avant le programme', async () => {
  const { journal, dependances } = preparer({
    connectee: false,
    versions: ['v0.28.2'],
    reponses: { installation: 'sans-mise-a-jour' },
  });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'lance');
  assert.deepEqual(journal, [
    'connecter page#1',
    'lireVersionDaplink',
    'interrompre',
    'lireVersion',
    'demander installation',
    'arreter',
    'executer print(1+1)',
  ]);
});

test('carte sans MicroPython : « sans mise à jour » ne lance rien', async () => {
  const { journal, dependances, session } = preparer({
    invites: [false],
    reponses: { installation: 'sans-mise-a-jour' },
  });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'annule');
  assert.ok(!journal.some((l) => l.startsWith('executer')));
  assert.ok(!journal.some((l) => l.startsWith('flasherFirmware')));
  assert.equal(session.etat.installationReportee, false);
});

// Carte qui répond (version donnée) ou reste muette, au choix du test ; après
// un flash, elle répond avec la version épinglée.
function carteVariable(prep, etat) {
  const { repl, carte, journal } = prep;
  repl.interrompre = async () => {
    journal.push('interrompre');
    return !etat.muette && carte.demarree;
  };
  repl.lireVersion = async () => {
    journal.push('lireVersion');
    return etat.version;
  };
  const flasher = carte.flasherFirmware;
  carte.flasherFirmware = async (...args) => {
    etat.muette = false;
    etat.version = 'v0.29.0';
    return flasher(...args);
  };
}

test('choix retenu, carte devenue muette : la question revient (raison absent)', async () => {
  const etat = { muette: false, version: 'v0.28.2' };
  const prep = preparer({ reponses: { installation: 'sans-mise-a-jour' } });
  carteVariable(prep, etat);
  await essayer(BLOC, prep.dependances);
  assert.equal(prep.session.etat.installationReportee, true);
  etat.muette = true;
  const r = await essayer(BLOC, prep.dependances);
  assert.equal(r.fin, 'annule');
  assert.equal(prep.questions.length, 2);
  assert.equal(prep.questions[1].donnees.raison, 'absent');
  assert.ok(!prep.journal.some((l) => l.startsWith('flasherFirmware')));
});

test('choix retenu, puis installation réussie : le choix est oublié (plus d’avertissement)', async () => {
  const etat = { muette: false, version: 'v0.28.2' };
  const reponses = ['sans-mise-a-jour', 'oui'];
  const prep = preparer({ demander: async () => reponses.shift() });
  carteVariable(prep, etat);
  await essayer(BLOC, prep.dependances);
  assert.equal(prep.session.etat.installationReportee, true);
  etat.muette = true;
  const r = await essayer(BLOC, prep.dependances);
  assert.equal(r.fin, 'lance');
  assert.ok(prep.journal.some((l) => l.startsWith('flasherFirmware')));
  assert.equal(prep.session.etat.installationReportee, false);
});

test('carte partie pendant la question, « sans mise à jour » : rien n’est retenu', async () => {
  const prep = preparer({
    versions: ['v0.28.2'],
    demander: async () => {
      prep.carte.etat = { ...prep.carte.etat, connectee: false };
      return 'sans-mise-a-jour';
    },
  });
  const r = await essayer(BLOC, prep.dependances);
  assert.equal(r.fin, 'deconnectee');
  assert.equal(prep.session.etat.installationReportee, false);
});

test('« sans mise à jour » oublié quand la carte part : la question revient', async () => {
  const { journal, dependances, session } = preparer({
    invites: [true, true],
    versions: ['v0.28.2', 'v0.28.2'],
    reponses: { installation: 'sans-mise-a-jour' },
  });
  await essayer(BLOC, dependances);
  assert.equal(session.etat.installationReportee, true);
  signalerDeconnexion(session);
  assert.equal(session.etat.installationReportee, false);
  journal.length = 0;
  await essayer(BLOC, dependances);
  assert.ok(journal.includes('demander installation'));
});

test('« sans mise à jour » oublié à une nouvelle connexion (autre carte peut-être)', async () => {
  const { journal, carte, dependances, session } = preparer({
    connectee: false,
    invites: [true, true],
    versions: ['v0.28.2', 'v0.28.2'],
    reponses: { installation: 'sans-mise-a-jour' },
  });
  await essayer(BLOC, dependances);
  assert.equal(session.etat.installationReportee, true);
  // Carte partie sans que la page l'ait signalé : la connexion suivante oublie.
  carte.etat = { ...carte.etat, connectee: false };
  journal.length = 0;
  await essayer(BLOC, dependances);
  assert.ok(journal.includes('demander installation'));
});

test('bloc quitté pendant la question d’installation : « sans mise à jour » n’est pas retenu', async () => {
  const reponse = differee();
  const { dependances, session } = preparer({
    versions: ['v0.28.2'],
    demander: () => reponse.promesse,
  });
  const fin = essayer(BLOC, dependances);
  await tic(20);
  abandonnerBloc(session, BLOC.id);
  reponse.resoudre('sans-mise-a-jour');
  assert.equal((await fin).fin, 'abandonne');
  assert.equal(session.etat.installationReportee, false);
});

test('flash raté : pas de nouvel essai, rien n’est lancé', async () => {
  const { journal, dependances } = preparer({
    versions: ['v0.28.2'],
    flash: false,
    reponses: { installation: 'oui' },
  });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'installation');
  assert.equal(journal.filter((l) => l.startsWith('flasherFirmware')).length, 1);
  assert.ok(!journal.some((l) => l.startsWith('executer')));
});

test('MicroPython muet après l’installation : message, pas de nouvelle proposition', async () => {
  const { journal, dependances, session } = preparer({
    invites: [true, false],
    versions: ['v0.28.2'],
    reponses: { installation: 'oui' },
  });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'installation');
  assert.equal(journal.filter((l) => l === 'demander installation').length, 1);
  assert.equal(journal.filter((l) => l.startsWith('flasherFirmware')).length, 1);
  assert.ok(!journal.some((l) => l.startsWith('executer')));
  assert.match(session.etat.erreur, /Reset/);
});

test('pas d’invite mais bannière après redémarrage : message « carte occupée », pas d’installation proposée', async () => {
  const { journal, dependances, session } = preparer({ invites: [false], banniere: true });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'occupee');
  // Après le redémarrage, Ctrl-C est renvoyé pendant la fenêtre de démarrage.
  assert.deepEqual(sansRepetition(journal), [
    'lireVersionDaplink',
    'interrompre',
    'redemarrer',
    'interrompre',
  ]);
  assert.equal(session.etat.erreur, TEXTE_CARTE_OCCUPEE);
});

test('pas d’invite ni de bannière : installation proposée, avec l’autre cause', async () => {
  const { journal, questions, dependances } = preparer({ invites: [false] });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'annule');
  assert.deepEqual(sansRepetition(journal), [
    'lireVersionDaplink',
    'interrompre',
    'redemarrer',
    'interrompre',
    'demander installation',
  ]);
  assert.equal(questions[0].donnees.autreCause, true);
  assert.equal(questions[0].donnees.raison, 'absent');
});

test('MicroPython sans steami.version : installation proposée comme pour une version ancienne', async () => {
  const { questions, dependances } = preparer({ versions: [null] });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'annule');
  assert.equal(questions[0].donnees.raison, 'ancien');
});

test('redémarrage refusé (DAPLink ancien) : la bannière est quand même guettée', async () => {
  const { journal, dependances } = preparer({ invites: [false] });
  dependances.carte.redemarrer = async () => {
    journal.push('redemarrer');
    throw new Error('reset impossible');
  };
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'annule');
  assert.ok(journal.includes('demander installation'));
});

// --- Étapes 4 et 5 : fichiers, lancement ------------------------------------

test('fichiers annexes écrits dans /ram avant le lancement', async () => {
  const { journal, dependances } = preparer();
  await essayer(
    {
      ...BLOC,
      fichiers: [
        { nom: 'pins.py', contenu: 'A = 1' },
        { nom: 'mesh.py', contenu: 'B = 2' },
      ],
    },
    dependances,
  );
  assert.deepEqual(journal.slice(-3), [
    'ecrireFichierRam pins.py A = 1',
    'ecrireFichierRam mesh.py B = 2',
    'executer print(1+1)',
  ]);
});

test('sortie et traceback dans la console du bloc', async () => {
  const traceback = 'Traceback (most recent call last):\r\nNameError: x\r\n';
  const { dependances, session } = preparer({
    sortie: 'bonjour\r\n',
    resultat: { erreur: traceback, arrete: false },
  });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'erreur-python');
  assert.equal(session.etat.actif, 'page#1');
  assert.equal(session.etat.sortie, 'bonjour\r\n');
  assert.equal(session.etat.traceback, traceback);
  assert.equal(session.etat.etape, 'fini');
});

test('erreur de la carte en cours de route : message du bouton MicroPython', async () => {
  const { dependances, session } = preparer();
  dependances.creerRepl = () => ({
    async interrompre() {
      throw erreurPour(dire('sans-carte'), 'sans-carte');
    },
  });
  const r = await essayer(BLOC, dependances);
  assert.deepEqual(r, { fin: 'erreur', raison: 'sans-carte' });
  assert.equal(session.etat.erreur, TEXTE_CARTE_PERDUE);
});

test('épinglage du wiki illisible : rien n’est lancé', async () => {
  const { journal, dependances, session } = preparer();
  dependances.epingles = async () => {
    const err = new Error('Impossible de lire la version de MicroPython proposée par le wiki.');
    err.name = 'ErreurLecteur';
    throw err;
  };
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'erreur');
  assert.ok(!journal.includes('interrompre'));
  assert.match(session.etat.erreur, /version de MicroPython/);
});

// --- Étape 6 : arrêter, second bloc -----------------------------------------

test('second bloc lancé pendant un programme : arreter() appelé avant', async () => {
  const { journal, dependances, session } = preparer({
    invites: [true, true],
    versions: ['v0.29.0', 'v0.29.0'],
    bloquer: true,
  });
  const premier = essayer(BLOC, dependances);
  await tic(10);
  assert.equal(session.etat.etape, 'programme');
  journal.length = 0;
  const second = essayer({ id: 'page#2', code: 'print(2)' }, dependances);
  assert.equal((await premier).fin, 'arrete');
  await tic(10);
  assert.equal(journal[0], 'arreter');
  assert.ok(journal.indexOf('arreter') < journal.indexOf('executer print(2)'));
  // Le premier ne reprend pas la console.
  assert.equal(session.etat.actif, 'page#2');
  assert.equal(session.etat.etape, 'programme');
  arreter(dependances);
  await second;
});

test('second bloc : la carte ne répond pas à l’arrêt → appuyer sur Reset', async () => {
  const { journal, dependances, session } = preparer({ bloquer: true, arreterRepond: false });
  void essayer(BLOC, dependances);
  await tic(10);
  journal.length = 0;
  const r = await essayer({ id: 'page#2', code: 'print(2)' }, dependances);
  assert.equal(r.fin, 'reset');
  assert.deepEqual(journal, ['arreter']);
  assert.equal(session.etat.erreur, TEXTE_RESET);
});

test('confirmation d’un second bloc annulée : le premier programme continue', async () => {
  const { journal, dependances, session } = preparer({
    bloquer: true,
    reponses: { confirmation: 'non' },
  });
  void essayer(BLOC, dependances);
  await tic(10);
  journal.length = 0;
  const r = await essayer({ id: 'page#2', code: 'x', confirmation: 'Efface.' }, dependances);
  assert.equal(r.fin, 'annule');
  assert.deepEqual(journal, ['demander confirmation']);
  assert.equal(session.etat.actif, 'page#1');
  assert.equal(session.etat.etape, 'programme');
});

test('programme terminé puis nouvel essai : remise à zéro avant les fichiers', async () => {
  const { journal, dependances } = preparer({
    invites: [true, true],
    versions: ['v0.29.0', 'v0.29.0'],
  });
  await essayer(BLOC, dependances);
  journal.length = 0;
  await essayer({ ...BLOC, fichiers: [{ nom: 'pins.py', contenu: 'A' }] }, dependances);
  assert.deepEqual(journal.slice(-3), [
    'arreter',
    'ecrireFichierRam pins.py A',
    'executer print(1+1)',
  ]);
});

test('Arrêter : programme arrêté', async () => {
  const { dependances, session } = preparer({ bloquer: true });
  const fin = essayer(BLOC, dependances);
  await tic(10);
  assert.equal(await arreter(dependances), true);
  assert.equal((await fin).fin, 'arrete');
  assert.equal(session.etat.etape, 'fini');
  assert.equal(session.etat.message, 'Programme arrêté.');
});

test('Arrêter : la carte ne répond pas → message « appuyer sur Reset »', async () => {
  const { dependances, session } = preparer({ bloquer: true, arreterRepond: false });
  void essayer(BLOC, dependances);
  await tic(10);
  assert.equal(await arreter(dependances), false);
  assert.equal(session.etat.erreur, TEXTE_RESET);
});

test('carte perdue pendant un programme : essai terminé, nouveau REPL ensuite', async () => {
  const { dependances, session } = preparer({ bloquer: true });
  let crees = 0;
  const creer = dependances.creerRepl;
  dependances.creerRepl = () => {
    crees++;
    return creer();
  };
  void essayer(BLOC, dependances);
  await tic(10);
  dependances.carte.etat = { ...dependances.carte.etat, connectee: false };
  signalerDeconnexion(session);
  assert.equal(session.etat.etape, 'fini');
  await essayer(BLOC, dependances);
  assert.equal(crees, 2);
});

test('pendant la préparation, un autre clic est ignoré', async () => {
  const reponse = differee();
  const { journal, dependances } = preparer({
    versions: ['v0.28.2'],
    demander: (type) => {
      journal.push(`demander ${type}`);
      return reponse.promesse;
    },
  });
  void essayer(BLOC, dependances);
  await tic(10);
  const r = await essayer({ id: 'page#2', code: 'x' }, dependances);
  assert.equal(r.fin, 'occupe');
  reponse.resoudre('non');
});

test('vérification de la pile radio en cours : rien n est envoyé, pas de redémarrage', async () => {
  const { journal, dependances, session } = preparer({ banniere: true });
  dependances.pileOccupee = () => true;
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'occupe');
  assert.deepEqual(journal, []);
  assert.equal(session.etat.etape, 'repos');
});

test('pile radio prise pendant la confirmation : rien ne part après « Lancer quand même »', async () => {
  let pile = false;
  const { journal, dependances } = preparer({
    banniere: true,
    demander: async (type) => {
      journal.push(`demander ${type}`);
      pile = true;
      return 'oui';
    },
  });
  dependances.pileOccupee = () => pile;
  const r = await essayer({ ...BLOC, confirmation: 'Modifie la carte.' }, dependances);
  assert.equal(r.fin, 'occupe');
  assert.deepEqual(journal, ['demander confirmation']);
});

test('pile radio libre : l essai se déroule normalement', async () => {
  const { journal, dependances } = preparer({ banniere: true });
  dependances.pileOccupee = () => false;
  const r = await essayer(BLOC, dependances);
  assert.notEqual(r.fin, 'occupe');
  assert.ok(journal.includes('executer print(1+1)'));
});

// --- Session et fonctions pures ---------------------------------------------

test('session.demander : encart affiché, puis réponse', async () => {
  const session = creerSession({ planifier: (fn) => fn() });
  const reponse = session.demander('installation', { id: 'page#1', version: 'v0.29.0' });
  assert.deepEqual(session.etat.encart, {
    type: 'installation',
    donnees: { id: 'page#1', version: 'v0.29.0' },
  });
  session.repondre('oui');
  assert.equal(await reponse, 'oui');
  assert.equal(session.etat.encart, null);
});

test('session : la sortie est bornée', () => {
  const session = creerSession({ planifier: (fn) => fn(), limiteSortie: 20 });
  const jeton = session.commencer('page#1');
  session.ajouterSortie(jeton, 'ligne 1\nligne 2\nligne 3\nligne 4\n');
  assert.ok(session.etat.sortie.length <= 20);
  assert.ok(session.etat.sortie.endsWith('ligne 4\n'));
  assert.ok(!session.etat.sortie.startsWith('gne'));
});

test('texteConsole : fins de ligne de la carte', () => {
  assert.equal(texteConsole('a\r\nb\rc'), 'a\nb\nc');
});

test('lireFichiers : JSON du plugin', () => {
  assert.deepEqual(lireFichiers(undefined), []);
  assert.deepEqual(lireFichiers('[{"nom":"pins.py","contenu":"A = 1"}]'), [
    { nom: 'pins.py', contenu: 'A = 1' },
  ]);
  assert.equal(lireFichiers('pas du json'), null);
  assert.equal(lireFichiers('[{"nom":"pins.py"}]'), null);
});

test('chargerEpingles : versions du wiki', async () => {
  const fichiers = {
    '/m.json': { version: 'v0.29.0', taille: 1, sha256: 'x' },
    '/d.json': { release: '2026-11-25.3', numero: 3, date: 20261125, taille: 1, sha256: 'y' },
  };
  const recuperer = async (url) => ({ ok: true, json: async () => fichiers[url] });
  assert.deepEqual(
    await chargerEpingles({ micropython: '/m.json', daplink: '/d.json' }, recuperer),
    {
      micropython: { version: 'v0.29.0' },
      daplink: { release: '2026-11-25.3', numero: 3, date: 20261125 },
    },
  );
  // DAPLink illisible : pas de vérification ; MicroPython illisible : erreur.
  const sansDaplink = async (url) =>
    url === '/d.json' ? { ok: false, status: 404 } : { ok: true, json: async () => fichiers[url] };
  assert.equal(
    (await chargerEpingles({ micropython: '/m.json', daplink: '/d.json' }, sansDaplink)).daplink,
    null,
  );
  await assert.rejects(
    chargerEpingles({ micropython: '/m.json', daplink: '/d.json' }, async () => {
      throw new Error('réseau');
    }),
    /version de MicroPython/,
  );
});

test('statutPastille : état de la carte vu du bloc', () => {
  const carte = { connexion: false, connectee: true, occupee: false };
  const session = { actif: 'page#1', etape: 'programme' };
  assert.equal(statutPastille({ ...carte, connexion: true }, session, 'page#1'), 'connexion');
  assert.equal(statutPastille({ ...carte, connectee: false }, session, 'page#1'), 'deconnectee');
  assert.equal(statutPastille({ ...carte, occupee: true }, session, 'page#1'), 'televersement');
  assert.equal(statutPastille(carte, session, 'page#1'), 'programme');
  assert.equal(statutPastille(carte, session, 'page#2'), 'connectee');
});

test('sortie d’un essai remplacé : ignorée', () => {
  const session = creerSession({ planifier: (fn) => fn() });
  const premier = session.commencer('page#1');
  session.commencer('page#2');
  session.ajouterSortie(premier, 'ancien\n');
  assert.equal(session.etat.sortie, '');
  assert.equal(session.changer(premier, { etape: 'fini' }), false);
});

// --- Tour de correction 1 ----------------------------------------------------

// A. Arrêter pendant l'envoi des fichiers annexes : rien ne tourne ensuite.

const FICHIERS = [
  { nom: 'pins.py', contenu: 'A = 1' },
  { nom: 'mesh.py', contenu: 'B = 2' },
];

test('Arrêter pendant l’envoi des fichiers (écriture finie après l’arrêt) : executer n’est jamais appelé', async () => {
  const { journal, dependances, session } = preparer({ fichiersBloques: 'resout' });
  const fin = essayer({ ...BLOC, fichiers: FICHIERS }, dependances);
  await tic(10);
  assert.equal(session.etat.etape, 'fichiers');
  assert.equal(await arreter(dependances), true);
  assert.equal((await fin).fin, 'arrete');
  await tic(10);
  assert.ok(!journal.some((l) => l.startsWith('executer')), journal.join(' | '));
  assert.ok(!journal.some((l) => l.startsWith('ecrireFichierRam mesh.py')));
  assert.equal(session.etat.etape, 'fini');
  assert.equal(session.etat.message, 'Programme arrêté.');
  assert.equal(session.etat.erreur, null);
});

test('Arrêter pendant l’envoi des fichiers (KeyboardInterrupt) : pas de message d’erreur', async () => {
  const { journal, dependances, session } = preparer({ fichiersBloques: 'rejette' });
  const fin = essayer({ ...BLOC, fichiers: FICHIERS }, dependances);
  await tic(10);
  assert.equal(await arreter(dependances), true);
  assert.equal((await fin).fin, 'arrete');
  await tic(10);
  assert.ok(!journal.some((l) => l.startsWith('executer')));
  assert.equal(session.etat.erreur, null);
  assert.equal(session.etat.message, 'Programme arrêté.');
});

for (const mode of ['resout', 'rejette']) {
  test(`second bloc pendant l’envoi des fichiers (${mode}) : le premier ne lance pas son programme`, async () => {
    const { journal, dependances, session } = preparer({
      fichiersBloques: mode,
      invites: [true, true],
      versions: ['v0.29.0', 'v0.29.0'],
    });
    const premier = essayer({ ...BLOC, fichiers: [FICHIERS[0]] }, dependances);
    await tic(10);
    assert.equal(session.etat.etape, 'fichiers');
    const second = essayer({ id: 'page#2', code: 'print(2)' }, dependances);
    assert.equal((await premier).fin, 'arrete');
    assert.equal((await second).fin, 'lance');
    assert.ok(!journal.includes('executer print(1+1)'), journal.join(' | '));
    assert.ok(journal.includes('executer print(2)'));
    assert.equal(session.etat.actif, 'page#2');
    assert.equal(session.etat.erreur, null);
  });
}

// B. Question en attente : bloc quitté, carte perdue.

test('bloc quitté pendant la question d’installation : essai abandonné, rien n’est flashé', async () => {
  const session = creerSession({ planifier: (fn) => fn() });
  const { journal, dependances } = preparer({
    session,
    versions: ['v0.28.2'],
    demander: (type, donnees) => session.demander(type, donnees),
  });
  const fin = essayer(BLOC, dependances);
  await tic(10);
  assert.equal(session.etat.encart?.type, 'installation');
  abandonnerBloc(session, 'page#1');
  assert.equal((await fin).fin, 'abandonne');
  assert.equal(session.etat.encart, null);
  assert.equal(estOccupee(session.etat), false, 'les boutons Essayer sont libres');
  assert.ok(!journal.some((l) => l.startsWith('flasherFirmware')));
});

test('bloc quitté pendant la question DAPLink : pas de sondage', async () => {
  const session = creerSession({ planifier: (fn) => fn() });
  const { journal, dependances } = preparer({
    session,
    daplink: null,
    demander: (type, donnees) => session.demander(type, donnees),
  });
  const fin = essayer(BLOC, dependances);
  await tic(10);
  assert.equal(session.etat.encart?.type, 'daplink');
  abandonnerBloc(session, 'page#1');
  assert.equal((await fin).fin, 'abandonne');
  assert.equal(session.etat.daplinkReporte, false, 'pas pris pour « Plus tard »');
  assert.ok(!journal.includes('interrompre'));
  assert.equal(estOccupee(session.etat), false);
});

test('bloc quitté pendant sa confirmation : annulé, le programme d’un autre bloc continue', async () => {
  const session = creerSession({ planifier: (fn) => fn() });
  const { journal, dependances } = preparer({
    session,
    bloquer: true,
    demander: (type, donnees) => session.demander(type, donnees),
  });
  void essayer(BLOC, dependances);
  await tic(10);
  const fin = essayer({ id: 'page#2', code: 'x', confirmation: 'Efface.' }, dependances);
  await tic(10);
  abandonnerBloc(session, 'page#2');
  assert.equal((await fin).fin, 'annule');
  assert.equal(session.etat.actif, 'page#1');
  assert.equal(session.etat.etape, 'programme');
  assert.ok(!journal.includes('arreter'));
});

test('DAPLink : une réponse autre que « Plus tard » ne lance rien', async () => {
  const { journal, dependances, session } = preparer({
    daplink: null,
    reponses: { daplink: 'non' },
  });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'annule');
  assert.equal(session.etat.daplinkReporte, false);
  assert.ok(!journal.includes('interrompre'));
});

test('carte perdue pendant la question d’installation : essai terminé, rien n’est flashé', async () => {
  const session = creerSession({ planifier: (fn) => fn() });
  const { journal, dependances, carte } = preparer({
    session,
    versions: ['v0.28.2'],
    demander: (type, donnees) => session.demander(type, donnees),
  });
  const fin = essayer(BLOC, dependances);
  await tic(10);
  carte.etat = { ...carte.etat, connectee: false };
  signalerDeconnexion(session);
  assert.equal((await fin).fin, 'abandonne');
  assert.equal(session.etat.encart, null);
  assert.equal(session.etat.erreur, TEXTE_CARTE_PERDUE);
  assert.equal(estOccupee(session.etat), false);
  assert.ok(!journal.some((l) => l.startsWith('flasherFirmware')));
});

test('carte débranchée avant « Installer » : rien n’est flashé', async () => {
  const { journal, dependances, carte, session } = preparer({
    versions: ['v0.28.2'],
    demander: async (type) => {
      journal.push(`demander ${type}`);
      carte.etat = { ...carte.etat, connectee: false };
      return 'oui';
    },
  });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'deconnectee');
  assert.ok(!journal.some((l) => l.startsWith('flasherFirmware')));
  assert.equal(session.etat.erreur, TEXTE_CARTE_PERDUE);
});

test('carte débranchée pendant le sondage : pas d’installation proposée', async () => {
  const { journal, dependances, session } = preparer({ perdreAuSondage: true });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'deconnectee');
  assert.ok(!journal.includes('demander installation'));
  assert.equal(session.etat.erreur, TEXTE_CARTE_PERDUE);
});

// D. Attente bornée du redémarrage après l'installation (décision 3).

// Fonction : chaque test reçoit ses propres listes (le faux REPL les consomme).
const installation = () => ({
  invites: [true, true],
  versions: ['v0.28.2', 'v0.29.0'],
  reponses: { installation: 'oui' },
});

test('installation : la bannière est attendue avant le nouveau sondage', async () => {
  const { journal, dependances } = preparer({ ...installation(), banniereApresFlash: 15 });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'lance');
  const i = journal.indexOf('banniere');
  assert.ok(i > journal.indexOf('flasherFirmware /micropython/firmware.bin'));
  assert.ok(i < journal.lastIndexOf('interrompre'), journal.join(' | '));
});

test('installation : bannière reçue pendant le flash, sondage sans attendre le délai', async () => {
  const { carte, dependances } = preparer({
    ...installation(),
    banniereApresFlash: 'pendant',
    delais: { redemarrage: 500 },
  });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'lance');
  const attente = carte.instants.interrompre.at(-1) - carte.instants.finFlash;
  assert.ok(attente < 300, `guet branché avant le flash (attente : ${attente} ms)`);
});

test('installation sans bannière : attente bornée, puis sondage et lancement', async () => {
  const { carte, journal, dependances } = preparer({
    ...installation(),
    banniereApresFlash: null,
    pretApres: 5,
    delais: { redemarrage: 60 },
  });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'lance');
  assert.ok(!journal.includes('banniere'));
  const attente = carte.instants.interrompre.at(-1) - carte.instants.finFlash;
  assert.ok(attente >= 55, `attente du redémarrage (${attente} ms)`);
  assert.ok(attente < 1000, `attente bornée (${attente} ms)`);
});

test('installation sans réponse ensuite : message en français, flash non réessayé', async () => {
  const { journal, dependances, session } = preparer({
    ...installation(),
    banniereApresFlash: null,
    pretApres: null,
  });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'installation');
  assert.equal(journal.filter((l) => l.startsWith('flasherFirmware')).length, 1);
  assert.equal(journal.filter((l) => l === 'demander installation').length, 1);
  assert.ok(!journal.some((l) => l.startsWith('executer')));
  assert.equal(session.etat.erreur, TEXTE_APRES_INSTALLATION);
});

// --- Revue finale ------------------------------------------------------------

// I1. Bloc quitté pendant la préparation, avant toute question : l'essai se
// termine, sans encart ni action sur la carte ensuite.

test('bloc quitté pendant la vérification : ni question, ni carte touchée, boutons libres', async () => {
  const session = creerSession({ planifier: (fn) => fn() });
  const versions = differee();
  const { journal, dependances } = preparer({
    session,
    versions: ['v0.28.2'],
    demander: (type, donnees) => {
      journal.push(`demander ${type}`);
      return session.demander(type, donnees);
    },
  });
  dependances.epingles = () => versions.promesse;
  const fin = essayer(BLOC, dependances);
  await tic(5);
  assert.equal(session.etat.etape, 'verification');
  abandonnerBloc(session, 'page#1');
  versions.resoudre(EPINGLES);
  await tic(20);
  assert.equal(session.etat.encart, null, 'aucun encart pour un bloc quitté');
  assert.equal(estOccupee(session.etat), false, 'les boutons Essayer sont libres');
  assert.deepEqual(journal, [], journal.join(' | '));
  session.repondre('non');
  assert.equal((await fin).fin, 'abandonne');
});

test('bloc quitté pendant le sondage : la carte ancienne répond, rien n’est proposé ni flashé', async () => {
  const session = creerSession({ planifier: (fn) => fn() });
  const { journal, dependances } = preparer({
    session,
    versions: ['v0.28.2'],
    demander: (type, donnees) => {
      journal.push(`demander ${type}`);
      return session.demander(type, donnees);
    },
  });
  const reponse = differee();
  const repl = dependances.creerRepl();
  const interrompre = repl.interrompre;
  repl.interrompre = async () => {
    await reponse.promesse;
    return interrompre();
  };
  dependances.creerRepl = () => repl;
  const fin = essayer(BLOC, dependances);
  await tic(5);
  assert.equal(session.etat.etape, 'sondage');
  abandonnerBloc(session, 'page#1');
  reponse.resoudre();
  await tic(20);
  assert.equal(session.etat.encart, null);
  assert.equal(estOccupee(session.etat), false);
  assert.ok(!journal.includes('lireVersion'), journal.join(' | '));
  assert.ok(!journal.some((l) => l.startsWith('demander')));
  assert.ok(!journal.some((l) => l.startsWith('flasherFirmware')));
  session.repondre('non');
  assert.equal((await fin).fin, 'abandonne');
});

// I2. La connexion redémarre la carte : le premier Ctrl-C peut tomber pendant
// le démarrage et se perdre.

test('nouvelle connexion, main.py en boucle, premier Ctrl-C perdu : pas d’installation proposée', async () => {
  const { journal, dependances } = preparer({
    connectee: false,
    invites: [false, true],
    versions: ['v0.29.0'],
    reponses: { installation: 'oui' },
  });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'lance', journal.join(' | '));
  assert.ok(!journal.includes('demander installation'));
  assert.ok(!journal.some((l) => l.startsWith('flasherFirmware')));
});

test('nouvelle connexion, bannière vue au démarrage mais pas d’invite : carte occupée, pas d’installation', async () => {
  const { journal, dependances, carte, session } = preparer({
    connectee: false,
    invites: [false],
    reponses: { installation: 'oui' },
    delais: { demarrage: 5000 },
  });
  const connecter = carte.connecter;
  carte.connecter = async (id) => {
    await connecter(id);
    setTimeout(() => carte.emettre(BANNIERE), 3);
  };
  const debut = Date.now();
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'occupee', journal.join(' | '));
  // Une tentative ratée après la bannière suffit : pas toute la fenêtre.
  assert.ok(Date.now() - debut < 1000, `${Date.now() - debut} ms`);
  assert.ok(!journal.includes('redemarrer'), 'la connexion a déjà redémarré la carte');
  assert.ok(!journal.includes('demander installation'));
  assert.equal(session.etat.erreur, TEXTE_CARTE_OCCUPEE);
});

test('diagnostic : après le redémarrage, Ctrl-C finit par répondre (main.py en boucle) : pas d’installation', async () => {
  const { journal, dependances } = preparer({
    invites: [false, false, true],
    versions: ['v0.29.0'],
    reponses: { installation: 'oui' },
  });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'lance', journal.join(' | '));
  assert.ok(journal.includes('redemarrer'));
  assert.ok(!journal.includes('demander installation'));
});

// Le redémarrage du diagnostic relance boot.py et main.py, que Ctrl-C
// interrompt : leurs variables, minuteries et modules restent en mémoire.
test('diagnostic sur une connexion ouverte : remise à zéro avant le programme', async () => {
  const { journal, dependances, session } = preparer({
    invites: [false, true],
    versions: ['v0.29.0'],
  });
  assert.equal(session.etat.programmeLance, false);
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'lance', journal.join(' | '));
  assert.deepEqual(sansRepetition(journal), [
    'lireVersionDaplink',
    'interrompre',
    'redemarrer',
    'interrompre',
    'lireVersion',
    'arreter',
    'executer print(1+1)',
  ]);
});

test('nouvelle connexion, carte sans MicroPython : fenêtre bornée, puis installation proposée sans second redémarrage', async () => {
  const { journal, questions, dependances } = preparer({
    connectee: false,
    invites: [false],
    delais: { demarrage: 60 },
  });
  const debut = Date.now();
  const r = await essayer(BLOC, dependances);
  const duree = Date.now() - debut;
  assert.equal(r.fin, 'annule');
  assert.ok(duree >= 55 && duree < 1000, `fenêtre de démarrage bornée (${duree} ms)`);
  assert.ok(journal.filter((l) => l === 'interrompre').length > 1, 'Ctrl-C renvoyé');
  assert.ok(!journal.includes('redemarrer'));
  assert.equal(questions[0].type, 'installation');
  assert.equal(questions[0].donnees.autreCause, true);
  assert.equal(questions[0].donnees.raison, 'absent');
});

// I6. Premier essai d'une connexion : remise à zéro (raw REPL, sans main.py).

test('nouvelle connexion : remise à zéro avant le premier programme', async () => {
  const { journal, dependances } = preparer({ connectee: false });
  const r = await essayer(BLOC, dependances);
  assert.equal(r.fin, 'lance');
  assert.deepEqual(journal, [
    'connecter page#1',
    'lireVersionDaplink',
    'interrompre',
    'lireVersion',
    'arreter',
    'executer print(1+1)',
  ]);
});

test('carte libérée ou perdue : l’état de MicroPython est inconnu, le prochain essai remet à zéro', () => {
  const session = creerSession({ planifier: (fn) => fn() });
  signalerDeconnexion(session);
  assert.equal(session.etat.programmeLance, true);
});

// « Plus tard » sous les étapes du DAPLink : un statut cohérent.

test('« Plus tard » sous les étapes du DAPLink : le statut dit quoi faire', async () => {
  const { dependances, session } = preparer({ daplink: null, reponses: { daplink: 'oui' } });
  await essayer(BLOC, dependances);
  session.reporterDaplink();
  assert.equal(session.etat.daplink, null);
  assert.match(session.etat.message, /reportée.*Essayer sur la carte/);
});

// I3, I4, I5. Messages de la connexion partagée sous un bloc MicroPython :
// jamais « Connecter la carte », ni le .bin, ni le téléversement des pages
// Arduino.

const ARDUINO = /Connecter la carte|\.bin|page Codespace|éléversement/;

test('traduireMessageCarte : les messages des pages Arduino reformulés pour MicroPython', () => {
  const acces = messageErreur({ name: 'SecurityError', message: 'Access denied.' });
  assert.match(acces, /\.bin ci-dessous/, 'texte des pages Arduino inchangé');
  const cas = [
    MESSAGE_SANS_CARTE,
    MESSAGE_DEBRANCHEE,
    MESSAGE_FLASH_EN_COURS,
    MESSAGE_DAPJS_INTROUVABLE,
    acces,
    messageFrancais(new Error('Flash error'), 'televersement'),
    messageErreur({ name: 'NotFoundError', message: 'The device was disconnected.' }),
  ];
  for (const texte of cas) {
    const traduit = traduireMessageCarte(texte);
    assert.doesNotMatch(traduit, ARDUINO, traduit);
  }
  assert.equal(traduireMessageCarte(MESSAGE_SANS_CARTE), TEXTE_CARTE_PERDUE);
  assert.equal(traduireMessageCarte(MESSAGE_DEBRANCHEE), TEXTE_CARTE_PERDUE);
  assert.equal(traduireMessageCarte(acces), TEXTE_ACCES_REFUSE_MICROPYTHON);
  assert.match(TEXTE_ACCES_REFUSE_MICROPYTHON, /udev/);
  assert.match(TEXTE_ACCES_REFUSE_MICROPYTHON, /« Linux : accès à la carte »/);
  assert.match(TEXTE_ACCES_REFUSE_MICROPYTHON, /Thonny/);
  assert.match(traduireMessageCarte(messageFrancais(new Error('Flash error'))), /^L'installation/);
  assert.match(traduireMessageCarte(MESSAGE_FLASH_EN_COURS), /^Installation en cours/);
  // Les autres messages passent tels quels.
  assert.equal(traduireMessageCarte('Aucune carte choisie.'), 'Aucune carte choisie.');
  assert.equal(traduireMessageCarte(null), null);
});

test('erreurCarteAffichee : un seul message quand la carte est débranchée pendant un programme', () => {
  const carte = { connectee: false, erreur: MESSAGE_DEBRANCHEE, dernierClic: 'page#1' };
  const session = { actif: 'page#1', etape: 'fini', erreur: null, message: TEXTE_DECONNECTEE };
  assert.equal(erreurCarteAffichee(carte, session, 'page#1'), null);
});

test('erreurCarteAffichee : pendant la mise à jour du DAPLink, le texte du bouton MicroPython', () => {
  const carte = { connectee: false, erreur: MESSAGE_DEBRANCHEE, dernierClic: 'page#1' };
  const session = { actif: 'page#1', etape: 'fini', erreur: null, message: 'Suivre…' };
  assert.equal(erreurCarteAffichee(carte, session, 'page#1'), TEXTE_CARTE_PERDUE);
  assert.equal(erreurCarteAffichee(carte, session, 'page#2'), null, 'sous le bloc actif seulement');
  // Une erreur de l'essai l'emporte : pas de doublon.
  const avecErreur = { ...session, erreur: TEXTE_CARTE_PERDUE };
  assert.equal(erreurCarteAffichee(carte, avecErreur, 'page#1'), null);
  // Sans essai, sous le dernier bloc cliqué (connexion refusée).
  const acces = messageErreur({ name: 'SecurityError', message: 'Access denied.' });
  const refus = { connectee: false, erreur: acces, dernierClic: 'page#3' };
  const repos = { actif: null, etape: 'repos', erreur: null, message: null };
  assert.equal(erreurCarteAffichee(refus, repos, 'page#3'), TEXTE_ACCES_REFUSE_MICROPYTHON);
});

test('messageSession : l’installation dure moins d’une minute', () => {
  const texte = messageSession({ etape: 'installation', message: null });
  assert.match(texte, /moins d'une minute/);
  assert.doesNotMatch(texte, /environ/);
});

// La session de la page vit au niveau du module, comme parcoursPile côté pile
// radio : « Vérifier la pile radio » (PileRadio) lit son état occupé.
test('sessionMicroPython : une session de page, au repos au chargement', () => {
  assert.equal(typeof sessionMicroPython.abonner, 'function');
  assert.equal(sessionMicroPython.etat.etape, 'repos');
  assert.equal(estOccupee(sessionMicroPython.etat), false);
});

// --- Bibliothèques du programme (dependances) -------------------------------

const JACDAC = () => ({
  nom: 'jacdac',
  fichiers: ['jacdac.mpy', 'jacdac_slider.mpy'].map((nom) => ({
    nom,
    sha256: sha256(nom),
    lire: async () => new TextEncoder().encode(nom),
  })),
});
const EMPREINTES = 'empreintesLib jacdac.mpy,jacdac_slider.mpy';
const ECRITURES = [
  'ecrireFichier /flash/lib/jacdac.mpy',
  'ecrireFichier /flash/lib/jacdac_slider.mpy',
];
const lance = (journal) => journal.some((l) => l.startsWith('executer'));

// Textes d'état affichés, dans l'ordre.
function suivreMessages(session) {
  const vus = [];
  session.abonner((etat) => {
    const m = messageSession(etat);
    if (m !== vus.at(-1)) vus.push(m);
  });
  return vus;
}

test('bibliothèques : après la remise à zéro, avant les fichiers annexes et le programme', async () => {
  const { journal, dependances, session } = preparer({ connectee: false });
  const messages = suivreMessages(session);
  const r = await essayer(
    { ...BLOC, fichiers: [{ nom: 'pins.py', contenu: 'A = 1' }], dependances: [JACDAC()] },
    dependances,
  );
  assert.equal(r.fin, 'lance');
  assert.deepEqual(journal, [
    'connecter page#1',
    'lireVersionDaplink',
    'interrompre',
    'lireVersion',
    'arreter',
    EMPREINTES,
    ...ECRITURES,
    'ecrireFichierRam pins.py A = 1',
    'executer print(1+1)',
  ]);
  assert.deepEqual(messages.slice(-4), [
    'Installation de jacdac…',
    'Envoi des fichiers annexes…',
    'Programme en cours.',
    'Programme terminé.',
  ]);
});

// Pilotes des V1a/V1b : installés selon la réponse de la carte, quels que soient
// les imports du programme.
const PILOTE = () => ({
  nom: 'wsen_pads',
  condition: 'v1ab',
  fichiers: ['wsen_pads/__init__.mpy', 'wsen_pads/device.mpy'].map((nom) => ({
    nom,
    sha256: sha256(nom),
    lire: async () => new TextEncoder().encode(nom),
  })),
});
const ECRITURES_PILOTE = [
  'ecrireFichier /flash/lib/wsen_pads/__init__.mpy',
  'ecrireFichier /flash/lib/wsen_pads/device.mpy',
];

test('pilote V1a/V1b sur une V1c : la carte est interrogée, rien n’est installé', async () => {
  const { journal, dependances, session } = preparer({ connectee: false, v1ab: [false] });
  const etapes = new Set();
  session.abonner((etat) => etapes.add(etat.etape));
  const r = await essayer({ ...BLOC, dependances: [PILOTE()] }, dependances);
  assert.equal(r.fin, 'lance');
  assert.deepEqual(journal, [
    'connecter page#1',
    'lireVersionDaplink',
    'interrompre',
    'lireVersion',
    'estV1ab',
    'arreter',
    'executer print(1+1)',
  ]);
  assert.ok(!etapes.has('dependances'));
});

test('pilote V1a/V1b sur une V1b : installé avec les autres, avant le programme', async () => {
  const { journal, dependances, session } = preparer({ connectee: false, v1ab: [true] });
  const messages = suivreMessages(session);
  const r = await essayer({ ...BLOC, dependances: [JACDAC(), PILOTE()] }, dependances);
  assert.equal(r.fin, 'lance');
  assert.deepEqual(journal.slice(-8), [
    'estV1ab',
    'arreter',
    'empreintesLib jacdac.mpy,jacdac_slider.mpy,wsen_pads/__init__.mpy,wsen_pads/device.mpy',
    ...ECRITURES,
    ...ECRITURES_PILOTE,
    'executer print(1+1)',
  ]);
  assert.ok(messages.includes('Installation de jacdac, wsen_pads…'));
});

test('pilote V1a/V1b : une question par connexion, posée de nouveau après une reconnexion', async () => {
  const { journal, dependances, session, carte } = preparer({
    v1ab: [true, false],
    invites: [true, true, true],
    versions: ['v0.29.0', 'v0.29.0', 'v0.29.0'],
  });
  await essayer({ ...BLOC, dependances: [PILOTE()] }, dependances);
  await essayer({ ...BLOC, dependances: [PILOTE()] }, dependances);
  assert.equal(journal.filter((l) => l === 'estV1ab').length, 1);
  signalerDeconnexion(session);
  carte.etat = { ...carte.etat, connectee: false };
  journal.length = 0;
  const r = await essayer({ ...BLOC, dependances: [PILOTE()] }, dependances);
  assert.equal(r.fin, 'lance');
  assert.equal(journal.filter((l) => l === 'estV1ab').length, 1);
  assert.ok(!journal.some((l) => l.startsWith('ecrireFichier')));
});

test('pilote V1a/V1b : firmware sans réponse ou carte en erreur, rien d’installé', async () => {
  for (const reponse of [null, new ErreurLecteur('Réponse inattendue de la carte.')]) {
    const { journal, dependances } = preparer({ v1ab: [reponse] });
    const r = await essayer({ ...BLOC, dependances: [PILOTE()] }, dependances);
    assert.equal(r.fin, 'lance');
    assert.ok(journal.includes('estV1ab'));
    assert.ok(!journal.some((l) => /empreintesLib|ecrireFichier/.test(l)), String(reponse));
  }
});

test('pilote V1a/V1b : condition inconnue, jamais installé ; sans condition, aucune question', async () => {
  const { journal, dependances } = preparer({ v1ab: [true] });
  await essayer({ ...BLOC, dependances: [{ ...PILOTE(), condition: 'v2' }] }, dependances);
  assert.ok(!journal.some((l) => /empreintesLib|ecrireFichier/.test(l)));
  const sans = preparer();
  await essayer({ ...BLOC, dependances: [JACDAC()] }, sans.dependances);
  assert.ok(!sans.journal.includes('estV1ab'));
});

test('pilote V1a/V1b : après l’installation de MicroPython, la question précède une remise à zéro', async () => {
  const { journal, dependances } = preparer({ ...installation(), v1ab: [true] });
  const r = await essayer({ ...BLOC, dependances: [PILOTE()] }, dependances);
  assert.equal(r.fin, 'lance');
  const question = journal.lastIndexOf('estV1ab');
  assert.ok(question > journal.findIndex((l) => l.startsWith('flasherFirmware')));
  assert.equal(journal[question + 1], 'arreter');
  assert.deepEqual(journal.slice(-3), [...ECRITURES_PILOTE, 'executer print(1+1)']);
});

test('bibliothèques : firmware installé au même clic, installées après lui', async () => {
  const { journal, dependances } = preparer({
    ...installation(),
  });
  const r = await essayer({ ...BLOC, dependances: [JACDAC()] }, dependances);
  assert.equal(r.fin, 'lance');
  const flash = journal.findIndex((l) => l.startsWith('flasherFirmware'));
  assert.ok(flash >= 0);
  assert.ok(!journal.slice(0, flash).some((l) => /empreintesLib|ecrireFichier/.test(l)));
  assert.deepEqual(journal.slice(-4), [EMPREINTES, ...ECRITURES, 'executer print(1+1)']);
});

test('bibliothèques déjà installées : aucune écriture, aucune étape affichée', async () => {
  const { journal, dependances, session } = preparer({
    lib: { 'jacdac.mpy': 'jacdac.mpy', 'jacdac_slider.mpy': 'jacdac_slider.mpy' },
  });
  const etapes = new Set();
  session.abonner((etat) => etapes.add(etat.etape));
  await essayer({ ...BLOC, dependances: [JACDAC()] }, dependances);
  assert.deepEqual(journal.slice(-2), [EMPREINTES, 'executer print(1+1)']);
  assert.ok(!etapes.has('dependances'));
});

test('bibliothèques : liste vide, même déroulement que sans elle', async () => {
  const { journal, dependances } = preparer();
  await essayer({ ...BLOC, dependances: [] }, dependances);
  assert.deepEqual(journal, [
    'lireVersionDaplink',
    'interrompre',
    'lireVersion',
    'executer print(1+1)',
  ]);
});

test('bibliothèques, flash pleine : message existant, programme non lancé', async () => {
  const { journal, dependances, session } = preparer({
    ecritureLib: () => {
      throw erreurPour(dire('flash-pleine'), 'flash-pleine');
    },
  });
  const r = await essayer({ ...BLOC, dependances: [JACDAC()] }, dependances);
  assert.equal(r.fin, 'erreur');
  assert.equal(session.etat.etape, 'fini');
  assert.equal(session.etat.erreur, TEXTE_FLASH_PLEINE);
  assert.equal(messageSession(session.etat), null);
  assert.equal(journal.at(-1), ECRITURES[0]);
});

test('bibliothèques, hors ligne : message en français, rien d’écrit, programme non lancé', async () => {
  const { journal, dependances, session } = preparer();
  const jacdac = JACDAC();
  jacdac.fichiers[1].lire = async () => {
    throw new TypeError('Failed to fetch');
  };
  const r = await essayer({ ...BLOC, dependances: [jacdac] }, dependances);
  assert.deepEqual(r, { fin: 'erreur', raison: 'telechargement' });
  assert.match(session.etat.erreur, /^Impossible de télécharger la bibliothèque jacdac :/);
  assert.equal(journal.at(-1), EMPREINTES);
});

test('Arrêter pendant l’installation des bibliothèques : programme non lancé, l’essai suivant complète', async () => {
  const commencee = differee();
  const ecriture = differee();
  let bloquer = true;
  const { journal, dependances, session, repl } = preparer({
    invites: [true, true],
    versions: ['v0.29.0', 'v0.29.0'],
    ecritureLib: async (nom) => {
      if (!bloquer || nom !== 'jacdac_slider.mpy') return;
      commencee.resoudre();
      await ecriture.promesse;
      throw new ArretDemande();
    },
  });
  const arreterRepl = repl.arreter;
  repl.arreter = async () => {
    ecriture.resoudre();
    return arreterRepl();
  };
  const fin = essayer({ ...BLOC, dependances: [JACDAC()] }, dependances);
  // Pas une durée : avant d'écrire, l'empreinte SHA-256 des fichiers se calcule hors du fil
  // principal. Un arrêt plus tôt tomberait pendant le téléchargement, où rien n'est écrit.
  await commencee.promesse;
  assert.equal(session.etat.etape, 'dependances');
  assert.equal(await arreter(dependances), true);
  assert.equal((await fin).fin, 'arrete');
  assert.ok(!lance(journal));
  assert.equal(session.etat.message, 'Programme arrêté.');
  assert.equal(session.etat.erreur, null);

  bloquer = false;
  journal.length = 0;
  assert.equal((await essayer({ ...BLOC, dependances: [JACDAC()] }, dependances)).fin, 'lance');
  assert.deepEqual(journal.slice(-3), [EMPREINTES, ECRITURES[1], 'executer print(1+1)']);
});

test('second bloc pendant le téléchargement d’une bibliothèque : le premier n’écrit rien', async () => {
  const { journal, dependances, session } = preparer({
    invites: [true, true],
    versions: ['v0.29.0', 'v0.29.0'],
  });
  const telechargement = differee();
  const jacdac = JACDAC();
  const { lire } = jacdac.fichiers[0];
  jacdac.fichiers[0].lire = () => telechargement.promesse.then(lire);
  const premier = essayer({ ...BLOC, dependances: [jacdac] }, dependances);
  await tic(10);
  assert.equal(session.etat.etape, 'dependances');
  const second = essayer({ id: 'page#2', code: 'print(2)' }, dependances);
  telechargement.resoudre();
  assert.equal((await premier).fin, 'arrete');
  assert.equal((await second).fin, 'lance');
  assert.ok(journal.includes('arreter'));
  assert.ok(!journal.some((l) => l.startsWith('ecrireFichier')));
  assert.ok(!journal.includes('executer print(1+1)'));
  assert.equal(session.etat.actif, 'page#2');
});

for (const signalee of [true, false]) {
  test(`carte débranchée pendant l’installation des bibliothèques (signalée : ${signalee}) : plus rien n’est écrit`, async () => {
    const { journal, carte, dependances, session } = preparer({
      ecritureLib: () => {
        carte.etat = { ...carte.etat, connectee: false };
        if (signalee) signalerDeconnexion(session);
      },
    });
    const r = await essayer({ ...BLOC, dependances: [JACDAC()] }, dependances);
    assert.equal(r.fin, signalee ? 'arrete' : 'deconnectee');
    assert.equal(journal.at(-1), ECRITURES[0]);
    assert.equal(session.etat.etape, 'fini');
    if (signalee) assert.equal(session.etat.message, TEXTE_DECONNECTEE);
    else assert.equal(session.etat.erreur, TEXTE_CARTE_PERDUE);
  });
}

test('étape « dependances » : Arrêter possible, autre bloc permis, texte et pastille', () => {
  const session = creerSession({ planifier: (fn) => fn() });
  const j = session.commencer('a');
  session.changer(j, { etape: 'dependances', bibliotheques: ['jacdac', 'autre'] });
  assert.equal(estOccupee(session.etat), false);
  assert.equal(peutArreter(session.etat), true);
  assert.equal(messageSession(session.etat), 'Installation de jacdac, autre…');
  assert.equal(
    statutPastille({ connexion: false, connectee: true, occupee: false }, session.etat, 'a'),
    'connectee',
  );
  assert.equal(
    messageSession({ ...session.etat, bibliotheques: [] }),
    'Installation des bibliothèques…',
  );
});

// Une autre action de la page prend la carte : vérification de la pile radio,
// ou téléversement.
const PRENEURS = {
  pileOccupee: (p) => {
    let prise = false;
    p.dependances.pileOccupee = () => prise;
    return (valeur) => {
      prise = valeur;
    };
  },
  'carte.etat.occupee': (p) => (valeur) => {
    p.carte.etat = { ...p.carte.etat, occupee: valeur };
  },
};

for (const [nom, preneur] of Object.entries(PRENEURS)) {
  test(`carte prise pendant le téléchargement d’une bibliothèque (${nom}) : plus rien n’est envoyé`, async () => {
    const p = preparer();
    const prendre = preneur(p);
    const jacdac = JACDAC();
    const { lire } = jacdac.fichiers[0];
    jacdac.fichiers[0].lire = () => {
      prendre(true);
      return lire();
    };
    const r = await essayer({ ...BLOC, fichiers: FICHIERS, dependances: [jacdac] }, p.dependances);
    assert.equal(r.fin, 'prise');
    assert.equal(p.journal.at(-1), EMPREINTES);
    assert.equal(p.session.etat.etape, 'fini');
    assert.equal(p.session.etat.erreur, TEXTE_CARTE_PRISE);
  });

  test(`carte prise puis rendue pendant le téléchargement (${nom}) : l’essai ne reprend pas`, async () => {
    const p = preparer();
    const prendre = preneur(p);
    const jacdac = JACDAC();
    const { lire } = jacdac.fichiers[0];
    jacdac.fichiers[0].lire = async () => {
      prendre(true);
      await tic(150);
      prendre(false);
      return lire();
    };
    const r = await essayer({ ...BLOC, dependances: [jacdac] }, p.dependances);
    assert.equal(r.fin, 'prise');
    await tic(200);
    assert.equal(p.journal.at(-1), EMPREINTES);
  });

  test(`carte prise pendant l’écriture d’une bibliothèque (${nom}) : ni la suite, ni le programme`, async () => {
    for (const erreur of [null, new ErreurLecteur('Impossible.'), new ArretDemande()]) {
      let prendre;
      const p = preparer({
        ecritureLib: () => {
          prendre(true);
          if (erreur) throw erreur;
        },
      });
      prendre = preneur(p);
      const r = await essayer({ ...BLOC, dependances: [JACDAC()] }, p.dependances);
      assert.equal(r.fin, 'prise');
      assert.equal(p.journal.at(-1), ECRITURES[0]);
      assert.equal(p.session.etat.erreur, TEXTE_CARTE_PRISE);
    }
  });

  test(`carte prise pendant l’envoi des fichiers annexes (${nom}) : ni la suite, ni le programme`, async () => {
    const p = preparer();
    const prendre = preneur(p);
    const ecrire = p.repl.ecrireFichierRam;
    p.repl.ecrireFichierRam = async (...args) => {
      await ecrire(...args);
      prendre(true);
    };
    const r = await essayer({ ...BLOC, fichiers: FICHIERS }, p.dependances);
    assert.equal(r.fin, 'prise');
    assert.ok(p.journal.at(-1).startsWith(`ecrireFichierRam ${FICHIERS[0].nom}`));
  });
}

test('Arrêter pendant le téléchargement d’une bibliothèque : immédiat, sans rien envoyer à la carte', async () => {
  const { journal, dependances, session } = preparer();
  const jacdac = JACDAC();
  jacdac.fichiers[0].lire = () => new Promise(() => {});
  const fin = essayer({ ...BLOC, dependances: [jacdac] }, dependances);
  await tic(10);
  assert.equal(session.etat.etape, 'dependances');
  assert.equal(await arreter(dependances), true);
  assert.equal(session.etat.message, 'Programme arrêté.');
  assert.equal((await fin).fin, 'arrete');
  assert.equal(journal.at(-1), EMPREINTES);
  assert.equal(session.etat.etape, 'fini');
});

// --- dependances donnée sous forme de fonction --------------------------------

test('bibliothèques, fonction : appelée une fois, après la connexion, avant la carte', async () => {
  const { journal, dependances } = preparer({ connectee: false });
  const r = await essayer(
    {
      ...BLOC,
      dependances: async () => {
        journal.push('bibliotheques');
        return [JACDAC()];
      },
    },
    dependances,
  );
  assert.equal(r.fin, 'lance');
  assert.equal(journal.filter((l) => l === 'bibliotheques').length, 1);
  assert.equal(
    journal.indexOf('bibliotheques'),
    journal.findIndex((l) => /^connecter/.test(l)) + 1,
  );
  assert.deepEqual(
    journal.filter((l) => l.startsWith('ecrireFichier /')),
    ECRITURES,
  );
});

test('bibliothèques, fonction : rien à installer (null), le programme part', async () => {
  const { journal, dependances } = preparer();
  const r = await essayer({ ...BLOC, dependances: async () => null }, dependances);
  assert.equal(r.fin, 'lance');
  assert.ok(!journal.includes(EMPREINTES));
});

for (const [cas, lire] of [
  ['rejetée', async () => Promise.reject(new ErreurLecteur('Index illisible.'))],
  [
    'exception',
    () => {
      throw new ErreurLecteur('Index illisible.');
    },
  ],
]) {
  test(`bibliothèques, fonction ${cas} : son message, rien ne part vers la carte`, async () => {
    const { journal, session, dependances } = preparer();
    const r = await essayer({ ...BLOC, dependances: lire }, dependances);
    assert.equal(r.fin, 'erreur');
    assert.equal(session.etat.etape, 'fini');
    assert.equal(session.etat.erreur, 'Index illisible.');
    assert.deepEqual(journal, []);
  });
}

test('bibliothèques, fonction : essai remplacé, ou carte partie, pendant son attente', async () => {
  for (const [agir, fin] of [
    [(p) => p.session.commencer('autre'), 'abandonne'],
    [(p) => (p.carte.etat = { ...p.carte.etat, connectee: false }), 'deconnectee'],
  ]) {
    const p = preparer();
    const attente = differee();
    const essai = essayer({ ...BLOC, dependances: () => attente.promesse }, p.dependances);
    await new Promise((r) => setImmediate(r));
    agir(p);
    attente.resoudre([JACDAC()]);
    assert.equal((await essai).fin, fin);
    assert.deepEqual(p.journal, []);
  }
});

// --- Un autre travail que le lancement d'un bloc ------------------------------

const TRAVAIL = { id: 'editeur' };

test('travail : commence après la remise à zéro, son résultat est renvoyé', async () => {
  const { journal, session, repl, dependances } = preparer();
  session.retenir({ programmeLance: true });
  const resultat = { fin: 'liste', noms: ['main.py'] };
  const r = await travaillerSurCarte(TRAVAIL, dependances, async (outils) => {
    journal.push('travail');
    assert.equal(outils.repl, repl);
    assert.equal(outils.jeton, session.jeton);
    assert.equal(outils.installees, false);
    assert.equal(outils.stoppe(), false);
    assert.equal(outils.remplace(), false);
    assert.equal(outils.libre(), true);
    outils.changer({ etape: 'fini', message: 'Lu.' });
    return resultat;
  });
  assert.equal(r, resultat);
  assert.equal(session.etat.message, 'Lu.');
  assert.equal(journal.at(-1), 'travail');
  assert.equal(journal.at(-2), 'arreter');
  assert.ok(!lance(journal));
});

test('travail : debut passe à la session, surDebut suit la confirmation', async () => {
  const { journal, session, dependances } = preparer({ reponses: { confirmation: 'oui' } });
  const commencer = session.commencer;
  const recus = [];
  session.commencer = (...args) => {
    recus.push(args);
    return commencer(...args);
  };
  const debut = { vider: true };
  let jeton = null;
  const surDebut = (j) => {
    journal.push('debut');
    jeton = j;
  };
  await travaillerSurCarte(
    { ...TRAVAIL, confirmation: 'Efface.', debut, surDebut },
    dependances,
    async (outils) => assert.equal(outils.jeton, jeton),
  );
  assert.deepEqual(recus, [['editeur', debut]]);
  assert.deepEqual(journal.slice(0, 2), ['demander confirmation', 'debut']);
});

test('travail refusé : ni début, ni travail', async () => {
  const { journal, dependances } = preparer();
  const jamais = () => assert.fail('ne doit pas être appelée');
  const r = await travaillerSurCarte(
    { ...TRAVAIL, surDebut: jamais },
    { ...dependances, pileOccupee: () => true },
    jamais,
  );
  assert.equal(r.fin, 'occupe');
  assert.deepEqual(journal, []);
});

test('travail, installer: false : MicroPython ancien accepté, sans lire sa version', async () => {
  const { journal, dependances } = preparer({ versions: ['v0.1.0'] });
  const r = await travaillerSurCarte(
    { ...TRAVAIL, installer: false },
    dependances,
    async () => 'ok',
  );
  assert.equal(r, 'ok');
  assert.ok(!journal.includes('lireVersion'));
  assert.ok(!journal.includes('demander installation'));
});

test('travail, installer: false : carte muette, aucune question, aucun texte', async () => {
  const { journal, session, dependances } = preparer({ invites: [] });
  const r = await travaillerSurCarte({ ...TRAVAIL, installer: false }, dependances, () =>
    assert.fail('ne doit pas être appelée'),
  );
  assert.equal(r.fin, 'muette');
  assert.equal(session.etat.etape, 'fini');
  assert.equal(session.etat.erreur, null);
  assert.ok(!journal.includes('demander installation'));
});

test('travail : installees dit si des bibliothèques viennent d’être écrites', async () => {
  const lib = {};
  for (const attendu of [true, false]) {
    const { dependances } = preparer({ lib });
    const r = await travaillerSurCarte(
      { ...TRAVAIL, dependances: [JACDAC()] },
      dependances,
      async ({ installees }) => installees,
    );
    assert.equal(r, attendu);
  }
});

test('travail : son erreur est affichée, sauf après Arrêter', async () => {
  for (const arret of [false, true]) {
    const { session, dependances } = preparer();
    const r = await travaillerSurCarte(TRAVAIL, dependances, async ({ changer, stoppe }) => {
      changer({ etape: 'programme' });
      if (arret) await arreter(dependances);
      assert.equal(stoppe(), arret);
      throw new ErreurLecteur('Fichier illisible.');
    });
    assert.equal(r.fin, arret ? 'arrete' : 'erreur');
    assert.equal(session.etat.erreur, arret ? null : 'Fichier illisible.');
  }
});

test('travail remplacé : stoppe() et remplace() le disent, son état n’est plus affiché', async () => {
  const { session, dependances } = preparer();
  await travaillerSurCarte(TRAVAIL, dependances, async ({ changer, stoppe, remplace }) => {
    session.commencer('autre');
    assert.equal(stoppe(), true);
    assert.equal(remplace(), true);
    changer({ etape: 'fini', message: 'Trop tard.' });
  });
  assert.equal(session.etat.actif, 'autre');
  assert.notEqual(session.etat.message, 'Trop tard.');
});

test('travail : carte prise entre-temps, finirPrise() le dit', async () => {
  const { session, dependances } = preparer();
  let prise = false;
  const r = await travaillerSurCarte(
    TRAVAIL,
    { ...dependances, pileOccupee: () => prise },
    async ({ libre, finirPrise }) => {
      prise = true;
      assert.equal(libre(), false);
      return finirPrise();
    },
  );
  assert.equal(r.fin, 'prise');
  assert.equal(session.etat.erreur, TEXTE_CARTE_PRISE);
});

test('travail : carte prise pendant le sondage, il ne commence pas', async () => {
  const { journal, dependances } = preparer();
  const r = await travaillerSurCarte(
    TRAVAIL,
    { ...dependances, pileOccupee: () => journal.includes('lireVersion') },
    () => assert.fail('ne doit pas être appelée'),
  );
  assert.equal(r.fin, 'prise');
});

const lancerAvec = (p, avant) =>
  travaillerSurCarte(TRAVAIL, p.dependances, (outils) =>
    lancerProgramme(
      { code: 'print(1+1)', fichiers: [{ nom: 'pins.py', contenu: 'A = 1' }], avant },
      p.dependances,
      outils,
    ),
  );

test('lancerProgramme, avant : après les fichiers, juste avant le programme', async () => {
  const p = preparer();
  const r = await lancerAvec(p, async () => {
    assert.equal(p.session.etat.etape, 'programme');
    p.journal.push('avant');
  });
  assert.equal(r.fin, 'lance');
  assert.deepEqual(p.journal.slice(-3), [
    'ecrireFichierRam pins.py A = 1',
    'avant',
    'executer print(1+1)',
  ]);
  assert.equal(p.session.etat.sortie, '2\r\n');
});

test('lancerProgramme, avant : son résultat tient lieu de celui du programme', async () => {
  const p = preparer();
  const r = await lancerAvec(p, async () => ({ erreur: 'OSError: 2', arrete: false }));
  assert.equal(r.fin, 'erreur-python');
  assert.equal(p.session.etat.traceback, 'OSError: 2');
  assert.ok(!lance(p.journal));
});

test('lancerProgramme, avant : arrêté ou remplacé pendant ce temps, rien n’est lancé', async () => {
  for (const agir of [(p) => arreter(p.dependances), (p) => p.session.commencer('autre')]) {
    const p = preparer();
    const r = await lancerAvec(p, async () => {
      await agir(p);
    });
    assert.equal(r.fin, 'arrete');
    assert.ok(!lance(p.journal));
  }
});

test('finirProgramme : arrêté, en erreur, terminé', () => {
  const finir = (resultat) => {
    const vus = [];
    return [finirProgramme(resultat, (partie) => vus.push(partie)).fin, vus];
  };
  assert.deepEqual(finir({ erreur: null, arrete: true }), ['arrete', []]);
  const [fin, [etat]] = finir({ erreur: 'NameError: a', arrete: false });
  assert.equal(fin, 'erreur-python');
  assert.equal(etat.traceback, 'NameError: a');
  assert.deepEqual(finir({ erreur: null, arrete: false }), [
    'lance',
    [{ etape: 'fini', message: 'Programme terminé.', messageDit: dire('programme-termine') }],
  ]);
  // Fin emportée par un débordement du DAPLink : l'affichage est dit incomplet.
  const perdue = finir({ erreur: null, arrete: false, finPerdue: true });
  assert.equal(perdue[0], 'lance');
  assert.deepEqual(perdue[1][0].messageDit, dire('programme-fin-perdue'));
  assert.equal(finir({ erreur: 'E', arrete: false, finPerdue: true })[0], 'erreur-python');
});

test('session : une phrase posée sans son dit efface l’ancien', () => {
  const session = creerSession({ planifier: (fn) => fn() });
  const jeton = session.commencer('page#1');
  const dit = dire('carte-perdue');
  const phrases = {
    message: texteDe(dit),
    messageDit: dit,
    erreur: texteDe(dit),
    erreurDite: dit,
  };
  const dits = () => [session.etat.messageDit, session.etat.erreurDite];
  // Une mise à jour qui n'y touche pas les garde.
  session.changer(jeton, phrases);
  session.changer(jeton, { etape: 'programme' });
  assert.deepEqual(dits(), [dit, dit]);
  session.changer(jeton, { message: 'Fichiers envoyés.' });
  assert.deepEqual(dits(), [null, dit]);
  session.retenir({ erreur: null });
  assert.deepEqual(dits(), [null, null]);
  session.changer(jeton, phrases);
  session.terminer({ etape: 'fini', message: 'Fin.', erreur: 'Raté.' });
  assert.deepEqual(dits(), [null, null]);
  session.retenir(phrases);
  session.commencer('page#1');
  assert.deepEqual(dits(), [null, null]);
});

test('ditDeSession : ce que dit messageSession', () => {
  const etapes = CODES_DITS.filter((code) => code.startsWith('etape-'));
  assert.equal(etapes.length, 11);
  for (const code of etapes) {
    const etat = { etape: code.slice('etape-'.length), message: null, bibliotheques: ['jacdac'] };
    assert.equal(ditDeSession(etat).code, code);
    assert.equal(texteDe(ditDeSession(etat)), messageSession(etat));
  }
  for (const etape of ['repos', 'question', 'fini'])
    assert.equal(ditDeSession({ etape, message: null }), null);
  // Le message l'emporte sur l'étape ; celui d'un hôte n'a pas de dit.
  const messageDit = dire('programme-termine');
  assert.equal(ditDeSession({ etape: 'programme', message: 'x', messageDit }), messageDit);
  assert.equal(ditDeSession({ etape: 'programme', message: 'x', messageDit: null }), null);
});

test('ditDeLaCarte : ce que dit erreurCarteAffichee', () => {
  const erreurDite = dire('debranchee');
  const carte = { erreur: texteDe(erreurDite), erreurDite, dernierClic: 'page#1' };
  const session = { actif: 'page#1', erreur: null, message: 'Suivre…', messageDit: null };
  const dit = ditDeLaCarte(carte, session, 'page#1');
  assert.equal(dit.code, 'debranchee');
  assert.equal(texteDe(dit), erreurCarteAffichee(carte, session, 'page#1'));
  assert.equal(ditDeLaCarte(carte, session, 'page#2'), null);
  assert.equal(ditDeLaCarte(carte, { ...session, erreur: 'x' }, 'page#1'), null);
  assert.equal(ditDeLaCarte({ ...carte, erreur: null, erreurDite: null }, session, 'page#1'), null);
  // Débranchée pendant un programme : un seul message, reconnu à son code, même si
  // l'hôte a remplacé la phrase.
  const partie = { ...session, message: 'Board gone.', messageDit: dire('deconnectee') };
  assert.equal(ditDeLaCarte(carte, partie, 'page#1'), null);
  assert.equal(erreurCarteAffichee(carte, partie, 'page#1'), null);
});

test('les phrases sans dit de tous ces essais viennent des hôtes', () => {
  assert.deepEqual(
    sansDit,
    new Set([
      'Impossible de lire la version de MicroPython proposée par le wiki.',
      'Index illisible.',
      'Lu.',
      'Fichier illisible.',
    ]),
  );
});

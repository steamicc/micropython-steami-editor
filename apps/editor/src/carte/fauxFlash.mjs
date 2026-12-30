// For the tests: a board already connected and its REPL. What touches /flash is the real
// REPL of the package, over the simulated /flash of every suite (replSimule.mjs).
import { ETAT_INITIAL } from '@steamicc/board-connection/carte';
import { creerSession } from '@steamicc/board-connection/deroulement';
import { dependancesEssai, noterRemis } from './essai.mjs';
import { creerJournal, sessionAvecJournal } from './journal.mjs';
import { ouvrirCarteSimulee } from './replSimule.mjs';

const encodeur = new TextEncoder();

export function differee() {
  let resoudre;
  const promesse = new Promise((r) => {
    resoudre = r;
  });
  return { promesse, resoudre };
}

// The files of a folder of /flash, as a Map: { name -> text } at its root, { name -> bytes }
// in lib/.
function vue({ fichiers, texte }, debut = '') {
  const ici = () => [...fichiers.keys()].filter((n) => n.startsWith(debut));
  const noms = () =>
    ici()
      .map((n) => n.slice(debut.length))
      .filter((n) => !n.includes('/'));
  const lire = (nom) =>
    debut ? fichiers.get(debut + nom) : fichiers.has(nom) ? texte(nom) : undefined;
  const paires = () => noms().map((nom) => [nom, lire(nom)]);
  return {
    get size() {
      return noms().length;
    },
    keys: noms,
    has: (nom) => fichiers.has(debut + nom),
    get: lire,
    set: (nom, contenu) => fichiers.set(debut + nom, debut ? contenu : encodeur.encode(contenu)),
    clear: () => noms().forEach((nom) => fichiers.delete(debut + nom)),
    [Symbol.iterator]: () => paires().values(),
  };
}

// fichiers: { nom: text }; dossiers: names. avant(action, nom): called before
// each operation, may reject. reparationRatee: the board cannot put its files
// back in order. version: what steami.version gives; muette: no
// MicroPython. sortie: what the board prints after a restart. radio: what the
// reading of the radio prints (radio-repl.mjs), null for a MicroPython without
// stm.rfcore_fw_version. captures: [{ sortie, erreur, arrete }], one per capture script run
// (sortie: printed, erreur: the traceback, arrete: ended by Arreter); renvois: the same, one
// per script that asks for lines again. lib: { nom:
// bytes }, the files of /flash/lib. programme(code): the end of a program run by
// Essayer, which is refused without it.
export function fauxRepl({
  fichiers = {},
  dossiers = [],
  avant = async () => {},
  version = 'v0.74.0',
  muette = false,
  emettre = () => {},
  sortie = '',
  reparationRatee = false,
  radio = null,
  captures = [],
  renvois = [],
  lib = {},
  programme = null,
} = {}) {
  const sorties = [...captures];
  const envois = [...renvois];
  const carte = ouvrirCarteSimulee({
    fichiers: {
      ...fichiers,
      ...Object.fromEntries(Object.entries(lib).map(([nom, octets]) => [`lib/${nom}`, octets])),
    },
    dossiers,
  });
  const vrai = carte.brancher();
  const journal = [];
  const nomDe = (chemin) => chemin.replace('/flash/', '');
  return {
    flash: vue(carte.flash),
    bibliotheques: vue(carte.flash, 'lib/'),
    vider: carte.flash.vider,
    journal,
    async interrompre() {
      journal.push('interrompre');
      return !muette;
    },
    async lireVersion() {
      return version;
    },
    async arreter() {
      journal.push('arreter');
      return true;
    },
    async listerFichiers(chemin) {
      await avant('lister');
      journal.push('lister');
      return vrai.listerFichiers(chemin);
    },
    async lireFichier(chemin) {
      const nom = nomDe(chemin);
      await avant('lire', nom);
      journal.push(`lire ${nom}`);
      return vrai.lireFichier(chemin);
    },
    async ecrireFichier(chemin, contenu, options) {
      const nom = nomDe(chemin);
      await avant('ecrire', nom);
      journal.push(`ecrire ${nom}`);
      return vrai.ecrireFichier(chemin, contenu, options);
    },
    async empreintesLib(noms) {
      await avant('empreintes');
      journal.push('empreintes');
      return vrai.empreintesLib(noms);
    },
    async ecrireFichierRam(nom) {
      journal.push(`ram ${nom}`);
    },
    async supprimerFichier(chemin) {
      const nom = nomDe(chemin);
      await avant('supprimer', nom);
      journal.push(`supprimer ${nom}`);
      return vrai.supprimerFichier(chemin);
    },
    async redemarrerLogiciel() {
      await avant('redemarrer');
      journal.push('redemarrer');
      emettre(`MPY: soft reboot\r\n${sortie}`);
      return true;
    },
    // The only code of its own that a file action runs (its Python is tried in
    // sauvegarde.test.mjs).
    async executer(code, { surSortie = () => {}, interne = false } = {}) {
      // A capture script (analyseur/script.mjs): the next output of `captures`.
      if (code.includes('LA:DEBUT')) {
        await avant('capturer');
        journal.push('capturer');
        const { sortie: texte = '', erreur = null, arrete = false } = sorties.shift() ?? {};
        if (texte) surSortie(texte);
        return { erreur, arrete };
      }
      // The lines of a capture asked for again: the next output of `renvois`.
      if (code.startsWith('_la([')) {
        journal.push(`renvoyer ${code.trim()}`);
        await avant('renvoyer');
        const { sortie: texte = '', erreur = null, arrete = false } = envois.shift() ?? {};
        if (texte) surSortie(texte);
        return { erreur, arrete };
      }
      if (code.includes('del _la\n')) {
        journal.push('liberer');
        await avant('liberer');
        return { erreur: null, arrete: false };
      }
      if (code.includes('stm.rfcore_fw_version')) {
        journal.push('radio');
        if (radio === null)
          return { erreur: 'AttributeError: rfcore_fw_version\r\n', arrete: false };
        surSortie(radio);
        return { erreur: null, arrete: false };
      }
      if (programme && !interne) {
        journal.push(`executer ${code}`);
        return programme(code);
      }
      if (!code.includes('_reparer()')) throw new Error('unexpected code');
      await avant('reparer');
      journal.push('reparer');
      if (reparationRatee) return { erreur: 'OSError: 13\r\n', arrete: false };
      return vrai.executer(code, { surSortie });
    },
  };
}

export const BANNIERE =
  'MicroPython v1.29.0 on 2026-12-01; STEAM32-WB55 with STM32WB55RGV6\r\n' +
  'Type "help()" for more information.\r\n>>> ';

// The editor's dependencies over such a board. reponse: the answer to the
// questions, or a function (type, donnees).
// suivi: what the connection learnt of the board (radio.mjs).
// bibliotheques, pileOccupee: as in dependancesEssai.
export function preparerCarte({
  reponse = 'non',
  connectee = true,
  suivi,
  bibliotheques,
  pileOccupee,
  ...options
} = {}) {
  const ecouteurs = new Set();
  const emettre = (texte) => {
    const octets = typeof texte === 'string' ? encodeur.encode(texte) : texte;
    for (const fn of [...ecouteurs]) fn(octets);
  };
  const repl = fauxRepl({ emettre, ...options });
  const questions = [];
  const journal = creerJournal({ planifier: (fn) => fn() });
  const session = sessionAvecJournal(creerSession({ planifier: (fn) => fn() }), journal);
  repl.signalerRemis = (noms) => noterRemis(session, noms);
  const ecrits = [];
  const carte = {
    etat: { ...ETAT_INITIAL, connectee },
    numeroSerie: 'A1',
    async connecter() {
      carte.etat = { ...carte.etat, connectee: true };
    },
    async flasherFirmware() {
      repl.journal.push('flasher');
      repl.vider();
      return true;
    },
    async redemarrer() {},
    ecouterSerie(fn) {
      ecouteurs.add(fn);
      return () => ecouteurs.delete(fn);
    },
    async ecrireSerie(octets) {
      ecrits.push(new TextDecoder().decode(octets));
    },
  };
  const memoire = new Map();
  const dependances = {
    ...dependancesEssai({
      carte,
      session,
      creerRepl: () => repl,
      version: 'v0.74.0',
      urls: { dapjs: '/dap.js', firmware: '/f.bin' },
      suivi,
      bibliotheques,
      pileOccupee,
    }),
    stockage: {
      getItem: (cle) => memoire.get(cle) ?? null,
      setItem: (cle, valeur) => memoire.set(cle, valeur),
    },
    demander: async (type, donnees) => {
      questions.push({ type, donnees });
      return typeof reponse === 'function' ? reponse(type, donnees) : reponse;
    },
    delais: { demarrage: 20, relance: 1, redemarrage: 1 },
  };
  return { carte, dependances, ecouteurs, ecrits, emettre, journal, questions, repl, session };
}

// Waits until the condition holds.
export async function jusqua(condition) {
  for (let i = 0; i < 1000; i++) {
    if (condition()) return;
    await new Promise((r) => setTimeout(r, 1));
  }
  throw new Error('the condition never held');
}

// For the tests: a board already connected and its REPL, over a fake /flash.
// Like the FAT of the board, it ignores the case of the names.
import { ETAT_INITIAL } from '@steamicc/board-connection/carte';
import { creerSession } from '@steamicc/board-connection/deroulement';
import { dependancesEssai, noterRemis } from './essai.mjs';
import { empreinte } from './firmware.mjs';
import { creerJournal, sessionAvecJournal } from './journal.mjs';

const encodeur = new TextEncoder();

export function differee() {
  let resoudre;
  const promesse = new Promise((r) => {
    resoudre = r;
  });
  return { promesse, resoudre };
}

// fichiers: { nom: text }; dossiers: names. avant(action, nom): called before
// each operation, may reject. reparationRatee: the board cannot put its files
// back in order. version: what steami.version gives; muette: no
// MicroPython. sortie: what the board prints after a restart. radio: what the
// reading of the radio prints (radio-repl.mjs), null for a MicroPython without
// stm.rfcore_fw_version. captures: [{ sortie, erreur, arrete }], one per capture script run
// (sortie: printed, erreur: the traceback, arrete: ended by Arreter). lib: { nom:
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
  lib = {},
  programme = null,
} = {}) {
  const sorties = [...captures];
  const bibliotheques = new Map(Object.entries(lib));
  const flash = new Map(Object.entries(fichiers));
  const journal = [];
  const vraiNom = (nom) => [...flash.keys()].find((n) => n.toLowerCase() === nom.toLowerCase());
  const nomDe = (chemin) => chemin.replace('/flash/', '');
  return {
    flash,
    bibliotheques,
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
    async listerFichiers() {
      await avant('lister');
      journal.push('lister');
      return [
        ...[...dossiers, ...(bibliotheques.size ? ['lib'] : [])].map((nom) => ({
          nom,
          taille: 0,
          dossier: true,
        })),
        ...[...flash].map(([nom, contenu]) => ({
          nom,
          taille: encodeur.encode(contenu).length,
          dossier: false,
        })),
      ];
    },
    async lireFichier(chemin) {
      const nom = nomDe(chemin);
      await avant('lire', nom);
      journal.push(`lire ${nom}`);
      if (!vraiNom(nom)) throw new Error(`${nom} does not exist`);
      return encodeur.encode(flash.get(vraiNom(nom)));
    },
    async ecrireFichier(chemin, contenu) {
      const nom = nomDe(chemin);
      await avant('ecrire', nom);
      journal.push(`ecrire ${nom}`);
      if (nom.startsWith('lib/')) {
        bibliotheques.set(nom.slice(4), contenu);
        return;
      }
      // As codePreparation, codeSauvegarde and codePurge of repl.mjs leave it.
      for (const suffixe of ['', '.steami-bak', '.steami-tmp']) {
        flash.delete(vraiNom(nom + suffixe));
      }
      flash.set(nom, contenu);
    },
    async empreintesLib(noms) {
      await avant('empreintes');
      journal.push('empreintes');
      const lues = noms.map(async (nom) => {
        const octets = bibliotheques.get(nom);
        return [nom, octets ? await empreinte(octets) : null];
      });
      return Object.fromEntries(await Promise.all(lues));
    },
    async ecrireFichierRam(nom) {
      journal.push(`ram ${nom}`);
    },
    async supprimerFichier(chemin) {
      const nom = nomDe(chemin);
      await avant('supprimer', nom);
      journal.push(`supprimer ${nom}`);
      flash.delete(vraiNom(nom));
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
      const remis = [];
      for (const nom of [...flash.keys()]) {
        const suffixe = /\.steami-(?:bak|tmp)$/i.exec(nom)?.[0].toLowerCase();
        if (!suffixe) continue;
        const cible = nom.slice(0, -suffixe.length);
        if (suffixe === '.steami-bak' && !vraiNom(cible)) {
          flash.set(cible, flash.get(nom));
          remis.push(cible);
        }
        flash.delete(nom);
      }
      surSortie(`${JSON.stringify(remis)}\r\n`);
      return { erreur: null, arrete: false };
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
      repl.flash.clear();
      repl.bibliotheques.clear();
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

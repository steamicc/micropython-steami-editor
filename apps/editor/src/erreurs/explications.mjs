// What a Python error means, for a beginner: a title, and an advice. The texts are
// in fr.mjs; here, the messages of MicroPython are told apart (MP_ERROR_TEXT in
// py/). The error as the board printed it always stays under it.
import { FICHIER_PRINCIPAL } from '../projet/projet.mjs';
import { familleDe, nomNonSimule } from '../simulateur/nonSimules.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { aideDe, messageDe } from '../verification/message.mjs';
import { analyserTraceback } from './traceback.mjs';

const T = TEXTES.erreurs;

// The end of a program, not an error: a title only.
const FINS = { KeyboardInterrupt: T.arret, SystemExit: T.fin };

// What a component that does not answer gives (py/mperrno.h): the I2C bus of the
// board, for one (ports/stm32/i2c.c and mphalport.c).
const EIO = 5;
const ENODEV = 19;
const ETIMEDOUT = 110;
const MUET = [EIO, ENODEV, ETIMEDOUT];
const ENOENT = 2;

// The whole text is in the output below.
const couper = (texte, max) => (texte.length > max ? `${texte.slice(0, max - 1)}…` : texte);
const court = (nom) => couper(nom, 40);

const entreApostrophes = (message) => [...message.matchAll(/'([^']*)'/g)].map((m) => m[1]);

function generique(type, message) {
  const debut = message ? T.autre.message(couper(message, 200)) : T.autre.sansMessage;
  return {
    titre: T.autre.titre(court(type)),
    conseil: `${debut} ${T.autre.conseil}`,
    sansLigne: `${debut} ${T.autre.sansLigne}`,
  };
}

// "[Errno 19] ENODEV", with the file after it sometimes; the number alone when
// MicroPython has no name for it (py/moderrno.c); "(16, 'text')" for both.
function codeSysteme(message) {
  const [, numero, nom] =
    /^\[Errno (\d+)\] (\w+)/.exec(message) ??
    /^(\d+)$/.exec(message) ??
    /^\((\d+), .*\)$/.exec(message) ??
    [];
  return numero ? { numero: Number(numero), texte: nom ? `${numero}, ${nom}` : numero } : null;
}

function systeme(message) {
  const code = codeSysteme(message);
  if (!code) return { ...generique('', message), titre: T.systeme.titre };
  const cas = MUET.includes(code.numero) ? T.muet : code.numero === ENOENT ? T.absent : T.systeme;
  const r = { ...cas, titre: T.avecCode(cas.titre, code.texte) };
  // Also what open() and os.listdir() give for a folder that is not a disk of
  // the board (extmod/vfs.c): the title names both causes.
  if (code.numero === ENODEV) {
    r.titre = T.avecCode(T.introuvable.titre, code.texte);
    r.conseil += ` ${T.chemin}`;
  }
  return r;
}

// "no module named": the advice when a file of the project has this name.
// enConsole: the import was typed in the console, not run by Essayer.
function fichierDuModule(module, fichiers, enConsole) {
  const [racine, ...suite] = module.split('.');
  const fichier = `${racine}.py`;
  if (!fichiers.includes(fichier)) return null;
  // The first name was found, perhaps in this file: it comes before the module of
  // the board (py/builtinimport.c names the first level that is missing).
  if (suite.length) return T.masque(fichier);
  // The file is not on the board: main.py is never copied by Essayer, and the
  // others go from /ram with a restart. A main.py missing for a line of the
  // console has nothing to do with Essayer (deleted after Envoyer...).
  if (fichier !== FICHIER_PRINCIPAL) return T.perdu(fichier);
  return enConsole ? null : T.principal;
}

// The messages about the arguments of a call (py/argcheck.c, py/bc.c). The ones of
// "%" and bytes() are about the values.
const APPEL = /^(?!format string|string argument).*\bargument/;

const NOM_SEUL = /^[A-Za-z_]\w*$/;
const nomDeLImport = (message) => /^can't import name (.+)$/.exec(message)?.[1];

const CAS = {
  SyntaxError: () => T.syntaxe,
  IndentationError: () => T.decalage,
  NameError(message) {
    if (/^local variable/.test(message)) return T.locale;
    const [nom] = entreApostrophes(message);
    return nom ? { titre: T.nom.titre(court(nom)), conseil: T.nom.conseil(court(nom)) } : T.nomSeul;
  },
  TypeError: (message) => (APPEL.test(message) ? T.appel : T.operation),
  AttributeError(message) {
    // The __getattr__ of a package of the board (steami) raises the name alone.
    if (NOM_SEUL.test(message)) {
      return { titre: T.attribut.titre(court(message)), conseil: T.attribut.conseil };
    }
    const [objet, nom] = entreApostrophes(message);
    if (!nom) return generique('AttributeError', message);
    return {
      titre: T.attribut.titre(court(nom)),
      // The name of the module is not in the message (py/runtime.c).
      conseil: objet === 'module' ? T.attribut.conseilModule : T.attribut.conseil,
    };
  },
  ImportError(message, fichiers, enConsole) {
    const nom = nomDeLImport(message);
    if (nom) return { titre: T.importe.titre(court(nom)), conseil: T.importe.conseil };
    const [module] = entreApostrophes(message);
    if (!module) return generique('ImportError', message);
    return {
      titre: T.module.titre(court(module)),
      conseil: fichierDuModule(module, fichiers, enConsole) ?? T.module.conseil,
    };
  },
  ValueError: () => T.valeur,
  ZeroDivisionError: () => T.zero,
  OSError: systeme,
  MemoryError: () => T.memoire,
};

function trouver({ type, message, fichiers, enConsole }) {
  if (Object.hasOwn(CAS, type)) return CAS[type](message, fichiers, enConsole);
  // The drivers have errors of their own, made from OSError: only an OSError is
  // printed this way (py/objexcept.c).
  if (/^\[Errno \d+\]/.test(message)) return systeme(message);
  return generique(type, message);
}

// { titre, conseil }, without conseil when there is nothing to fix. fichiers: the
// names of the files of the project. ligne: false when no line of the project is
// shown with the advice. enConsole: the error comes from a line typed in the
// console.
export function expliquer({ type, message = '', fichiers = [], ligne = true, enConsole = false }) {
  if (Object.hasOwn(FINS, type)) return { titre: FINS[type] };
  const { titre, conseil, sansLigne } = trouver({ type, message, fichiers, enConsole });
  return { titre, conseil: ligne ? conseil : (sansLigne ?? conseil) };
}

// The name that the error does not know, by its type.
const NOMS = {
  NameError: (message) => entreApostrophes(message)[0],
  // See CAS.AttributeError.
  AttributeError: (message) => (NOM_SEUL.test(message) ? message : entreApostrophes(message)[1]),
  ImportError: nomDeLImport,
};

// What to show for the error of the session, or null:
// { titre, conseil, type, nom?, lien: { projet, fichier, ligne } | null }. nom: the one that
// the error does not know (NOMS).
// traceback: the one of a program. traceConsole: the one of a line typed in the
// console, whose "<stdin>" is that line. lancement: the last project run from
// here, { projet (id), fichiers (names), enMemoire, carte }: Essayer gives main.py to the
// REPL and puts the other files in /ram, Envoyer puts them all in /flash. A
// file of the board met elsewhere is not the one of the project. simulee: the program ran
// in the simulator, which adds nonSimule: the name that it does not simulate, if this is
// the error.
export function erreurExpliquee({ traceback, traceConsole, lancement, simulee = false }) {
  const { projet, fichiers = [], enMemoire = false } = lancement ?? {};
  const erreur = analyserTraceback(traceback ?? traceConsole, fichiers, {
    stdin: traceback && enMemoire ? undefined : null,
    dossiers: enMemoire ? ['/ram'] : ['', '/flash'],
  });
  if (!erreur) return null;
  const { fichier, ligne, type, message } = erreur;
  const lien = fichier === null ? null : { projet, fichier, ligne };
  const nonSimule = simulee && type === 'OSError' ? nomNonSimule(message) : null;
  if (nonSimule) {
    const T = TEXTES.simulateurNonSimule;
    const lieu = lien && T.lieu(ligne, fichier === FICHIER_PRINCIPAL ? null : fichier);
    return { titre: T.titre(lieu, familleDe(nonSimule)), conseil: T.conseil, lien, nonSimule };
  }
  const { titre, conseil } = expliquer({
    type,
    message,
    fichiers,
    ligne: fichier !== null,
    enConsole: !traceback,
  });
  if (!conseil) return null;
  const nom = Object.hasOwn(NOMS, type) ? NOMS[type](message) : undefined;
  return { titre, conseil, type, ...(nom && { nom }), lien };
}

// The errors that an unknown name gives, by the aide of aideDuNom.mjs.
const ERREURS_DE = {
  membre: ['AttributeError'],
  // steami raises an AttributeError for a name that it does not have.
  importe: ['ImportError', 'AttributeError'],
};

// The cause that the checker found in the text, in place of the general advice, when it
// is the same mistake: the line of MicroPython is the one of the error. With cause
// « autre » the list of things to check says more, so it stays. An unknown name is in the
// title: what to do with it is the advice.
export function preciser(explication, faute) {
  const { type, lien } = explication;
  if (!faute || faute.cause === 'autre' || !lien) return explication;
  if (faute.cause === 'nomInconnu') {
    // After a dot or in an import, without a close name, the advice of the error says more.
    const { aide, proposition } = faute;
    const attendus = ERREURS_DE[aide] ?? ['NameError'];
    const utile = aide in ERREURS_DE ? proposition : aide;
    const meme =
      attendus.includes(type) && faute.detail === explication.nom && faute.ligne === lien.ligne;
    return meme && utile ? { ...explication, conseil: aideDe(faute) } : explication;
  }
  if (type !== 'SyntaxError' && type !== 'IndentationError') return explication;
  if (faute.ligneMoteur !== lien.ligne) return explication;
  return { ...explication, conseil: messageDe(faute), lien: { ...lien, ligne: faute.ligne } };
}

// What a Python error means, for a beginner: a title, and an advice. The texts are
// in fr.mjs; here, the messages of MicroPython are told apart (MP_ERROR_TEXT in
// py/). The error as the board printed it always stays under it.
import { TEXTES } from '../textes/fr.mjs';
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

const generique = (type, message) => ({
  titre: T.autre.titre(court(type)),
  conseil: message ? T.autre.message(couper(message, 200)) : T.autre.sansMessage,
});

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
  if (!code) return { titre: T.systeme.titre, conseil: generique('', message).conseil };
  const cas = MUET.includes(code.numero) ? T.muet : code.numero === ENOENT ? T.absent : T.systeme;
  return { titre: T.avecCode(cas.titre, code.texte), conseil: cas.conseil };
}

// A file of the project is found before the module of the board that has its name.
function masque(module, fichiers) {
  const fichier = `${module.split('.')[0]}.py`;
  return fichiers.includes(fichier) ? T.masque(fichier) : null;
}

const CAS = {
  SyntaxError: () => T.syntaxe,
  IndentationError: () => T.decalage,
  NameError(message) {
    if (/^local variable/.test(message)) return T.locale;
    const [nom] = entreApostrophes(message);
    return nom ? { titre: T.nom.titre(court(nom)), conseil: T.nom.conseil(court(nom)) } : T.nomSeul;
  },
  TypeError: (message) =>
    /(?:positional|keyword)(?:-only)? argument/.test(message) ? T.appel : T.operation,
  AttributeError(message, fichiers) {
    const [objet, nom] = entreApostrophes(message);
    if (!nom) return generique('AttributeError', message);
    return {
      titre: T.attribut.titre(court(nom)),
      conseil: (/^module /.test(message) && masque(objet, fichiers)) || T.attribut.conseil,
    };
  },
  ImportError(message, fichiers) {
    const nom = /^can't import name (.+)$/.exec(message)?.[1];
    if (nom) return { titre: T.importe.titre(court(nom)), conseil: T.importe.conseil };
    const [module] = entreApostrophes(message);
    if (!module) return generique('ImportError', message);
    return {
      titre: T.module.titre(court(module)),
      conseil: masque(module, fichiers) ?? T.module.conseil,
    };
  },
  ValueError: () => T.valeur,
  ZeroDivisionError: () => T.zero,
  OSError: systeme,
  MemoryError: () => T.memoire,
};
CAS.ModuleNotFoundError = CAS.ImportError;

// { titre, conseil }, without conseil when there is nothing to fix. fichiers: the
// names of the files of the project.
export function expliquer({ type, message = '', fichiers = [] }) {
  if (Object.hasOwn(FINS, type)) return { titre: FINS[type] };
  if (Object.hasOwn(CAS, type)) return { ...CAS[type](message, fichiers) };
  // The drivers have errors of their own, made from OSError: only an OSError is
  // printed this way (py/objexcept.c).
  if (/^\[Errno \d+\]/.test(message)) return systeme(message);
  return generique(type, message);
}

// What to show for the error of the session, or null:
// { titre, conseil, lien: { projet, fichier, ligne } | null }.
// traceback: the one of a program. traceConsole: the one of a line typed in the
// console, whose "<stdin>" is that line. lancement: the last project run from
// here, { projet (id), fichiers (names), enMemoire }: Essayer gives main.py to the
// REPL and puts the other files in /ram, Envoyer puts them all in /flash. A
// file of the board met elsewhere is not the one of the project.
export function erreurExpliquee({ traceback, traceConsole, lancement }) {
  const { projet, fichiers = [], enMemoire = false } = lancement ?? {};
  const erreur = analyserTraceback(traceback ?? traceConsole, fichiers, {
    stdin: traceback && enMemoire ? undefined : null,
    dossiers: enMemoire ? ['/ram'] : ['', '/flash'],
  });
  if (!erreur) return null;
  const { fichier, ligne, type, message } = erreur;
  const { titre, conseil } = expliquer({ type, message, fichiers });
  if (!conseil) return null;
  return { titre, conseil, lien: fichier === null ? null : { projet, fichier, ligne } };
}

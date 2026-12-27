// Ce que veut dire une erreur Python, pour un débutant : un titre et un conseil. Les messages
// de MicroPython (MP_ERROR_TEXT dans py/) sont reconnus ici ; l'erreur telle que la carte l'a
// affichée reste toujours dans la sortie.
//
//   const { erreurExpliquee } = creerExplications();
//   erreurExpliquee({ traceback, lancement: { fichiers, enMemoire: true } });
//   // { titre: 'Division par zéro', conseil: '…', type, lien: { fichier, ligne, projet } }
//
// Un hôte peut écrire ses phrases, dans ses mots ou dans une autre langue : un objet qui a les
// clés de TEXTES_ERREURS, donné à creerExplications().
import { FICHIER_PRINCIPAL, analyserTraceback } from './traceback.mjs';

// ligne indiquée : l'hôte la montre à côté du conseil (lien). sansLigne : le conseil quand il
// n'y a pas de ligne à montrer.
export const TEXTES_ERREURS = Object.freeze({
  arret: 'Programme arrêté',
  fin: 'Programme terminé',
  syntaxe: {
    titre: 'Erreur d’écriture du code',
    conseil:
      'Vérifier la ligne indiquée et celle d’avant : les deux-points après if, for, while ou def, les parenthèses et les guillemets à fermer, le décalage de quatre espaces sous les deux-points.',
    sansLigne:
      'Vérifier les deux-points après if, for, while ou def, les parenthèses et les guillemets à fermer, le décalage de quatre espaces sous les deux-points.',
  },
  decalage: {
    titre: 'Décalage incorrect au début d’une ligne',
    conseil:
      'Vérifier les espaces au début de la ligne : les lignes d’un même bloc ont toutes le même décalage, quatre espaces de plus que la ligne qui finit par deux-points.',
  },
  nom: {
    titre: (nom) => `Nom inconnu : ${nom}`,
    conseil: (nom) =>
      `Vérifier l’orthographe de « ${nom} », majuscules comprises, et qu’il est créé ou importé plus haut. Si c’est un texte, le mettre entre guillemets.`,
  },
  nomSeul: {
    titre: 'Nom inconnu',
    conseil:
      'Vérifier l’orthographe des noms, majuscules comprises, et qu’ils sont créés ou importés plus haut.',
  },
  locale: {
    titre: 'Variable utilisée avant d’avoir une valeur',
    conseil:
      'Vérifier que la fonction donne une valeur à la variable avant de s’en servir. Si la variable est créée hors de la fonction, commencer la fonction par global et le nom de la variable.',
  },
  appel: {
    titre: 'Appel de fonction incorrect',
    conseil:
      'Vérifier les valeurs placées entre les parenthèses : leur nombre, leur ordre, leur nom et leur type.',
  },
  operation: {
    titre: 'Opération impossible avec ces valeurs',
    conseil:
      'Vérifier le type de chaque valeur : par exemple, un texte et un nombre ne s’additionnent pas. str() donne un texte, int() et float() donnent un nombre.',
  },
  attribut: {
    titre: (nom) => `Nom inconnu après un point : ${nom}`,
    conseil:
      'Vérifier l’orthographe du nom placé après le point, majuscules comprises, et que ce qui est devant le point est le bon objet.',
    conseilModule: 'Vérifier l’orthographe du nom placé après le point, majuscules comprises.',
  },
  module: {
    titre: (nom) => `Module absent de la carte : ${nom}`,
    conseil:
      'Vérifier l’orthographe du module, majuscules comprises. Les modules faits pour un ordinateur, comme numpy ou pygame, n’existent pas sur la carte.',
  },
  importe: {
    titre: (nom) => `Nom introuvable dans le module : ${nom}`,
    conseil: 'Vérifier l’orthographe du nom importé, majuscules comprises.',
  },
  masque: (fichier) =>
    `Vérifier l’orthographe du nom placé après le point. Un fichier ${fichier} accompagne le programme : vérifier que ce n’est pas aussi le nom d’un module de la carte, car le fichier prendrait sa place.`,
  principal:
    'La carte ne trouve pas le fichier main.py : le programme est exécuté sans y être copié. Placer ce qui sert à plusieurs fichiers dans un autre fichier, puis importer cet autre fichier.',
  perdu: (fichier) =>
    `La carte ne trouve pas le fichier ${fichier} en ce moment. Un redémarrage efface les fichiers copiés avec le programme : relancer le programme.`,
  valeur: {
    titre: 'Valeur refusée',
    conseil:
      'Vérifier que la valeur fait partie de celles que la fonction accepte. Pour int() et float(), le texte doit contenir seulement un nombre.',
  },
  indice: {
    // Les objets que nomme la carte ; sansObjet pour les autres.
    titre: {
      list: 'Indice en dehors de la liste',
      str: 'Indice en dehors du texte',
      string: 'Indice en dehors du texte',
      tuple: 'Indice en dehors du tuple',
    },
    sansObjet: 'Indice trop grand ou trop petit',
    conseil:
      'Vérifier le nombre placé entre crochets. Les indices commencent à 0 : trois éléments ont les indices de 0 à 2. len() donne le nombre d’éléments.',
    format: 'Si la ligne utilise format(), vérifier qu’il reçoit une valeur par paire d’accolades.',
  },
  vide: {
    titre: 'Rien à retirer : il n’y a plus d’élément',
    conseil:
      'Vérifier qu’il reste au moins un élément avant d’en retirer un : len() en donne le nombre, et un test avec if permet d’éviter ce cas.',
  },
  cle: {
    titre: (cle) => `Clé absente : ${cle}`,
    sansCle: 'Clé absente',
    conseil:
      "Vérifier l’orthographe de la clé, majuscules comprises, et qu’elle est ajoutée au dictionnaire plus haut. Un texte et un nombre sont deux clés différentes : '3' n’est pas 3. Un test avec if et in permet de savoir si une clé existe.",
  },
  zero: {
    titre: 'Division par zéro',
    conseil:
      'Vérifier que le nombre placé après /, // ou % ne vaut pas zéro. Un test avec if permet d’éviter ce cas.',
  },
  memoire: {
    titre: 'Mémoire de la carte pleine',
    conseil:
      'Garder moins de données à la fois : listes, textes, images. Vérifier aussi qu’une liste ne grandit pas sans fin dans une boucle.',
  },
  avecCode: (titre, code) => `${titre} (code ${code})`,
  muet: {
    titre: 'Un composant ne répond pas',
    conseil:
      'Vérifier le branchement du composant, son adresse et les broches utilisées. S’il fait partie de la carte, vérifier que ce modèle de carte le possède, puis relancer le programme.',
  },
  // ENODEV : un composant absent, ou un chemin hors des disques de la carte
  // (open('/mesures/a.csv'), os.listdir('/ram') après un redémarrage).
  introuvable: { titre: 'Composant absent ou chemin introuvable' },
  chemin: 'Si le programme ouvre un fichier, vérifier aussi son chemin.',
  absent: {
    titre: 'Fichier introuvable',
    conseil:
      'Vérifier le nom du fichier, avec son extension et ses majuscules, et qu’il est bien sur la carte.',
  },
  systeme: {
    titre: 'La carte n’a pas pu faire cette opération',
    conseil:
      'Vérifier les fichiers et les composants utilisés par la ligne indiquée, puis relancer le programme.',
    sansLigne:
      'Vérifier les fichiers et les composants utilisés par le programme ou par la commande, puis réessayer.',
  },
  autre: {
    titre: (type) => `Erreur signalée par Python : ${type}`,
    message: (message) => `Message de la carte : « ${message} ».`,
    sansMessage: 'La carte ne donne pas de détail.',
    conseil: 'Vérifier la ligne indiquée.',
    sansLigne: 'Vérifier la dernière fonction appelée et les valeurs qui lui sont données.',
  },
});

// La fin d'un programme, pas une erreur : un titre seul.
const FINS = { KeyboardInterrupt: 'arret', SystemExit: 'fin' };

// Ce que donne un composant qui ne répond pas (py/mperrno.h) : le bus I2C de la carte, par
// exemple (ports/stm32/i2c.c et mphalport.c).
const EIO = 5;
const ENODEV = 19;
const ETIMEDOUT = 110;
const MUET = [EIO, ENODEV, ETIMEDOUT];
const ENOENT = 2;

// Le texte entier est dans la sortie.
const couper = (texte, max) => (texte.length > max ? `${texte.slice(0, max - 1)}…` : texte);
const court = (nom) => couper(nom, 40);

const entreApostrophes = (message) => [...message.matchAll(/'([^']*)'/g)].map((m) => m[1]);

function generique(T, type, message) {
  const debut = message ? T.autre.message(couper(message, 200)) : T.autre.sansMessage;
  return {
    titre: T.autre.titre(court(type)),
    conseil: `${debut} ${T.autre.conseil}`,
    sansLigne: `${debut} ${T.autre.sansLigne}`,
  };
}

// « [Errno 19] ENODEV », parfois suivi du fichier ; le numéro seul quand MicroPython n'a pas
// de nom pour lui (py/moderrno.c) ; « (16, 'texte') » pour les deux.
function codeSysteme(message) {
  const [, numero, nom] =
    /^\[Errno (\d+)\] (\w+)/.exec(message) ??
    /^(\d+)$/.exec(message) ??
    /^\((\d+), .*\)$/.exec(message) ??
    [];
  return numero ? { numero: Number(numero), texte: nom ? `${numero}, ${nom}` : numero } : null;
}

function systeme(T, message) {
  const code = codeSysteme(message);
  if (!code) return { ...generique(T, '', message), titre: T.systeme.titre };
  const cas = MUET.includes(code.numero) ? T.muet : code.numero === ENOENT ? T.absent : T.systeme;
  const r = { ...cas, titre: T.avecCode(cas.titre, code.texte) };
  // Aussi ce que donnent open() et os.listdir() pour un dossier qui n'est pas un disque de
  // la carte (extmod/vfs.c) : le titre dit les deux causes.
  if (code.numero === ENODEV) {
    r.titre = T.avecCode(T.introuvable.titre, code.texte);
    r.conseil += ` ${T.chemin}`;
  }
  return r;
}

// « no module named » : le conseil quand un fichier du projet porte ce nom. enConsole :
// l'import a été tapé à la console, ce n'est pas celui du programme.
function fichierDuModule(T, module, fichiers, enConsole) {
  const [racine, ...suite] = module.split('.');
  const fichier = `${racine}.py`;
  if (!fichiers.includes(fichier)) return null;
  // Le premier nom a été trouvé, peut-être dans ce fichier : il passe avant le module de la
  // carte (py/builtinimport.c nomme le premier niveau absent).
  if (suite.length) return T.masque(fichier);
  // Le fichier n'est pas sur la carte : main.py est donné au REPL sans y être copié, et les
  // autres quittent /ram au redémarrage. Un main.py absent pour une ligne de la console n'a
  // rien à voir avec un essai.
  if (fichier !== FICHIER_PRINCIPAL) return T.perdu(fichier);
  return enConsole ? null : T.principal;
}

// Les messages sur les arguments d'un appel (py/argcheck.c, py/bc.c). Ceux de « % » et de
// bytes() parlent des valeurs.
const APPEL = /^(?!format string|string argument).*\bargument/;

const NOM_SEUL = /^[A-Za-z_]\w*$/;
const nomDeLImport = (message) => /^can't import name (.+)$/.exec(message)?.[1];

// Retirer un élément de ce qui est vide : py/objlist.c, objdeque.c, objdict.c et objset.c.
const VIDE = /^(?:empty|pop from (?:an )?empty \w+|popitem\(\): dictionary is empty)$/;

const CAS = {
  SyntaxError: (T) => T.syntaxe,
  IndentationError: (T) => T.decalage,
  NameError(T, message) {
    if (/^local variable/.test(message)) return T.locale;
    const [nom] = entreApostrophes(message);
    return nom ? { titre: T.nom.titre(court(nom)), conseil: T.nom.conseil(court(nom)) } : T.nomSeul;
  },
  TypeError: (T, message) => (APPEL.test(message) ? T.appel : T.operation),
  AttributeError(T, message) {
    // Le __getattr__ d'un paquet de la carte (steami) lève le nom seul.
    if (NOM_SEUL.test(message)) {
      return { titre: T.attribut.titre(court(message)), conseil: T.attribut.conseil };
    }
    const [objet, nom] = entreApostrophes(message);
    if (!nom) return generique(T, 'AttributeError', message);
    return {
      titre: T.attribut.titre(court(nom)),
      // Le nom du module n'est pas dans le message (py/runtime.c).
      conseil: objet === 'module' ? T.attribut.conseilModule : T.attribut.conseil,
    };
  },
  ImportError(T, message, fichiers, enConsole) {
    const nom = nomDeLImport(message);
    if (nom) return { titre: T.importe.titre(court(nom)), conseil: T.importe.conseil };
    const [module] = entreApostrophes(message);
    if (!module) return generique(T, 'ImportError', message);
    return {
      titre: T.module.titre(court(module)),
      conseil: fichierDuModule(T, module, fichiers, enConsole) ?? T.module.conseil,
    };
  },
  ValueError: (T) => T.valeur,
  IndexError(T, message) {
    if (VIDE.test(message)) return T.vide;
    const [phrase, objet] = /^(?:(\w+) )?index out of range$/.exec(message) ?? [];
    if (phrase === undefined) return generique(T, 'IndexError', message);
    const connu = objet !== undefined && Object.hasOwn(T.indice.titre, objet);
    return {
      titre: connu ? T.indice.titre[objet] : T.indice.sansObjet,
      // '{} {}'.format(1) donne ce message aussi (py/objstr.c).
      conseil: objet === 'tuple' ? `${T.indice.conseil} ${T.indice.format}` : T.indice.conseil,
    };
  },
  // Le message est la clé, sans guillemets (py/objdict.c).
  KeyError(T, message) {
    if (VIDE.test(message)) return T.vide;
    return {
      titre: message ? T.cle.titre(court(message)) : T.cle.sansCle,
      conseil: T.cle.conseil,
    };
  },
  ZeroDivisionError: (T) => T.zero,
  OSError: systeme,
  MemoryError: (T) => T.memoire,
};

function trouver(T, { type, message, fichiers, enConsole }) {
  if (Object.hasOwn(CAS, type)) return CAS[type](T, message, fichiers, enConsole);
  // Les pilotes ont leurs propres erreurs, tirées d'OSError : seule une OSError s'affiche
  // ainsi (py/objexcept.c).
  if (/^\[Errno \d+\]/.test(message)) return systeme(T, message);
  return generique(T, type, message);
}

// Le nom que l'erreur ne connaît pas, selon son type.
const NOMS = {
  NameError: (message) => entreApostrophes(message)[0],
  // Voir CAS.AttributeError.
  AttributeError: (message) => (NOM_SEUL.test(message) ? message : entreApostrophes(message)[1]),
  ImportError: nomDeLImport,
};

// L'erreur d'un essai, lue : { type, message, fichiers, enConsole, lien }, ou null sans erreur.
// traceback : celle d'un programme. traceConsole : celle d'une ligne tapée à la console, dont
// « <stdin> » est cette ligne. lancement : le dernier programme lancé d'ici, { projet (repris
// dans lien), fichiers (noms), enMemoire } ; enMemoire : main.py donné au REPL et les autres
// fichiers dans /ram, sinon tous dans /flash. Un fichier de la carte rencontré ailleurs n'est
// pas celui du projet. lien : { projet, fichier, ligne }, ou null.
export function lireErreur({ traceback, traceConsole, lancement }) {
  const { projet, fichiers = [], enMemoire = false } = lancement ?? {};
  const erreur = analyserTraceback(traceback ?? traceConsole, fichiers, {
    stdin: traceback && enMemoire ? undefined : null,
    dossiers: enMemoire ? ['/ram'] : ['', '/flash'],
  });
  if (!erreur) return null;
  const { fichier, ligne, type, message } = erreur;
  const lien = fichier === null ? null : { projet, fichier, ligne };
  return { type, message, fichiers, enConsole: !traceback, lien };
}

// textes : les phrases de l'hôte (clés de TEXTES_ERREURS).
export function creerExplications(textes = TEXTES_ERREURS) {
  // { titre, conseil }, sans conseil quand il n'y a rien à corriger. fichiers : les noms de ceux
  // du projet. ligne : false quand aucune ligne du projet n'est montrée avec le conseil.
  // enConsole : l'erreur vient d'une ligne tapée à la console.
  function expliquer({ type, message = '', fichiers = [], ligne = true, enConsole = false }) {
    if (Object.hasOwn(FINS, type)) return { titre: textes[FINS[type]] };
    const { titre, conseil, sansLigne } = trouver(textes, { type, message, fichiers, enConsole });
    return { titre, conseil: ligne ? conseil : (sansLigne ?? conseil) };
  }

  // Ce qu'il faut montrer pour l'erreur d'un essai (voir lireErreur), ou null :
  // { titre, conseil, type, nom?, lien }. nom : celui que l'erreur ne connaît pas (NOMS).
  function erreurExpliquee(essai) {
    const erreur = lireErreur(essai);
    if (!erreur) return null;
    const { type, message, lien } = erreur;
    const { titre, conseil } = expliquer({ ...erreur, ligne: lien !== null });
    if (!conseil) return null;
    const nom = Object.hasOwn(NOMS, type) ? NOMS[type](message) : undefined;
    return { titre, conseil, type, ...(nom && { nom }), lien };
  }

  return { expliquer, erreurExpliquee };
}

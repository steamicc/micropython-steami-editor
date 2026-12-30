// What « Insérer » adds to a program. The | of a program is the cursor.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { pythonLanguage } from '@codemirror/lang-python';
import { PROGRAMME_DEPART, TEXTES } from '../textes/fr.mjs';
import { preparerInsertion } from './insertion.mjs';
import { FICHES } from './phrases.mjs';

const trouver = (id, nom) => {
  const fiche = FICHES.find((f) => f.id === id);
  return [fiche, fiche.fonctions.find((f) => f.nom === nom)];
};
const LIRE = trouver('distance', 'read');
const SLEEP = trouver('attendre', 'sleep');
const SCORE = trouver('variables', 'Créer une variable');

function appliquer(texte, changements) {
  let sortie = '';
  let fait = 0;
  for (const { from, to = from, insert } of changements) {
    assert.ok(from >= fait && to >= from, 'the changes are in order, and apart');
    sortie += texte.slice(fait, from) + insert;
    fait = to;
  }
  return sortie + texte.slice(fait);
}

function inserer(programme, [fiche, fonction], options) {
  const curseur = programme.indexOf('|');
  const texte = programme.replace('|', '');
  const resultat = preparerInsertion(texte, curseur, fiche, fonction, options);
  if (resultat.refus) return resultat;
  return { ...resultat, texte: appliquer(texte, resultat.changements) };
}

const erreurs = (texte) => {
  let n = 0;
  pythonLanguage.parser.parse(texte).iterate({
    enter: (noeud) => {
      if (noeud.type.isError) n += 1;
    },
  });
  return n;
};

// The | of the expected program is where the cursor goes.
function donne(programme, quoi, attendu, options) {
  const resultat = inserer(programme, quoi, options);
  assert.equal(resultat.refus, undefined, resultat.refus);
  const { texte, curseur } = resultat;
  if (attendu.includes('|')) {
    assert.equal(`${texte.slice(0, curseur)}|${texte.slice(curseur)}`, attendu);
  } else assert.equal(texte, attendu);
  return resultat;
}

const PRET = 'from steami import Distance\n\ndistance = Distance()\n';

// ---- Where the line goes.

test('an empty line takes the line, with its indentation', () => {
  donne(
    `${PRET}\nwhile True:\n    |\n    print(1)\n`,
    LIRE,
    `${PRET}\nwhile True:\n    mesure = distance.read()|\n    print(1)\n`,
  );
  donne(`${PRET}|`, LIRE, `${PRET}mesure = distance.read()|`);
});

test('in a line or at its end: on the next line, with the same indentation', () => {
  for (const ligne of ['    pri|nt(1)', '    print(1)|', '|    print(1)']) {
    donne(
      `${PRET}\nwhile True:\n${ligne}\n    print(2)`,
      LIRE,
      `${PRET}\nwhile True:\n    print(1)\n    mesure = distance.read()|\n    print(2)`,
    );
  }
  donne(`${PRET}print(1)|`, LIRE, `${PRET}print(1)\nmesure = distance.read()|`);
});

test('after a line that opens a block: in the block', () => {
  donne(
    `${PRET}while True:|\n    print(1)\n`,
    LIRE,
    `${PRET}while True:\n    mesure = distance.read()|\n    print(1)\n`,
  );
  // A block without a line yet, on this line or on the next one.
  donne(`${PRET}while True:|`, LIRE, `${PRET}while True:\n    mesure = distance.read()|`);
  donne(`${PRET}while True:\n|`, LIRE, `${PRET}while True:\n    mesure = distance.read()|`);
  // Not before the text that describes a function.
  donne(
    `${PRET}def f():|\n    """Lit."""\n    print(1)\n`,
    LIRE,
    `${PRET}def f():\n    """Lit."""\n    mesure = distance.read()|\n    print(1)\n`,
  );
});

test('an empty line without indentation inside a block takes the one of the block', () => {
  donne(
    `${PRET}while True:\n    print(1)\n|\n    print(2)\n`,
    LIRE,
    `${PRET}while True:\n    print(1)\n    mesure = distance.read()|\n    print(2)\n`,
  );
  // After the block, the column of the cursor decides.
  donne(
    `${PRET}for i in range(3):\n    print(i)\n|\n`,
    LIRE,
    `${PRET}for i in range(3):\n    print(i)\nmesure = distance.read()|\n`,
  );
  donne(
    `${PRET}for i in range(3):\n    print(i)\n    |\n`,
    LIRE,
    `${PRET}for i in range(3):\n    print(i)\n    mesure = distance.read()|\n`,
  );
  // An indentation that fits no block.
  donne(
    `${PRET}for i in range(3):\n    print(i)\n         |\n`,
    LIRE,
    `${PRET}for i in range(3):\n    print(i)\n    mesure = distance.read()|\n`,
  );
});

test('never between if and its else', () => {
  const si = (milieu) => `${PRET}if a:\n    print(1)\n${milieu}else:\n    print(2)\nprint(3)\n`;
  donne(si('|\n'), LIRE, si('\n').replace('print(3)', 'mesure = distance.read()|\nprint(3)'));
  donne(si('    |\n'), LIRE, si('    mesure = distance.read()|\n'));
  donne(
    `${PRET}if a: print(1)|\nelif b: print(2)\nelse: print(3)\nprint(4)\n`,
    LIRE,
    `${PRET}if a: print(1)\nelif b: print(2)\nelse: print(3)\nmesure = distance.read()|\nprint(4)\n`,
  );
  donne(
    `${PRET}try:\n    print(1)\n|\nexcept OSError:\n    print(2)\n`,
    LIRE,
    `${PRET}try:\n    print(1)\n\nexcept OSError:\n    print(2)\nmesure = distance.read()|\n`,
  );
  const { deplacee } = inserer(si('|\n'), LIRE);
  assert.equal(deplacee, 'instruction');
});

test('never in a text or a parenthesis of several lines', () => {
  donne(
    `${PRET}texte = """un\n|\ndeux"""\nprint(texte)\n`,
    LIRE,
    `${PRET}texte = """un\n\ndeux"""\nmesure = distance.read()|\nprint(texte)\n`,
  );
  donne(
    `${PRET}print(\n    1,|\n    2,\n)\nprint(3)\n`,
    LIRE,
    `${PRET}print(\n    1,\n    2,\n)\nmesure = distance.read()|\nprint(3)\n`,
  );
  donne(
    `${PRET}total = 1 + \\\n|    2\nprint(total)\n`,
    LIRE,
    `${PRET}total = 1 + \\\n    2\nmesure = distance.read()|\nprint(total)\n`,
  );
  // A header on two lines.
  donne(
    `${PRET}if (a and|\n        b):\n    print(1)\n`,
    LIRE,
    `${PRET}if (a and\n        b):\n    mesure = distance.read()|\n    print(1)\n`,
  );
});

test('never between a decorator and its function', () => {
  donne(
    `${PRET}@cache|\ndef f():\n    return 1\nprint(f())\n`,
    LIRE,
    `${PRET}@cache\ndef f():\n    return 1\nmesure = distance.read()|\nprint(f())\n`,
  );
});

test('a comment: under it, in its block', () => {
  donne(
    `${PRET}while True:\n    # Lire|\n    print(1)\n`,
    LIRE,
    `${PRET}while True:\n    # Lire\n    mesure = distance.read()|\n    print(1)\n`,
  );
});

test('the indentation is the one of the program: tabs, two spaces', () => {
  const bouton = trouver('proximite', 'is_near');
  donne(
    'from steami import Proximity\np = Proximity()\nwhile True:\n\tprint(1)|\n',
    bouton,
    "from steami import Proximity\np = Proximity()\nwhile True:\n\tprint(1)\n\tif p.is_near(100):\n\t\tprint('Objet proche')|\n",
  );
  donne(
    'from steami import Proximity\np = Proximity()\nfor i in range(3):\n  print(1)|\n',
    bouton,
    "from steami import Proximity\np = Proximity()\nfor i in range(3):\n  print(1)\n  if p.is_near(100):\n    print('Objet proche')|\n",
  );
});

// ---- What the line needs.

test('the empty program gets the import, the object and the line', () => {
  const { ajouts } = donne(
    '|',
    LIRE,
    'from steami import Distance\n\ndistance = Distance()\n\nmesure = distance.read()|',
  );
  assert.deepEqual(ajouts, [
    { type: 'import', nom: 'Distance' },
    { type: 'ligne', code: 'distance = Distance()' },
  ]);
});

test('the program of the mockup', () => {
  const programme = `from time import sleep

from steami import Screen

ecran = Screen()
ecran.begin()

while True:
    ecran.clear()
    ecran.title('Radar')
    |
    ecran.show()
    sleep(1)
`;
  donne(
    programme,
    LIRE,
    programme
      .replace('Screen\n', 'Screen, Distance\n')
      .replace('begin()\n', 'begin()\ndistance = Distance()\n')
      .replace('    |', '    mesure = distance.read()|'),
  );
});

test('an import that is there is completed', () => {
  donne('from time import ticks_ms\n\n|', SLEEP, 'from time import ticks_ms, sleep\n\nsleep(1)|');
  donne('from time import sleep\n\n|', SLEEP, 'from time import sleep\n\nsleep(1)|');
  donne(
    'from time import (ticks_ms)\n\n|',
    SLEEP,
    'from time import (ticks_ms, sleep)\n\nsleep(1)|',
  );
  donne(
    'from time import ticks_ms as t  # compteur\n\n|',
    SLEEP,
    'from time import ticks_ms as t, sleep  # compteur\n\nsleep(1)|',
  );
});

test('an import on several lines gets a line', () => {
  donne(
    'from time import (\n    ticks_ms,  # compteur\n    ticks_us,  # fin\n)\n\n|',
    SLEEP,
    'from time import (\n    ticks_ms,  # compteur\n    ticks_us,  # fin\n    sleep,\n)\n\nsleep(1)|',
  );
  donne(
    'from time import (\n    ticks_ms,\n    ticks_us\n)\n\n|',
    SLEEP,
    'from time import (\n    ticks_ms,\n    ticks_us,\n    sleep\n)\n\nsleep(1)|',
  );
  donne(
    'from time import (ticks_ms,\n                  ticks_us)\n\n|',
    SLEEP,
    'from time import (ticks_ms,\n                  ticks_us, sleep)\n\nsleep(1)|',
  );
});

test('a new import goes after the others, or after what describes the program', () => {
  donne(
    'import math\n\nprint(math.pi)\n|',
    SLEEP,
    'import math\nfrom time import sleep\n\nprint(math.pi)\nsleep(1)|',
  );
  donne(
    '"""Mon programme."""\n\nprint(1)|\n',
    SLEEP,
    '"""Mon programme."""\n\nfrom time import sleep\n\nprint(1)\nsleep(1)|\n',
  );
  donne(
    '# Mon programme\nprint(1)|\n',
    SLEEP,
    '# Mon programme\n\nfrom time import sleep\n\nprint(1)\nsleep(1)|\n',
  );
});

test('the names of a module that is imported are read from it', () => {
  donne('import time\n\n|', SLEEP, 'import time\n\ntime.sleep(1)|');
  donne('import time as temps\n\n|', SLEEP, 'import time as temps\n\ntemps.sleep(1)|');
  donne(
    'from time import sleep as dormir\n\n|',
    SLEEP,
    'from time import sleep as dormir\n\ndormir(1)|',
  );
  donne('from time import *\n\n|', SLEEP, 'from time import *\n\nsleep(1)|');
  donne(
    'import steami\n\n|',
    trouver('led', 'on'),
    'import steami\n\nled = steami.Led()\n\nled.on(steami.Led.BLUE)|',
  );
});

test('an object of the right class is used, whatever its name', () => {
  for (const creation of [
    'from steami import Distance\ncapteur = Distance()',
    'from steami import Distance as D\ncapteur = D()',
    'import steami\ncapteur = steami.Distance()',
    'from steami import *\ncapteur = Distance()',
  ]) {
    const { ajouts } = donne(`${creation}\n|`, LIRE, `${creation}\nmesure = capteur.read()|`);
    assert.deepEqual(ajouts, []);
  }
});

test('a name that is something else is left alone', () => {
  donne(
    'distance = 12\nprint(distance)\n|',
    LIRE,
    'from steami import Distance\n\ndistance_2 = Distance()\n\ndistance = 12\nprint(distance)\nmesure = distance_2.read()|',
  );
  // Nor a class of the program with the name of ours.
  const { texte } = inserer('class Distance:\n    pass\n\n|', LIRE);
  assert.match(texte, /^from steami import Distance as Distance_2\n\ndistance = Distance_2\(\)\n/);
  // distance_2 is taken too.
  assert.match(
    inserer('distance = 1\ndistance_2 = 2\n|', LIRE).texte,
    /\nmesure = distance_3\.read\(\)$/,
  );
  // An object that becomes a number.
  assert.match(
    inserer(`${PRET}distance = distance.read()\n|`, LIRE).texte,
    /\nmesure = distance_2\.read\(\)$/,
  );
});

test('a name given by the line: another one when the program gives it something else', () => {
  for (const avant of [
    'mesure = 0',
    'mesure = 0\nmesure += 1',
    'for mesure in range(3):\n    pass',
    'def f():\n    global mesure\n    mesure = 1',
    'from steami import Led\nmesure = Led()\nmesure.on(Led.RED)',
    'from machine import Pin\nmesure = Pin(3)\nmesure.value()',
    'from machine import Pin as mesure',
    'def mesure():\n    return 1',
    'class mesure:\n    pass',
    'import mesure',
    'mesure = []\nmesure.append(1)',
  ]) {
    const { texte } = inserer(`${avant}\n|`, LIRE);
    assert.match(texte, /\nmesure_2 = distance\.read\(\)$/, avant);
    assert.equal(erreurs(texte), 0, texte);
  }
  // In the whole extract.
  donne(
    'def score():\n    return 1\n\n|',
    SCORE,
    'def score():\n    return 1\n\nscore_2 = 0\nprint(score_2)|',
  );
  // Also between the braces of a text.
  const { texte } = inserer('import score\n|', trouver('texte', 'Insérer une valeur'));
  assert.match(texte, /\nscore_2 = 12\nprint\(f'\{prenom\} a \{score_2\} points'\)$/);
});

test('in a function, the name of a value read from outside is left alone', () => {
  const { texte } = inserer('mesure = 0\n\ndef f():\n    print(mesure)|\n', LIRE);
  assert.match(texte, / {4}print\(mesure\)\n {4}mesure_2 = distance\.read\(\)\n$/);
  const autre = inserer('def f():\n    mesure = 1\n    print(mesure)|\n', LIRE).texte;
  assert.match(autre, / {4}mesure_2 = distance\.read\(\)\n$/);
  // The one of another function is not its own.
  const ailleurs = inserer('def g():\n    mesure = 1\n\ndef f():\n    |\n', LIRE).texte;
  assert.match(ailleurs, / {4}mesure = distance\.read\(\)\n$/);
});

test('in a function, the object is created at the top of the program', () => {
  donne(
    'from steami import Led\n\ndef f():\n    |\n\nf()\n',
    LIRE,
    'from steami import Led, Distance\n\ndistance = Distance()\n\ndef f():\n    mesure = distance.read()|\n\nf()\n',
  );
  // The one of another function is not known here.
  const { texte } = inserer(
    'from steami import Distance\n\ndef f():\n    d = Distance()\n\ndef g():\n    |\n',
    LIRE,
  );
  assert.match(texte, /^from steami import Distance\n\ndistance = Distance\(\)\n/);
  assert.match(texte, /def g\(\):\n {4}mesure = distance\.read\(\)\n$/);
  // The one of this function is, and so is one created below the function.
  donne(
    'from steami import Distance\ndef f():\n    d = Distance()\n    |\n',
    LIRE,
    'from steami import Distance\ndef f():\n    d = Distance()\n    mesure = d.read()|\n',
  );
  donne(
    'from steami import Distance\ndef f():\n    |\nd = Distance()\nf()\n',
    LIRE,
    'from steami import Distance\ndef f():\n    mesure = d.read()|\nd = Distance()\nf()\n',
  );
});

test('an object that may not exist is not relied on', () => {
  const { texte } = inserer(
    'from steami import Distance\nif a:\n    distance = Distance()\n|\n',
    LIRE,
  );
  assert.match(texte, /^from steami import Distance\n\ndistance = Distance\(\)\n\nif a:/);
});

test('above the import or the object, the line goes below', () => {
  const programme = 'from steami import Screen\n\necran = Screen()\necran.begin()\necran.clear()\n';
  const { deplacee } = donne(
    `|${programme}`,
    LIRE,
    'from steami import Screen, Distance\n\necran = Screen()\necran.begin()\ndistance = Distance()\n\nmesure = distance.read()|\necran.clear()\n',
  );
  assert.equal(deplacee, 'besoin');
  donne(
    `|${programme}`,
    trouver('ecran', 'title'),
    programme.replace('begin()\n', "begin()\necran.title('Bonjour')|\n"),
  );
  // An object created later in the same loop.
  donne(
    'from steami import Distance\nwhile True:\n    print(1)|\n    d = Distance()\n    print(2)\n',
    LIRE,
    'from steami import Distance\nwhile True:\n    print(1)\n    d = Distance()\n    mesure = d.read()|\n    print(2)\n',
  );
  donne('|import math\n', SLEEP, 'import math\nfrom time import sleep\n\nsleep(1)|\n');
});

test('the screen starts just after its creation', () => {
  const { ajouts } = donne(
    '|',
    trouver('ecran', 'clear'),
    'from steami import Screen\n\necran = Screen()\necran.begin()\n\necran.clear()|',
  );
  assert.deepEqual(
    ajouts.map((a) => a.code ?? a.nom),
    ['Screen', 'ecran = Screen()', 'ecran.begin()'],
  );
});

test('the other imports and objects of an extract', () => {
  const { texte } = inserer('|', trouver('couleurs', 'RED'));
  assert.equal(
    texte,
    "from steami import Screen\nfrom steami_screen import RED\n\necran = Screen()\necran.begin()\n\necran.text('Bonjour', color=RED)",
  );
  const duree = inserer('import math\n|', trouver('attendre', 'ticks_diff')).texte;
  assert.match(duree, /^import math\nfrom time import ticks_ms, sleep_ms, ticks_diff\n/);
  assert.match(
    inserer('|', trouver('radio', 'show_activity')).texte,
    /ecran = Screen\(\)\necran\.begin\(\)\nradio = Radio\(\)\n\nradio\.show_activity\(ecran\)$/,
  );
});

test('an extract of the language brings nothing else', () => {
  const { ajouts } = donne('|', SCORE, 'score = 0\nprint(score)|');
  assert.deepEqual(ajouts, []);
  donne(
    '|',
    trouver('nombres', 'Nombre au hasard'),
    'from random import randint\n\nde = randint(1, 6)\nprint(de)|',
  );
});

test('while True in a loop of the program: its content only', () => {
  const sansFin = trouver('boucles', 'Répéter sans fin');
  donne(
    'from time import sleep\nwhile True:\n    print(1)|\n    print(2)\n',
    sansFin,
    "from time import sleep\nwhile True:\n    print(1)\n    print('Encore un tour')\n    sleep(1)|\n    print(2)\n",
  );
  // Not in a loop: whole. A function written in a loop is not in it.
  assert.match(inserer('print(0)\n|', sansFin).texte, /\nwhile True:\n {4}print/);
  assert.match(
    inserer('while True:\n    def f():\n        |\n', sansFin).texte,
    /\n {8}while True:\n/,
  );
});

test('two insertions, one after the other', () => {
  const un = inserer('while True:\n    |\n', trouver('proximite', 'is_near'));
  const place = un.curseur;
  const deux = inserer(`${un.texte.slice(0, place)}|${un.texte.slice(place)}`, LIRE, {
    colonne: un.colonne,
  });
  assert.equal(
    deux.texte,
    "from steami import Proximity, Distance\n\nproximite = Proximity()\ndistance = Distance()\n\nwhile True:\n    if proximite.is_near(100):\n        print('Objet proche')\n    mesure = distance.read()\n",
  );
  const encore = inserer(`${un.texte.slice(0, place)}|${un.texte.slice(place)}`, LIRE);
  // Without the column of the first one, at the place of the cursor.
  assert.match(encore.texte, / {8}mesure = distance\.read\(\)\n$/);
});

test('the message says what was added, and where', () => {
  const dire = (programme, quoi) => TEXTES.referenceAjoutee(inserer(programme, quoi));
  assert.equal(dire(`${PRET}|`, LIRE), 'Ligne ajoutée au curseur.');
  assert.equal(
    dire(`|${PRET}`, trouver('proximite', 'is_near')),
    'Lignes ajoutées plus bas que le curseur, après ce qu’elles utilisent. Ajouté aussi : l’import de Proximity et la ligne « proximite = Proximity() ».',
  );
  assert.equal(
    dire('|', trouver('ecran', 'clear')),
    'Ligne ajoutée au curseur. Ajouté aussi : l’import de Screen, la ligne « ecran = Screen() » et la ligne « ecran.begin() ».',
  );
});

// ---- Comments, and the blocks that go on.

test('a comment at the end of a block, before what goes on with the statement', () => {
  for (const [tete, suite] of [
    ['if a:', 'else:'],
    ['if a:', 'elif b:'],
    ['try:', 'except OSError:'],
    ['try:', 'finally:'],
    ['for i in x:', 'else:'],
  ]) {
    const programme = (a, b) =>
      `${PRET}${tete}\n    print(1)${a}\n    # note${b}\n${suite}\n    print(2)\n`;
    const ligne = '\n    mesure = distance.read()|';
    donne(programme('|', ''), LIRE, programme(ligne, ''));
    donne(programme('', '|'), LIRE, programme('', ligne));
    const dedans = `${PRET}${tete}\n    print(1)\n    # note\n${suite}`;
    donne(`${dedans}|\n    print(2)\n`, LIRE, `${dedans}${ligne}\n    print(2)\n`);
  }
  // Further to the left, as Python allows.
  donne(
    `${PRET}if a:\n    print(1)\n# note\nelse:|\n    print(2)\n`,
    LIRE,
    `${PRET}if a:\n    print(1)\n# note\nelse:\n    mesure = distance.read()|\n    print(2)\n`,
  );
});

test('a line commented, inserted twice before else', () => {
  const quoi = trouver('commentaires', 'Désactiver une ligne');
  const un = inserer('if a:\n    print(1)|\nelse:\n    print(2)\n', quoi);
  const deux = inserer(`${un.texte.slice(0, un.curseur)}|${un.texte.slice(un.curseur)}`, quoi, {
    colonne: un.colonne,
  });
  const bloc = "    print('Cette ligne est exécutée')\n    # print('Celle-ci est ignorée')\n";
  assert.equal(deux.texte, `if a:\n    print(1)\n${bloc}${bloc}else:\n    print(2)\n`);
});

test('in the try of an import', () => {
  const essai = "try:\n    from steami import Led\nexcept ImportError:\n    print('non')";
  donne(
    `${essai}|\n`,
    LIRE,
    `from steami import Distance\n\n${essai}\n\ndistance = Distance()\n\nmesure = distance.read()|\n`,
  );
  // An import alone is above already.
  donne(`${essai}|\n`, SLEEP, `from time import sleep\n\n${essai}\n    sleep(1)|\n`);
});

// ---- Where the line would never run, or not show.

const SANS_FIN = `${PRET}while True:\n    print(1)\n`;

test('below a loop without end: at the end of the loop', () => {
  for (const reste of ['|', '\n\n|', '\n|\ndef f():\n    pass\n']) {
    const { deplacee } = donne(
      SANS_FIN + reste,
      LIRE,
      `${SANS_FIN}    mesure = distance.read()|\n${reste.replace('|', '')}`,
    );
    assert.equal(deplacee, 'boucle');
  }
  donne(`${SANS_FIN}    # fin\n|`, LIRE, `${SANS_FIN}    # fin\n    mesure = distance.read()|\n`);
  // In another one, and in a function.
  donne(
    `${PRET}def f():\n    while 1:\n        while True:\n            print(1)\n    |\n`,
    LIRE,
    `${PRET}def f():\n    while 1:\n        while True:\n            print(1)\n            mesure = distance.read()|\n    \n`,
  );
  assert.equal(
    TEXTES.referenceAjoutee(inserer(`${SANS_FIN}|`, LIRE)),
    'Ligne ajoutée à la fin de la boucle.',
  );
});

test('a loop that ends: below it', () => {
  for (const boucle of [
    'while True:\n    if a:\n        break\n',
    'while True:\n    for i in x:\n        pass\n    else:\n        break\n',
    'while a:\n    print(1)\n',
  ]) {
    donne(`${PRET}${boucle}|`, LIRE, `${PRET}${boucle}mesure = distance.read()|`);
  }
  // This break is the one of the other loop.
  const { texte } = inserer(`${PRET}while True:\n    for i in x:\n        break\n|`, LIRE);
  assert.match(texte, /break\n {4}mesure = distance\.read\(\)\n$/);
  // An interruption goes out of this one.
  const essai = `${PRET}try:\n    while True:\n        pass\nexcept KeyboardInterrupt:\n    pass\n`;
  donne(`${essai}|`, LIRE, `${essai}mesure = distance.read()|`);
});

test('an object created below a loop without end never exists', () => {
  const { texte } = inserer(
    'from steami import Distance\nwhile True:\n    |\n    pass\nd = Distance()\n',
    LIRE,
  );
  assert.match(texte, /distance = Distance\(\)\n\nwhile True:\n {4}mesure = distance\.read\(\)\n/);
});

test('on return, break, continue or raise: before it', () => {
  for (const [debut, mot] of [
    ['def f():\n    print(1)\n    ', 'return 1'],
    ['for i in x:\n    ', 'break'],
    ['for i in x:\n    print(1)\n    ', 'continue'],
    ['def f():\n    ', 'raise OSError'],
  ]) {
    for (const fin of ['|\n', '\n    |\n']) {
      const resultat = inserer(`${PRET}${debut}${mot}${fin}`, LIRE);
      assert.equal(
        resultat.texte,
        `${PRET}${debut}mesure = distance.read()\n    ${mot}${fin.replace('|', '')}`,
      );
      const nom = mot.split(' ')[0];
      assert.ok(TEXTES.referenceAjoutee(resultat).startsWith(`Ligne ajoutée avant « ${nom} »`));
    }
  }
});

const TITRE = trouver('ecran', 'title');
const JAMAIS = { jamaisPlace: true };

test('a cursor never placed: at the end of the main loop, or of the program', () => {
  donne(`|${SANS_FIN}`, LIRE, `${SANS_FIN}    mesure = distance.read()|\n`, JAMAIS);
  donne(`|${PRET}print(1)\n`, LIRE, `${PRET}print(1)\nmesure = distance.read()|`, JAMAIS);
  donne(`|${PRET}while True:`, LIRE, `${PRET}while True:\n    mesure = distance.read()|`, JAMAIS);
  assert.equal(
    TEXTES.referenceAjoutee(inserer(`|${PRET}print(1)\n`, LIRE, JAMAIS)),
    'Ligne ajoutée à la fin du programme.',
  );
  assert.equal(inserer('|', LIRE, JAMAIS).refus, undefined);
});

test('a drawing goes before the last show()', () => {
  const debut = 'from steami import Screen\n\ne = Screen()\n';
  const boucle = (milieu) =>
    `${debut}while True:\n    e.clear()\n    e.show()\n    if a:\n        e.show()\n${milieu}    e.show()\n    b.show()\n`;
  const attendu = boucle("    e.title('Bonjour')|\n");
  donne(`|${boucle('')}`, TITRE, attendu, JAMAIS);
  const { deplacee } = donne(`${boucle('')}|`, TITRE, attendu);
  assert.equal(deplacee, 'affichage');
  // The program that the editor starts with.
  donne(
    `|${PROGRAMME_DEPART}`,
    TITRE,
    PROGRAMME_DEPART.replace('ecran.show()', "ecran.title('Bonjour')|\necran.show()"),
    JAMAIS,
  );
  // A color draws too; a sensor does not.
  assert.match(
    inserer(`|${boucle('')}`, trouver('couleurs', 'RED'), JAMAIS).texte,
    /color=RED\)\n {4}e\.show\(\)\n {4}b/,
  );
  assert.match(
    inserer(`|${boucle('')}`, LIRE, JAMAIS).texte,
    /b\.show\(\)\n {4}mesure = distance\.read\(\)\n$/,
  );
});

// ---- The screen takes its memory first.

test('a new screen goes before the radio and the microphone', () => {
  for (const [avant, apres] of [
    [
      'from steami import Radio\n\nradio = Radio()\nprint(1)\n',
      'from steami import Radio, Screen\n\necran = Screen()\necran.begin()\nradio = Radio()\nprint(1)\n',
    ],
    [
      'from steami import Led, Microphone as M\nled = Led()\n# Le son\nm = M(); m.read()\nimport math\n',
      'from steami import Led, Microphone as M, Screen\nled = Led()\necran = Screen()\necran.begin()\n# Le son\nm = M(); m.read()\nimport math\n',
    ],
    [
      'import steami\nr = steami.Radio()\nled = steami.Led()\n',
      'import steami\n\necran = steami.Screen()\necran.begin()\nr = steami.Radio()\nled = steami.Led()\n',
    ],
    [
      'from steami import Radio\ndef f():\n    return Radio()\nr = f()\n',
      'from steami import Radio, Screen\n\necran = Screen()\necran.begin()\n\ndef f():\n    return Radio()\nr = f()\n',
    ],
  ]) {
    donne(`${avant}|`, TITRE, `${apres}ecran.title('Bonjour')|`);
  }
  // Its import comes first all the same.
  const { texte } = inserer(
    'from steami import Radio\nradio = Radio()\nfrom steami import Screen\n|',
    TITRE,
  );
  assert.match(texte, /import Screen\n\necran = Screen\(\)/);
  // The others stay where they are.
  assert.match(
    inserer('from steami import Radio\n\nradio = Radio()\n|', LIRE).texte,
    /radio = Radio\(\)\ndistance = Distance\(\)\n/,
  );
});

// ---- What exists when a function runs.

test('an import inside a function does not make its block the top of the program', () => {
  for (const tete of ['if True:', 'try:']) {
    const fin = tete === 'try:' ? 'except OSError:\n    pass\n' : '';
    const bloc = `${tete}\n    def f():\n        import math\n        |\n    f()\n${fin}`;
    const { texte, refus } = inserer(bloc, LIRE);
    assert.equal(refus, undefined);
    assert.ok(texte.indexOf('distance = Distance()') < texte.indexOf(tete), texte);
  }
});

test('a function called before the object is created gets its own', () => {
  const cree = /^from steami import Distance\n\ndistance = Distance\(\)\n\ndef /;
  for (const appel of [
    'def f():\n    |\nf()\ndistance = Distance()\n',
    'def f():\n    |\ndef g():\n    f()\ng()\ndistance = Distance()\n',
    'class C:\n    def f(self):\n        |\nC().f()\ndistance = Distance()\n',
  ]) {
    const { texte } = inserer(`from steami import Distance\n${appel}`, LIRE);
    assert.match(texte.replace('class C:\n    ', ''), cree, texte);
  }
  // Called after it, or by a function that is.
  const { ajouts } = inserer(
    'from steami import Distance\ndef f():\n    |\ndef g():\n    f()\ndistance = Distance()\ng()\n',
    LIRE,
  );
  assert.deepEqual(ajouts, []);
});

// ---- Again.

test('the same insertion again keeps its names', () => {
  const encore = (programme, quoi) => {
    const { texte, curseur, colonne } = inserer(programme, quoi);
    return inserer(`${texte.slice(0, curseur)}|${texte.slice(curseur)}`, quoi, { colonne }).texte;
  };
  assert.match(
    encore(`${PRET}mesure = 0\n|`, LIRE),
    /mesure = 0\nmesure_2 = distance\.read\(\)\nmesure_2 = distance\.read\(\)$/,
  );
  // A constant may be the start of a count or of a list of the student.
  assert.equal(encore('|', SCORE), 'score = 0\nprint(score)\nscore_2 = 0\nprint(score_2)');
  donne(
    'mesures = []\nwhile True:\n    mesures.append(1)|\n',
    trouver('listes', 'Ajouter un élément'),
    'mesures = []\nwhile True:\n    mesures.append(1)\n    mesures_2 = []\n    mesures_2.append(12)\n    mesures_2.append(15)\n    print(mesures_2)|\n',
  );
  assert.match(
    encore('nom = 1\n|', trouver('radio', 'receive')),
    / {4}genre, nom_2, valeur, expediteur = message\n[^]*\nmessage = radio\.receive\(\)\n[^]* {4}genre_2, nom_3, valeur_2, expediteur_2 = message\n/,
  );
  assert.match(encore('|', trouver('fonctions', 'Créer une fonction')), /(def saluer\(\):[^]*){2}/);
  const boucle = encore('|', trouver('boucles', 'Répéter un nombre de fois'));
  assert.equal(boucle.match(/for i in range\(5\):/g).length, 2, boucle);
  // Changed since: it is the one of the student.
  assert.match(
    inserer('score = 5\n|', trouver('variables', 'Changer une variable')).texte,
    /^score = 5\nscore_2 = 10\nscore_2 \+= 1\nprint\(score_2\)$/,
  );
  assert.match(
    inserer('for i in x:\n    print(i)|\n', trouver('boucles', 'Répéter un nombre de fois')).texte,
    / {4}for i_2 in range\(5\):\n {8}print\(i_2\)\n$/,
  );
});

// ---- Refusals, and programs that are not finished.

test('a loop without its block: refused, and the search of a place ends', () => {
  for (const programme of ['while True|""" a\n    b()\n', 'while True""" a\n    b()\n|']) {
    assert.match(inserer(programme, LIRE).refus ?? '', /erreur/, programme);
  }
});

test('a decorator with nothing below: refused, without an exception', () => {
  for (const programme of ['@|', ' @|\n0', '@a|\n', 'def f():\n    @a|\n']) {
    assert.match(inserer(programme, LIRE).refus ?? '', /erreur/, programme);
  }
});

test('a program with a mistake elsewhere is completed all the same', () => {
  donne(
    `${PRET}if a ==\nprint(1)\n|\nprint(2)\n`,
    LIRE,
    `${PRET}if a ==\nprint(1)\nmesure = distance.read()|\nprint(2)\n`,
  );
  assert.match(
    inserer(`${PRET}print(distance.read(\n|\nprint(2)\n`, LIRE).texte,
    /\nmesure = distance\.read\(\)\nprint\(2\)\n$/,
  );
});

test('in a text that never ends: refused, with the reason', () => {
  const { refus } = inserer(`${PRET}texte = """un\n|\nprint(2)\n`, LIRE);
  assert.match(refus, /guillemets/);
});

test('a function of Python that the program replaced: refused, with its name', () => {
  const { refus } = inserer('sum = 0\n|', trouver('listes', 'Calculer une moyenne'));
  assert.match(refus, /« sum »/);
});

test('a file of the project hides the module: refused, with its name', () => {
  const { refus } = inserer('|', trouver('nombres', 'Nombre au hasard'), {
    fichiers: ['main.py', 'Random.py'],
  });
  assert.match(refus, /Random\.py/);
  assert.equal(inserer('|', SCORE, { fichiers: ['random.py'] }).refus, undefined);
});

test('a value computed from another list of the student is not replaced', () => {
  const extrait = trouver('listes', 'Calculer une moyenne');
  const eleve = 'mesures = [1, 2]\nmoyenne = sum(mesures) / len(mesures)\n';
  assert.equal(
    inserer(`${eleve}|\nprint(moyenne)\n`, extrait).texte,
    `${eleve}mesures_2 = [12, 15, 9]\nmoyenne_2 = sum(mesures_2) / len(mesures_2)\nprint(moyenne_2)\nprint(moyenne)\n`,
  );
});

// ---- Every extract, everywhere.

const PROGRAMMES = [
  '',
  '\n',
  PRET,
  `"""Radar."""
# Deux capteurs
from time import sleep
import steami
from steami import (
    Led,
    Screen as Ecran,
)

ecran = Ecran()
led = Led()
t = 0
score = []


def mesurer(x, y=1):
    """Lit."""
    global t
    if x:
        return steami.Distance().read()

    elif y:
        t = 1
    else:
        t = 2
    return (
        t +
        1
    )


while True:
    try:
        if t > 2: led.on(Led.RED)
        else: led.off()
        for i in range(3):
            # Attendre
            sleep(0.1)

    except OSError as e:
        print("""erreur
   de lecture""", e)
    with open('a.txt') as f:
        f.write('1')
    score.append(t)
`,
  'import time\nclass Jeu:\n\tdef __init__(self):\n\t\tself.score = 0\n\n\tdef jouer(self):\n\t\twhile self.score < 3:\n\t\t\tself.score += 1\n\njeu = Jeu()\njeu.jouer()',
  `try:
    from steami import Led, Microphone
    import steami
    # rien
except ImportError as e:
    print('non')
finally: print(1); print(2)
import functools; import math

micro = Microphone(); led = Led()

@functools.cache
# Un commentaire
@functools.cache
def f(x):
    if x: return 1
    # Sinon
    elif x > 2:
        print(2); return 2
        # rien
    # Fin
    else:
        raise OSError
    # Fin

for i in range(3):
    if i: continue
    while True:
        if f(i):
            break
            # sort
        # encore
    else: print(1)
    # dernier
# dehors
else:
    print(3)
    # vide
if micro: print(4); print(5)
while 1:
    with open('a') as a:
        pass
        # dans with
    # fin
mesure = 3
`,
  'def f():\n  try:\n    return 1\n    # a\n  # b\n  finally:\n    # c\n    print(2)\n    # d\n# e\nf()\nif f(): print(1)\n# f\nelse: print(2)\n',
];

// The indentation as Python reads it: Lezer says nothing of it. The texts of several
// lines are put on one first.
function indentation(texte) {
  const plat = texte
    .replace(/("""|''')[^]*?\1/g, '0')
    .replace(/\\\n/g, ' ')
    .split('\n');
  const pile = [0];
  let ouvre = false;
  let ouvertes = 0;
  for (const ligne of plat) {
    const code = ligne.replace(/'[^']*'|"[^"]*"/g, '0').replace(/#.*/, '');
    if (!code.trim()) continue;
    if (ouvertes === 0) {
      const colonne = code.match(/^\s*/)[0].replaceAll('\t', ' '.repeat(8)).length;
      if (ouvre !== colonne > pile.at(-1)) return ligne;
      if (ouvre) pile.push(colonne);
      while (pile.at(-1) > colonne) pile.pop();
      if (pile.at(-1) !== colonne) return ligne;
    }
    ouvertes += (code.match(/[([{]/g) ?? []).length - (code.match(/[)\]}]/g) ?? []).length;
    ouvre = ouvertes === 0 && /:\s*$/.test(code);
  }
  return null;
}

// Where the outermost def whose body has the line at this place begins, or -1.
function debutDeFonction(texte, place) {
  const lignes = texte.slice(0, place).split('\n');
  const retrait = (l) => l.match(/^\s*/)[0].length;
  let niveau = retrait(lignes.pop() + texte.slice(place).split('\n')[0]);
  let trouve = -1;
  for (let i = lignes.length - 1; i >= 0 && niveau > 0; i -= 1) {
    const ligne = lignes[i];
    if (!ligne.trim() || ligne.trim().startsWith('#') || retrait(ligne) >= niveau) continue;
    if (/^\s*(async\s+)?def\s/.test(ligne)) trouve = i;
    niveau = retrait(ligne);
  }
  return trouve < 0 ? -1 : lignes.slice(0, trouve).join('\n').length;
}

// The names that the lines of an extract, once written, have in the place of `variable`: an object
// that the program had already keeps its name.
function nomsEcrits(extrait, ecrit, variable) {
  const membres = [...extrait.matchAll(/\b([a-z_]+)\.([a-z]\w*)/g)].filter(
    ([, n]) => n === variable,
  );
  return new Set(
    membres.flatMap(([, , membre]) =>
      [...ecrit.matchAll(new RegExp(`\\b(\\w+)\\.${membre}\\b`, 'g'))].map(([, nom]) => nom),
    ),
  );
}

function verifier(avant, curseur, fiche, fonction) {
  const ou = `${fiche.id}.${fonction.nom} at ${curseur} of:\n${avant}`;
  const resultat = preparerInsertion(avant, curseur, fiche, fonction);
  assert.equal(resultat.refus, undefined, `${ou}\n${resultat.refus}`);
  const apres = appliquer(avant, resultat.changements);
  assert.equal(erreurs(apres), 0, `${ou}\n-->\n${apres}`);
  assert.equal(indentation(apres), null, `${ou}\n-->\n${apres}`);
  // Every line is still there, in order, but an empty one and the import completed.
  const lignes = apres.split('\n');
  let place = 0;
  for (const ligne of avant.split('\n').filter((l) => l.trim())) {
    // An import is completed before the comment that ends its line.
    const [, code, commentaire] = /^(.*?)(\s+#.*)?$/.exec(ligne);
    const n = lignes.findIndex(
      (l, i) =>
        i >= place &&
        (l === ligne ||
          (/^from .* import /.test(ligne) &&
            l.startsWith(`${code}, `) &&
            l.endsWith(commentaire ?? ''))),
    );
    assert.ok(n >= 0, `${ou}\nlost: ${ligne}\n-->\n${apres}`);
    place = n + 1;
  }
  // What the line needs comes before it.
  const fin = apres.slice(0, resultat.curseur);
  for (const { nom, code } of resultat.ajouts)
    assert.ok(fin.includes(nom ?? code), `${ou}\n${apres}`);
  // In the body of a function, the object may be made further down the module: the
  // function reads it when it is called, not when it is defined. The function may also
  // have made it itself, above the line.
  const debut = debutDeFonction(apres, resultat.curseur);
  const portee = debut < 0 ? fin : apres;
  const corps = debut < 0 ? '' : fin.slice(debut);
  const ecrit = fin.split('\n').slice(-resultat.nombre).join('\n');
  if (!fiche.variable || !fonction.extrait.includes(`${fiche.variable}.`)) return apres;
  const noms = nomsEcrits(fonction.extrait, ecrit, fiche.variable);
  assert.ok(noms.size > 0, `${ou}\n-->\n${apres}`);
  for (const nom of noms) {
    const cree = `${nom} = (\\w+\\.)?\\w+\\(\\)`;
    const la =
      new RegExp(`^(\\S.*; *)?${cree}`, 'm').test(portee) ||
      new RegExp(`^ +${cree}`, 'm').test(corps);
    assert.ok(la, `${nom} is not made: ${ou}\n-->\n${apres}`);
  }
  return apres;
}

test('every extract, at every line of these programs', { timeout: 120_000 }, () => {
  for (const programme of PROGRAMMES) {
    const places = [0];
    for (const { index } of programme.matchAll(/\n/g)) places.push(index, index + 1);
    places.push(programme.length);
    for (const fiche of FICHES) {
      // The extracts of a card need the same things: all of them, here and there.
      fiche.fonctions.forEach((fonction, i) => {
        for (const [j, place] of [...new Set(places)].entries()) {
          if (j % 5 === i % 5) verifier(programme, place, fiche, fonction);
        }
      });
    }
  }
});

// The examples are put there by the build: not in a fresh clone. CI runs this test after it.
const EXEMPLES = new URL('../../public/exemples/', import.meta.url);
test('the programs of the examples', { skip: !existsSync(EXEMPLES), timeout: 120_000 }, () => {
  const programmes = readdirSync(EXEMPLES, { recursive: true })
    .filter((nom) => nom.endsWith('.json') && nom !== 'index.json')
    .sort()
    .flatMap((nom) => JSON.parse(readFileSync(new URL(nom, EXEMPLES), 'utf8')).fichiers ?? [])
    .filter((f) => f.nom.endsWith('.py') && erreurs(f.contenu) === 0)
    .map((f) => f.contenu);
  const extraits = FICHES.flatMap((fiche) => fiche.fonctions.map((f) => [fiche, f]));
  let n = 0;
  for (const programme of programmes) {
    const lignes = [...programme.matchAll(/\n/g)].map((m) => m.index);
    for (let i = 0; i < 6; i += 1) {
      const place = lignes[Math.floor((i * lignes.length) / 6)] + (i % 2);
      verifier(programme, place, ...extraits[n % extraits.length]);
      n += 7;
    }
  }
  assert.ok(n > 0);
});

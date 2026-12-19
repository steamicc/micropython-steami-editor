// What « Insérer » adds to a program. The | of a program is the cursor.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { pythonLanguage } from '@codemirror/lang-python';
import { TEXTES } from '../textes/fr.mjs';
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

test('a name given by the line: kept, unless the program uses an object of this name', () => {
  donne(`${PRET}mesure = 0\n|`, LIRE, `${PRET}mesure = 0\nmesure = distance.read()|`);
  for (const avant of [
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
  // Its own names are its own.
  const autre = inserer('mesure = 0\n\ndef f():\n    mesure = 1\n    print(mesure)|\n', LIRE).texte;
  assert.match(autre, / {4}mesure = distance\.read\(\)\n$/);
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
  const { ajouts } = donne(
    'print(0)\nwhile True:\n    print(1)|\n    print(2)\n',
    sansFin,
    'print(0)\ntours = 0\nwhile True:\n    print(1)\n    tours += 1\n    if tours == 3:\n        break|\n    print(2)\n',
  );
  assert.deepEqual(ajouts, [{ type: 'ligne', code: 'tours = 0' }]);
  // Not in a loop: whole.
  assert.match(inserer('while True:\n    pass\n|', sansFin).texte, /\ntours = 0\nwhile True:\n/);
  // A function called in a loop is not in it.
  assert.match(
    inserer('while True:\n    def f():\n        |\n', sansFin).texte,
    /\n {8}tours = 0\n {8}while True:\n/,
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

// ---- Refusals, and programs that are not finished.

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
];

// Names read by an extract that nothing gives.
function verifier(avant, curseur, fiche, fonction) {
  const ou = `${fiche.id}.${fonction.nom} at ${curseur} of:\n${avant}`;
  const resultat = preparerInsertion(avant, curseur, fiche, fonction);
  assert.equal(resultat.refus, undefined, `${ou}\n${resultat.refus}`);
  const apres = appliquer(avant, resultat.changements);
  assert.equal(erreurs(apres), 0, `${ou}\n-->\n${apres}`);
  // Every line is still there, in order, but an empty one and the import completed.
  const lignes = apres.split('\n');
  let place = 0;
  for (const ligne of avant.split('\n').filter((l) => l.trim())) {
    const n = lignes.findIndex(
      (l, i) =>
        i >= place &&
        (l === ligne || (/^from .* import /.test(ligne) && l.startsWith(`${ligne}, `))),
    );
    assert.ok(n >= 0, `${ou}\nlost: ${ligne}\n-->\n${apres}`);
    place = n + 1;
  }
  // What the line needs comes before it.
  const fin = apres.slice(0, resultat.curseur);
  for (const { nom, code } of resultat.ajouts)
    assert.ok(fin.includes(nom ?? code), `${ou}\n${apres}`);
  const besoins = fonction.extrait.matchAll(/\b([a-z_]+)\.[a-z]/g);
  for (const [, nom] of besoins) {
    if (nom !== fiche.variable) continue;
    const objet = new RegExp(`^([a-z_0-9]+) = (\\w+\\.)?\\w+\\(\\)`, 'm');
    assert.match(fin, objet, ou);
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

// The examples are put there by the build: not in a fresh clone.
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
  for (const programme of programmes.filter((_, i) => i % 5 === 0)) {
    const lignes = [...programme.matchAll(/\n/g)].map((m) => m.index);
    for (let i = 0; i < 6; i += 1) {
      const place = lignes[Math.floor((i * lignes.length) / 6)] + (i % 2);
      verifier(programme, place, ...extraits[n % extraits.length]);
      n += 7;
    }
  }
  assert.ok(n > 0);
});

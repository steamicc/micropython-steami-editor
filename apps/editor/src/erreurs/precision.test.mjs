import assert from 'node:assert/strict';
import { test } from 'node:test';
import { erreurExpliquee } from './explications.mjs';
import { creerPrecision, recalerLien, recalerLigne, vuDeLErreur } from './precision.mjs';

const FICHIERS = [
  { nom: 'main.py', contenu: "import capteurs\nprint('a'\n" },
  { nom: 'capteurs.py', contenu: 'x = 1\n' },
];
// The error of a program, as the console explains it at first.
const expliquee = (erreur, cadre = '"<stdin>", line 3, in <module>') =>
  erreurExpliquee({
    traceback: `Traceback (most recent call last):\r\n  File ${cadre}\r\n${erreur}\r\n`,
    lancement: { projet: 'p1', fichiers: FICHIERS.map(({ nom }) => nom), enMemoire: true },
  });
const SYNTAXE = expliquee('SyntaxError: invalid syntax');
const NOM = expliquee("NameError: name 'sleep' isn't defined");

// What the two sources answer, and what they are asked.
function banc({ faute = null, inconnu = null, noms, verifierApres } = {}) {
  const demandes = [];
  const preciser = creerPrecision({
    chargeurNoms: {
      charger: async () =>
        noms === undefined ? { deLErreur: (...recu) => (demandes.push(recu), inconnu) } : noms,
    },
    leVerificateur: () => ({
      verifierApres:
        verifierApres ?? (async (demande) => (demandes.push(demande), { faute, enCours: false })),
    }),
  });
  return { preciser: (explication) => preciser(explication, FICHIERS), demandes };
}

const FAUTE = { cause: 'ouvert', detail: '(', de: 0, a: 1, ligne: 2, ligneMoteur: 3 };
const PARENTHESE = 'Cette parenthèse n’est jamais fermée.';

test('a syntax error: the cause and its line replace the advice and the line', async () => {
  const b = banc({ faute: FAUTE });
  assert.deepEqual(await b.preciser(SYNTAXE), {
    ...SYNTAXE,
    conseil: PARENTHESE,
    lien: { projet: 'p1', fichier: 'main.py', ligne: 2 },
  });
  const [{ nom, contenu }] = FICHIERS;
  assert.deepEqual(b.demandes, [{ nom, contenu, fichiers: FICHIERS, curseur: null }]);
  const decalage = expliquee('IndentationError: unexpected indent');
  assert.equal((await b.preciser(decalage)).conseil, PARENTHESE);
});

test('a syntax error: the general advice for another line, or without a sure cause', async () => {
  for (const faute of [
    null,
    { ...FAUTE, ligneMoteur: 4 },
    // The list of things to check says more.
    { ...FAUTE, cause: 'autre', detail: null },
    // The program has changed since the run: MicroPython takes it.
    { ...FAUTE, cause: 'nomInconnu', detail: 'x', aide: null, ligneMoteur: null },
  ])
    assert.equal(await banc({ faute }).preciser(SYNTAXE), SYNTAXE);
  // Replaced, or no checker.
  assert.equal(await banc({ verifierApres: async () => null }).preciser(SYNTAXE), SYNTAXE);
});

test('an unknown name: what to write instead', async () => {
  for (const [aide, proposition, conseil] of [
    ['import', 'from time import sleep', 'Il manque peut-être un import : from time import sleep'],
    ['absent', 'OSError', 'Ce nom n’existe pas dans MicroPython. Utiliser OSError à la place.'],
    ['proche', 'sleep_ms', 'Peut-être sleep_ms ?'],
    ['membre', 'on', 'Peut-être on ?'],
    ['importe', 'Led', 'Peut-être Led ?'],
  ]) {
    const b = banc({ inconnu: { nom: 'sleep', ligne: 3, aide, proposition } });
    assert.deepEqual(await b.preciser(NOM), { ...NOM, conseil });
    assert.deepEqual(b.demandes, [
      [
        { type: 'NameError', nom: 'sleep', ligne: 3 },
        { fichier: 'main.py', fichiers: FICHIERS },
      ],
    ]);
  }
  const conseilDe = async (reste) =>
    (await banc({ inconnu: { nom: 'x', ligne: 3, ...reste } }).preciser(NOM)).conseil;
  assert.equal(
    await conseilDe({ aide: 'ordinateur', objet: 'time', avant: 't.', proposition: 'chronoMs' }),
    'Ce nom n’existe pas dans MicroPython. Utiliser t.ticks_ms() à la place : le temps est en millisecondes, pas en secondes. Pour une durée : t.ticks_diff(fin, debut).',
  );
  assert.equal(
    await conseilDe({
      ...{ aide: 'autreCarte', objet: 'machine', avant: 'machine.' },
      proposition: null,
    }),
    'Ce nom n’existe pas sur cette carte.',
  );
});

test('an unknown name: the general advice when nothing better is known, or on a failure', async () => {
  assert.equal(await banc().preciser(NOM), NOM);
  assert.equal(await banc({ noms: null }).preciser(NOM), NOM);
  const casse = { deLErreur: () => assert.fail('a text that breaks our reading') };
  assert.equal(await banc({ noms: casse }).preciser(NOM), NOM);
});

test('nothing more to say: no request', () => {
  const b = banc({ faute: FAUTE });
  assert.equal(b.preciser(expliquee('ZeroDivisionError: divide by zero')), null);
  assert.equal(b.preciser(null), null);
  // No line of the project, or a file that is not shown.
  assert.equal(b.preciser({ ...SYNTAXE, lien: null }), null);
  assert.equal(b.preciser({ ...SYNTAXE, lien: { ...SYNTAXE.lien, fichier: 'autre.py' } }), null);
  assert.deepEqual(b.demandes, []);
});

test('vuDeLErreur: the example or the project shown that has the file of the error', () => {
  const projet = { id: 'p1', fichiers: FICHIERS };
  const exemple = { id: 'e1', fichiers: [{ nom: 'main.py', contenu: '' }] };
  assert.equal(vuDeLErreur(SYNTAXE, [exemple, projet]), projet);
  assert.equal(vuDeLErreur(SYNTAXE, [null, projet]), projet);
  assert.equal(vuDeLErreur(SYNTAXE, [exemple, undefined]), null);
  // The file was deleted since the run.
  assert.equal(vuDeLErreur(SYNTAXE, [{ id: 'p1', fichiers: [FICHIERS[1]] }]), null);
  assert.equal(vuDeLErreur({ ...SYNTAXE, lien: null }, [projet]), null);
  assert.equal(vuDeLErreur(null, [projet]), null);
});

test('recalerLigne: exact, shifted after insertion, modified, and disambiguated duplicates', () => {
  const exec = 'x = 1\nprint(x)\necran2.show()\n';
  assert.deepEqual(recalerLigne(exec, exec, 3), { etat: 'exacte', ligne: 3 });

  // Adding a comment above shifts ecran2.show() from line 3 to line 4 instead of pointing to print(x).
  const avecCommentaire = '# commentaire\nx = 1\nprint(x)\necran2.show()\n';
  assert.deepEqual(recalerLigne(exec, avecCommentaire, 3), { etat: 'decalee', ligne: 4 });

  // Editing the faulty line itself makes the match disappear.
  assert.deepEqual(recalerLigne(exec, 'x = 1\nprint(x)\necran.show()\n', 3), {
    etat: 'modifiee',
    ligne: null,
  });

  // Two identical calls in distinct functions: context disambiguates reliably.
  const deuxFonctions = 'def a():\n    ecran2.show()\ndef b():\n    ecran2.show()\n';
  assert.deepEqual(recalerLigne(deuxFonctions, `# titre\n${deuxFonctions}`, 4), {
    etat: 'decalee',
    ligne: 5,
  });

  // Deleting the faulty copy must never point to an unrelated identical line.
  assert.deepEqual(recalerLigne(deuxFonctions, 'def a():\n    ecran2.show()\n', 4), {
    etat: 'ambigue',
    ligne: null,
  });

  // Identical duplicates with ambiguous context: refuse to guess.
  const identiques = 'ecran2.show()\n';
  assert.deepEqual(recalerLigne(identiques, 'ecran2.show()\necran2.show()\n', 1), {
    etat: 'ambigue',
    ligne: null,
  });

  // Deleting a unique statement from one block and adding the same text in another
  // block must NOT realign onto the new block, even when following lines match.
  const avantDeplacement = 'if mesure_disponible:\n    print(mesure)\nif debug:\n    pass\n';
  const apresDeplacement = 'if mesure_disponible:\n    pass\nif debug:\n    print(mesure)\n';
  assert.deepEqual(recalerLigne(avantDeplacement, apresDeplacement, 2), {
    etat: 'ambigue',
    ligne: null,
  });

  const memeSuite =
    'if mesure_disponible:\n    print(mesure)\n    ecran.show()\nif debug:\n    ecran.show()\n';
  const deplaceMemeSuite =
    'if mesure_disponible:\n    ecran.show()\nif debug:\n    print(mesure)\n    ecran.show()\n';
  assert.deepEqual(recalerLigne(memeSuite, deplaceMemeSuite, 2), {
    etat: 'ambigue',
    ligne: null,
  });

  // Same immediate header in two different outer functions: outer block mismatch rejects it.
  const imbriqueAvant =
    'def f():\n    if ok:\n        print(mesure)\ndef g():\n    if ok:\n        pass\n';
  const imbriqueApres =
    'def f():\n    if ok:\n        pass\ndef g():\n    if ok:\n        print(mesure)\n';
  assert.deepEqual(recalerLigne(imbriqueAvant, imbriqueApres, 3), {
    etat: 'ambigue',
    ligne: null,
  });

  // Adding a comment inside the same block still shifts reliably.
  assert.deepEqual(
    recalerLigne(
      avantDeplacement,
      'if mesure_disponible:\n    # verification\n    print(mesure)\nif debug:\n    pass\n',
      2,
    ),
    { etat: 'decalee', ligne: 3 },
  );

  // Multiline block headers sharing the same closing line "):" must NOT be confused.
  const multiligneAvant =
    'if (\n    capteur_actif\n):\n    print(mesure)\nif (\n    debug\n):\n    pass\n';
  const multiligneApres =
    'if (\n    capteur_actif\n):\n    pass\nif (\n    debug\n):\n    print(mesure)\n';
  assert.deepEqual(recalerLigne(multiligneAvant, multiligneApres, 4), {
    etat: 'ambigue',
    ligne: null,
  });

  // Shifting a multiline block header with a comment above still realigns reliably.
  assert.deepEqual(recalerLigne(multiligneAvant, `# entete\n${multiligneAvant}`, 4), {
    etat: 'decalee',
    ligne: 5,
  });

  // Moving a statement from the `if` branch to the `else` branch must NOT realign.
  assert.deepEqual(
    recalerLigne(
      'if ok:\n    print(mesure)\nelse:\n    pass\n',
      'if ok:\n    pass\nelse:\n    print(mesure)\n',
      2,
    ),
    { etat: 'ambigue', ligne: null },
  );

  // Broken enclosing header (indeterminate block): refuse to guess.
  assert.deepEqual(
    recalerLigne(multiligneAvant, 'if (\n    capteur_actif\n    print(mesure)\n', 4),
    { etat: 'ambigue', ligne: null },
  );

  // Whitespace inside Python string literals must be preserved in block headers.
  assert.deepEqual(
    recalerLigne(
      'if etat == "a  b":\n    print(mesure)\nif etat == "a b":\n    pass\n',
      'if etat == "a  b":\n    pass\nif etat == "a b":\n    print(mesure)\n',
      2,
    ),
    { etat: 'ambigue', ligne: null },
  );
  assert.deepEqual(
    recalerLigne(
      'if etat == f"a  {x}":\n    print(mesure)\nif etat == f"a {x}":\n    pass\n',
      'if etat == f"a  {x}":\n    pass\nif etat == f"a {x}":\n    print(mesure)\n',
      2,
    ),
    { etat: 'ambigue', ligne: null },
  );
});

test('recalerLien: aligns a refined syntax line from the executed snapshot onto the edited file', async () => {
  const b = banc({ faute: FAUTE });
  const precise = await b.preciser(SYNTAXE);
  // Executed revision had print('a' on line 2; editor now has a header comment at line 1.
  const modifies = [{ nom: 'main.py', contenu: `# entete\n${FICHIERS[0].contenu}` }, FICHIERS[1]];
  assert.deepEqual(recalerLien(precise.lien, FICHIERS, modifies), { etat: 'decalee', ligne: 3 });
  // Without an executed snapshot (legacy callers), falls back to bounds check.
  assert.deepEqual(recalerLien(precise.lien, null, modifies), { etat: 'exacte', ligne: 2 });
});

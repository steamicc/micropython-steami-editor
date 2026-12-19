// The cards without the API: their French, and extracts that parse. Their names and
// parameters are checked against the API of the pinned firmware by the build
// (scripts/reference.mjs), where it is downloaded.
import assert from 'node:assert/strict';
import test from 'node:test';
import { pythonLanguage } from '@codemirror/lang-python';
import { FICHES, PHRASES_COMMUNES } from './phrases.mjs';

const fonctions = FICHES.flatMap((fiche) =>
  fiche.fonctions.map((f) => ({ ou: `${fiche.id}.${f.nom}`, ...f })),
);
const textes = [
  ...FICHES.map((f) => [f.id, f.phrase]),
  ...fonctions.flatMap((f) => [
    [f.ou, f.phrase],
    ...('detail' in f ? [[`${f.ou} (detail)`, f.detail]] : []),
  ]),
  ...Object.entries(PHRASES_COMMUNES).flatMap(([module, phrases]) =>
    Object.entries(phrases).map(([nom, phrase]) => [`${module}.${nom}`, phrase]),
  ),
];

test('every extract is Python without a syntax error', () => {
  for (const { ou, extrait } of fonctions) {
    assert.ok(extrait, ou);
    assert.equal(extrait, extrait.trimEnd(), ou);
    pythonLanguage.parser.parse(extrait).iterate({
      enter: (n) => assert.ok(!n.type.isError, `${ou}: syntax error at ${n.from} in ${extrait}`),
    });
  }
});

test('the sentences are whole, and follow the French typography', () => {
  for (const [ou, texte] of textes) {
    // A detail may start with the name of a parameter.
    assert.match(texte, ou.endsWith('(detail)') ? /[.…]$/ : /^[A-ZÀÉÊÎÔ].*[.…]$/, ou);
    assert.doesNotMatch(texte, /'(?=[a-zàâéèêîôû])(?<=[a-zA-Z]')/, `${ou}: straight apostrophe`);
    assert.doesNotMatch(texte, /[^\s\d][:;?!»](?=\s|$)|«\S/, `${ou}: space missing`);
    assert.doesNotMatch(texte, / {2}|\.\.\./, ou);
  }
});

test('the tone is neutral', () => {
  for (const [ou, texte] of textes) {
    assert.doesNotMatch(texte, /\b(?:tu|toi|ton|ta|tes|vous|votre|vos)\b/i, ou);
  }
});

test('the groups are in one piece, in the order of the tab', () => {
  const groupes = FICHES.map((f) => f.groupe).filter((g, i, tous) => g !== tous[i - 1]);
  assert.equal(new Set(groupes).size, groupes.length);
});

test('every card shows something in the tab', () => {
  for (const fiche of FICHES)
    assert.ok(
      fiche.fonctions.some((f) => !f.avancee),
      fiche.id,
    );
});

test('the drawings fit in the round screen of the V1c (240 pixels)', () => {
  const coins = {
    line: ([x1, y1, x2, y2]) => [
      [x1, y1],
      [x2, y2],
    ],
    triangle: ([x0, y0, x1, y1, x2, y2]) => [
      [x0, y0],
      [x1, y1],
      [x2, y2],
    ],
    rect: ([x, y, l, h]) => [
      [x, y],
      [x + l, y],
      [x, y + h],
      [x + l, y + h],
    ],
    pixel: ([x, y]) => [[x, y]],
    circle: ([x, y, r]) => [[x, y, r]],
    arc: ([x, y, r]) => [[x, y, r]],
  };
  const ecran = FICHES.find((f) => f.id === 'ecran');
  for (const [nom, points] of Object.entries(coins)) {
    const { extrait, detail } = ecran.fonctions.find((f) => f.nom === nom);
    const nombres = extrait.match(/\d+/g).map(Number);
    for (const [x, y, r = 0] of points(nombres)) {
      assert.ok(Math.hypot(x - 120, y - 120) + r < 115, `${nom}: ${x}, ${y} near the edge`);
    }
    assert.match(detail, /V1c .*240/, nom);
  }
});

test('a page of the wiki goes with its title', () => {
  for (const fiche of FICHES) assert.equal(Boolean(fiche.page), Boolean(fiche.titrePage), fiche.id);
});

test('an extract never leaves the loop of the student', () => {
  for (const { ou, extrait } of fonctions) {
    pythonLanguage.parser.parse(extrait).iterate({
      enter: ({ node, name }) => {
        if (name !== 'BreakStatement' && name !== 'ContinueStatement') return;
        let boucle = node.parent;
        while (boucle && !/^(For|While)Statement$/.test(boucle.name)) boucle = boucle.parent;
        assert.ok(boucle, ou);
        // Of while True, only the content is inserted in a loop.
        assert.ok(!extrait.slice(boucle.from).startsWith('while True'), ou);
      },
    });
  }
});

test('the cards that a card goes before exist, with an object', () => {
  for (const { id, avant = [] } of FICHES) {
    for (const autre of avant) assert.ok(FICHES.find((f) => f.id === autre)?.classe, id);
  }
});

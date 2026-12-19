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

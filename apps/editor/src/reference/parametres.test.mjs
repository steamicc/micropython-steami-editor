import assert from 'node:assert/strict';
import test from 'node:test';
import { etatEssai } from './etatEssai.mjs';
import { fausseApi } from './fausseApi.mjs';
import { aideParametres, appelsAutour } from './parametres.mjs';

const api = fausseApi();
const DEBUT =
  'from steami import Distance, Led, Pad, Screen, tone\nfrom random import randint\n' +
  'distance = Distance()\nled = Led()\necran = Screen()\n';

// "function: current parameter".
function aide(code) {
  const etat = etatEssai(DEBUT + code);
  const a = aideParametres(etat, etat.selection.main.head, api);
  return a && `${a.membre.nom}: ${a.courant?.nom ?? '-'}`;
}

const verifier = (cas) => {
  for (const [code, attendu] of Object.entries(cas)) assert.equal(aide(code), attendu, code);
};

test('the current parameter follows the commas', () => {
  verifier({
    'tone(|': 'tone: frequency',
    'tone(|)': 'tone: frequency',
    'tone(440|)': 'tone: frequency',
    'tone(440,|)': 'tone: duration_ms',
    'tone(440, 2|': 'tone: duration_ms',
    'tone(4|40, 200)': 'tone: frequency',
    'tone(440, 200, |)': 'tone: -',
    'ecran.title(|': 'title: text',
    'Pad(|': 'Pad: pad',
  });
});

test('nested calls, brackets and strings', () => {
  verifier({
    "ecran.title('a, b|": 'title: text',
    "ecran.title('a, (b', |": 'title: color',
    'ecran.title([1, 2|], 3)': 'title: text',
    'ecran.title((1, 2), |)': 'title: color',
    'ecran.title(randint(1, |), 3)': 'randint: b',
    'ecran.title(randint(1, 2), |)': 'title: color',
    'ecran.title(distance.read(), |': 'title: color',
    'ecran.title(distance.read(|), 3)': null,
    'ecran.title(str(|), 3)': null,
    "ecran.title(f'{randint(1, |)}')": 'randint: b',
  });
});

test('named arguments, *lines and what is given by name only', () => {
  verifier({
    'ecran.title(color=|': 'title: color',
    'ecran.title(col|or=3, text=2)': 'title: color',
    'ecran.title(color=3, te|xt=2)': 'title: text',
    'ecran.title(color=3, |)': 'title: text',
    'ecran.title(autre=|)': 'title: -',
    'ecran.subtitle(|': 'subtitle: lines',
    "ecran.subtitle('a', 'b', |": 'subtitle: lines',
    "ecran.subtitle('a', 'b', color=|": 'subtitle: color',
    'ecran.title(a == |)': 'title: text',
    'ecran.title(*a, |)': 'title: -',
    'ecran.title(**a|)': 'title: -',
  });
});

test('nothing outside of the parentheses of a known call', () => {
  verifier({
    'ton|e(440)': null,
    'tone|(440)': null,
    'tone(440)|': null,
    'inconnue(|)': null,
    'distance.read(|)': null,
    'tone(440, # no|': null,
    '# tone(|)': null,
    "'tone(|)'": null,
    'def tone(|)': null,
    'class A(|)': null,
  });
});

test('over several lines, finished or not', () => {
  verifier({
    'tone(\n    440,\n    |\n)\n': 'tone: duration_ms',
    'tone(440,\n     |\necran.show()\n': 'tone: duration_ms',
    'while True:\n    tone(|\n    ecran.show()\n': 'tone: frequency',
    'tone(440,\necran.show(|)\n': null,
  });
});

test('the places, for the bubble and Escape', () => {
  const etat = etatEssai(`${DEBUT}ecran.title(randint(1, str(|)), 3)`);
  const position = etat.selection.main.head;
  const texte = etat.doc.toString();
  const ouvrantes = ['(|', '(1, ', '(randint'].map((p) =>
    p === '(|' ? position - 1 : texte.indexOf(p),
  );
  assert.deepEqual(
    appelsAutour(etat, position).map((a) => a.ouvrante),
    ouvrantes,
  );
  const a = aideParametres(etat, texte.indexOf('1, '), api);
  assert.equal(a.debut, texte.indexOf('randint(1'));
  assert.equal(a.ouvrante, ouvrantes[1]);
});

// The colours of the page in both themes: a text is read (4.5:1), and the edge of a control is seen
// (3:1), whatever it is on (WCAG 2.2, 1.4.3 and 1.4.11).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const lire = (nom) => readFileSync(new URL(nom, import.meta.url), 'utf8');
const variables = (bloc) =>
  Object.fromEntries([...bloc.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/g)].map((m) => m.slice(1)));
const blocDe = (css, selecteur) => {
  const debut = css.indexOf(`${selecteur} {`);
  assert.notEqual(debut, -1, selecteur);
  return css.slice(debut, css.indexOf('}', debut));
};

const demo = lire('./demo.css');
const clair = { ...variables(blocDe(lire('../src/commun.css'), ':root')) };
Object.assign(clair, variables(blocDe(demo, ':root')));
const sombre = { ...clair, ...variables(blocDe(demo, ":root[data-theme='sombre']")) };

const luminance = (hex) => {
  const [r, v, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * v + 0.0722 * b;
};
const contraste = (a, b) => {
  const [haut, bas] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (haut + 0.05) / (bas + 0.05);
};

const TEXTE = 4.5;
const FORME = 3;
const PAIRES = [
  ...['encre', 'gris', 'accent-texte', 'erreur-encre'].map((c) => [c, 'surface', TEXTE]),
  ['encre', 'accent-fond', TEXTE], // a button held
  ['encre', 'surface-douce', TEXTE],
  ['sur-accent', 'accent', TEXTE], // « Relancer »
  ['console-encre', 'console-fond', TEXTE],
  ['bordure-champ', 'surface', FORME],
  ['accent-texte', 'surface', FORME],
  // The edge of the board, whose photo is as dark as this.
  ['carte-bord', 'carte-fond', FORME],
];

for (const [nom, theme] of Object.entries({ clair, sombre })) {
  test(`the contrasts of the theme ${nom}`, () => {
    for (const [dessus, dessous, minimum] of PAIRES) {
      const r = contraste(theme[dessus], theme[dessous]);
      assert.ok(r >= minimum, `${dessus} on ${dessous}: ${r.toFixed(2)} < ${minimum}`);
    }
  });
}

// Non-text and text contrasts of the editor tokens and status pills (WCAG 2.1 AA,
// 1.4.3 and 1.4.11).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const lire = (nom) => readFileSync(new URL(nom, import.meta.url), 'utf8');
const variables = (bloc) =>
  Object.fromEntries([...bloc.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => m.slice(1)));
const blocDe = (css, selecteur) => {
  const debut = css.indexOf(`${selecteur} {`);
  assert.notEqual(debut, -1, selecteur);
  return css.slice(debut, css.indexOf('}', debut));
};

const commun = lire('./commun.css');
const style = lire('./style.css');
const tokens = variables(blocDe(commun, ':root'));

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

test('editor tokens meet WCAG AA text (4.5:1) and non-text (3:1) contrast', () => {
  const paires = [
    ['encre', 'surface', 4.5],
    ['encre', 'fond', 4.5],
    ['encre', 'accent', 4.5],
    ['gris', 'surface', 4.5],
    ['gris', 'fond', 4.5],
    ['accent-texte', 'surface', 4.5],
    ['accent-texte', 'fond', 4.5],
    ['accent-texte', 'accent-fond', 4.5],
    ['alerte-encre', 'alerte-fond', 4.5],
    ['erreur-encre', 'surface', 4.5],
    ['console-encre', 'console-fond', 4.5],
    ['bordure-champ', 'surface', 3],
    ['bordure-champ', 'fond', 3],
  ];
  for (const [dessus, dessous, minimum] of paires) {
    const r = contraste(tokens[dessus], tokens[dessous]);
    assert.ok(r >= minimum, `${dessus} on ${dessous}: ${r.toFixed(2)} < ${minimum}`);
  }
});

test('active tab indicator and board status dots meet 3:1 non-text contrast', () => {
  const ongletActif = blocDe(
    commun,
    ":is(.onglet, .onglet-bas, .onglet-code)[aria-selected='true']",
  );
  assert.match(ongletActif, /border-bottom-color:\s*var\(--accent-texte\)/);

  const vert = style.match(
    /\.etat-carte-programme \.etat-carte-point\s*\{\s*background:\s*(#[0-9a-f]{6})/i,
  );
  assert.ok(vert, 'green board status dot color');
  assert.ok(contraste(vert[1], '#e8f5ee') >= 3, `green dot ${vert[1]} on #e8f5ee < 3`);

  const ambre = style.match(
    /\.etat-carte-televersement \.etat-carte-point\s*\{\s*background:\s*(#[0-9a-f]{6})/i,
  );
  assert.ok(ambre, 'amber board status dot color');
  assert.ok(
    contraste(ambre[1], tokens['alerte-fond']) >= 3,
    `amber dot ${ambre[1]} on ${tokens['alerte-fond']} < 3`,
  );
});

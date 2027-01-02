// Non-text and text contrasts of the editor tokens in light and dark themes
// (WCAG 2.1 AA, 1.4.3 and 1.4.11).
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
const tokensCss = lire('./tokens.css');
const sombreDebut = tokensCss.indexOf('@media (prefers-color-scheme: dark)');
assert.notEqual(sombreDebut, -1, 'dark theme media query');

const clair = {
  ...variables(blocDe(commun, ':root')),
  ...variables(blocDe(tokensCss.slice(0, sombreDebut), ':root')),
};
const sombre = {
  ...clair,
  ...variables(blocDe(tokensCss.slice(sombreDebut), ':root')),
};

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

const PAIRES = [
  ['encre', 'surface', 4.5],
  ['encre', 'fond', 4.5],
  ['encre', 'accent-fond', 4.5],
  ['sur-accent', 'accent', 4.5],
  ['gris', 'surface', 4.5],
  ['gris', 'fond', 4.5],
  ['accent-texte', 'surface', 4.5],
  ['accent-texte', 'fond', 4.5],
  ['accent-texte', 'accent-fond', 4.5],
  ['alerte-encre', 'alerte-fond', 4.5],
  ['erreur-encre', 'erreur-fond', 4.5],
  ['erreur-encre', 'surface', 4.5],
  ['danger-texte', 'danger-fond', 4.5],
  ['succes-encre', 'succes-fond', 4.5],
  ['lien', 'surface', 4.5],
  ['lien', 'fond', 4.5],
  ['texte-aide', 'surface', 4.5],
  ['bulle-encre', 'bulle-fond', 4.5],
  ['texte-faute', 'survol-faute', 4.5],
  ['nom-texte-faute', 'nom-survol-faute', 4.5],
  ['console-encre', 'console-fond', 4.5],
  ['console-discret', 'console-fond', 4.5],
  ['console-erreur', 'console-fond', 4.5],
  ['syntaxe-mot-cle', 'surface', 4.5],
  ['syntaxe-chaine', 'surface', 4.5],
  ['syntaxe-nombre', 'surface', 4.5],
  ['syntaxe-fonction', 'surface', 4.5],
  ['syntaxe-commentaire', 'surface', 4.5],
  ['bordure-champ', 'surface', 3],
  ['bordure-champ', 'fond', 3],
  ['succes-point', 'succes-fond', 3],
  ['alerte-point', 'alerte-fond', 3],
  ['voie-1', 'surface-subtile', 3],
  ['voie-2', 'surface-subtile', 3],
  ['voie-3', 'surface-subtile', 3],
  ['voie-4', 'surface-subtile', 3],
  ['courbe-1', 'courbes-fond', 3],
  ['courbe-2', 'courbes-fond', 3],
  ['courbe-3', 'courbes-fond', 3],
  ['courbe-4', 'courbes-fond', 3],
  ['courbe-5', 'courbes-fond', 3],
  ['courbe-6', 'courbes-fond', 3],
  ['faute', 'surface', 3],
  ['nom-faute', 'surface', 3],
];

for (const [nom, theme] of Object.entries({ clair, sombre })) {
  test(`editor tokens meet WCAG AA contrast in ${nom} theme`, () => {
    for (const [dessus, dessous, minimum] of PAIRES) {
      assert.ok(theme[dessus], `missing token --${dessus} in ${nom}`);
      assert.ok(theme[dessous], `missing token --${dessous} in ${nom}`);
      const r = contraste(theme[dessus], theme[dessous]);
      assert.ok(r >= minimum, `${nom}: ${dessus} on ${dessous}: ${r.toFixed(2)} < ${minimum}`);
    }
  });
}

test('active tab indicator uses accessible accent text token', () => {
  const ongletActif = blocDe(
    commun,
    ":is(.onglet, .onglet-bas, .onglet-code)[aria-selected='true']",
  );
  assert.match(ongletActif, /border-bottom-color:\s*var\(--accent-texte\)/);
});

test('dark-mode live curves tokens match figure.css prefers-color-scheme override', () => {
  const figureCss = lire('../../../packages/docusaurus-steami/src/courbes/figure.css');
  const debutMedia = figureCss.indexOf('@media (prefers-color-scheme: dark)');
  assert.notEqual(debutMedia, -1, 'figure.css dark media query');
  const sombreFigure = variables(blocDe(figureCss.slice(debutMedia), ':root:not([data-theme])'));
  for (const cle of [
    'courbes-fond',
    'courbe-1',
    'courbe-2',
    'courbe-3',
    'courbe-4',
    'courbe-5',
    'courbe-6',
  ]) {
    assert.equal(sombreFigure[cle], sombre[cle], `figure.css dark --${cle}`);
  }
});

test('dark-mode syntax error SVG markers use dark theme tokens with readable inner glyphs', () => {
  const styleCss = lire('./style.css');
  const debutMedia = styleCss.indexOf('@media (prefers-color-scheme: dark)');
  assert.notEqual(debutMedia, -1, 'style.css dark media query');
  const blocSombre = styleCss.slice(debutMedia);
  const encFaute = encodeURIComponent(sombre.faute);
  const encNom = encodeURIComponent(sombre['nom-faute']);
  const encGlyphe = encodeURIComponent(sombre['sur-accent']);
  assert.ok(blocSombre.includes(encFaute), `missing dark faute ${sombre.faute} in style.css`);
  assert.ok(
    blocSombre.includes(encNom),
    `missing dark nom-faute ${sombre['nom-faute']} in style.css`,
  );
  assert.ok(
    blocSombre.includes(encGlyphe),
    `missing dark marker glyph ${sombre['sur-accent']} in style.css`,
  );
  assert.ok(contraste(sombre['sur-accent'], sombre.faute) >= 4.5);
  assert.ok(contraste(sombre['sur-accent'], sombre['nom-faute']) >= 4.5);
});

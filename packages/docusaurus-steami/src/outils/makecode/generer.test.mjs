import test from 'node:test';
import assert from 'node:assert/strict';
import { ecrireManifeste, lireExemple, textesAbsents } from './generer.mjs';

const PAGE = `# Titre

\`\`\`blocks
forever(function () {
})
\`\`\`

Traduit de [a/b](https://github.com/steamicc/micropython-steami-sample/tree/v1.80.0/examples/a/b).
`;

test('lireExemple : le programme et la version du sample', () => {
  assert.deepEqual(lireExemple(PAGE), { code: 'forever(function () {\n})\n', version: 'v1.80.0' });
  assert.throws(() => lireExemple('# Titre\n'), /illisible/);
});

test('ecrireManifeste : clés triées', () => {
  const texte = ecrireManifeste({ 'b/a': { sample: 'v1' }, 'a/b': { sample: 'v1' } });
  assert.deepEqual(Object.keys(JSON.parse(texte).programmes), ['a/b', 'b/a']);
});

test('textesAbsents : reconnaît l’image d’un autre programme', () => {
  const code = 'console.log("Trop froid :" + "°")\nscreen.text("a & b")\n';
  const image = '<svg><text x="1">Trop\u00a0froid :</text><g><text>a &amp;&#160;b</text></g></svg>';
  assert.deepEqual(textesAbsents(code, image), []);
  assert.deepEqual(textesAbsents(code, '<svg><text>Snake</text></svg>'), ['Trop froid :', 'a & b']);
});

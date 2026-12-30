import test from 'node:test';
import assert from 'node:assert/strict';
import { ecrireManifeste, lignesSansBloc, lireExemple, textesAbsents } from './generer.mjs';

const PAGE = `# Titre

\`\`\`blocks
forever(function () {
})
\`\`\`

Traduit de [a/b](https://github.com/steamicc/micropython-steami-sample/tree/v1.80.0/examples/a/b).
`;

test('lireExemple : le programme et la version du sample', () => {
  assert.deepEqual(lireExemple(PAGE), {
    code: 'forever(function () {\n})\n',
    version: 'v1.80.0',
    extensions: '',
  });
  assert.throws(() => lireExemple('# Titre\n'), /illisible/);
});

test('lireExemple : les extensions que le programme demande', () => {
  const page = `${PAGE}\n\`\`\`package\njacdac-servo\njacdac-button\n\`\`\`\n`;
  assert.equal(lireExemple(page).extensions, 'jacdac-servo,jacdac-button');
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

test('lignesSansBloc : une ligne restée en JavaScript dans l’image', () => {
  const code =
    'forever(function () {\n    // pause(1)\n    modules.servo1.setAngle(0)\n    pause(1000)\n})\n';
  const image = (texte) => `<svg><text>toujours</text><text>${texte}</text></svg>`;
  assert.deepEqual(lignesSansBloc(code, image('modules.servo1.setAngle(0)')), [
    'modules.servo1.setAngle(0)',
  ]);
  assert.deepEqual(lignesSansBloc(code, image('régler servo1 à 0')), []);
});

// La docstring de tête d'un programme du sample : retirée, et seulement là.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { stripSampleDocstring } = createRequire(import.meta.url)('./docstring.cjs');
const PROGRAMME = '.external/micropython-steami-sample/examples/carte/version/main.py';

test('retire la docstring de tête et les lignes vides qui la suivent', () => {
  assert.equal(
    stripSampleDocstring('"""Titre.\n\nDétails.\n"""\n\nimport time\n', PROGRAMME),
    'import time\n',
  );
  const variante = PROGRAMME.replace('main.py', 'main-vittascience.py');
  assert.equal(stripSampleDocstring("'''Une ligne.'''\nx = 1\n", variante), 'x = 1\n');
});

test('ne touche à rien dans le doute', () => {
  for (const code of [
    '# commentaire\n"""Doc."""\nx = 1\n',
    '"""Doc.""" + "x"\nx = 1\n',
    '"""Jamais fermée\nx = 1\n',
    '"""Seule."""\n',
  ]) {
    assert.equal(stripSampleDocstring(code, PROGRAMME), code);
  }
  const ailleurs = '.external/micropython-steami-lib/lib/x/examples/a.py';
  assert.equal(stripSampleDocstring('"""Doc."""\nx = 1\n', ailleurs), '"""Doc."""\nx = 1\n');
});

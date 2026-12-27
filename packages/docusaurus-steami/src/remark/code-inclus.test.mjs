// Bout en bout : un bloc `file=` dans du MDX est rempli par les deux plugins,
// avec la ligne de version, comme au build de Docusaurus.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { compile } from '@mdx-js/mdx';

const require = createRequire(import.meta.url);
const remarkCodeFile = require('./code-file.cjs');
const remarkExempleEncadre = require('./exemple-encadre.cjs');

test('un bloc file= vers le sample est rempli, avec la ligne de version', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'code-inclus-'));
  const programme = '.external/micropython-steami-sample/examples/kit-cyber/ch01-test/main.py';
  mkdirSync(dirname(join(dir, programme)), { recursive: true });
  writeFileSync(join(dir, programme), '"""Doc."""\n\nprint("salut")\n');
  writeFileSync(join(dir, 'micropython.json'), JSON.stringify({ version: 'v0.70.0' }));

  const mdx = `# Titre\n\n\`\`\`python file=${programme}\n\`\`\`\n`;
  const sortie = await compile(
    { value: mdx, path: join(dir, 'page.mdx'), cwd: dir },
    { remarkPlugins: [[remarkCodeFile, { ligneVersion: true }], remarkExempleEncadre] },
  );
  const js = String(sortie);
  assert.match(js, /# Testée avec firmware STeaMi 0\.70\.0\\nprint\(\\?"salut\\?"\)/);
  assert.doesNotMatch(js, /Doc\./);
});

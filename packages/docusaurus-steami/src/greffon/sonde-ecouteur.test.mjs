import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pluginSondeEcouteur = require('./sonde-ecouteur.cjs');

describe('plugin sonde-ecouteur', () => {
  it('retourne null et false quand les sondes ne sont pas encore épinglées', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sonde-ecouteur-vide-'));
    try {
      const plugin = pluginSondeEcouteur({ siteDir: dir });
      const content = await plugin.loadContent();
      assert.deepEqual(content, { codeMicroPython: null, arduinoDisponible: false });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('lit main.py et détecte ecouteur.bin quand ils sont présents', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sonde-ecouteur-ok-'));
    try {
      const mpyDir = join(
        dir,
        '.external',
        'micropython-steami-sample',
        'examples',
        'kit-cyber',
        'ecouteur',
      );
      const binDir = join(dir, 'static', 'exemples-arduino-sample', 'kit-cyber');
      mkdirSync(mpyDir, { recursive: true });
      mkdirSync(binDir, { recursive: true });
      writeFileSync(join(mpyDir, 'main.py'), 'print("ok")\n', 'utf-8');
      writeFileSync(join(binDir, 'ecouteur.bin'), Buffer.from([1, 2, 3]));

      const plugin = pluginSondeEcouteur({ siteDir: dir });
      const content = await plugin.loadContent();
      assert.deepEqual(content, { codeMicroPython: 'print("ok")\n', arduinoDisponible: true });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

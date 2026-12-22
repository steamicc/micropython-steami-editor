import assert from 'node:assert/strict';
import test from 'node:test';
import { groupeDuProgramme } from './groupe.mjs';

const groupe = (...contenus) =>
  groupeDuProgramme(contenus.map((contenu, i) => ({ nom: `m${i}.py`, contenu })));

test('the group given to set_group(): a number, or a constant', () => {
  assert.equal(groupe('radio.set_group(4)'), 4);
  assert.equal(groupe('radio.set_group(0x1F)'), 31);
  assert.equal(groupe('GROUPE = 7  # le groupe\nradio.set_group(GROUPE)'), 7);
  assert.equal(groupe('from reglages import G\nradio.set_group(G)', 'G = 12'), 12);
  assert.equal(groupe('G = 1\nradio.set_group(G)', 'G = 12'), 1, 'its own file first');
  assert.equal(groupe('radio.set_group(1)\nradio.set_group(2)'), 1);
});

test('without set_group(), the group of the library', () => {
  assert.equal(groupe('radio.send("a")'), 0);
  assert.equal(groupe('# radio.set_group(4)\nprint("set_group(5)")'), 0);
  assert.equal(groupeDuProgramme([{ nom: 'notes.txt', contenu: 'radio.set_group(4)' }]), 0);
  assert.equal(groupeDuProgramme([]), 0);
});

test('null when only the run can tell, or while it is typed', () => {
  assert.equal(groupe('radio.set_group(g + 1)'), null);
  assert.equal(groupe('radio.set_group(g)'), null);
  assert.equal(groupe('G = 1\nG = 2\nradio.set_group(G)'), null);
  assert.equal(groupe('G = lire()\nradio.set_group(G)'), null);
  assert.equal(groupe('radio.set_group(300)'), null);
  assert.equal(groupe('radio.set_group()'), null);
  assert.equal(groupe('radio.set_group('), null);
  assert.equal(groupe('G = \nradio.set_group(G)'), null);
});

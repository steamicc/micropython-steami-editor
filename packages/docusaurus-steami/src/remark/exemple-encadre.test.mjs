import assert from 'node:assert/strict';
import test from 'node:test';
import remarkExempleEncadre from './exemple-encadre.cjs';

const code = (sourceFile) => ({ type: 'code', data: { sourceFile }, value: 'code' });
const commandes = (name, id) => ({
  type: 'mdxJsxFlowElement',
  name,
  attributes: [{ name: 'id', value: id }],
  children: [],
});

test('place les commandes Arduino et leur croquis avant le texte explicatif', () => {
  const croquis = code('.external/arduino-steami/examples/VL53L1X/BasicDistance/BasicDistance.ino');
  const autre = code();
  const explication = { type: 'paragraph', children: [] };
  const action = commandes('EssayerExemple', 'VL53L1X/BasicDistance');
  const tree = { children: [croquis, explication, autre, action] };
  remarkExempleEncadre()(tree);
  assert.deepEqual(tree.children, [action, explication, autre]);
  assert.deepEqual(action.children, [croquis]);
});

test('associe les blocs Python imbriqués et laisse les commandes Arduino isolées', () => {
  const programme = code();
  const essayer = commandes('EssayerMicroPython', 'page.md#1');
  const seul = commandes('EssayerExemple', 'ecran/jauge');
  const onglet = { children: [programme, essayer, seul] };
  remarkExempleEncadre()({ children: [onglet] });
  assert.deepEqual(onglet.children, [essayer, seul]);
  assert.deepEqual(essayer.children, [programme]);
  assert.deepEqual(seul.children, []);
});

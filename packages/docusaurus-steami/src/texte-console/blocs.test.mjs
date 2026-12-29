import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CARACTERES_PAR_BLOC, LIGNES_PAR_BLOC, enBlocs } from './blocs.mjs';

const texteDe = (blocs) => blocs.map((b) => b.texte).join('');
const lignes = (de, a) => Array.from({ length: a - de }, (_, i) => `ligne ${de + i}\n`).join('');

// Ce que React écrit dans la page : les blocs nouveaux ou changés.
function ecrits(avant, apres) {
  const connus = new Map(avant.map((b) => [b.cle, b.texte]));
  return apres.filter((b) => connus.get(b.cle) !== b.texte);
}

function verifier(texte, blocs) {
  assert.equal(texteDe(blocs), texte);
  assert.equal(new Set(blocs.map((b) => b.cle)).size, blocs.length, 'clés uniques');
  // Une fin de ligne manquante au milieu mettrait un retour à la ligne de trop.
  for (const b of blocs.slice(0, -1)) assert.ok(b.texte.endsWith('\n'));
}

test('console pleine : une ligne de plus ne réécrit que le premier et le dernier bloc', () => {
  let blocs = [];
  for (let n = 0; n < 6000; n += 7) {
    const texte = lignes(Math.max(0, n - 2000), n);
    const suivants = enBlocs(texte, blocs);
    verifier(texte, suivants);
    assert.ok(ecrits(blocs, suivants).length <= 3, `à la ligne ${n}`);
    assert.ok(suivants.length <= 2000 / LIGNES_PAR_BLOC + 2);
    blocs = suivants;
  }
});

test('lignes toutes pareilles, puis une autre : le texte reste exact', () => {
  let blocs = [];
  for (let n = 1; n < 700; n += 13) {
    const texte = '1\n'.repeat(Math.min(n, 300)) + (n % 2 ? 'fin' : '');
    blocs = enBlocs(texte, blocs);
    verifier(texte, blocs);
  }
});

test('le dernier bloc garde sa clé quand sa ligne continue', () => {
  const avant = enBlocs('a\nb');
  const apres = enBlocs('a\nbc\n', avant);
  assert.deepEqual(apres, [{ cle: avant[0].cle, texte: 'a\nbc\n' }]);
});

test('console vidée, puis autre texte', () => {
  const pleins = enBlocs(lignes(0, 500));
  assert.deepEqual(enBlocs('', pleins), []);
  const texte = lignes(900, 1200);
  verifier(texte, enBlocs(texte, pleins));
});

test('découpes au hasard : le texte est toujours exact', () => {
  // Suite pseudo-aléatoire fixe : un échec se rejoue.
  let graine = 7;
  const hasard = (n) => (graine = (graine * 1103515245 + 12345) % 2147483648) % n;
  let texte = '';
  let blocs = [];
  for (let i = 0; i < 3000; i++) {
    const morceau = ['x', '\n', 'ab\n', '\n\n', 'y'.repeat(hasard(90)), 'ab\nab\n'][hasard(6)];
    texte += morceau.repeat(1 + hasard(20));
    if (texte.length > 5 * CARACTERES_PAR_BLOC) texte = texte.slice(hasard(3000));
    blocs = enBlocs(texte, blocs);
    verifier(texte, blocs);
  }
});

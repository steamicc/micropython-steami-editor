import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { creerService } from './service.mjs';

// A compiler that accepts 'ok' and refuses the rest on line 1.
const compilateur = (texte) =>
  texte === 'ok' ? null : { ligne: 1, type: 'SyntaxError', message: 'invalid syntax' };

function banc(charger) {
  const envoyes = [];
  const recevoir = creerService({ charger, repondre: (m) => envoyes.push(m) });
  return { envoyes, recevoir };
}

describe('service of the worker', () => {
  test('says pret once the engine is loaded, with the base', async () => {
    const bases = [];
    const { envoyes, recevoir } = banc(async (base) => (bases.push(base), compilateur));
    recevoir({ type: 'preparer', base: 'http://x/' });
    await new Promise(setImmediate);
    assert.deepEqual(bases, ['http://x/']);
    assert.deepEqual(envoyes, [{ type: 'pret' }]);
  });

  test('says echec when the engine cannot be loaded, and answers nothing after', async () => {
    const { envoyes, recevoir } = banc(async () => {
      throw new Error('HTTP 404');
    });
    recevoir({ type: 'preparer', base: 'b' });
    await recevoir({ type: 'verifier', numero: 1, texte: 'ok', curseur: null, candidate: null });
    assert.deepEqual(envoyes, [{ type: 'echec', message: 'HTTP 404' }]);
  });

  test('a correct text gives faute null and enCours false, a null cursor too', async () => {
    const { envoyes, recevoir } = banc(async () => compilateur);
    recevoir({ type: 'preparer', base: 'b' });
    await recevoir({ type: 'verifier', numero: 7, texte: 'ok', curseur: 1, candidate: null });
    await recevoir({ type: 'verifier', numero: 8, texte: 'x = (', curseur: null, candidate: null });
    const [, a, b] = envoyes;
    assert.deepEqual(a, { type: 'reponse', numero: 7, faute: null, enCours: false });
    assert.equal(b.numero, 8);
    assert.equal(b.enCours, false);
    assert.equal(b.faute.cause, 'autre');
    const candidate = { cause: 'ouvert', detail: '(', de: 4, a: 5, ligne: 1 };
    await recevoir({ type: 'verifier', numero: 9, texte: 'x = (', curseur: null, candidate });
    assert.deepEqual(envoyes.at(-1).faute, { ...candidate, ligneMoteur: 1 });
  });

  test('an error thrown by the engine says casse, and the engine is not made again', async () => {
    let charges = 0;
    const { envoyes, recevoir } = banc(async () => {
      charges++;
      return () => {
        throw new RangeError('Maximum call stack size exceeded');
      };
    });
    recevoir({ type: 'preparer', base: 'b' });
    await recevoir({ type: 'verifier', numero: 1, texte: 'ok', curseur: 0, candidate: null });
    assert.deepEqual(envoyes, [{ type: 'pret' }, { type: 'casse', numero: 1 }]);
    assert.equal(charges, 1);
  });
});

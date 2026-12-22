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
    await recevoir({ type: 'verifier', numero: 1, texte: 'ok', curseur: null });
    assert.deepEqual(envoyes, [{ type: 'echec', message: 'HTTP 404' }]);
  });

  test('a correct text gives faute null and enCours false, a null cursor too', async () => {
    const { envoyes, recevoir } = banc(async () => compilateur);
    recevoir({ type: 'preparer', base: 'b' });
    await recevoir({ type: 'verifier', numero: 7, texte: 'ok', curseur: 1 });
    await recevoir({ type: 'verifier', numero: 8, texte: 'x = (', curseur: null });
    const [, a, b] = envoyes;
    assert.deepEqual(a, { type: 'reponse', numero: 7, faute: null, enCours: false });
    assert.equal(b.numero, 8);
    assert.equal(b.enCours, false);
    assert.notEqual(b.faute, null);
  });

  test('an error thrown by the engine answers without a mistake, and the engine is made again', async () => {
    let charges = 0;
    const { envoyes, recevoir } = banc(async () => {
      charges++;
      return (texte) => {
        if (charges === 1) throw new RangeError('Maximum call stack size exceeded');
        return compilateur(texte);
      };
    });
    recevoir({ type: 'preparer', base: 'b' });
    await recevoir({ type: 'verifier', numero: 1, texte: 'ok', curseur: 0 });
    assert.deepEqual(envoyes.at(-1), { type: 'reponse', numero: 1, faute: null, enCours: false });
    assert.equal(charges, 2);
    await recevoir({ type: 'verifier', numero: 2, texte: 'ok', curseur: 0 });
    assert.deepEqual(envoyes.at(-1), { type: 'reponse', numero: 2, faute: null, enCours: false });
    assert.equal(charges, 2);
  });

  test('when the engine cannot be made again, echec is sent', async () => {
    let charges = 0;
    const { envoyes, recevoir } = banc(async () => {
      if (++charges > 1) throw new Error('out of memory');
      return () => {
        throw new RangeError('deep');
      };
    });
    recevoir({ type: 'preparer', base: 'b' });
    await recevoir({ type: 'verifier', numero: 1, texte: 'x', curseur: 0 });
    await new Promise(setImmediate);
    assert.deepEqual(
      envoyes.map((m) => m.type),
      ['pret', 'reponse', 'echec'],
    );
  });
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comprimer, decomprimer, ErreurFormat } from './compression.mjs';

const octets = (texte) => new TextEncoder().encode(texte);

test('what is compressed comes back', async () => {
  const texte = '21,5 °C 🌡 '.repeat(1000);
  const petit = await comprimer(octets(texte));
  assert.ok(petit.length < 1000);
  assert.equal(new TextDecoder().decode(await decomprimer(petit, 1e6)), texte);
});

test('the size is bounded, to the byte', async () => {
  const petit = await comprimer(new Uint8Array(1000));
  assert.equal((await decomprimer(petit, 1000)).length, 1000);
  await assert.rejects(decomprimer(petit, 999), (e) => {
    assert.ok(e instanceof ErreurFormat);
    return e.code === 'trop-grand';
  });
});

test('what is not compressed is unreadable', async () => {
  await assert.rejects(decomprimer(new Uint8Array([1, 2, 3]), 1000), { code: 'illisible' });
});

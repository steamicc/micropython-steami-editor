import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changements } from './changements.mjs';

// Un écran dont l'image dépend du temps, lu toutes les `capture` ms en plus de la pause de 60 ms.
function ecran(imageA, capture) {
  let t = 0;
  return changements(
    async () => {
      t += capture;
      return imageA(t);
    },
    { pause: async () => (t += 60) },
  );
}

test('une animation de quatre images bouge, que les captures soient rapides ou lentes', async () => {
  const badge = (t) => Math.floor(t / 130) % 4;
  for (const capture of [1, 5, 20, 50, 100]) {
    assert.ok((await ecran(badge, capture)) > 3, `captures de ${capture} ms`);
  }
});

test('un écran figé, ou changé une seule fois, ne bouge pas', async () => {
  assert.equal(await ecran(() => 'fin', 5), 0);
  assert.equal(await ecran((t) => t > 300, 5), 1);
});

test('un affichage rafraîchi chaque seconde ne bouge pas sans cesse', async () => {
  assert.ok((await ecran((t) => Math.floor(t / 1000), 100)) <= 3);
});

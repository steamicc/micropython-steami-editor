import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dansFonction } from './fonction.mjs';

const SOURCE = `x = 0
def aire(cote):
    carre = cote * cote

# a comment
    if carre:
        x = 1
    return carre
if x:
    y = 2
class A:
    async def lire(self):
        pass
`;

test('a line of a function, at any depth', () => {
  for (const n of [3, 6, 7, 8, 13]) assert.equal(dansFonction(SOURCE, n), true, `line ${n}`);
  for (const n of [1, 2, 9, 10, 11, 12, 99]) {
    assert.equal(dansFonction(SOURCE, n), false, `line ${n}`);
  }
});

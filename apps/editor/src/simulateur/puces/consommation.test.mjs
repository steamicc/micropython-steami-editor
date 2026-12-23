import assert from 'node:assert/strict';
import test from 'node:test';
import { BASE_MA, BUZZER_MA, creerConsommation, ECRAN_MA, LED_MA } from './consommation.mjs';

const BLANC = 5; // index of white in the palette

function conso() {
  const etat = { leds: 0, sonne: false };
  const c = creerConsommation({ leds: () => etat.leds, sonne: () => etat.sonne });
  return { c, etat };
}

test('the base, the LEDs and the buzzer add up', () => {
  const { c, etat } = conso();
  assert.equal(c.courant(), BASE_MA);
  etat.leds = 0b010;
  assert.equal(c.courant(), BASE_MA + LED_MA[1]);
  etat.leds = 0b101;
  const deux = LED_MA[0] + LED_MA[2];
  assert.equal(c.courant(), BASE_MA + deux);
  etat.sonne = true;
  assert.equal(c.courant(), BASE_MA + deux + BUZZER_MA);
});

test('the screen draws with its light, row by row', () => {
  const { c } = conso();
  const blanc = new Uint8Array(240 * 120).fill((BLANC << 4) | BLANC);
  c.afficher(blanc, 0);
  assert.equal(c.courant(), BASE_MA + ECRAN_MA);
  // The top half black again: the rows written replace the former ones.
  c.afficher(new Uint8Array(120 * 120), 0);
  assert.equal(c.courant(), BASE_MA + ECRAN_MA / 2);
});

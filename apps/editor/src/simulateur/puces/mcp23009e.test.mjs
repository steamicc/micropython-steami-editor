import assert from 'node:assert/strict';
import test from 'node:test';
import { creerMcp23009e } from './mcp23009e.mjs';

const GPINTEN = 0x02;
const IOCON = 0x05;
const GPPU = 0x06;
const INTF = 0x07;
const INTCAP = 0x08;
const GPIO = 0x09;

function creer() {
  const sorties = [];
  const puce = creerMcp23009e({ surInt: (niveau) => sorties.push(niveau) });
  puce.reset(1);
  return {
    puce,
    sorties,
    ecrire: (...octets) => puce.ecrire(octets),
    lire(registre) {
      puce.ecrire([registre]);
      return puce.lire(1)[0];
    },
  };
}

test('a pressed button pulls its pin down', () => {
  const { puce, ecrire, lire } = creer();
  ecrire(GPPU, 0xff);
  assert.equal(lire(GPIO), 0xff);
  puce.appuyer(7, true);
  assert.equal(lire(GPIO), 0x7f);
  puce.appuyer(7, false);
  assert.equal(lire(GPIO), 0xff);
});

test('the first change is kept until it is read', () => {
  const { puce, ecrire, lire, sorties } = creer();
  ecrire(GPPU, 0xff);
  ecrire(GPINTEN, 0xf0);
  puce.appuyer(7, true);
  puce.appuyer(7, false);
  puce.appuyer(5, true);
  assert.deepEqual(sorties, [0]);
  assert.equal(lire(INTF), 0x80);
  assert.equal(lire(INTCAP), 0x7f);
  assert.equal(lire(INTF), 0x80, 'INTCAP alone does not clear it');
  assert.equal(lire(GPIO), 0xdf);
  assert.deepEqual(sorties, [0, 1]);
  assert.equal(lire(INTF), 0);
  puce.appuyer(5, false);
  assert.equal(lire(INTF), 0x20);
});

test('with INTCC, INTCAP clears the interrupt', () => {
  const { puce, ecrire, lire } = creer();
  ecrire(IOCON, 1);
  ecrire(GPPU, 0xff);
  ecrire(GPINTEN, 0x80);
  puce.appuyer(7, true);
  lire(GPIO);
  assert.equal(lire(INTF), 0x80);
  lire(INTCAP);
  assert.equal(lire(INTF), 0);
});

test('a button without its interrupt leaves no trace', () => {
  const { puce, ecrire, lire, sorties } = creer();
  ecrire(GPPU, 0xff);
  ecrire(GPINTEN, 0x10);
  puce.appuyer(7, true);
  assert.equal(lire(INTF), 0);
  assert.deepEqual(sorties, []);
});

test('the reset pin silences the chip and forgets its settings', () => {
  const { puce, ecrire, lire } = creer();
  ecrire(GPPU, 0xff);
  puce.reset(0);
  assert.equal(puce.presente(), false);
  puce.reset(1);
  assert.equal(puce.presente(), true);
  assert.equal(lire(GPPU), 0);
  assert.equal(lire(0x00), 0xff);
});

test('a pull-up of the board makes 1 without GPPU, in the reset chip too', () => {
  const puce = creerMcp23009e({ surInt() {}, tirages: 0xf0 });
  const port = () => {
    puce.ecrire([GPIO]);
    return puce.lire(1)[0];
  };
  puce.reset(1);
  assert.equal(port(), 0xf0);
  puce.appuyer(4, true);
  assert.equal(port(), 0xe0);
});

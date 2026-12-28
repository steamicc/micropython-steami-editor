import assert from 'node:assert/strict';
import test from 'node:test';
import { CAPACITE_MAH, COURANT_CHARGE_MA, COURANT_DECHARGE_MA, creerBq27441 } from './bq27441.mjs';

function puce(etat = { charge: 80, enCharge: false, temperature: 25 }) {
  const bq = creerBq27441({ etat: () => etat });
  const mot = (registre) => {
    bq.ecrire([registre]);
    const [faible, fort] = bq.lire(2);
    const v = (fort << 8) | faible;
    return v >= 0x8000 ? v - 0x10000 : v;
  };
  const controle = (sousCommande) => bq.ecrire([0x00, sousCommande & 0xff, sousCommande >> 8]);
  return { bq, etat, mot, controle };
}

test('the device type, through Control()', () => {
  const p = puce();
  p.controle(0x0001);
  assert.equal(p.mot(0x00), 0x0421);
});

test('the control status: ready and unsealed', () => {
  const p = puce();
  p.controle(0x0000);
  assert.equal(p.mot(0x00), 0x0080, 'INITCOMP, without SS');
});

test('the words of the panel: charge, voltage, current, capacities, temperature', () => {
  const p = puce();
  assert.equal(p.mot(0x1c), 80);
  assert.equal(p.mot(0x04), 4020);
  assert.equal(p.mot(0x10), COURANT_DECHARGE_MA);
  assert.equal(p.mot(0x0e), CAPACITE_MAH);
  assert.equal(p.mot(0x0c), 520);
  assert.equal(p.mot(0x02), 2982, '298.2 K');
  assert.equal(p.mot(0x06) & 1, 1, 'DSG');
  p.etat.enCharge = true;
  assert.equal(p.mot(0x10), COURANT_CHARGE_MA);
  assert.equal(p.mot(0x06) & 1, 0);
  p.etat.charge = 100;
  assert.equal(p.mot(0x10), 0, 'full: no current');
  assert.equal(p.mot(0x06) & (1 << 9), 1 << 9, 'FC');
  p.etat.enCharge = false;
  p.etat.charge = 5;
  assert.equal(p.mot(0x06) & 0b110, 0b100, 'SOC1 only');
});

test('the configuration mode, and a design capacity written in the class State', () => {
  const p = puce();
  p.controle(0x0013);
  assert.equal(p.mot(0x06) & 0x10, 0x10, 'CFGUPMODE');
  p.bq.ecrire([0x61, 0x00]);
  p.bq.ecrire([0x3e, 82]);
  p.bq.ecrire([0x3f, 0]);
  p.bq.ecrire([0x4a, 0x03, 0xe8]);
  p.bq.ecrire([0x40]);
  const bloc = [...p.bq.lire(32)];
  const somme = bloc.reduce((s, o) => s + o, 0);
  p.bq.ecrire([0x60]);
  assert.equal(p.bq.lire(1)[0], (255 - (somme & 0xff)) & 0xff);
  p.controle(0x0042);
  assert.equal(p.mot(0x06) & 0x10, 0);
  assert.equal(p.mot(0x0e), 1000);
  assert.equal(p.mot(0x0c), 800);
});

test('the data memory does not change out of the configuration mode', () => {
  const p = puce();
  p.bq.ecrire([0x3e, 82]);
  p.bq.ecrire([0x4a, 0x03, 0xe8]);
  assert.equal(p.mot(0x0e), CAPACITE_MAH);
});

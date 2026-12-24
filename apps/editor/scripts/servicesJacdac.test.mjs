import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { FORMATS_JACDAC } from '../src/simulateur/extensions/formats.banc.mjs';
import { SORTIE, ecrireTable, reduire } from './servicesJacdac.mjs';

const texte = await readFile(SORTIE, 'utf8');
const { origine, services } = JSON.parse(texte);

test('the table: 106 services, and the servo as the specification says', () => {
  assert.equal(Object.keys(services).length, 106);
  const [classe, lignes] = services.servo;
  assert.equal(classe, 0x12fc9103);
  const ligne = (nom) => lignes.find((l) => l[1] === nom);
  assert.deepEqual(ligne('angle'), ['rw', 'angle', 0x02, 'i16.16', false]);
  assert.deepEqual(ligne('enabled'), ['rw', 'enabled', 0x01, 'bool', false]);
  assert.deepEqual(ligne('min_pulse'), ['rw', 'min_pulse', 0x83, 'u16', true, 500]);
  assert.deepEqual(services.power[1][0].length, 5);
  assert.deepEqual(
    services.power[1].find((l) => l[1] === 'allowed'),
    ['rw', 'allowed', 0x01, 'bool', false, true],
  );
  assert.deepEqual(
    services.vibrationmotor[1].find((l) => l[0] === 'command'),
    ['command', 'vibrate', 0x80, 'r: u8 u0.8', false],
  );
});

test('the table says where it comes from, and is written as the script does', () => {
  assert.equal(origine.depot, 'https://github.com/microsoft/jacdac');
  assert.match(origine.commit, /^[\da-f]{40}$/);
  assert.match(origine.licence, /MIT/);
  assert.equal(ecrireTable(services), texte);
});

test('the notice of the table is served with the site', async () => {
  const notice = await readFile(
    new URL('../public/vendor/LICENSE-jacdac', import.meta.url),
    'utf8',
  );
  assert.match(notice, /^MIT License\n\nCopyright \(c\) Microsoft Corporation\.\n/);
  assert.match(origine.licence, /vendor\/LICENSE-jacdac/);
});

test('the formats of the table are those that the tests of the harness try', () => {
  const vus = new Set(Object.values(services).flatMap(([, lignes]) => lignes.map((l) => l[3])));
  assert.deepEqual([...vus].sort(), Object.keys(FORMATS_JACDAC).sort());
});

const paquet = (kind, name, identifier, packFormat, types, plus = {}) => ({
  ...{ kind, name, identifier, packFormat, description: 'text', ...plus },
  fields: types.map((type) => ({ name: '_', type })),
});
const service = (shortId, packets, status = 'stable') => ({
  ...{ shortId, status, notes: { short: 'text' }, classIdentifier: 0x10000001, packets },
});

test('what is kept: names, numbers, formats, kinds and first values, never a text', () => {
  const lus = reduire([
    service('_base', []),
    service('vieux', [], 'deprecated'),
    service('essai', [
      paquet('command', 'set', 0x80, 'u8 s', ['bool', 'string']),
      paquet('command', 'reset', 0x81, undefined, []),
      paquet('report', 'answer', 0x80, 'u8', ['u8']),
      paquet('pipe_command', 'p', 0, 'u8', ['u8']),
      paquet('const', 'liste', 0x180, 'u16 r: u8 u32', ['u16', 'bool', 'u32'], { optional: true }),
      {
        ...paquet('rw', 'actif', 0x01, 'u8', []),
        fields: [{ name: '_', type: 'bool', defaultValue: 1 }],
      },
    ]),
  ]);
  assert.deepEqual(lus, {
    essai: [
      0x10000001,
      [
        ['command', 'set', 0x80, 'bool s', false],
        ['command', 'reset', 0x81, '', false],
        ['const', 'liste', 0x180, 'u16 r: bool u32', true],
        ['rw', 'actif', 0x01, 'bool', false, true],
      ],
    ],
  });
  const boiteux = [service('essai', [paquet('rw', 'a', 1, 'u8 u8', ['u8'])])];
  assert.throws(() => reduire(boiteux), /essai\.a: u8 u8/);
});

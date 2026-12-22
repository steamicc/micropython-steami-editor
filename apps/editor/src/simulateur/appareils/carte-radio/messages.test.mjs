import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  CORPS_MAX,
  GENRES,
  annonceDe,
  corpsDe,
  creerAssembleur,
  ecrireDecimal,
  encoder,
  lireCorps,
  trameDans,
} from './messages.mjs';

// A copy of tests/vectors/radio_msg.json of micropython-steami-lib, that its Arduino twin
// shares too: to copy again when it changes there.
const VECTEURS = JSON.parse(readFileSync(new URL('./vecteurs.json', import.meta.url), 'utf8'));

const octets = (hex) => Uint8Array.from(hex.match(/../g) ?? [], (o) => parseInt(o, 16));
const hexa = (o) => Buffer.from(o).toString('hex');
const message = (corps, champs = {}) => ({
  ...{ groupe: 1, expediteur: 2, numero: 3, genre: GENRES.texte, corps },
  ...champs,
});
const long = (n) => new Uint8Array(n).fill(0x78);

test('the frames are those of the library, and give the message back in any order', () => {
  assert.ok(VECTEURS.cases.length > 5);
  for (const cas of VECTEURS.cases) {
    const envoye = {
      groupe: cas.group,
      expediteur: cas.sender,
      numero: cas.msgid,
      genre: cas.kind,
      corps: octets(cas.body_hex),
    };
    const trames = encoder(envoye);
    assert.deepEqual(trames.map(hexa), cas.frames_hex, cas.name);
    const assembleur = creerAssembleur();
    const recus = trames.toReversed().map((trame) => assembleur.ajouter(trame, 0));
    assert.deepEqual(recus.pop(), envoye, cas.name);
    assert.ok(recus.every((r) => r === null));
  }
});

test('the bodies are those of the library, both ways', () => {
  assert.ok(VECTEURS.bodies.length > 5);
  for (const { kind, name, value, body_hex: hex } of VECTEURS.bodies) {
    const valeur = value === true ? 1 : value;
    assert.equal(hexa(corpsDe(kind, name, valeur)), hex, `${name} = ${value}`);
    assert.deepEqual(lireCorps(kind, octets(hex)), { nom: name, valeur });
  }
});

test('a float is written as printf %g', () => {
  for (const [nombre, texte] of [
    [0, '0'],
    [21, '21'],
    [1013.25, '1013.25'],
    [12345.67, '12345.7'],
    [999999.9, '1e+06'],
    [0.0001, '0.0001'],
    [0.00001234567, '1.23457e-05'],
    [-2.5e-10, '-2.5e-10'],
    [1e100, '1e+100'],
    [100000, '100000'],
  ]) {
    assert.equal(ecrireDecimal(nombre), texte);
  }
});

test('a malformed body gives null', () => {
  const lire = (genre, texte) => lireCorps(genre, new TextEncoder().encode(texte));
  assert.equal(lireCorps(GENRES.texte, Uint8Array.of(0xc3)), null, 'half a letter');
  assert.equal(lire(GENRES.entier, 'sans fin'), null);
  assert.equal(lire(GENRES.entier, 'n\0abc'), null);
  assert.equal(lire(GENRES.entier, 'n\0'), null);
  assert.equal(lire(GENRES.decimal, 'n\0nan'), null);
  assert.equal(lire(GENRES.decimal, 'n\0inf'), null);
  assert.equal(lire(9, 'n\x001'), null);
  assert.equal(lire(GENRES.entier, 'n\x0012345678901234567890').valeur, 12345678901234567890n);
});

test('too long a body, a NUL in the name or an infinite number are refused', () => {
  assert.equal(encoder(message(long(CORPS_MAX))).length, 6);
  assert.throws(() => encoder(message(long(CORPS_MAX + 1))), RangeError);
  assert.throws(() => corpsDe(GENRES.entier, 'a\0b', 1), RangeError);
  assert.throws(() => corpsDe(GENRES.decimal, 'a', Infinity), RangeError);
});

test('a frame in an advertisement of 31 bytes at most, and nothing else taken for one', () => {
  const [trame] = encoder(message(long(60)));
  const annonce = annonceDe(trame);
  assert.equal(annonce.length, 31);
  assert.deepEqual(trameDans(annonce), trame);
  assert.deepEqual(
    trameDans(Uint8Array.of(2, 1, 6, ...annonceDe(trame.slice(0, 20)))),
    trame.slice(0, 20),
  );
  // advertise('AB', 287) of steami.Radio: a name and an int16.
  assert.equal(trameDans(Uint8Array.of(3, 9, 0x41, 0x42, 3, 0xff, 0x1f, 0x01)), null);
  assert.equal(trameDans(Uint8Array.of(2, 1, 6)), null);
  assert.equal(trameDans(new Uint8Array(0)), null);
});

test('a message repeated is given once, and again after 10 s', () => {
  const [trame] = encoder(message(long(5)));
  const assembleur = creerAssembleur();
  assert.ok(assembleur.ajouter(trame, 0));
  assert.equal(assembleur.ajouter(trame, 5000), null);
  assert.equal(assembleur.ajouter(trame, 10_000), null);
  assert.ok(assembleur.ajouter(trame, 10_001));
});

test('an incomplete message is forgotten after 10 s, and two senders do not mix', () => {
  const [a, b] = encoder(message(long(30)));
  const [c, d] = encoder(message(long(40), { expediteur: 9 }));
  const assembleur = creerAssembleur();
  assert.equal(assembleur.ajouter(a, 0), null);
  assert.equal(assembleur.ajouter(b, 10_001), null);
  assert.equal(assembleur.ajouter(c, 10_002), null);
  assert.equal(assembleur.ajouter(a, 10_003).corps.length, 30);
  assert.equal(assembleur.ajouter(d, 10_004).expediteur, 9);
});

test('frames that contradict the first one are ignored', () => {
  const [a, b] = encoder(message(long(30)));
  const change = (trame, rang, octet) => trame.with(rang, octet);
  const assembleur = creerAssembleur();
  assert.equal(assembleur.ajouter(a.subarray(0, 6), 0), null);
  assert.equal(assembleur.ajouter(change(a, 0, 4), 0), null);
  assert.equal(assembleur.ajouter(change(a, 5, 0), 0), null, 'no frame');
  assert.equal(assembleur.ajouter(change(a, 5, 0x22), 0), null, 'rank 2 of 2');
  assert.equal(assembleur.ajouter(change(a, 6, 4), 0), null, 'unknown kind');
  assert.equal(assembleur.ajouter(a, 0), null);
  assert.equal(assembleur.ajouter(change(b, 1, 7), 0), null, 'another group');
  assert.ok(assembleur.ajouter(b, 0));
});

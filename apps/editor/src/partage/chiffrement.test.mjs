import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  chiffrer,
  dechiffrer,
  deriver,
  empreinte,
  ErreurChiffrement,
  LONGUEUR_SLUG,
  slugValide,
  tirerJeton,
  tirerSlug,
} from './chiffrement.mjs';

// Fixed vector, computed with tools other than the module under test.
//   id and key (HKDF-SHA-256, empty salt, input = slug UTF-8 bytes):
//     for n in id:16 cle:32; do openssl kdf -keylen ${n#*:} -kdfopt digest:SHA256 \
//       -kdfopt hexkey:$(echo -n ABCDEFGHIJKLMNOPQRSTUV | xxd -p) -kdfopt hexsalt: \
//       -kdfopt info:"steami-partage-v1 ${n%:*}" HKDF | tr -d : | tr A-F a-f; done
//   copy (run with: uv run --with cryptography python script.py):
//     from cryptography.hazmat.primitives.ciphers.aead import AESGCM
//     cle = bytes.fromhex("dd57af5dc82e9b4769d2b9318d94f88f4e158ce090207fca0c4a02d6ea4f2017")
//     id_ = bytes.fromhex("f2c56d5e590b2f682f18929d671e9727")
//     nonce = bytes(11) + b"\x0b"
//     print((b"\x01" + nonce + AESGCM(cle).encrypt(nonce, b"bonjour", b"\x01" + id_)).hex())
const SLUG = 'ABCDEFGHIJKLMNOPQRSTUV';
const ID = 'f2c56d5e590b2f682f18929d671e9727';
const NONCE = Uint8Array.from({ length: 12 }, (_, i) => (i === 11 ? 0x0b : 0));
const COPIE = Buffer.from(
  '0100000000000000000000000bdc53193d93f015a0aa3cf6261251ecf888d962d79ba0c1',
  'hex',
);
const CONTENU = new TextEncoder().encode('bonjour');

async function code(promesse) {
  try {
    await promesse;
  } catch (e) {
    assert.ok(e instanceof ErreurChiffrement);
    return e.code;
  }
  assert.fail('expected an ErreurChiffrement');
}

test("deriver donne l'id du vecteur et une clé non exportable", async () => {
  const { id, cle } = await deriver(SLUG);
  assert.equal(id, ID);
  assert.equal(cle.extractable, false);
});

test('chiffrer reproduit la copie du vecteur', async () => {
  assert.deepEqual(Buffer.from(await chiffrer(SLUG, CONTENU, NONCE)), COPIE);
});

test('dechiffrer ouvre la copie du vecteur', async () => {
  assert.equal(new TextDecoder().decode(await dechiffrer(SLUG, COPIE)), 'bonjour');
});

test("dechiffrer accepte un ArrayBuffer (corps d'une réponse)", async () => {
  const tampon = Uint8Array.from(COPIE).buffer;
  assert.equal(new TextDecoder().decode(await dechiffrer(SLUG, tampon)), 'bonjour');
  assert.equal(await code(dechiffrer(SLUG, new ArrayBuffer(28))), 'illisible');
});

test('chiffrer refuse un nonce qui ne fait pas 12 octets', async () => {
  for (const taille of [0, 11, 13, 16]) {
    await assert.rejects(chiffrer(SLUG, CONTENU, new Uint8Array(taille)), RangeError);
  }
});

test('chiffrer tire un nonce différent à chaque appel', async () => {
  const a = await chiffrer(SLUG, CONTENU);
  const b = await chiffrer(SLUG, CONTENU);
  assert.notDeepEqual(a.subarray(1, 13), b.subarray(1, 13));
  assert.deepEqual(await dechiffrer(SLUG, b), CONTENU);
});

test("un octet modifié dans le nonce, le contenu ou l'étiquette rend la copie illisible", async () => {
  for (const position of [1, 12, 13, 19, 20, 35]) {
    const copie = Buffer.from(COPIE);
    copie[position] ^= 1;
    assert.equal(await code(dechiffrer(SLUG, copie)), 'illisible', `octet ${position}`);
  }
});

test('un octet de version inconnu donne le code version', async () => {
  const copie = Buffer.from(COPIE);
  copie[0] = 2;
  assert.equal(await code(dechiffrer(SLUG, copie)), 'version');
});

test("la copie d'un slug ouverte avec un autre est illisible", async () => {
  assert.equal(await code(dechiffrer('ABCDEFGHIJKLMNOPQRSTUW', COPIE)), 'illisible');
});

test('une copie de moins de 29 octets est illisible, même avec une version inconnue', async () => {
  assert.equal(await code(dechiffrer(SLUG, COPIE.subarray(0, 28))), 'illisible');
  assert.equal(await code(dechiffrer(SLUG, Uint8Array.of(2))), 'illisible');
  assert.equal(await code(dechiffrer(SLUG, new Uint8Array(0))), 'illisible');
});

test("une copie vide chiffrée (29 octets) s'ouvre", async () => {
  const copie = await chiffrer(SLUG, new Uint8Array(0));
  assert.equal(copie.length, 29);
  assert.equal((await dechiffrer(SLUG, copie)).length, 0);
});

test("tirerSlug rejette les octets à partir de 248 et ne rend que l'alphabet", () => {
  let appels = 0;
  const slug = tirerSlug((o) => {
    appels++;
    // First call: only rejected bytes; then rejected bytes mixed with zeros.
    o.forEach((_, i) => (o[i] = appels === 1 ? 255 : i % 2 ? 248 : 0));
  });
  assert.ok(appels >= 2);
  assert.equal(slug, 'A'.repeat(LONGUEUR_SLUG));
});

test("tirerSlug : un octet n donne le caractère n modulo 62 de l'alphabet", () => {
  const slug = tirerSlug((o) => o.forEach((_, i) => (o[i] = i < 62 ? i : 0)));
  assert.equal(slug, 'ABCDEFGHIJKLMNOPQRSTUV');
});

test('tirerSlug sans source donnée rend un slug valide, différent à chaque fois', () => {
  const a = tirerSlug();
  assert.ok(slugValide(a));
  assert.notEqual(a, tirerSlug());
});

test("slugValide : 22 caractères alphanumériques, rien d'autre", () => {
  assert.equal(slugValide(SLUG), true);
  assert.equal(slugValide('A'.repeat(21)), false);
  assert.equal(slugValide('A'.repeat(23)), false);
  assert.equal(slugValide(`${'A'.repeat(21)}-`), false);
  assert.equal(slugValide(`${'A'.repeat(21)}é`), false);
  assert.equal(slugValide(`${'A'.repeat(21)}\n`), false);
  assert.equal(slugValide(undefined), false);
});

test('tirerJeton rend 32 caractères hexadécimaux minuscules', () => {
  const jeton = tirerJeton();
  assert.match(jeton, /^[0-9a-f]{32}$/);
  assert.notEqual(jeton, tirerJeton());
});

test('empreinte est le SHA-256 du texte en hexadécimal', async () => {
  assert.equal(
    await empreinte('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
});

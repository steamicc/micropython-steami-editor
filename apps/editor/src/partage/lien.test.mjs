import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adresseDeCopie, slugDuFragment } from './lien.mjs';

const SLUG = 'AbCdEfGhIjKlMnOpQr3f09';

test('a short link gives its slug, with or without the #', () => {
  assert.deepEqual(slugDuFragment(`#p=${SLUG}`), { slug: SLUG });
  assert.deepEqual(slugDuFragment(`p=${SLUG}`), { slug: SLUG });
});

test('a sign stuck after the link by a mail client or a chat is ignored', () => {
  for (const suite of ['.', ')', '%20', ' ', ',', '.)', '>', '"', '%0A', '»']) {
    assert.deepEqual(slugDuFragment(`#p=${SLUG}${suite}`), { slug: SLUG }, suite);
  }
});

test('a malformed percent sequence or more marks after the slug still open', () => {
  for (const suite of [
    '%20%',
    '%20%C3',
    '/',
    '*',
    '_',
    '…',
    '!',
    '?',
    ',',
    ';',
    ':',
    '%E2%80%A6',
  ]) {
    assert.deepEqual(slugDuFragment(`#p=${SLUG}${suite}`), { slug: SLUG }, suite);
  }
});

test('a slug is never encoded: 21 characters then %41 is incomplete', () => {
  assert.deepEqual(slugDuFragment(`#p=${SLUG.slice(0, 21)}%41`), { incomplet: true });
  assert.deepEqual(slugDuFragment(`#p=${SLUG}%41`), { incomplet: true });
  assert.deepEqual(slugDuFragment(`#p=${SLUG}&x=1`), { incomplet: true });
  assert.deepEqual(slugDuFragment(`#p=${SLUG}-`), { incomplet: true });
});

test('21 characters, 23 alphanumerics, other characters or nothing: incomplete', () => {
  for (const mauvais of [
    SLUG.slice(0, 21),
    `${SLUG}x`,
    `${SLUG}-x`,
    `${SLUG}.x`,
    `${SLUG.slice(0, 10)}-${SLUG.slice(11)}`,
    '',
    '%',
  ]) {
    assert.deepEqual(slugDuFragment(`#p=${mauvais}`), { incomplet: true }, mauvais);
  }
});

test('anything that is not a short link gives null', () => {
  for (const autre of ['#projet=abc', '#preparer', '#', '', undefined, null, '#P=' + SLUG]) {
    assert.equal(slugDuFragment(autre), null, String(autre));
  }
});

test('adresseDeCopie keeps the address of the editor and drops its query and fragment', () => {
  const location = {
    origin: 'https://python.steami.cc',
    pathname: '/',
    search: '?exemple=a/b',
    hash: '#x',
  };
  assert.equal(adresseDeCopie(SLUG, location), `https://python.steami.cc/#p=${SLUG}`);
  assert.equal(
    adresseDeCopie(SLUG, { origin: 'http://localhost:5173', pathname: '/editeur/' }),
    `http://localhost:5173/editeur/#p=${SLUG}`,
  );
});

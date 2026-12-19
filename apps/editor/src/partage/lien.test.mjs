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

test('21 characters, 23 alphanumerics, other characters or nothing: incomplete', () => {
  for (const mauvais of [
    SLUG.slice(0, 21),
    `${SLUG}x`,
    `${SLUG}-x`,
    `${SLUG}.x`,
    `${SLUG.slice(0, 10)}-${SLUG.slice(11)}`,
    '',
    '%',
    `${SLUG}%`,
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

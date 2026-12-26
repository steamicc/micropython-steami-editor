import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adresseWiki } from './adresse.mjs';

test('adresseWiki : interne sur le wiki STeaMi, complète ailleurs', () => {
  const page = '/docs/software/preparer/linux-udev';
  assert.equal(adresseWiki(page, 'https://wiki.steami.cc'), page);
  assert.equal(
    adresseWiki(page, 'https://wiki.labaixbidouille.com'),
    'https://wiki.steami.cc/docs/software/preparer/linux-udev',
  );
});

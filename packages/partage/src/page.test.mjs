import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pagePartage } from './page.mjs';

const REGLAGE = { responsable: 'Fondation', contact: 'contact@example.org', joursJournaux: 1 };
const EDITEUR = { titre: 'ÉDITEUR', envoye: 'ENVOYÉ', suppression: 'SUPPRESSION' };

test('each language says what the editor gives, on a page without script nor request', () => {
  for (const langue of ['fr', 'en']) {
    const html = pagePartage(REGLAGE, EDITEUR, langue);
    assert.match(html, new RegExp(`<html lang="${langue}">`));
    assert.match(html, /<title>[^<]+ – ÉDITEUR<\/title>/);
    assert.match(html, /<p>ENVOYÉ (est chiffré|is encrypted) /);
    assert.match(html, /SUPPRESSION<\/p>/);
    assert.match(html, /mailto:contact@example\.org/);
    assert.match(html, /1 (jour|day)[^s]/);
    assert.doesNotMatch(html, /<script|undefined|(src|href)="https?:/i);
  }
});

test('the two languages give the same figures, section by section', () => {
  const sections = (langue) =>
    pagePartage({ ...REGLAGE, joursJournaux: 7 }, EDITEUR, langue)
      .split('<h2>')
      .slice(1)
      .map((s) => s.replace('</h2>', '').match(/\d+/g));
  assert.equal(sections('fr').length, 8);
  assert.deepEqual(sections('en'), sections('fr'));
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { NOM_PAGE_PARTAGE, pagePartage } from './page.mjs';

const REGLAGE = {
  adresse: 'https://partage.steami.cc',
  responsable: 'Association LetsSTeam',
  contact: 'contact@example.org',
  joursJournaux: 7,
};

test('the page is a complete French document, without script nor external request', () => {
  const html = pagePartage(REGLAGE);
  assert.equal(NOM_PAGE_PARTAGE, 'partage-et-donnees.html');
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<html lang="fr">/);
  assert.match(html, /<title>[^<]*Partage et données[^<]*<\/title>/);
  assert.match(html, /<h1>Partage et données<\/h1>/);
  assert.match(html, /prefers-color-scheme: dark/);
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /(src|href)="https?:/i);
  assert.doesNotMatch(html, /anonym|hors RGPD/i);
  assert.doesNotMatch(html, /\btu\b|\bvous\b/i);
});

test('the page holds the eight points of the design', () => {
  const html = pagePartage(REGLAGE);
  const titres = [...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(titres, [
    'Ce qui est envoyé',
    'Ce que le service voit',
    'Où sont rangées les copies',
    'Combien de temps',
    'Après une suppression',
    'Le lien dans le navigateur',
    'Supprimer une copie',
    'Contact',
  ]);
  assert.match(html, /chiffr/);
  assert.match(html, /adresse IP/);
  assert.match(html, /France/);
  assert.match(html, /395 jours/);
  assert.match(html, /13 mois/);
  assert.match(html, /historique/);
  assert.match(html, /7 jours/);
  assert.match(html, /Association LetsSTeam/);
  assert.match(html, /<a href="mailto:contact@example\.org">contact@example\.org<\/a>/);
});

test('the page says what the design asks for in the review', () => {
  const html = pagePartage(REGLAGE).replace(/\s+/g, ' ');
  // A plain sentence first, then the detail.
  assert.match(html, /<h2>Ce qui est envoyé<\/h2> <p>En bref/);
  assert.match(html, /figée au moment du partage/);
  assert.match(html, /mot de passe/);
  // Logs of the host: address and number of the copy, never the link nor the program.
  assert.match(html, /adresse IP et le numéro de la copie, jamais le lien ni le programme/);
  assert.doesNotMatch(html, /à confirmer/i);
  // Lease: from what, and the renewal rhythm.
  assert.match(html, /après sa création ou après sa dernière ouverture/);
  assert.match(html, /au plus une fois tous les 30 jours/);
  assert.match(html, /395 jours après sa création ou son dernier renouvellement/);
  // Link: kept program, lost link.
  assert.match(html, /a pu garder le programme/);
  assert.match(html, /lien perdu ne peut pas être retrouvé/);
  assert.doesNotMatch(html, /ne peut pas être repris/);
  // The list of the links, on a shared computer.
  assert.match(html, /liste des liens créés est gardée dans ce navigateur/);
  assert.match(html, /personne suivante peut recopier un lien ou supprimer une copie/);
  // Deletion without the token: the link must be sent, and then the program is readable.
  assert.match(html, /en joignant le lien/);
  assert.match(html, /peut alors lire le programme/);
  // Rights.
  assert.match(html, /données personnelles/);
  assert.match(html, /CNIL/);
});

test('one day of logs is singular', () => {
  assert.match(pagePartage({ ...REGLAGE, joursJournaux: 1 }), /1 jour[^s]/);
});

test('the values of the setting are escaped', () => {
  const html = pagePartage({
    ...REGLAGE,
    responsable: '<img src=x onerror=alert(1)> & "Cie"',
    contact: '"><script>alert(1)</script>',
  });
  assert.doesNotMatch(html, /<img/);
  assert.doesNotMatch(html, /<script/i);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt; &amp; &quot;Cie&quot;/);
  assert.doesNotMatch(html, /mailto:/);
});

test('a contact that is a web address becomes a link, only if https', () => {
  const lien = pagePartage({ ...REGLAGE, contact: 'https://steami.cc/contact' });
  assert.match(lien, /<a href="https:\/\/steami\.cc\/contact">/);
  const faux = pagePartage({ ...REGLAGE, contact: 'javascript:alert(1)' });
  assert.doesNotMatch(faux, /<a href="javascript/);
});

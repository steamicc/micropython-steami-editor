import assert from 'node:assert/strict';
import test from 'node:test';
import { coteMoteur, creerMemoire } from './memoire.mjs';

const ligne = (valeur) => new Uint8Array(120).fill(valeur);

test('the engine reads the settings of the page', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  assert.equal(moteur.reglage('temperature'), 21.5);
  assert.equal(moteur.reglage('humidite'), 45);
  assert.equal(moteur.reglage('pression'), 1013);
  page.regler('temperature', -3.25);
  assert.equal(moteur.reglage('temperature'), -3.25);
  assert.equal(page.reglage('temperature'), -3.25);
  assert.throws(() => page.regler('vent', 3), /unknown name "vent"/);
});

test('the page gets the image once per change', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  assert.equal(page.lireImage(), null);
  moteur.montrer(ligne(0x57), 239);
  const image = page.lireImage();
  assert.equal(image.length, 28800);
  assert.equal(image[28799], 0x57);
  assert.equal(image[28679], 0);
  assert.equal(page.lireImage(), null);
  moteur.demarrer();
  assert.equal(page.lireImage()[28799], 0);
});

test('the page gets the LED', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  moteur.allumer(5);
  assert.deepEqual(page.lireLed(), { rouge: true, vert: false, bleu: true });
  moteur.demarrer();
  assert.deepEqual(page.lireLed(), { rouge: false, vert: false, bleu: false });
});

test('the output waits only for what is not displayed', () => {
  const page = creerMemoire();
  const moteur = coteMoteur(page.tampon);
  const bloc = 'x'.repeat(200 * 1024);
  // Would wait for ever, if what is displayed did not count.
  for (let i = 0; i < 20; i++) {
    moteur.envoye(bloc);
    page.accuser(bloc);
  }
});

test('the next engine has the settings, and the former one cannot change anything', () => {
  const page = creerMemoire();
  const ancien = coteMoteur(page.tampon);
  page.regler('pression', 950);
  ancien.montrer(ligne(0x11), 0);
  ancien.allumer(2);
  page.lireImage();

  page.renouveler();
  const nouveau = coteMoteur(page.tampon);
  ancien.montrer(ligne(0x22), 0);
  ancien.allumer(7);
  assert.equal(nouveau.reglage('pression'), 950);
  assert.equal(page.lireImage(), null, 'the image stays');
  assert.deepEqual(page.lireLed(), { rouge: false, vert: true, bleu: false });

  nouveau.demarrer();
  assert.ok(page.lireImage().every((octet) => octet === 0));
  assert.deepEqual(page.lireLed(), { rouge: false, vert: false, bleu: false });
});

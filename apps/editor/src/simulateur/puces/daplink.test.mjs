import assert from 'node:assert/strict';
import test from 'node:test';
import { coteCarte, creerStockage, TAILLE_FICHIER } from '../stockage.mjs';
import { creerDaplink } from './daplink.mjs';

function puce(page = creerStockage()) {
  let t = 0;
  const stockage = coteCarte(page.tampon);
  const pont = creerDaplink({ stockage, maintenant: () => t });
  const commande = (...octets) => pont.ecrire(octets);
  const lire = (cmd, n) => {
    pont.ecrire([cmd]);
    return [...pont.lire(n)];
  };
  const texte = (octets) => String.fromCharCode(...octets);
  return {
    page,
    stockage,
    commande,
    lire,
    texte,
    attendre: (ms) => (t += ms),
    status: () => lire(0x80, 1)[0],
    erreur: () => lire(0x81, 1)[0],
    ecrireDonnees(chaine) {
      const octets = [...chaine].map((c) => c.charCodeAt(0));
      commande(0x11, octets.length, ...octets);
    },
  };
}

test('who am I, the version, and a status idle with its bit VERSION', () => {
  const p = puce();
  assert.deepEqual(p.lire(0x01, 1), [0x4c]);
  const version = p.lire(0x02, 12);
  assert.equal(p.texte(version.slice(0, 4)), 'STM1');
  assert.equal(new DataView(Uint8Array.from(version).buffer).getUint32(8, true), 20261129);
  assert.equal(p.status(), 0x01);
});

test('the file: a name, lines appended, busy for 6 ms a byte, read by sector', () => {
  const p = puce();
  p.commande(0x03, ...'TEMP    CSV'.split('').map((c) => c.charCodeAt(0)));
  assert.equal(p.status(), 0x81, 'busy');
  p.attendre(50);
  assert.equal(p.texte(p.lire(0x04, 11)), 'TEMP    CSV');
  p.attendre(1);
  p.ecrireDonnees('a;b\n');
  assert.equal(p.status() & 0x80, 0x80);
  p.attendre(23);
  assert.equal(p.status() & 0x80, 0x80);
  p.attendre(1);
  assert.equal(p.status(), 0x01);
  p.ecrireDonnees('1;2\n');
  p.attendre(24);
  assert.equal(p.erreur(), 0);
  p.commande(0x20, 0, 0);
  p.attendre(1);
  const secteur = p.lire(0x20, 256);
  assert.equal(p.texte(secteur.slice(0, 8)), 'a;b\n1;2\n');
  assert.equal(secteur[8], 0xff, 'erased after the file');
  assert.deepEqual(p.page.lire(), { nom: 'TEMP.CSV', taille: 8, config: '{"rev":131}' });
  assert.equal(new TextDecoder().decode(p.page.contenu()), 'a;b\n1;2\n');
});

test('a bad name is refused: lower case, a dot, a space first, a wrong length', () => {
  for (const nom of ['temp    csv', 'TE.P    CSV', ' TEMP   CSV']) {
    const p = puce();
    p.commande(0x03, ...nom.split('').map((c) => c.charCodeAt(0)));
    assert.equal(p.erreur(), 0x40, nom);
    assert.equal(p.page.lire().nom, null);
  }
  const p = puce();
  p.commande(0x03, 0x41, 0x42);
  assert.equal(p.erreur(), 0x01);
});

test('a command sent while busy is ignored', () => {
  const p = puce();
  p.ecrireDonnees('abc');
  p.ecrireDonnees('def');
  p.attendre(18);
  assert.equal(new TextDecoder().decode(p.page.contenu()), 'abc');
});

test('the erase of the file: at least 0.4 s, 150 ms a block of 64 KB', () => {
  const p = puce();
  p.stockage.ajouter(new Uint8Array(3 * 65536).fill(0x41));
  p.commande(0x10);
  p.attendre(449);
  assert.equal(p.status() & 0x80, 0x80);
  p.attendre(1);
  assert.equal(p.status(), 0x01);
  assert.equal(p.page.lire().taille, 0);
  p.commande(0x20, 0, 0);
  assert.equal(p.lire(0x20, 1)[0], 0xff);
  p.attendre(1);
  p.commande(0x10);
  p.attendre(399);
  assert.equal(p.status() & 0x80, 0x80, 'a small file: 0.4 s');
});

test('a byte 0xFF ends the file, and the next write goes over it', () => {
  const { stockage, page } = puce();
  stockage.ajouter(Uint8Array.of(0x41, 0xff));
  assert.equal(page.lire().taille, 1);
  stockage.ajouter(Uint8Array.of(0x42));
  assert.deepEqual([...page.contenu()], [0x41, 0x42]);
});

test('a full file: FILE_FULL, kept until the erase', () => {
  const p = puce();
  p.stockage.ajouter(new Uint8Array(TAILLE_FICHIER).fill(0x30));
  p.ecrireDonnees('x');
  p.attendre(6);
  assert.equal(p.erreur(), 0x20);
  p.ecrireDonnees('x');
  p.attendre(6);
  p.commande(0x80);
  assert.equal(p.erreur(), 0x20, 'still there after another command');
  assert.equal(p.page.lire().taille, TAILLE_FICHIER);
});

test('a failed read is seen in ERROR until the next command only', () => {
  const p = puce();
  p.commande(0x20, 0x7f, 0xf0); // sector 32752: past the file
  p.attendre(1);
  assert.equal(p.erreur(), 0x80);
  p.commande(0x20, 0x7f, 0xf0);
  p.attendre(1);
  p.status();
  assert.equal(p.erreur(), 0);
});

test('the config zone: read by 256 bytes, written by chunks, erased', () => {
  const p = puce();
  p.commande(0x31, 0, 0);
  const zone = p.lire(0x31, 256);
  assert.equal(p.texte(zone.slice(0, 11)), '{"rev":131}');
  assert.equal(zone[11], 0xff);
  p.attendre(1);
  p.commande(0x32);
  p.attendre(25);
  assert.equal(p.page.lire().config, '');
  const json = '{"rev":131,"name":"STeaMi-07"}';
  const octets = [...json].map((c) => c.charCodeAt(0));
  for (let debut = 0; debut < octets.length; debut += 28) {
    const morceau = octets.slice(debut, debut + 28);
    const rembourrage = Array(28 - morceau.length).fill(0);
    p.commande(0x30, debut >> 8, debut & 0xff, morceau.length, ...morceau, ...rembourrage);
    p.attendre(25);
  }
  assert.equal(p.erreur(), 0);
  assert.equal(p.page.lire().config, json);
  p.commande(0x31, 0x03, 0x01); // 769 + 256 > 1024
  p.attendre(1);
  assert.equal(p.erreur(), 0x80);
});

test('the page erases the file, as when it is deleted from the USB drive', () => {
  const { stockage, page } = puce();
  stockage.ajouter(Uint8Array.of(0x41, 0x42));
  const avant = page.version;
  page.effacerFichier();
  assert.ok(page.version > avant);
  assert.equal(page.lire().taille, 0);
  assert.deepEqual([...stockage.lireSecteur(0).slice(0, 2)], [0xff, 0xff]);
});

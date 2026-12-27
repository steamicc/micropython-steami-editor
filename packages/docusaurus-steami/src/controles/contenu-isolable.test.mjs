import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contenusRefuses, contenusRefusesDuSite } from './contenu-isolable.mjs';

describe('contenusRefuses', () => {
  const refuse = (texte, options) => contenusRefuses(texte, options).length > 0;

  it('refuse object et embed, même avec un fichier du site', () => {
    assert.ok(refuse('<object data={url} type="image/svg+xml" />'));
    assert.ok(refuse('<embed src="/img/a.svg">'));
  });

  it("refuse les médias, cadres et scripts d'un autre site", () => {
    assert.ok(refuse('<iframe title="a > b"\n  src="https://exemple.org/"></iframe>'));
    assert.ok(refuse("<img onLoad={() => lire()} src={'//exemple.org/a.png'} />"));
    assert.ok(refuse('<video poster="http://exemple.org/a.png" src="/a.webm" />'));
    assert.ok(refuse('<script src="https://exemple.org/a.js"></script>'));
    assert.ok(refuse('![photo](https://exemple.org/a.png)', { markdown: true }));
    assert.ok(refuse('.a { background: url("https://exemple.org/a.png"); }'));
  });

  it('accepte les fichiers du site et les simples liens', () => {
    assert.ok(!refuse('<iframe src={url} title="Schéma" />'));
    assert.ok(!refuse('<img src="/img/a.png" alt="voir https://exemple.org" />'));
    assert.ok(!refuse('<a href="https://exemple.org/a.png">photo</a>'));
    assert.ok(!refuse('[site](https://exemple.org) ![photo](/img/a.png)', { markdown: true }));
  });

  it('ne lit pas le code cité par une page, et garde les numéros de ligne', () => {
    const page = 'La balise `<object>`.\n\n```html\n<embed src="a">\n```\n\n<object data="a" />\n';
    assert.deepEqual(contenusRefuses(page, { markdown: true }), [
      { ligne: 7, extrait: '<object data="a" />' },
    ]);
  });
});

describe('contenusRefusesDuSite', () => {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'isolable-'));
  fs.mkdirSync(path.join(site, 'docs', 'a'), { recursive: true });
  fs.mkdirSync(path.join(site, 'src'));
  fs.mkdirSync(path.join(site, 'machines'));
  fs.writeFileSync(
    path.join(site, 'docs', 'a', 'page.md'),
    'Texte\n\n<img src="https://ailleurs.example/i.png" />\n',
  );
  fs.writeFileSync(
    path.join(site, 'src', 'style.css'),
    "@import 'https://fonts.googleapis.com/css2';\n",
  );
  fs.writeFileSync(path.join(site, 'src', 'x.test.mjs'), '<object data="a.svg"></object>');
  fs.writeFileSync(path.join(site, 'machines', 'm.mdx'), '<embed src="/a.pdf" />\n');

  it('lit docs/ et src/, avec le fichier et la ligne, sans les tests', () => {
    assert.deepEqual(contenusRefusesDuSite(site), [
      'docs/a/page.md:3 : <img src="https://ailleurs.example/i.png" />',
      "src/style.css:1 : @import 'https://fonts.googleapis.com/css2",
    ]);
  });

  it('suit les dossiers et les adresses permises du site', () => {
    const options = { dossiers: ['machines', 'src'], permis: ['https://fonts.googleapis.com/'] };
    assert.deepEqual(contenusRefusesDuSite(site, options), [
      'machines/m.mdx:1 : <embed src="/a.pdf" />',
    ]);
  });
});

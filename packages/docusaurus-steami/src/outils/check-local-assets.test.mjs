import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { referencesLocales, fichiersIgnores } from './check-local-assets.mjs';

describe('referencesLocales', () => {
  it('trouve les images déjà couvertes (img, markdown, données)', () => {
    const texte = [
      '<img src="/img/a.png" />',
      '![légende](/img/b_(2).webp)',
      "image: '/img/c.jpg'",
    ].join('\n');
    assert.deepEqual(referencesLocales(texte), ['/img/a.png', '/img/b_(2).webp', '/img/c.jpg']);
  });

  it('trouve les vidéos et leur affiche, en HTML comme en JSX', () => {
    const texte = [
      '<video src="/img/fiche/ecran.webm" poster="/img/fiche/ecran.png" autoPlay muted loop />',
      '<video src={\'/img/fiche/jsx.webm\'} poster={"/img/fiche/jsx.png"} />',
    ].join('\n');
    assert.deepEqual(referencesLocales(texte), [
      '/img/fiche/ecran.webm',
      '/img/fiche/ecran.png',
      '/img/fiche/jsx.webm',
      '/img/fiche/jsx.png',
    ]);
  });

  it('trouve <source src> et <audio src>, hors du dossier img aussi', () => {
    const texte = [
      '<video controls><source src="/videos/demo.mp4" type="video/mp4" /></video>',
      "<audio src='/sons/bip.mp3' controls></audio>",
    ].join('\n');
    assert.deepEqual(referencesLocales(texte), ['/videos/demo.mp4', '/sons/bip.mp3']);
  });

  it('ignore les adresses externes et les chemins de modèle', () => {
    const texte = [
      '<video src="https://exemple.org/a.webm" />',
      '<video src="//cdn.exemple.org/b.mp4" />',
      '<img src="/img/<id-fiche>/x.png" />',
    ].join('\n');
    assert.deepEqual(referencesLocales(texte), ['/img/<id-fiche>/x.png']);
  });
});

describe('fichiersIgnores', () => {
  it('signale un fichier présent mais ignoré par .gitignore, pas un fichier suivi', () => {
    const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'assets-'));
    const git = (...args) => execFileSync('git', args, { cwd: racine, stdio: 'pipe' });
    git('init', '-q');
    fs.writeFileSync(path.join(racine, '.gitignore'), '*.webm\n');
    fs.writeFileSync(path.join(racine, 'ignoree.webm'), 'x');
    fs.writeFileSync(path.join(racine, 'forcee.webm'), 'x');
    fs.writeFileSync(path.join(racine, 'image.png'), 'x');
    git('add', '-f', 'forcee.webm');
    const chemins = ['ignoree.webm', 'forcee.webm', 'image.png'].map((f) => path.join(racine, f));
    assert.deepEqual([...fichiersIgnores(chemins, racine)], [path.join(racine, 'ignoree.webm')]);
  });
});

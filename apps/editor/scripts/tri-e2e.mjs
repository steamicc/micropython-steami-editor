#!/usr/bin/env node
// Says whether a pull request can change what the end-to-end tests see (ci.yml):
//
//   git diff --name-only --no-renames -z HEAD^1 HEAD | node apps/editor/scripts/tri-e2e.mjs
//
// writes "e2e=true" or "e2e=false", for GITHUB_OUTPUT. Only the paths listed here have no
// effect: any other one runs the tests, and so does an empty list of files.
// tri-e2e.test.mjs follows the imports of the editor, and fails if one of them is listed.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Folders without effect, and what has one inside them.
const DOSSIERS = [
  { dossier: '.github/', sauf: ['.github/workflows/ci.yml'] },
  // The tests run the sharing service itself, not its image nor its scripts.
  { dossier: 'apps/partage/', sauf: ['apps/partage/src/', 'apps/partage/package.json'] },
  // The editor and the demo only take the curves from the package of the wikis.
  {
    dossier: 'packages/docusaurus-steami/',
    sauf: [
      'packages/docusaurus-steami/src/courbes/',
      'packages/docusaurus-steami/src/texte-console/',
      'packages/docusaurus-steami/package.json',
    ],
  },
];

export function sansEffet(chemin) {
  if (chemin.endsWith('.md')) return true;
  return DOSSIERS.some(
    ({ dossier, sauf }) =>
      chemin.startsWith(dossier) && !sauf.some((garde) => chemin.startsWith(garde)),
  );
}

// The files that ask for the tests; null when no file is known.
export function fichiersUtiles(chemins) {
  return chemins.length ? chemins.filter((chemin) => !sansEffet(chemin)) : null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const utiles = fichiersUtiles(readFileSync(0, 'utf8').split('\0').filter(Boolean));
  const lancer = utiles === null || utiles.length > 0;
  console.error(
    lancer
      ? `End-to-end tests: yes, because of ${utiles?.slice(0, 5).join(', ') ?? 'an empty list'}`
      : 'End-to-end tests: no, nothing here changes the editor',
  );
  console.log(`e2e=${lancer}`);
}

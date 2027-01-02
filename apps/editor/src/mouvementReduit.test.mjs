// Every prefers-reduced-motion: reduce block disables animation while keeping
// a static visual indicator of the state change.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const RACINE = path.dirname(fileURLToPath(import.meta.url));
const lire = (relatif) => readFileSync(path.join(RACINE, relatif), 'utf8');

function fichiersCss(dossier, liste = []) {
  for (const entree of readdirSync(dossier, { withFileTypes: true })) {
    const complet = path.join(dossier, entree.name);
    if (entree.isDirectory()) fichiersCss(complet, liste);
    else if (entree.name.endsWith('.css')) liste.push(path.relative(RACINE, complet));
  }
  return liste.sort();
}

function blocsMouvementReduit(css) {
  const blocs = [];
  const motif = /@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)\s*\{/g;
  for (const correspondance of css.matchAll(motif)) {
    let profondeur = 1;
    let i = correspondance.index + correspondance[0].length;
    const debut = i;
    while (i < css.length && profondeur > 0) {
      if (css[i] === '{') profondeur += 1;
      else if (css[i] === '}') profondeur -= 1;
      i += 1;
    }
    blocs.push(css.slice(debut, i - 1));
  }
  return blocs;
}

function regleBase(css, selecteur) {
  const sansMedia = css.replace(
    /@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)\s*\{[\s\S]*?\}\s*\}/g,
    '',
  );
  const debut = sansMedia.indexOf(`${selecteur} {`);
  assert.notEqual(debut, -1, `missing base rule for ${selecteur}`);
  return sansMedia.slice(debut, sansMedia.indexOf('}', debut));
}

test('all prefers-reduced-motion blocks preserve static state cues', () => {
  const fichiers = fichiersCss(RACINE).filter((f) => blocsMouvementReduit(lire(f)).length > 0);
  assert.deepEqual(fichiers, [
    'courbes/courbes.css',
    'reference/reference.css',
    'simulateur/simulateur.css',
  ]);

  // Jacdac event highlight: keyframes provide the only animated background, so
  // reduced motion restores the static background explicitly.
  const courbes = blocsMouvementReduit(lire('courbes/courbes.css')).join('\n');
  assert.match(courbes, /\.module-evenement\s*\{[^}]*animation:\s*none/s);
  assert.match(courbes, /\.module-evenement\s*\{[^}]*background:\s*var\(--accent-fond\)/s);

  // Simulator identification highlight: reduced motion restores the static background.
  const simulateur = blocsMouvementReduit(lire('simulateur/simulateur.css')).join('\n');
  assert.match(
    simulateur,
    /\.simu-appareil\[data-identifie\],\s*\.simu-module\[data-identifie\]\s*\{[^}]*animation:\s*none/s,
  );
  assert.match(
    simulateur,
    /\.simu-appareil\[data-identifie\],\s*\.simu-module\[data-identifie\]\s*\{[^}]*background:\s*var\(--accent-fond\)/s,
  );

  // Inserted code line: reduced motion stops the fade-out while the base rule
  // already sets the static background and left border highlight.
  const referenceCss = lire('reference/reference.css');
  const reference = blocsMouvementReduit(referenceCss).join('\n');
  assert.match(reference, /\.cm-ligne-ajoutee\.cm-line\s*\{[^}]*animation:\s*none/s);
  const baseAjoutee = regleBase(referenceCss, '.cm-ligne-ajoutee.cm-line');
  assert.match(baseAjoutee, /background:\s*var\(--ajout\)/);
  assert.match(baseAjoutee, /box-shadow:\s*inset\s+3px\s+0\s+var\(--accent\)/);
});

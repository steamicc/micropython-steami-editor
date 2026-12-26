// Garde du composant EssayerMicroPython : la page utilise la session unique du paquet
// @steamicc/board-connection (« Vérifier la pile radio » de PileRadio lit son état occupé).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('essayer-micropython/index.jsx utilise la session du module', () => {
  const source = readFileSync(new URL('./index.jsx', import.meta.url), 'utf8');
  assert.match(source, /const session = sessionMicroPython;/);
  assert.doesNotMatch(source, /creerSession\(/);
});

test('essayer-micropython/index.jsx : liens « Ouvrir dans … » dans les deux rendus', () => {
  const source = readFileSync(new URL('./index.jsx', import.meta.url), 'utf8');
  // Le nom lu par un lecteur d'écran est complet, hors de la phrase.
  assert.match(source, /aria-label=\{`Ouvrir dans \$\{nom\} \(nouvel onglet\)`\}/);
  assert.match(source, /lienEditeur\(/);
  // Barre de commandes (WebUSB) et rendu de secours (sans WebUSB, rendu serveur).
  assert.equal((source.match(/<OuvrirDans /g) || []).length, 2);
  // L'exemple et le projet traversent tous les étages : un oubli ne se voit que dans Chrome.
  for (const nom of ['exemple', 'projet']) {
    assert.match(source, new RegExp(`function Controles\\(\\{[^}]*\\b${nom},`), nom);
    assert.match(source, new RegExp(`function Secours\\(\\{[^}]*\\b${nom},`), nom);
    assert.match(source, new RegExp(`<ControlesOuRenvoi[^>]*\\b${nom}=\\{`), nom);
    assert.match(source, new RegExp(`\\b${nom}=\\{props\\.${nom}\\}`), nom);
  }
});

test('essayer-micropython/index.jsx : « Simuler » dans les deux affichages, pas au rendu serveur', () => {
  const source = readFileSync(new URL('./index.jsx', import.meta.url), 'utf8');
  assert.equal((source.match(/\{simuler\.bouton\}/g) || []).length, 2);
  // Le panneau est entre la barre et le programme.
  assert.equal((source.match(/\{simuler\.panneau\}\s*<BlocCode>/g) || []).length, 2);
  for (const affichage of ['Controles', 'Secours']) {
    assert.match(source, new RegExp(`function ${affichage}\\(\\{[^}]*\\bsimulation,`));
  }
  const [repli] = source.match(/fallback=\{[\s\S]*?<\/Secours>/);
  assert.doesNotMatch(repli, /simulation/);
  // Un seul programme à la fois.
  assert.match(source, /function lancer\(\) \{[^}]*fermerSimulation\(\);/);
});

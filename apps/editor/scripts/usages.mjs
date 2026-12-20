// Counts the examples of the catalogue that use each name after a dot, or import it: the
// order of the completion (src/reference/completion.mjs). The result is versioned, so that the
// order never changes without a review. Run it again when the pinned examples have changed a
// lot, after a build:
//
//   node scripts/usages.mjs
//
// compterUsages([code], api) -> { key: { name: number of programs } }, the most used first. key:
//   see cleUsages() in src/reference/completion.mjs; 'modules' for the modules imported.
import { python } from '@codemirror/lang-python';
import { EditorState } from '@codemirror/state';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { cleUsages } from '../src/reference/completion.mjs';
import { completerApi } from '../src/reference/micropython.mjs';
import { membres, modules } from '../src/reference/modele.mjs';
import { analyser, resoudre, resultatDe } from '../src/reference/portee.mjs';

const PUBLIC = new URL('../public/', import.meta.url);
const SORTIE = new URL('../src/reference/usages.json', import.meta.url);

const MODULES = 'modules';

// import a, b or from a import c: a and b. from a.const import c imports a too.
function estModule(noeud) {
  const avant = noeud.prevSibling.name;
  if (noeud.parent.firstChild.name === 'from') return avant === 'from';
  return avant === 'import' || avant === ',';
}

// The names of one program: [key, name], with repeats.
function* nomsUtilises(code, api) {
  const etat = EditorState.create({ doc: code, extensions: [python()] });
  const analyse = analyser(etat);
  const trouves = [];
  analyse.arbre.iterate({
    enter({ name, node }) {
      if (name === 'PropertyName' && node.parent.name === 'MemberExpression') {
        const cle = cleUsages(api, resultatDe(analyse, api, node.parent.firstChild));
        if (cle) trouves.push([cle, analyse.lire(node)]);
      } else if (name === 'VariableName' && node.parent.name === 'ImportStatement') {
        const lu = resoudre(etat, analyse.depuis(node.from), api);
        if (lu?.membre && lu.classe === null) {
          trouves.push([cleUsages(api, { genre: 'module', module: lu.module }), lu.membre.nom]);
        }
        if (estModule(node)) trouves.push([MODULES, analyse.lire(node)]);
      }
    },
  });
  yield* trouves;
}

// The name must be in the API: a mistake of an example is not an advice.
function estConnu(api, cle, nom) {
  if (cle === MODULES) return modules(api).includes(nom);
  // A module may have a dot, bme280.const: the class is after the last one.
  const [, module, classe] = cle.match(/^module (.*)$/) ?? cle.match(/^\w+ (.*)\.([^.]*)$/);
  return membres(api, module || null, classe || null).some((m) => m.nom === nom);
}

export function compterUsages(programmes, api) {
  const usages = {};
  for (const code of programmes) {
    const uniques = new Set([...nomsUtilises(code, api)].map((paire) => paire.join('\n')));
    for (const [cle, nom] of [...uniques].map((u) => u.split('\n'))) {
      if (!estConnu(api, cle, nom)) continue;
      usages[cle] ??= {};
      usages[cle][nom] = (usages[cle][nom] ?? 0) + 1;
    }
  }
  const ranger = (table) =>
    Object.fromEntries(
      Object.entries(table).sort(([a, n], [b, m]) => m - n || (a < b ? -1 : Number(a > b))),
    );
  return Object.fromEntries(
    Object.keys(usages)
      .sort()
      .map((cle) => [cle, ranger(usages[cle])]),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, PUBLIC), 'utf8'));
  const programmes = lire('exemples/index.json').exemples.map(
    ({ id }) => lire(`exemples/${id}.json`).fichiers.find((f) => f.nom === 'main.py').contenu,
  );
  const usages = compterUsages(programmes, completerApi(lire('reference/api.json')));
  writeFileSync(SORTIE, `${JSON.stringify(usages, null, 2)}\n`);
  console.log(`usages: ${programmes.length} examples counted`);
}

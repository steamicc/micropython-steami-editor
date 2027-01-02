// The types of the board, for any checker: { path: text }, files .pyi as Python defines them.
// micropython: pyright/micropython.json, read: the types of MicroPython; api: api.json. They
// give the signatures; src/reference/nomsDeLaCarte.mjs says what exists.
import { SANS_LISTE, aLaPlaceDe, etatDe, nomsDuModule } from '../src/reference/nomsDeLaCarte.mjs';

const SIMPLES = ['int', 'float', 'str', 'bool', 'bytes', 'None'];
// Any name is taken there.
const estOuvert = (api, module, classe = null) => etatDe(api, module, classe) !== 'complet';
const TOUT = 'def __getattr__(nom: str) -> Any: ...';
const cheminDe = (module) => `/typeshed/stdlib/${module}.pyi`;

function classe(nom, { methodes = {}, proprietes = [], constantes = [], types = {} }, ouverte) {
  const mere = /(Error|Exception)$/.test(nom) ? '(Exception)' : '';
  const retourDe = (methode) => {
    const retours = types[methode]?.retour ?? [];
    return retours.length === 1 && SIMPLES.includes(retours[0]) ? retours[0] : 'Any';
  };
  return [
    `class ${nom}${mere}:`,
    '    def __init__(self, *a: Any, **k: Any) -> None: ...',
    ...Object.keys(methodes).map(
      (m) => `    def ${m}(self, *a: Any, **k: Any) -> ${retourDe(m)}: ...`,
    ),
    ...[...proprietes, ...constantes].map((n) => `    ${n}: Any`),
    ...(ouverte ? ['    def __getattr__(self, nom: str) -> Any: ...'] : []),
  ];
}

function moduleDe(api, nom, { classes = {}, instances = {}, fonctions = {}, constantes = [] }) {
  const lignes = [
    'from typing import Any',
    ...Object.entries(classes).flatMap(([n, c]) => classe(n, c, estOuvert(api, nom, n))),
    ...Object.entries(instances ?? {}).flatMap(([n, c]) => [
      ...classe(`_${n}`, c, estOuvert(api, nom, n)),
      `${n}: _${n}`,
    ]),
    ...Object.keys(fonctions).map((n) => `def ${n}(*a: Any, **k: Any) -> Any: ...`),
    ...constantes.map((n) => `${n}: Any`),
    ...(estOuvert(api, nom) ? [TOUT] : []),
  ];
  return `${lignes.join('\n')}\n`;
}

// The types of the modules of our library.
function typesDeLaCarte(api) {
  const types = {};
  for (const nom of SANS_LISTE) types[cheminDe(nom)] = `from typing import Any\n${TOUT}\n`;
  for (const [nom, module] of Object.entries(api.modules)) {
    if (module.source === 'lib') types[cheminDe(nom)] = moduleDe(api, nom, module);
  }
  // FizziQ replaces the driver's logger. The API lists public names only, and the stub's
  // __getattr__ covers reads, so declare this writable module attribute explicitly.
  const jacdac = cheminDe('jacdac');
  if (types[jacdac]) types[jacdac] += '_say: Any\n';
  return types;
}

// The types of MicroPython declare names that only Python on a computer has: they would never be
// reported. Each one goes with its decorators and its body.
const PYTHON = '/typeshed/stdlib/builtins.pyi';
const DEFINITION = /^(?:@.*\n)*(?:class|def) (\w+)\b.*\n(?:(?:[ \t].*)?\n)*|^(\w+):.*\n/gm;
const sansAbsents = (texte) =>
  texte.replace(DEFINITION, (bloc, defini, donne) =>
    aLaPlaceDe(defini ?? donne) === undefined ? bloc : '',
  );

// The same for a module of MicroPython whose names are all known: the types are those of any board.
// The private names and the aliases of types stay: the others are written with them.
function duModuleComplet(texte, noms) {
  const types = new Set();
  const reste = texte.replace(DEFINITION, (bloc, defini, donne) => {
    const nom = defini ?? donne;
    types.add(nom);
    const interne = nom.startsWith('_') || /^\w+: TypeAlias\b/.test(bloc);
    return interne || noms.includes(nom) ? bloc : '';
  });
  const sansType = noms.filter((nom) => !types.has(nom));
  if (sansType.length === 0) return reste;
  return [reste, 'from typing import Any', ...sansType.map((nom) => `${nom}: Any`), ''].join('\n');
}

function modulesComplets(micropython, api) {
  const complets = Object.keys(api.modules)
    .filter((nom) => api.modules[nom].source === 'micropython' && etatDe(api, nom) === 'complet')
    .filter((nom) => micropython[cheminDe(nom)]);
  return Object.fromEntries(
    complets.map((nom) => {
      const chemin = cheminDe(nom);
      return [chemin, duModuleComplet(micropython[chemin], nomsDuModule(api, nom))];
    }),
  );
}

export const typesDe = (micropython, api) => ({
  ...micropython,
  ...modulesComplets(micropython, api),
  [PYTHON]: sansAbsents(micropython[PYTHON]),
  ...typesDeLaCarte(api),
});

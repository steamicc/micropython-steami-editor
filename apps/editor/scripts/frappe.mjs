// Types the examples of the catalogue letter by letter and looks at the list of the
// completion at each step: a finished program says what the student meant to write.
// Not a test: it finds where the list does not help, it judges nothing. Run by hand, and once a
// week by .github/workflows/completion.yml: compare the percentages, the examples change.
//
//   node scripts/frappe.mjs [--exemples=io/,ecran/] [--processus=3] [--sortie=file.json]
//     [--moities=1]
//
// It writes a report in Markdown; --sortie keeps every place looked at. The order after a dot
// and of the modules comes from these same examples (usages.mjs): --moities=1 learns it from one
// half of them to judge the other half, then the other way round. Only this says what a new program gets.
//
// Each program is typed twice: as it is, then without its imports at the top. There, the first
// time a name is needed, the list should offer it with its import: the tool accepts it, as
// the student would, and goes on with the program that comes out. When the list does not,
// the import is written by hand.
//
// It needs public/exemples and public/reference (npm run build). The text after the cursor
// is empty, as for a student who writes from the top to the bottom.
import { ensureSyntaxTree } from '@codemirror/language';
import { CompletionContext } from '@codemirror/autocomplete';
import { python } from '@codemirror/lang-python';
import { EditorState } from '@codemirror/state';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { completer, dejaEcrit, insertion } from '../src/reference/completion.mjs';
import { apiDuProjet } from '../src/reference/fichiers.mjs';
import { changementsImport } from '../src/reference/insertion.mjs';
import { completerApi } from '../src/reference/micropython.mjs';
import { compterUsages } from './usages.mjs';

const PUBLIC = new URL('../public/', import.meta.url);
const EPINGLAGE = new URL('../epinglage/', import.meta.url);
const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, PUBLIC), 'utf8'));
const LETTRE = /[\w\u00a1-\uffff]/;
const EN_VUE = 8; // rows that the list shows without scrolling

const extensions = [python()];
const etatA = (texte) =>
  EditorState.create({ doc: texte, selection: { anchor: texte.length }, extensions });

// The list as CodeMirror shows it (filterStrict), or null.
function liste(source, etat, explicite) {
  const { head } = etat.selection.main;
  const lu = source(new CompletionContext(etat, head, explicite));
  if (!lu) return null;
  const mot = etat.sliceDoc(lu.from, head);
  const note = (o) =>
    (o.label.startsWith(mot) ? 0 : -200) - (o.label === mot ? 0 : 100) + (o.boost ?? 0);
  const options = lu.options
    .filter((o) => o.label.toLowerCase().startsWith(mot.toLowerCase()))
    .sort(
      (a, b) => note(b) - note(a) || (a.sortText || a.label).localeCompare(b.sortText || b.label),
    );
  return options.length ? { from: lu.from, options } : null;
}

// The rank of what the program goes on with, or -1. Gesture.LEFT counts for Gesture.
function rang(code, l) {
  if (!l) return -1;
  return l.options.findIndex(({ label }) => {
    const fin = l.from + label.length;
    return (
      code.startsWith(label, l.from) && !(LETTRE.test(label.at(-1)) && LETTRE.test(code[fin] ?? ''))
    );
  });
}

// The words that a student types, with their place in the program.
function mots(code) {
  const trouves = [];
  const arbre = ensureSyntaxTree(etatA(code), code.length, 1e4);
  const CIBLES = {
    AssignStatement: (n, p) => {
      const egal = p.getChild('AssignOp');
      return egal && n.to <= egal.from;
    },
    ForStatement: (n, p) => n.to <= (p.getChild('in')?.from ?? 0),
    FunctionDefinition: () => true,
    ClassDefinition: () => true,
    ParamList: (n) => n.prevSibling?.name !== 'AssignOp',
  };
  const vus = new Set();
  arbre.iterate({
    enter(n) {
      if (n.name === 'Comment' || n.name === 'FormatString') return false;
      if (n.name === 'String') {
        const lu = code.slice(n.from, n.to);
        // A text that is one word: perhaps one of the values of a parameter.
        if (/^(['"])[\w]+\1$/.test(lu))
          trouves.push({ genre: 'texte', debut: n.from + 1, fin: n.to - 1 });
        return false;
      }
      const lu = code.slice(n.from, n.to);
      if (n.node.firstChild || !/^[A-Za-z_\u00a1-\uffff][\w\u00a1-\uffff]*$/.test(lu)) return true;
      const parent = n.node.parent;
      let genre = 'mot Python';
      if (n.name === 'PropertyName') genre = 'après un point';
      else if (n.name === 'VariableName') {
        genre = 'nom';
        let cible = n.node;
        while (cible.parent?.name === 'TupleExpression') cible = cible.parent;
        if (cible.parent && CIBLES[cible.parent.name]?.(cible, cible.parent)) genre = 'nom écrit';
        else if (parent.name === 'ArgList' && n.node.nextSibling?.name === 'AssignOp')
          genre = 'paramètre nommé';
        else if (parent.name === 'ImportStatement') genre = 'import';
        if (genre === 'nom écrit' && !vus.has(lu)) genre = 'nom nouveau';
        vus.add(lu);
      }
      trouves.push({ genre, debut: n.from, fin: n.to });
      return true;
    },
  });
  return trouves;
}

// The program without its imports at the top, and what they give: name -> { module, nom }.
// nom null: import module. Those in a try or with as stay.
function sansImports(code) {
  const arbre = ensureSyntaxTree(etatA(code), code.length, 1e4);
  const noms = new Map();
  let reste = '';
  let fait = 0;
  for (const n of arbre.topNode.getChildren('ImportStatement')) {
    const lu = code
      .slice(n.from, n.to)
      .replace(/#.*/g, '')
      .replace(/[()\\\n]/g, ' ');
    if (/\bas\b|\*/.test(lu)) continue;
    const [, module, liste] = lu.match(/^from\s+(\S+)\s+import\s+(.*)$/) ?? [];
    const dits = (liste ?? lu.replace(/^import\s+/, ''))
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean);
    for (const nom of dits) noms.set(nom, module ? { module, nom } : { module: nom, nom: null });
    reste += code.slice(fait, n.from);
    fait = code.indexOf('\n', n.to) + 1 || code.length;
  }
  reste += code.slice(fait);
  return { code: reste.replace(/\n{4,}/g, '\n\n\n'), noms };
}

const appliquer = (texte, ajouts) =>
  [...ajouts]
    .reverse()
    .reduce((t, { from, to = from, insert }) => t.slice(0, from) + insert + t.slice(to), texte);

// By hand: where the editor puts an import, or at the top.
function importerALaMain(code, position, { module, nom }) {
  const ajouts = changementsImport(code.slice(0, position), position, { module, nom });
  if (ajouts) return appliquer(code, ajouts);
  const entete = code.match(/^\s*(?:"""[^]*?"""\n+)?/)[0].length;
  const ligne = nom ? `from ${module} import ${nom}\n` : `import ${module}\n`;
  return code.slice(0, entete) + ligne + code.slice(entete);
}

function contexte(code, position) {
  const debut = code.lastIndexOf('\n', position - 1) + 1;
  const fin = code.indexOf('\n', position);
  return `${code.slice(debut, position).trimStart()}|${code.slice(position, fin < 0 ? undefined : fin)}`;
}

// imports: the names that are still to import, when the program has lost its imports.
function observer(source, id, depart, imports = null) {
  const releves = [];
  let code = depart;
  let decalage = 0; // what the imports have added above
  const a = (position, explicite) => liste(source, etatA(code.slice(0, position)), explicite);
  const noms = (l, n = 5) => l?.options.slice(0, n).map((o) => o.label) ?? null;
  for (const { genre, debut: de, fin: jusque } of mots(depart)) {
    const debut = de + decalage;
    const mot = code.slice(debut, jusque + decalage);
    const besoin = genre === 'nom' ? imports?.get(mot) : undefined;
    if (besoin) {
      imports.delete(mot);
      const releve = { id, genre: 'à importer', mot, ...besoin, ligne: contexte(code, debut) };
      Object.assign(releve, { offerte: null, rang: null, ailleurs: null, lettres: mot.length });
      let suite = null;
      for (let k = 0; k <= mot.length && !suite; k += 1) {
        // Ctrl+Space last: the student who sees nothing come.
        for (const explicite of k === mot.length ? [false, true] : [false]) {
          const etat = etatA(code.slice(0, debut + k));
          const l = liste(source, etat, explicite);
          const n = rang(code, l);
          if (n < 0) continue;
          const option = l.options[n];
          if (!option.importe) continue;
          if (option.importe.module !== besoin.module) releve.ailleurs = option.importe.module;
          const { changes } = insertion(etat, option, l.from, debut + k);
          const ajouts = [changes].flat().slice(0, -1);
          Object.assign(releve, { offerte: k, rang: n, explicite, ajoute: ajouts.length > 0 });
          if (ajouts.length > 0) suite = appliquer(code, ajouts);
          break;
        }
      }
      releves.push(releve);
      suite ??= importerALaMain(code, debut, besoin);
      decalage += suite.length - code.length;
      code = suite;
      continue;
    }
    if (imports) continue;
    const r = { id, genre, mot, ligne: contexte(code, debut), lettres: mot.length };
    // ouverte: letters typed when the list opens; offerte: when it has the word; tete: when
    // Enter gives it. deTrop: letters typed under a list that does not have it.
    Object.assign(r, { ouverte: null, offerte: null, rang: null, tete: null, deTrop: 0 });
    for (let k = 0; k < mot.length; k += 1) {
      const l = a(debut + k, false);
      if (!l) continue;
      const n = rang(code, l);
      r.ouverte ??= k;
      if (n < 0) {
        r.deTrop += 1;
        r.autres ??= noms(l);
        continue;
      }
      if (r.offerte === null) Object.assign(r, { offerte: k, rang: n, devant: noms(l, n) });
      if (n === 0) r.tete ??= k;
    }
    // Asked with Ctrl+Space before the first letter: what a lost student does.
    const demandee = a(debut, true);
    r.demande = demandee ? rang(code, demandee) : null;
    if (r.demande !== 0) r.demandee = noms(demandee, EN_VUE);
    releves.push(r);
  }
  if (imports) {
    releves.push({ id, genre: 'programme', code, oublies: [...imports.keys()] });
    return releves;
  }
  // Enter at the end of a line, Tab never: a list still open writes something else.
  for (let i = code.indexOf('\n'); i >= 0; i = code.indexOf('\n', i + 1)) {
    if (!code.slice(code.lastIndexOf('\n', i - 1) + 1, i).trim()) continue;
    releves.push({ id, genre: 'ligne' });
    const etat = etatA(code.slice(0, i));
    const l = liste(source, etat, false);
    if (l && !dejaEcrit(etat, l.options[0], { entree: true })) {
      releves.push({ id, genre: 'entrée', mot: noms(l, 1)[0], ligne: contexte(code, i) });
    }
  }
  return releves;
}

// ---- The report, in Markdown.

function rapport(releves, total) {
  const de = (genre) => releves.filter((r) => r.genre === genre);
  const part = (n, sur) => `${sur ? Math.round((100 * n) / sur) : 0} %`;
  const version = (nom) => JSON.parse(readFileSync(new URL(nom, EPINGLAGE), 'utf8')).version;
  const lignes = [
    `# ${total} programs typed`,
    '',
    `Examples ${version('exemples.json')}, library ${version('firmware.json')}.`,
    '',
  ];
  lignes.push('| word | places | offered while typing | first in the list | 8 or more above |');
  lignes.push('| --- | --- | --- | --- | --- |');
  for (const genre of ['nom', 'après un point', 'paramètre nommé', 'mot Python', 'import']) {
    const tous = de(genre);
    const combien = (garde) => part(tous.filter(garde).length, tous.length);
    lignes.push(
      `| ${genre} | ${tous.length} | ${combien((r) => r.offerte !== null)} | ` +
        `${combien((r) => r.rang === 0)} | ${combien((r) => r.rang >= EN_VUE)} |`,
    );
  }
  // The cases of one kind, the most frequent first, with a line of code.
  function cas(titre, choisis, tous, cle, dit = () => '') {
    const groupes = Map.groupBy(choisis, cle);
    const combien = `${part(choisis.length, tous.length)} (${choisis.length} of ${tous.length})`;
    lignes.push('', `## ${titre}: ${combien}`, '');
    const tries = [...groupes].sort((a, b) => b[1].length - a[1].length);
    for (const [nom, [premier, ...autres]] of tries.slice(0, 20)) {
      const ligne = premier.ligne.length > 90 ? `${premier.ligne.slice(0, 90)}…` : premier.ligne;
      lignes.push(`- ${autres.length + 1} × ${nom}${dit(premier)}: \`${ligne}\` (${premier.id})`);
    }
  }
  const jamais = (r) => r.offerte === null && (r.demande ?? -1) < 0;
  const imports = de('à importer');
  cas(
    'Never offered with its import',
    imports.filter((r) => r.offerte === null),
    imports,
    (r) => (r.nom ? `${r.module}.${r.nom}` : r.module),
  );
  cas(
    'Offered with the import of another module',
    imports.filter((r) => r.ailleurs),
    imports,
    (r) => `${r.mot} of ${r.ailleurs}`,
  );
  const points = de('après un point');
  cas('After a dot, never offered', points.filter(jamais), points, (r) => r.mot);
  cas(
    'After a dot, too low in the list',
    points.filter((r) => r.rang >= EN_VUE),
    points,
    (r) => r.mot,
    (r) => ` (row ${r.rang + 1})`,
  );
  cas(
    'Name never offered',
    de('nom').filter((r) => r.lettres > 1 && jamais(r)),
    de('nom'),
    (r) => r.mot,
  );
  cas(
    'Word of Python never offered',
    de('mot Python').filter(jamais),
    de('mot Python'),
    (r) => r.mot,
  );
  cas(
    'New name of the student under a list that does not have it',
    de('nom nouveau').filter((r) => r.deTrop > 1),
    de('nom nouveau'),
    (r) => r.autres.slice(0, 2).join(', '),
  );
  // Of the lines that are not empty.
  cas('Enter at the end of a line would write', de('entrée'), de('ligne'), (r) => r.mot);
  return lignes.join('\n');
}

if (!isMainThread) {
  const api = completerApi(lire('reference/api.json'));
  parentPort.on('message', ({ id, code, fichiers, moitie }) => {
    const source = completer(apiDuProjet(api, fichiers, 'main.py'), workerData.usages[moitie]);
    parentPort.postMessage([
      ...observer(source, id, code),
      ...observer(source, id, ...Object.values(sansImports(code))),
    ]);
  });
} else {
  const reglages = Object.fromEntries(
    process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')),
  );
  const debuts = reglages.exemples?.split(',') ?? [''];
  const programmes = lire('exemples/index.json')
    .exemples.filter(({ id }) => debuts.some((d) => id.startsWith(d)))
    .map(({ id }, i) => {
      const { fichiers } = lire(`exemples/${id}.json`);
      const code = fichiers.find((f) => f.nom === 'main.py').contenu;
      return { id, code, fichiers, moitie: reglages.moities ? i % 2 : 0 };
    })
    .sort((a, b) => b.code.length - a.code.length);
  // The half of a program gives the table learnt from the other one.
  const usages = reglages.moities
    ? [1, 0].map((autre) =>
        compterUsages(
          programmes.filter((p) => p.moitie === autre).map((p) => p.code),
          completerApi(lire('reference/api.json')),
        ),
      )
    : [lire('../src/reference/usages.json')];
  const total = programmes.length;
  const releves = [];
  await Promise.all(
    Array.from({ length: Number(reglages.processus ?? 3) }, async () => {
      const ouvrier = new Worker(fileURLToPath(import.meta.url), { workerData: { usages } });
      for (let p = programmes.shift(); p; p = programmes.shift()) {
        releves.push(
          ...(await new Promise((oui, non) => {
            ouvrier.removeAllListeners();
            ouvrier.once('message', oui);
            ouvrier.once('error', non);
            ouvrier.postMessage(p);
          })),
        );
      }
      await ouvrier.terminate();
    }),
  );
  if (reglages.sortie) writeFileSync(reglages.sortie, JSON.stringify(releves));
  console.log(rapport(releves, total));
}

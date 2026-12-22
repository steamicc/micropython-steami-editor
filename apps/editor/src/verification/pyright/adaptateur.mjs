// Pyright, behind the interface that any checker has (../moteurDeVerification.mjs). All that is
// about it is in this folder, in scripts/pyright.mjs and in apps/editor/pyright/.
//
// adaptateurPyright({ creerWorker }) -> demarrer. creerWorker(): a Worker of pyright.worker.js.
//
// Pyright is a language server (LSP) in a worker, which asks for a second one. The files are
// in /src/.
import { DE_NOMS } from '../constats.mjs';
import { sorteDe } from './codes.mjs';
import { REGLAGES } from './reglages.mjs';

const RACINE = 'file:///src/';
const uriDe = (nom) => RACINE + encodeURIComponent(nom);
// Pyright would take its names in the place of those of Python.
const estLu = (nom) => nom.endsWith('.py') && nom !== '__builtins__.py';

const ERREUR = 1; // DiagnosticSeverity

// Reads the types that most programs use, before the first request.
const ECHAUFFEMENT = { nom: '_.py', contenu: 'import machine, steami, time\nprint(1)\n' };

const CAPACITES = {
  textDocument: {
    // Asked, not pushed: the answer comes at once.
    diagnostic: { dynamicRegistration: false },
    publishDiagnostics: { versionSupport: true },
  },
  workspace: { configuration: true, workspaceFolders: true },
};

// In our words, the errors that Pyright gives in lines and columns.
function lireConstats(contenu, elements) {
  const debuts = [0];
  for (const { index, 0: fin } of contenu.matchAll(/\r\n?|\n/g)) debuts.push(index + fin.length);
  const position = ({ line, character }) =>
    Math.min((debuts[line] ?? contenu.length) + character, contenu.length);
  return elements
    .filter(({ severity }) => severity === ERREUR)
    .flatMap(({ message, code: regle, range }) => {
      const [code, nom] = message.split('\n')[0].split('|');
      const sorte = sorteDe(code, regle);
      if (sorte === null) return [];
      const lieu = { de: position(range.start), a: position(range.end) };
      return [{ sorte, ...lieu, ...(DE_NOMS.includes(sorte) && { nom }) }];
    });
}

// One Pyright: its two workers, and the files that it has.
function demarrer({ creerWorker, types, surPanne }) {
  const workers = [];
  const attendus = new Map(); // id -> resolve
  const poses = new Map(); // name -> text
  let id = 0;
  let version = 0;

  function ajouter() {
    const worker = creerWorker();
    workers.push(worker);
    worker.addEventListener('error', surPanne);
    worker.addEventListener('messageerror', surPanne);
    return worker;
  }
  const principal = ajouter();
  const envoyer = (message) => principal.postMessage({ jsonrpc: '2.0', ...message });
  const dire = (method, params) => envoyer({ method, params });
  const demander = (method, params) =>
    new Promise((resolve) => {
      id += 1;
      attendus.set(id, resolve);
      envoyer({ id, method, params });
    });

  principal.addEventListener('message', ({ data }) => {
    if (data?.type === 'browser/newWorker') {
      const { initialData, port } = data;
      ajouter().postMessage({ type: 'browser/boot', mode: 'background', initialData, port }, [
        port,
      ]);
    } else if (data?.method && data.id !== undefined) {
      const { method, params } = data;
      const result = method === 'workspace/configuration' ? params.items.map(() => ({})) : null;
      envoyer({ id: data.id, result });
    } else if (attendus.has(data?.id)) {
      const resolve = attendus.get(data.id);
      attendus.delete(data.id);
      resolve(data.result);
    }
  });

  function poser(nom, contenu) {
    if (poses.get(nom) === contenu) return;
    const uri = uriDe(nom);
    version += 1;
    if (poses.has(nom)) {
      dire('textDocument/didChange', {
        textDocument: { uri, version },
        contentChanges: [{ text: contenu }],
      });
    } else {
      dire('pyright/createFile', { uri, kind: 'create' });
      dire('textDocument/didOpen', {
        textDocument: { uri, languageId: 'python', version, text: contenu },
      });
    }
    poses.set(nom, contenu);
  }

  function retirer(nom) {
    const uri = uriDe(nom);
    dire('textDocument/didClose', { textDocument: { uri } });
    dire('pyright/deleteFile', { uri, kind: 'delete' });
    poses.delete(nom);
  }

  // Null when Pyright refuses to say.
  async function analyser({ nom, contenu, fichiers }) {
    const projet = new Map(fichiers.filter((f) => estLu(f.nom)).map((f) => [f.nom, f.contenu]));
    projet.set(nom, contenu);
    for (const pose of [...poses.keys()]) if (!projet.has(pose)) retirer(pose);
    for (const [n, texte] of projet) poser(n, texte);
    const reponse = await demander('textDocument/diagnostic', {
      textDocument: { uri: uriDe(nom) },
    });
    return reponse ? lireConstats(contenu, reponse.items ?? []) : null;
  }

  async function preparer() {
    principal.postMessage({ type: 'browser/boot', mode: 'foreground' });
    await demander('initialize', {
      processId: null,
      rootUri: RACINE,
      workspaceFolders: [{ name: 'src', uri: RACINE }],
      capabilities: CAPACITES,
      initializationOptions: {
        files: { ...types, '/src/pyrightconfig.json': JSON.stringify(REGLAGES) },
      },
    });
    dire('initialized', {});
    await analyser({ ...ECHAUFFEMENT, fichiers: [] });
  }

  return {
    preparer,
    analyser,
    arreter() {
      for (const worker of workers) worker.terminate();
    },
  };
}

export const adaptateurPyright =
  ({ creerWorker }) =>
  ({ types, surPanne }) =>
    demarrer({ creerWorker, types, surPanne });

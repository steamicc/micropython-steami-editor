// The client of Pyright, on the page: asks what it says of a file of the project.
// creerWorker(): a Worker of pyright.worker.js; lireTypes(): promise of its files, { path:
// text }; surPret(): it is ready, after a request that could not wait for it; delaiMs: what an
// answer may take; delaiChargementMs: what it may take to get ready.
//
// analyser({ nom, contenu, fichiers }) -> [{ code, valeurs, regle, existe, de, a }], the errors in the
//   order of Pyright; or null: no checker (not loaded, failed, too slow), or a more recent
//   request took the place. nom, contenu: the file; fichiers: [{ nom, contenu }], those of its
//   project, itself or not. code, valeurs: « symbolIsUndefined », ['pritn'] (pyright/README.md);
//   regle: null for a syntax error; existe: some type has the name valeurs[0]; de, a: positions in contenu.
// reessayer(): after a failure of loading, tries again (the page is online again).
// arreter(): ends it.
//
// Pyright is a language server (LSP) in a worker, which asks for a second one. The files are
// in /src/.
const RACINE = 'file:///src/';
const uriDe = (nom) => RACINE + encodeURIComponent(nom);
// Pyright would take its names in the place of those of Python.
const estLu = (nom) => nom.endsWith('.py') && nom !== '__builtins__.py';

const ERREUR = 1; // DiagnosticSeverity

// Too slow this many times running, on texts of a usual length: this computer cannot.
const LENTEURS_MAX = 2;
const LONGUEUR_USUELLE = 20_000;
// Reads the types that most programs use, before the first request.
const ECHAUFFEMENT = { nom: '_.py', contenu: 'import machine, steami, time\nprint(1)\n' };

const NOM_DE_TYPE = /^\s*(?:(?:async\s+)?(?:def|class)\s+(\w+)|(\w+)\s*[:=])/gm;
// All the names that the types give, to a class or to a module.
function nomsDesTypes(types) {
  const noms = new Set();
  for (const [chemin, texte] of Object.entries(types)) {
    if (!chemin.endsWith('.pyi')) continue;
    for (const [, defini, donne] of texte.matchAll(NOM_DE_TYPE)) noms.add(defini ?? donne);
  }
  return noms;
}

const CAPACITES = {
  textDocument: {
    // Asked, not pushed: the answer comes at once.
    diagnostic: { dynamicRegistration: false },
    publishDiagnostics: { versionSupport: true },
  },
  workspace: { configuration: true, workspaceFolders: true },
};

function lireErreurs(contenu, elements, noms) {
  const debuts = [0];
  for (const { index, 0: fin } of contenu.matchAll(/\r\n?|\n/g)) debuts.push(index + fin.length);
  const position = ({ line, character }) =>
    Math.min((debuts[line] ?? contenu.length) + character, contenu.length);
  return elements
    .filter(({ severity }) => severity === ERREUR)
    .map(({ message, code, range }) => {
      const [cle, ...valeurs] = message.split('\n')[0].split('|');
      return {
        code: cle,
        valeurs,
        regle: code ?? null,
        existe: noms.has(valeurs[0]),
        de: position(range.start),
        a: position(range.end),
      };
    });
}

// One Pyright: its two workers, and the files that it has.
function demarrer({ creerWorker, types, surPanne }) {
  const workers = [];
  const attendus = new Map(); // id -> resolve
  const poses = new Map(); // name -> text
  const noms = nomsDesTypes(types);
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

  // Promise of the errors of this file, or null when Pyright refuses to say.
  async function analyser({ nom, contenu, fichiers }) {
    const projet = new Map(fichiers.filter((f) => estLu(f.nom)).map((f) => [f.nom, f.contenu]));
    projet.set(nom, contenu);
    for (const pose of [...poses.keys()]) if (!projet.has(pose)) retirer(pose);
    for (const [n, texte] of projet) poser(n, texte);
    const reponse = await demander('textDocument/diagnostic', {
      textDocument: { uri: uriDe(nom) },
    });
    return reponse ? lireErreurs(contenu, reponse.items ?? [], noms) : null;
  }

  async function preparer() {
    principal.postMessage({ type: 'browser/boot', mode: 'foreground' });
    await demander('initialize', {
      processId: null,
      rootUri: RACINE,
      workspaceFolders: [{ name: 'src', uri: RACINE }],
      capabilities: CAPACITES,
      initializationOptions: { files: types },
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

export function creerPyright({
  creerWorker,
  lireTypes,
  surPret = () => {},
  delaiMs = 2000,
  delaiChargementMs = 120_000,
}) {
  let etat = 'absent'; // absent, chargement, pret, echec, or abandon: never again
  let serveur = null;
  let generation = 0; // of the server: what comes from an older one is dropped
  let minuteurChargement = null;
  let enVol = null; // { resolve, minuteur, longueur }: its answer is awaited even when replaced
  let suivante = null; // { demande, resolve, minuteur }: the latest, not sent yet
  let manquee = false; // a request could not wait for the end of the loading
  let lenteurs = 0;
  let longueurMax = Infinity; // of the texts that it can read in time

  function repondreSuivante(valeur) {
    clearTimeout(suivante?.minuteur);
    suivante?.resolve(valeur);
    suivante = null;
  }

  // Ends the server, and answers null to the request in flight.
  function terminer(nouvelEtat) {
    generation += 1;
    clearTimeout(minuteurChargement);
    serveur?.arreter();
    serveur = null;
    etat = nouvelEtat;
    clearTimeout(enVol?.minuteur);
    enVol?.resolve(null);
    enVol = null;
  }

  function echouer() {
    terminer('echec');
    repondreSuivante(null);
  }

  // Too slow, or broken, with a text of this length: a new server, which says when it is ready.
  function relancer(longueur) {
    if (longueur > LONGUEUR_USUELLE) longueurMax = Math.min(longueurMax, longueur);
    else lenteurs += 1;
    const fini = lenteurs >= LENTEURS_MAX;
    terminer(fini ? 'abandon' : 'absent');
    if (fini) return repondreSuivante(null);
    manquee = true;
    charger();
  }

  async function charger() {
    etat = 'chargement';
    generation += 1;
    const mienne = generation;
    minuteurChargement = setTimeout(echouer, delaiChargementMs);
    try {
      const types = await lireTypes();
      if (mienne !== generation) return;
      const surPanne = () => {
        if (mienne !== generation) return;
        if (etat === 'chargement') echouer();
        else relancer(enVol?.longueur ?? 0);
      };
      serveur = demarrer({ creerWorker, types, surPanne });
      await serveur.preparer();
    } catch {
      if (mienne === generation) echouer();
      return;
    }
    if (mienne !== generation) return;
    clearTimeout(minuteurChargement);
    etat = 'pret';
    avancer();
    if (manquee) surPret();
    manquee = false;
  }

  async function avancer() {
    if (etat !== 'pret' || enVol || !suivante) return;
    const { demande, resolve, minuteur: attente } = suivante;
    suivante = null;
    clearTimeout(attente);
    const { length: longueur } = demande.contenu;
    const minuteur = setTimeout(() => relancer(longueur), delaiMs);
    const mienne = { resolve, minuteur, longueur };
    enVol = mienne;
    const erreurs = await serveur.analyser(demande);
    if (enVol !== mienne) return;
    clearTimeout(minuteur);
    enVol = null;
    lenteurs = 0;
    mienne.resolve(erreurs);
    avancer();
  }

  function analyser(demande) {
    return new Promise((resolve) => {
      if (etat === 'echec' || etat === 'abandon') return resolve(null);
      repondreSuivante(null);
      if (demande.contenu.length >= longueurMax) return resolve(null);
      if (enVol) {
        enVol.resolve(null);
        enVol.resolve = () => {};
      }
      suivante = { demande, resolve, minuteur: null };
      if (etat === 'absent') charger();
      if (etat === 'chargement') {
        suivante.minuteur = setTimeout(() => {
          manquee = true;
          repondreSuivante(null);
        }, delaiMs);
      }
      avancer();
    });
  }

  function reessayer() {
    if (etat !== 'echec') return;
    manquee = true;
    charger();
  }

  return {
    analyser,
    reessayer,
    arreter() {
      terminer('absent');
      repondreSuivante(null);
    },
  };
}

// What runs beside an extension, in the worker of its room (piece.js): it makes the `api` that
// demarrer() receives, and tells the page what the extension asks for. A classic script, given
// to the worker as a text: no import. Its messages are in French: the author reads them.
//
// It is no wall. The extension shares its thread and may change everything here: the page
// trusts nothing that comes from it (controle.mjs). What an author may use is described in
// docs/interface.md of steamicc/steami-simulator-extensions; interface.json there and the test
// contrat.essai.mjs here keep the two in step.
//
// The radio, and what else ties a device to the board, comes from a connection that the extension
// asks for (branchements): each one has its part here, self.steamiBranchements[name], in a file of
// its own (harnais.radio.js, harnais.jacdac.js) put after this one. It is a function of { demander,
// dire, depart, outils, nom } that gives { api, recevoir }:
// - demander(action, champs): asks its part of the page (branchements/); the promise of the answer,
//   with the number n of the request;
// - dire(champs): tells it, without an answer; a failure stops the extension;
// - depart: what the page gives it at the start;
// - outils: fonction(fn, name), that refuses what is no function;
// - nom: that of the extension;
// - api: what demarrer() receives under its name; recevoir(message): what its part of the page sends.
(() => {
  // Of the interface: those that it runs (read by scripts/extensions.mjs too).
  const VERSIONS = [1, 2];

  // Of a control that changes again in the same turn, all controls together: beyond, each change is
  // sent, and an endless loop is still a flood.
  const REMPLACEMENTS_MAX = 64;
  // What the page brings the value of a control back to: put with another change, it would not see
  // the value of before.
  const BORNES = ['liste', 'min', 'max'];
  const estObjet = (champs) =>
    typeof champs === 'object' && champs !== null && !Array.isArray(champs);

  // The line of the extension is looked for in the stacks: V8 keeps 10 frames, and the harness may
  // have as many above it.
  if (Error.stackTraceLimit < 50) Error.stackTraceLimit = 50;

  // The first message: { code } and the port of the page.
  self.onmessage = async ({ data, ports: [port] }) => {
    self.onmessage = null;
    const { steamiBranchements } = self;
    const branches = new Map(); // name of a connection -> its { api, recevoir }
    let adresse = null; // of the module of the extension, as the stacks write it
    let fini = false;
    const actions = new Map(); // id of a control -> its function
    const valeurs = new Map(); // id of a control -> its value
    const suivis = new Map(); // name of a function of the program -> what listens to it
    const demandes = new Map(); // number -> { resolve, reject, erreur }
    let numero = 0;
    const listes = new Map(); // id of a control « choix » -> its options
    // The errors of a connection that is over: the board has left, it is no fault of the code.
    const finies = new WeakSet();

    function ligneDans(pile) {
      const debut = adresse === null ? -1 : String(pile).indexOf(`${adresse}:`);
      if (debut < 0) return null;
      const ligne = parseInt(String(pile).slice(debut + adresse.length + 1), 10);
      return Number.isInteger(ligne) ? ligne : null;
    }
    // ligne: where the extension calls, for a message that the page refuses.
    const dire = (type, champs = {}) => {
      const ligne = ligneDans(new Error().stack);
      envoyerChangements();
      if (!fini) port.postMessage({ type, ligne, ...champs });
    };
    // panneau.changer(): from the interface 2, those of one turn leave in one message at its end, or
    // before any other one. A control that changes again puts its fields with those of before.
    let parTour = false;
    const changements = new Map(); // id of a control -> { id, champs, ligne }
    let remplacements = 0;
    let finPrevue = false;
    function envoyerChangements() {
      if (changements.size === 0) return;
      const liste = [...changements.values()];
      changements.clear();
      if (!fini) port.postMessage({ type: 'changer', ligne: liste[0].ligne, changements: liste });
    }
    function grouper(id, champs, ligne) {
      if (!finPrevue) {
        finPrevue = true;
        queueMicrotask(() => {
          finPrevue = false;
          remplacements = 0;
          envoyerChangements();
        });
      }
      const avant = changements.get(id)?.champs;
      // A copy: the extension may write in its object before the message leaves.
      let suite = structuredClone(champs);
      if (changements.has(id)) {
        if (
          remplacements < REMPLACEMENTS_MAX &&
          estObjet(avant) &&
          estObjet(suite) &&
          !BORNES.some((nom) => nom in suite)
        ) {
          remplacements += 1;
          suite = { ...avant, ...suite };
        } else envoyerChangements();
      }
      changements.set(id, { id, champs: suite, ligne });
    }
    function echouer(e) {
      if (fini || finies.has(e)) return;
      const erreur = e !== null && typeof e === 'object' && 'message' in e ? e : null;
      const ligne = ligneDans(erreur?.stack) ?? erreur?.lineNumber ?? erreur?.line ?? null;
      dire('erreur', {
        message: erreur ? `${erreur.name}: ${erreur.message}` : String(e),
        ligne,
        // Chromium does not say where: the page looks for it.
        syntaxe: erreur instanceof SyntaxError && ligne === null,
      });
      fini = true;
    }
    self.addEventListener('error', (e) => {
      e.preventDefault();
      echouer(e.error ?? e.message);
    });
    self.addEventListener('unhandledrejection', (e) => {
      e.preventDefault();
      echouer(e.reason);
    });

    // The answer of the page: a promise. The error is made here, for its line.
    function demander(branchement, action, champs) {
      numero += 1;
      const n = numero;
      const demande = { erreur: new Error() };
      const reponse = new Promise((resolve, reject) => Object.assign(demande, { resolve, reject }));
      demandes.set(n, demande);
      dire(branchement, { action, n, ...champs });
      return Object.assign(reponse, { n });
    }

    function fonction(fn, nom) {
      if (typeof fn !== 'function') throw new TypeError(`${nom} : une fonction est attendue`);
      return fn;
    }
    function connu(id) {
      if (!valeurs.has(id)) throw new Error(`aucun contrôle « ${id} » dans le panneau`);
    }
    // The controls without their functions, which stay here.
    function sansActions(liste) {
      if (!Array.isArray(liste)) throw new TypeError('panneau.decrire : une liste est attendue');
      return liste.map(({ action, contenu, options, ...champs }) => {
        const { id, type } = champs;
        if (action !== undefined) actions.set(id, fonction(action, 'action'));
        if (id !== undefined) {
          const depart = {
            choix: '',
            champ: '',
            nombre: champs.min ?? 0,
            curseur: champs.min ?? 0,
            cadran: champs.min ?? 0,
          }[type];
          valeurs.set(id, type === 'groupe' ? Boolean(champs.ouvert) : (champs.valeur ?? depart));
          if (type === 'choix') choisir(id, champs.liste ?? []);
        }
        return {
          ...champs,
          ...(contenu !== undefined && { contenu: sansActions(contenu) }),
          ...(options !== undefined && { options: sansActions(options) }),
        };
      });
    }

    // Nothing is chosen when the value is not in the list, as the page does (controle.mjs).
    function choisir(id, liste) {
      listes.set(id, liste);
      if (![...liste].some((o) => o?.valeur === valeurs.get(id))) valeurs.set(id, '');
    }

    const api = {
      panneau: {
        decrire(liste) {
          actions.clear();
          valeurs.clear();
          listes.clear();
          dire('panneau', { controles: sansActions(liste) });
        },
        changer(id, champs) {
          connu(id);
          if (champs?.valeur !== undefined) valeurs.set(id, champs.valeur);
          if (listes.has(id)) choisir(id, champs?.liste ?? listes.get(id));
          const ligne = ligneDans(new Error().stack);
          if (parTour) grouper(id, champs, ligne);
          else dire('changer', { changements: [{ id, champs, ligne }] });
        },
        lire(id) {
          connu(id);
          return valeurs.get(id);
        },
        ajouter(id, message) {
          connu(id);
          dire('ajouter', { id, message });
        },
      },
      programme: {
        suivreAppel(nom, fn) {
          // One for each name: the last one given.
          suivis.set(nom, fonction(fn, 'programme.suivreAppel'));
          dire('suivre', { nom });
        },
      },
    };
    // departs: of the page, { name of a connection: what its part starts with }.
    let equiper;
    const equipe = new Promise((resolve) => (equiper = resolve));
    function brancher(departs, nomExtension) {
      for (const [nom, depart] of Object.entries(departs)) {
        const branche = steamiBranchements[nom]({
          // Bound: they add nothing to the stacks.
          demander: demander.bind(null, nom),
          dire: dire.bind(null, nom),
          depart,
          outils: { fonction },
          nom: nomExtension,
        });
        branches.set(nom, branche);
        api[nom] = branche.api;
      }
      Object.values(api).forEach(Object.freeze);
      return Object.freeze(api);
    }

    const recevoir = {
      ping: () => dire('vivant'),
      equiper: ({ departs }) => equiper(departs),
      appel: ({ nom, valeur }) => suivis.get(nom)?.(valeur),
      // finie: of a connection that is over.
      fait({ n, erreur, resultat, finie }) {
        const demande = demandes.get(n);
        demandes.delete(n);
        if (erreur === null) demande?.resolve(resultat);
        else if (demande) {
          if (finie) finies.add(demande.erreur);
          demande.reject(Object.assign(demande.erreur, { message: erreur }));
        }
      },
      async action({ id, valeur, n, vider }) {
        valeurs.set(id, valeur);
        const erreur = await actions.get(id)?.(valeur);
        const phrase = typeof erreur === 'string' ? erreur : null;
        if (vider && phrase === null && valeurs.get(id) === valeur) valeurs.set(id, '');
        dire('reponse', { n, erreur: phrase });
      },
    };
    port.onmessage = async ({ data: message }) => {
      try {
        const { branchement, type } = message;
        if (branchement) await branches.get(branchement)?.recevoir(message);
        else await recevoir[type]?.(message);
      } catch (e) {
        echouer(e);
      }
    };
    dire('ouverte');

    // importerExtension: that of the tests under Node, where a blob cannot be imported.
    const importer =
      self.importerExtension ??
      ((code) => {
        const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
        return { url, module: import(url) };
      });
    try {
      const { url, module } = importer(data.code);
      adresse = url;
      const { default: extension } = await module;
      if (typeof extension?.demarrer !== 'function') {
        throw new Error('le fichier doit finir par export default { interface, nom, demarrer }');
      }
      if (!VERSIONS.includes(extension.interface)) {
        throw new Error(
          `interface ${extension.interface} demandée par l’extension, l’éditeur lit les interfaces ${VERSIONS.join(' et ')}`,
        );
      }
      const { interface: version, nom, utile, branchements } = extension;
      parTour = version > 1;
      dire('pret', { nom, utile, interface: version, branchements });
      await extension.demarrer(brancher(await equipe, nom));
      dire('demarree');
    } catch (e) {
      echouer(e);
    }
  };
})();

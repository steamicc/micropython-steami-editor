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
// dire, grouper, depart, outils, nom } that gives { api, recevoir }:
// - demander(action, champs): asks its part of the page (branchements/); the promise of the answer,
//   with the number n of the request;
// - dire(champs): tells it, without an answer; a failure stops the extension;
// - grouper(action, options): the changes of a turn that it tells in one message (creerGroupe());
// - depart: what the page gives it at the start;
// - outils: fonction(fn, name), that refuses what is no function;
// - nom: that of the extension;
// - api: what demarrer() receives under its name; recevoir(message): what its part of the page sends.
(() => {
  // Of the interface: those that it runs (read by scripts/extensions.mjs too).
  const VERSIONS = [1, 2, 3];
  // The controls that came after the first ones: the version that has them.
  const VERSION_DE = { touche: 3, leds: 3 };

  // Of what changes again in the same turn, all controls together, and all registers: beyond, each
  // change is sent, and an endless loop is still a flood.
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
    let version = null; // of the interface, that the extension asks for
    // Of the controls of a panel: id -> their kind, their function, their value, and the options of
    // a « choix ».
    const panneauVide = () => ({
      types: new Map(),
      actions: new Map(),
      valeurs: new Map(),
      listes: new Map(),
    });
    let decrit = panneauVide();
    const suivis = new Map(); // name of a function of the program -> what listens to it
    const demandes = new Map(); // number -> { resolve, reject, erreur }
    let numero = 0;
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
      enAttente.forEach((groupe) => groupe.partir());
      if (!fini) port.postMessage({ type, ligne, ...champs });
    };
    // Changes of the same thing, of which the last one is enough: those of one turn leave in one
    // message at its end, or before any other one, { type, ...champs, changements: [{ ..., ligne }] }.
    // max: how many a message holds. dernierALaFin: one that comes again goes after the others,
    // instead of keeping its place.
    const groupes = [];
    const enAttente = new Set(); // those that have changes, the first one to have some first
    function creerGroupe(type, { champs = {}, max = Infinity, dernierALaFin = false } = {}) {
      const changements = new Map(); // key -> change
      let remplacements = 0;
      const groupe = {
        partir() {
          // The page may refuse a control, and then hears nothing more: the others leave before.
          if (groupe === duPanneau) {
            enAttente.forEach((autre) => autre !== groupe && autre.partir());
          }
          const liste = [...changements.values()];
          changements.clear();
          enAttente.delete(groupe);
          if (fini) return;
          port.postMessage({ type, ligne: liste[0].ligne, ...champs, changements: liste });
        },
        finirTour() {
          remplacements = 0;
        },
        // joindre(avant): this change put with the one that waits under this key, or null, when that
        // one must leave before.
        ajouter(cle, change, joindre = () => change) {
          prevoirFin();
          const ligne = ligneDans(new Error().stack);
          let suite = change;
          if (changements.has(cle)) {
            const jointe = remplacements < REMPLACEMENTS_MAX ? joindre(changements.get(cle)) : null;
            if (jointe) {
              remplacements += 1;
              suite = jointe;
              if (dernierALaFin) changements.delete(cle);
            } else groupe.partir();
          } else if (changements.size >= max) groupe.partir();
          changements.set(cle, { ...suite, ligne });
          enAttente.add(groupe);
        },
      };
      groupes.push(groupe);
      return groupe;
    }
    let finPrevue = false;
    function prevoirFin() {
      if (finPrevue) return;
      finPrevue = true;
      queueMicrotask(() => {
        finPrevue = false;
        enAttente.forEach((groupe) => groupe.partir());
        groupes.forEach((groupe) => groupe.finirTour());
      });
    }
    // panneau.changer(), from the interface 2. A control that changes again puts its fields with
    // those of before.
    let parTour = false;
    const duPanneau = creerGroupe('changer');
    function grouper(id, valeur) {
      // A copy: the extension may write in its object before the message leaves.
      const champs = structuredClone(valeur);
      duPanneau.ajouter(id, { id, champs }, ({ champs: avant }) =>
        estObjet(avant) && estObjet(champs) && !BORNES.some((nom) => nom in champs)
          ? { id, champs: { ...avant, ...champs } }
          : null,
      );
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
      if (!decrit.valeurs.has(id)) throw new Error(`aucun contrôle « ${id} » dans le panneau`);
    }
    // The controls without their functions, which stay here: in suite, the panel that comes.
    function sansActions(liste, suite) {
      if (!Array.isArray(liste)) throw new TypeError('panneau.decrire : une liste est attendue');
      return liste.map(({ action, contenu, options, ...champs }) => {
        const { id, type } = champs;
        if (Object.hasOwn(VERSION_DE, type) && version < VERSION_DE[type]) {
          const voulue = VERSION_DE[type];
          throw new Error(
            `le contrôle « ${type} » demande l’interface ${voulue} : écrire interface: ${voulue}`,
          );
        }
        if (action !== undefined) suite.actions.set(id, fonction(action, 'action'));
        if (id !== undefined) {
          const depart = {
            choix: '',
            champ: '',
            nombre: champs.min ?? 0,
            curseur: champs.min ?? 0,
            cadran: champs.min ?? 0,
            leds: new Uint8Array(0),
          }[type];
          let valeur = champs.valeur ?? depart;
          if (type === 'groupe') valeur = Boolean(champs.ouvert);
          if (type === 'touche') valeur = false; // the pupil presses it, nobody else
          suite.types.set(id, type);
          suite.valeurs.set(id, valeur);
          if (type === 'choix') choisir(suite, id, champs.liste ?? []);
        }
        return {
          ...champs,
          ...(contenu !== undefined && { contenu: sansActions(contenu, suite) }),
          ...(options !== undefined && { options: sansActions(options, suite) }),
        };
      });
    }

    // Nothing is chosen when the value is not in the list, as the page does (controle.mjs).
    function choisir({ listes, valeurs }, id, liste) {
      listes.set(id, liste);
      if (![...liste].some((o) => o?.valeur === valeurs.get(id))) valeurs.set(id, '');
    }

    // A held button stays held in the panel that comes, as in the page. When it is no longer there,
    // its release would be told to nobody: its function hears it now.
    function garderTenues({ types, actions, valeurs }, suite) {
      for (const [id, type] of types) {
        if (type !== 'touche' || !valeurs.get(id)) continue;
        if (suite.types.get(id) === 'touche') suite.valeurs.set(id, true);
        else {
          valeurs.set(id, false);
          actions.get(id)?.(false);
        }
      }
    }

    const api = {
      panneau: {
        decrire(liste) {
          const suite = panneauVide();
          const controles = sansActions(liste, suite);
          garderTenues(decrit, suite);
          decrit = suite;
          dire('panneau', { controles });
        },
        changer(id, champs) {
          connu(id);
          const { types, valeurs, listes } = decrit;
          // The page refuses the value of a held button.
          if (champs?.valeur !== undefined && types.get(id) !== 'touche') {
            valeurs.set(id, champs.valeur);
          }
          if (listes.has(id)) choisir(decrit, id, champs?.liste ?? listes.get(id));
          if (parTour) grouper(id, champs);
          else {
            const ligne = ligneDans(new Error().stack);
            dire('changer', { changements: [{ id, champs, ligne }] });
          }
        },
        lire(id) {
          connu(id);
          return decrit.valeurs.get(id);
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
          grouper: (action, options) => creerGroupe(nom, { ...options, champs: { action } }),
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
      // n: that of a ping whose answer the page waits for: all that it sent before has been heard.
      ping: ({ n }) => dire('vivant', { n }),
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
      // touche: of a held button, that may have gone, or been released, meanwhile.
      async action({ id, valeur, n, vider, touche }) {
        const { types, actions } = decrit;
        const estTouche = types.get(id) === 'touche';
        if (touche !== estTouche || (touche && decrit.valeurs.get(id) === valeur)) {
          dire('reponse', { n, erreur: null });
          return;
        }
        decrit.valeurs.set(id, valeur);
        const erreur = await actions.get(id)?.(valeur);
        const phrase = typeof erreur === 'string' ? erreur : null;
        // decrit: the function may have described another panel.
        if (vider && phrase === null && decrit.valeurs.get(id) === valeur) {
          decrit.valeurs.set(id, '');
        }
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
          `interface ${extension.interface} demandée par l’extension, l’éditeur lit les interfaces ${new Intl.ListFormat('fr').format(VERSIONS.map(String))}`,
        );
      }
      const { nom, utile, branchements } = extension;
      version = extension.interface;
      parTour = version > 1;
      dire('pret', { nom, utile, interface: version, branchements });
      await extension.demarrer(brancher(await equipe, nom));
      dire('demarree');
    } catch (e) {
      echouer(e);
    }
  };
})();

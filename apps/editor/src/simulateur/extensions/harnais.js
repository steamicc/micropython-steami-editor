// What runs beside an extension, in the worker of its room (piece.js): it makes the `api` that
// demarrer() receives, and tells the page what the extension asks for. A classic script, given
// to the worker as a text: no import. Its messages are in French: the author reads them.
//
// It is no wall. The extension shares its thread and may change everything here: the page
// trusts nothing that comes from it (controle.mjs). What an author may use is described in
// docs/interface.md of steamicc/steami-simulator-extensions; interface.json there and the test
// contrat.essai.mjs here keep the two in step.
(() => {
  const VERSION = 1;

  // The first message: { code, radio: { adresse, nom, adresseCarte } } and the port of the page.
  self.onmessage = async ({ data, ports: [port] }) => {
    self.onmessage = null;
    let adresse = null; // of the module of the extension, as the stacks write it
    let fini = false;
    const actions = new Map(); // id of a control -> its function
    const valeurs = new Map(); // id of a control -> its value
    const suivis = new Map(); // name of a function of the program -> what listens to it
    const demandes = new Map(); // number -> { resolve, reject, erreur }
    let numero = 0;
    let surAnnonce = null;

    function ligneDans(pile) {
      const debut = adresse === null ? -1 : String(pile).indexOf(`${adresse}:`);
      if (debut < 0) return null;
      const ligne = parseInt(String(pile).slice(debut + adresse.length + 1), 10);
      return Number.isInteger(ligne) ? ligne : null;
    }
    // ligne: where the extension calls, for a message that the page refuses.
    const dire = (type, champs = {}) => {
      if (!fini) port.postMessage({ type, ligne: ligneDans(new Error().stack), ...champs });
    };
    function echouer(e) {
      if (fini) return;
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
    const demander = (action, champs) =>
      new Promise((resolve, reject) => {
        numero += 1;
        demandes.set(numero, { resolve, reject, erreur: new Error() });
        dire('radio', { action, n: numero, ...champs });
      });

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
          const depart = { champ: '', nombre: champs.min ?? 0, curseur: champs.min ?? 0 }[type];
          valeurs.set(id, type === 'groupe' ? Boolean(champs.ouvert) : (champs.valeur ?? depart));
        }
        return {
          ...champs,
          ...(contenu !== undefined && { contenu: sansActions(contenu) }),
          ...(options !== undefined && { options: sansActions(options) }),
        };
      });
    }

    const api = {
      radio: {
        ...data.radio,
        annoncer: (donnees, { intervalle = 100, reponse = null } = {}) =>
          demander('annoncer', { donnees, intervalle, reponse }),
        arreterAnnonce: () => demander('arreterAnnonce'),
        scanner(fn, { reponses = false } = {}) {
          surAnnonce = fonction(fn, 'radio.scanner');
          return demander('scanner', { reponses });
        },
        arreterScan() {
          surAnnonce = null;
          return demander('arreterScan');
        },
      },
      panneau: {
        decrire(liste) {
          actions.clear();
          valeurs.clear();
          dire('panneau', { controles: sansActions(liste) });
        },
        changer(id, champs) {
          connu(id);
          if (champs?.valeur !== undefined) valeurs.set(id, champs.valeur);
          dire('changer', { id, champs });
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
    Object.values(api).forEach(Object.freeze);

    const recevoir = {
      ping: () => dire('vivant'),
      annonce: ({ annonce }) => surAnnonce?.(annonce),
      appel: ({ nom, valeur }) => suivis.get(nom)?.(valeur),
      fait({ n, erreur }) {
        const demande = demandes.get(n);
        demandes.delete(n);
        if (erreur === null) demande?.resolve();
        else if (demande) demande.reject(Object.assign(demande.erreur, { message: erreur }));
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
        await recevoir[message.type]?.(message);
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
      if (extension.interface !== VERSION) {
        throw new Error(
          `interface ${extension.interface} demandée par l’extension, l’éditeur a l’interface ${VERSION}`,
        );
      }
      dire('pret', { nom: extension.nom, utile: extension.utile });
      await extension.demarrer(Object.freeze(api));
    } catch (e) {
      echouer(e);
    }
  };
})();

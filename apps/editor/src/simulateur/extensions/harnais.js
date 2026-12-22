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

  // A name and a value in an advertisement, the frame of steami.Radio (lib/steami/README.md of
  // micropython-steami-lib): the name (0x09), then the value (0xff), an int16 or a text. The fake
  // api of the extensions does the same; interface.json holds the examples that both follow.
  const TRAME_MAX = 31;
  const ENTETES = 4; // the length and the type of the two fields
  const MARQUE_TEXTE = 0x02;
  const TYPES_NOM = [0x08, 0x09];
  const DONNEE = 0xff;

  function octetsDeValeur(valeur) {
    if (typeof valeur === 'string') {
      const texte = new TextEncoder().encode(valeur);
      // Three bytes at least: one or two would be a number.
      const octets = new Uint8Array(Math.max(3, texte.length + 1));
      octets[0] = MARQUE_TEXTE;
      octets.set(texte, 1);
      return octets;
    }
    const nombre = typeof valeur === 'boolean' ? Number(valeur) : valeur;
    if (typeof nombre !== 'number' || Number.isNaN(nombre)) {
      throw new Error(`une valeur à annoncer est un nombre ou un texte, pas ${valeur}`);
    }
    // As round() of Python: a half goes to the even number.
    const entier = Math.abs(nombre % 1) === 0.5 ? 2 * Math.round(nombre / 2) : Math.round(nombre);
    if (entier < -32768 || entier > 32767) {
      throw new Error(`${valeur} ne peut pas être annoncé : de -32768 à 32767.`);
    }
    return Uint8Array.of(entier & 0xff, (entier >> 8) & 0xff);
  }
  function trameDe(nom, valeur) {
    if (typeof nom !== 'string' || nom === '') {
      throw new Error('radio.annoncerValeur : donner un nom, puis une valeur');
    }
    const lettres = new TextEncoder().encode(nom);
    const octets = octetsDeValeur(valeur);
    if (ENTETES + lettres.length + octets.length > TRAME_MAX) {
      const texte = typeof valeur === 'string';
      const place = TRAME_MAX - ENTETES - (texte ? 1 : octets.length);
      const pris = lettres.length + (texte ? octets.length - 1 : 0);
      const quoi = texte ? 'le nom et le texte font' : 'le nom fait';
      throw new Error(
        `Trop long : ${quoi} ${pris} octets, ${place} au plus. Une lettre accentuée en prend 2.`,
      );
    }
    const nomme = [lettres.length + 1, 0x09, ...lettres];
    return Uint8Array.of(...nomme, octets.length + 1, DONNEE, ...octets);
  }

  const texteDe = (octets) => {
    try {
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(octets);
    } catch {
      return null;
    }
  };
  function valeurDans(octets) {
    if (!octets) return null;
    if (octets.length === 1) return (octets[0] << 24) >> 24;
    if (octets.length === 2) return ((octets[0] | (octets[1] << 8)) << 16) >> 16;
    if (octets.length < 3 || octets[0] !== MARQUE_TEXTE) return null;
    let fin = octets.length;
    while (fin > 1 && octets[fin - 1] === 0) fin -= 1;
    return texteDe(octets.subarray(1, fin));
  }
  // { nom, valeur } of any advertisement; nom null without one, valeur null as value() of
  // steami.Radio gives None.
  function lireTrame(trame) {
    let nom = null;
    let donnee = null;
    for (let i = 0; i + 1 < trame.length && trame[i] > 0; i += 1 + trame[i]) {
      const contenu = trame.subarray(i + 2, i + 1 + trame[i]);
      if (TYPES_NOM.includes(trame[i + 1])) nom = texteDe(contenu);
      else if (trame[i + 1] === DONNEE) donnee ??= contenu;
    }
    return { nom, valeur: valeurDans(donnee) };
  }

  // The turns of the radio, which cannot advertise and listen at once. Shorter than those of
  // steami.Radio (300 ms), and all random: with the same ones, a board and a device that talk at
  // the same moments did not hear each other for more than 3 s, 75 times an hour.
  const TOUR_MIN_MS = 80;
  const TOUR_MAX_MS = 200;
  const INTERVALLE_MS = 30;
  // A device silent for longer is heard as a new one: the age of steami.Radio.
  const SILENCE_MS = 3000;

  const MELANGE =
    'annoncerValeur() et ecouterValeurs() ne vont pas avec annoncer() et scanner() : arrêter les uns (arreterAnnonce(), arreterScan()) avant les autres.';

  // radio.annoncerValeur() and radio.ecouterValeurs(), above demander(action, champs), the
  // requests to the radio of the page. Each turn asks for a stop then for a start, without
  // waiting: the page takes them in order.
  function creerValeurs(demander, adresseCarte) {
    let trame = null; // what is announced
    let surValeur = null;
    let tour = null; // what the radio does: 'annonce', 'ecoute' or null
    let minuterie = null; // the end of the turn, when there are two
    let connexions = 0; // being made: no listening meanwhile
    const entendus = new Map(); // address -> { dit, t } of the last frame

    const annoncer = () =>
      demander('annoncer', { donnees: trame, intervalle: INTERVALLE_MS, reponse: null });
    function passer(suivant) {
      if (tour === 'annonce') demander('arreterAnnonce');
      if (tour === 'ecoute') demander('arreterScan');
      tour = suivant;
      if (tour === 'annonce') annoncer();
      if (tour === 'ecoute') demander('scanner', { reponses: false });
    }
    function ajuster() {
      const annonce = trame !== null;
      const ecoute = surValeur !== null && connexions === 0;
      const permis = { annonce, ecoute }[tour] ?? false;
      if (!permis) passer(annonce ? 'annonce' : ecoute ? 'ecoute' : null);
      if (annonce && ecoute) {
        // A new value does not make the turn longer.
        minuterie ??= setTimeout(
          () => {
            minuterie = null;
            passer(tour === 'annonce' ? 'ecoute' : 'annonce');
            ajuster();
          },
          TOUR_MIN_MS + Math.random() * (TOUR_MAX_MS - TOUR_MIN_MS),
        );
      } else {
        clearTimeout(minuterie);
        minuterie = null;
      }
    }

    return {
      get actives() {
        return trame !== null || surValeur !== null;
      },
      annoncer(nom, valeur) {
        const nouvelle = trameDe(nom, valeur);
        if (nouvelle.join() === trame?.join()) return;
        trame = nouvelle;
        if (tour === 'annonce') annoncer();
        else ajuster();
      },
      ecouter(fn) {
        surValeur = fn;
        entendus.clear();
        ajuster();
      },
      arreterAnnonce() {
        trame = null;
        ajuster();
      },
      arreterEcoute() {
        surValeur = null;
        ajuster();
      },
      // fn(): makes a connection.
      async pendant(fn) {
        connexions += 1;
        ajuster();
        try {
          return await fn();
        } finally {
          connexions -= 1;
          ajuster();
        }
      },
      // What the page hears. Told when something changes: a board repeats the same frame ten
      // times a second.
      entendre({ adresse, donnees, rssi }) {
        if (!surValeur) return;
        const { nom, valeur } = lireTrame(donnees);
        if (nom === null) return;
        const t = performance.now();
        const dit = JSON.stringify([nom, valeur, rssi]);
        const avant = entendus.get(adresse);
        entendus.set(adresse, { dit, t });
        if (avant?.dit === dit && t - avant.t <= SILENCE_MS) return;
        for (const [cle, vu] of entendus) if (t - vu.t > SILENCE_MS) entendus.delete(cle);
        surValeur({ nom, valeur, rssi, deLaCarte: adresse === adresseCarte });
      },
    };
  }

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
    // What annoncer() and scanner() have started: not with the values.
    const octets = { annonce: false, scan: false };
    const listes = new Map(); // id of a control « choix » -> its options
    const liens = new Map(); // number of a connection -> { fini, surDepart }
    const notifications = new Map(); // number of the request -> what listens to it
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
      if (!fini) port.postMessage({ type, ligne: ligneDans(new Error().stack), ...champs });
    };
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
    const demander = (action, champs) =>
      new Promise((resolve, reject) => {
        numero += 1;
        demandes.set(numero, { resolve, reject, erreur: new Error() });
        dire('radio', { action, n: numero, ...champs });
      });

    const parValeurs = creerValeurs(demander, data.radio.adresseCarte);
    function verifierSansOctets() {
      if (octets.annonce || octets.scan) throw new Error(MELANGE);
    }
    // quoi: 'annonce' or 'scan'. What was there stays when the radio refuses.
    async function demanderOctets(quoi, action, champs) {
      const avant = octets[quoi];
      octets[quoi] = true;
      try {
        await demander(action, champs);
      } catch (e) {
        octets[quoi] = avant;
        throw e;
      }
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

    // What radio.connecter() gives, from { lien, max, services } of the page.
    function lienDe(adresse, { lien, max, services }) {
      const etat = { fini: false, surDepart: null };
      liens.set(lien, etat);
      const demanderAuLien = (action, service, caracteristique, champs) =>
        demander(action, { lien, service, caracteristique, ...champs });
      return Object.freeze({
        adresse,
        services,
        lire: (service, caracteristique) => demanderAuLien('lire', service, caracteristique),
        async ecrire(service, caracteristique, octets, { reponse = null } = {}) {
          if (!(octets instanceof Uint8Array)) {
            throw new TypeError('lien.ecrire : un Uint8Array est attendu');
          }
          if (octets.length > max) {
            throw new Error(`Trop long : ${octets.length} octets, ${max} au plus.`);
          }
          await demanderAuLien('ecrire', service, caracteristique, { octets, reponse });
        },
        async suivre(service, caracteristique, fn) {
          fonction(fn, 'lien.suivre');
          const promesse = demanderAuLien('suivre', service, caracteristique);
          // Before the answer: the first value may come with it.
          const n = numero;
          notifications.set(n, fn);
          try {
            await promesse;
          } catch (e) {
            notifications.delete(n);
            throw e;
          }
        },
        surDepart(fn) {
          etat.surDepart = fonction(fn, 'lien.surDepart');
          if (etat.fini) queueMicrotask(fn);
        },
        async fermer() {
          liens.delete(lien);
          await demander('fermer', { lien });
        },
      });
    }

    const api = {
      radio: {
        ...data.radio,
        async annoncer(donnees, { intervalle = 100, reponse = null } = {}) {
          if (parValeurs.actives) throw new Error(MELANGE);
          await demanderOctets('annonce', 'annoncer', { donnees, intervalle, reponse });
        },
        annoncerValeur(nom, valeur) {
          verifierSansOctets();
          parValeurs.annoncer(nom, valeur);
        },
        async arreterAnnonce() {
          parValeurs.arreterAnnonce();
          octets.annonce = false;
          await demander('arreterAnnonce');
        },
        async scanner(fn, { reponses = false } = {}) {
          fonction(fn, 'radio.scanner');
          if (parValeurs.actives) throw new Error(MELANGE);
          surAnnonce = fn;
          await demanderOctets('scan', 'scanner', { reponses });
        },
        ecouterValeurs(fn) {
          fonction(fn, 'radio.ecouterValeurs');
          verifierSansOctets();
          parValeurs.ecouter(fn);
        },
        async arreterScan() {
          parValeurs.arreterEcoute();
          surAnnonce = null;
          octets.scan = false;
          await demander('arreterScan');
        },
        async connecter(adresse, { delai = 10_000 } = {}) {
          surAnnonce = null;
          octets.scan = false;
          const connexion = await parValeurs.pendant(() =>
            demander('connecter', { adresse, delai }),
          );
          return lienDe(adresse, connexion);
        },
      },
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
      annonce({ annonce }) {
        parValeurs.entendre(annonce);
        surAnnonce?.(annonce);
      },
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
      notification: ({ n, octets }) => notifications.get(n)?.(octets),
      depart({ lien }) {
        const etat = liens.get(lien);
        liens.delete(lien);
        if (!etat) return;
        etat.fini = true;
        etat.surDepart?.();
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

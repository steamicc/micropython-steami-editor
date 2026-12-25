// One device of an extension, as the page sees it: its room (piece.js), what its panel shows, and
// its connections: what it has of the board, its radio for one, which it only reaches through here.
// Every message of the room goes through controle.mjs first.
//
// A connection (branchements/) is { verifier, ouvrir }, its name being its key in appareils.mjs:
// - verifier(message): reads again what the extension asks for, or throws a Refus;
// - ouvrir({ envoyer }) gives { depart, recevoir, demarree, arreter, fermer }. envoyer(message): to
//   its part of the harness, which starts with depart, or with what this promise gives.
//   recevoir(asked): 0 once it is done, or a promise. demarree(), optional: demarrer() is over.
//   arreter(): the extension is stopped, or started again. fermer(): the device is removed.
// It is opened when the extension says that it asks for it, and kept when it is started again.
//
// The device is stopped, and says why (arret), when its code throws, when it does not answer
// any more (an endless loop), or when it sends what controle.mjs refuses. Its connections stay,
// silent, until it is started again or removed.
import { TEXTES_SIMULATEUR as TEXTES } from '../../textes/simulateur.fr.mjs';
import { argumentDe } from './appels.mjs';
import { ErreurConnexion } from './connexions.mjs';
import { Refus, aSaLigne, changerControle, creerDebit, ligneDe, lireMessage } from './controle.mjs';
import { refusDe, textesMontres, trouver } from './panneau.mjs';

// It is asked for a sign of life every PING_MS, and stopped after SILENCES of them without an
// answer. Counted, not timed: a computer that wakes up, or a hidden tab whose timers are
// slow, finds the answers waiting before the next one.
const PING_MS = 2000;
const SILENCES = 3;
// How long its worker may take to start.
const OUVERTURE_MS = 30_000;

export const MESSAGES_MAX = 50; // of a list
const SUIVIS_MAX = 10; // functions of the program: each one is looked for in its text

const T = TEXTES.simulateurExtensions;

// The controls whose value is kept when the device leaves, for the next one (reglages(), rendre()).
const REGLAGES = ['curseur', 'nombre', 'choix'];

// The panel with one control changed; the same one without it.
function remplacer(controles, id, changer) {
  let change = false;
  const suite = controles.map((c) => {
    if (c.id === id) {
      change = true;
      return Object.freeze(changer(c));
    }
    for (const cle of ['contenu', 'options']) {
      const dedans = c[cle] && remplacer(c[cle], id, changer);
      if (dedans && dedans !== c[cle]) {
        change = true;
        return Object.freeze({ ...c, [cle]: dedans });
      }
    }
    return c;
  });
  return change ? Object.freeze(suite) : controles;
}

// The held buttons that are held, as they are in the panel.
const tenues = (controles) =>
  controles.flatMap((c) =>
    c.type === 'touche' ? (c.valeur ? [c.id] : []) : tenues(c.contenu ?? c.options ?? []),
  );

const reglagesDe = (controles) =>
  controles.flatMap((c) =>
    REGLAGES.includes(c.type) ? [[c.id, c.valeur]] : reglagesDe(c.contenu ?? c.options ?? []),
  );

// branchements: the connections that it may ask for, { name: connection }. ouvrirPiece,
// ligneDeSyntaxe: those of piece.js. surChangement(): what the panel shows changed; planifier(fn):
// calls fn at the next image. surPret({ nom, utile, branchements }): what the extension says of
// itself, its connections being open.
export function creerAppareil({
  branchements,
  code,
  ouvrirPiece,
  ligneDeSyntaxe = async () => null,
  surChangement = () => {},
  planifier = (fn) => fn(),
  surPret = () => {},
  pingMs = PING_MS,
  ouvertureMs = OUVERTURE_MS,
}) {
  let piece = null;
  let essai = 0; // the number of the room: what comes from a former one is ignored
  let minuterie = null;
  let silences = 0;
  let etat = 'demarrage';
  let arret = null;
  let controles = Object.freeze([]);
  let erreurs = new Map(); // id -> the sentence shown under the control
  let messages = new Map(); // id of a list -> its messages
  let rang = 0;
  let fichiers = null;
  let suivis = new Map(); // name of a function of the program -> its argument, as last told
  let actions = new Map(); // number of an action -> { id, valeur, vider }
  let numero = 0;
  let pings = 0;
  const attendus = new Map(); // number of a ping -> what its answer resolves
  const ouverts = new Map(); // name -> the connection open
  let demarree;
  let enDemarrage;
  let resoudreDemarree;
  function finirDemarrage() {
    enDemarrage = false;
    resoudreDemarree();
  }

  // Once for all the messages of an image: drawn at each one, a slow page would take them
  // slower than creerDebit() counts, and never stop an extension that sends without a pause.
  let prevu = false;
  function redessiner() {
    if (prevu) return;
    prevu = true;
    planifier(() => {
      prevu = false;
      surChangement();
    });
  }

  function fermerPiece() {
    essai += 1;
    clearTimeout(minuterie);
    piece?.fermer();
    piece = null;
    ouverts.forEach((ouvert) => ouvert.arreter());
    attendus.forEach((resolve) => resolve());
    attendus.clear();
    finirDemarrage();
  }

  // cause: 'erreur', 'boucle', 'refus', 'ouverture' or 'chargement'. detail: for the author.
  function arreter(cause, detail = null, ligne = null) {
    fermerPiece();
    etat = 'arret';
    arret = Object.freeze({ cause, detail, ligne });
    surChangement();
  }

  function proteger(n, fn) {
    return (...args) => {
      if (n === essai) fn(...args);
    };
  }

  const envoyer = (message) => piece?.port.postMessage(message);

  // Those that a former code asked for, and that this one does not, are closed.
  function brancher(noms) {
    const inconnu = noms.find((nom) => !Object.hasOwn(branchements, nom));
    if (inconnu !== undefined) {
      throw new Refus(T.branchementInconnu(inconnu, Object.keys(branchements)));
    }
    for (const [nom, ouvert] of ouverts) {
      if (noms.includes(nom)) continue;
      ouvert.fermer();
      ouverts.delete(nom);
    }
    for (const nom of noms) {
      if (ouverts.has(nom)) continue;
      const sien = (message) => envoyer({ ...message, branchement: nom });
      ouverts.set(nom, branchements[nom].ouvrir({ envoyer: sien }));
    }
  }

  // What the extension starts with, once its connections have all of it.
  function equiper(noms) {
    Promise.all(noms.map(async (nom) => [nom, await ouverts.get(nom).depart])).then(
      proteger(essai, (departs) =>
        envoyer({ type: 'equiper', departs: Object.fromEntries(departs) }),
      ),
      proteger(essai, (e) => arreter('chargement', e.message)),
    );
  }

  // What the extension asks of a connection: answered by « fait », with the number of the request.
  // Without a number, nobody waits for the answer: a failure stops the device, as a Refus does.
  function demander({ type, ...demande }, ligne) {
    if (etat !== 'marche' || !ouverts.has(type)) throw new Refus(T.messageInattendu);
    const { n } = demande;
    const fait = proteger(essai, ({ erreur, ...champs }) => {
      if (n !== null) envoyer({ type: 'fait', n, erreur, ...champs });
      else if (erreur !== null) arreter('refus', erreur, ligne);
    });
    const resultat = ouverts.get(type).recevoir(demande);
    if (resultat === 0) {
      fait({ erreur: null });
      return;
    }
    resultat.then(
      (donne) => fait({ erreur: null, resultat: donne }),
      (e) => {
        if (!(e instanceof ErreurConnexion)) console.error(e);
        fait({ erreur: e.message, finie: Boolean(e.finie) });
      },
    );
  }

  function donnerAppels() {
    if (!fichiers) return;
    for (const [nom, avant] of suivis) {
      const valeur = argumentDe(fichiers, nom);
      if (avant && avant.valeur === valeur) continue;
      suivis.set(nom, { valeur });
      envoyer({ type: 'appel', nom, valeur });
    }
  }

  function controle(id, type) {
    const c = trouver(controles, id);
    if (!c || (type && c.type !== type)) {
      throw new Refus(type ? T.pasUnJournal(id) : T.controleInconnu(id));
    }
    return c;
  }

  const MESSAGES = {
    ouverte() {
      clearTimeout(minuterie);
      surveiller();
    },
    vivant({ n }) {
      silences = 0;
      attendus.get(n)?.();
      attendus.delete(n);
    },
    pret({ nom, utile, branchements: noms }) {
      // Once: the page writes it in its base.
      if (etat !== 'demarrage') throw new Refus(T.messageInattendu);
      brancher(noms);
      etat = 'marche';
      equiper(noms);
      surPret({ nom, utile, branchements: noms });
      redessiner();
    },
    demarree() {
      if (etat !== 'marche') throw new Refus(T.messageInattendu);
      ouverts.forEach((ouvert) => ouvert.demarree?.());
      finirDemarrage();
    },
    async erreur({ message, syntaxe }, ligne) {
      arreter('erreur', message, ligne);
      if (!syntaxe) return;
      const n = essai;
      const trouvee = await ligneDeSyntaxe(code);
      if (n !== essai || trouvee === null) return;
      arret = Object.freeze({ ...arret, ligne: trouvee });
      redessiner();
    },
    panneau(m) {
      // A button held stays so in the new panel. One that is no longer there is released: the
      // harness may not have heard yet that it was pressed.
      const avant = tenues(controles);
      controles = m.controles;
      for (const id of avant) {
        if (trouver(controles, id)?.type === 'touche') {
          controles = remplacer(controles, id, (c) => ({ ...c, valeur: true }));
        } else envoyerAction(id, false, { touche: true });
      }
      erreurs = new Map();
      messages = new Map();
      redessiner();
    },
    changer({ changements }) {
      for (const { id, champs, ligne } of changements) {
        aSaLigne(ligne, () => {
          controle(id);
          controles = remplacer(controles, id, (c) => changerControle(c, champs));
        });
      }
      redessiner();
    },
    ajouter({ id, message }) {
      controle(id, 'journal');
      const suite = [...(messages.get(id) ?? []), Object.freeze({ cle: rang++, ...message })];
      messages.set(id, Object.freeze(suite.slice(-MESSAGES_MAX)));
      redessiner();
    },
    suivre({ nom }) {
      if (suivis.has(nom)) return;
      if (suivis.size >= SUIVIS_MAX) throw new Refus(T.tropDeSuivis(SUIVIS_MAX));
      suivis.set(nom, null);
      donnerAppels();
    },
    reponse({ n, erreur }) {
      const action = actions.get(n);
      if (!action) return;
      actions.delete(n);
      const { id, valeur, vider } = action;
      if (erreur === null) erreurs.delete(id);
      else erreurs.set(id, erreur);
      if (vider && erreur === null && trouver(controles, id)?.valeur === valeur) {
        controles = remplacer(controles, id, (c) => ({ ...c, valeur: '' }));
      }
      redessiner();
    },
  };

  // vider: once its text is accepted. touche: of a held button, that another control may replace
  // while the message is on its way.
  function envoyerAction(id, valeur, { vider = false, touche = false }) {
    numero += 1;
    actions.set(numero, { id, valeur, vider });
    envoyer({ type: 'action', id, valeur, n: numero, vider, touche });
  }

  // A promise: the extension has heard all that was sent, and what it asked for then is done; or it
  // never will, the device being stopped, started again or removed.
  function attendreReponse() {
    pings += 1;
    const reponse = new Promise((resolve) => attendus.set(pings, resolve));
    envoyer({ type: 'ping', n: pings });
    return reponse;
  }

  function surveiller() {
    minuterie = setTimeout(
      proteger(essai, () => {
        if (silences >= SILENCES) {
          arreter('boucle');
          return;
        }
        silences += 1;
        envoyer({ type: 'ping' });
        surveiller();
      }),
      pingMs,
    );
  }

  function demarrer() {
    etat = 'demarrage';
    arret = null;
    controles = Object.freeze([]);
    erreurs = new Map();
    messages = new Map();
    suivis = new Map();
    actions = new Map();
    silences = 0;
    demarree = new Promise((resolve) => (resoudreDemarree = resolve));
    enDemarrage = true;
    const n = essai;
    piece = ouvrirPiece({ code });
    const debit = creerDebit();
    piece.port.onmessage = proteger(n, ({ data }) => {
      try {
        debit();
        const message = lireMessage(data, branchements);
        const { type } = message;
        if (Object.hasOwn(MESSAGES, type)) MESSAGES[type](message, ligneDe(data));
        else demander(message, ligneDe(data));
      } catch (e) {
        // Anything else is an error of the editor, that these messages brought: stopped too.
        if (!(e instanceof Refus)) console.error(e);
        arreter('refus', e.message, e.ligne ?? ligneDe(data));
      }
    });
    minuterie = setTimeout(
      proteger(n, () => arreter('ouverture')),
      ouvertureMs,
    );
  }

  // 'arret' when it does not run, else as refusDe() (panneau.mjs).
  const refus = (id, valeur) => (etat === 'marche' ? refusDe(controles, id, valeur) : 'arret');

  // By the pupil, of a control that takes this value (refusDe()).
  function donner({ id, type, bouton }, valeur) {
    if (valeur !== null) controles = remplacer(controles, id, (c) => ({ ...c, valeur }));
    envoyerAction(id, valeur, { vider: Boolean(bouton), touche: type === 'touche' });
    surChangement();
  }

  demarrer();

  return {
    // 'demarrage' (its code is not ready yet), 'marche' or 'arret'.
    get etat() {
      return etat;
    },
    get code() {
      return code;
    },
    // A promise: demarrer() is over, or will never be, the device being stopped, started again or
    // removed.
    get demarree() {
      return demarree;
    },
    // This promise is not there yet.
    get enDemarrage() {
      return enDemarrage;
    },
    // Of its radio, null as long as it has none.
    get adresse() {
      return ouverts.get('radio')?.depart.adresse ?? null;
    },
    // Its Jacdac modules, [{ cle, nom, branche, identifie }], stopped or not; and a button of the
    // pupil for one of them.
    get modules() {
      return ouverts.get('jacdac')?.modules ?? [];
    },
    brancherModule(cle, oui) {
      ouverts.get('jacdac')?.brancher(cle, oui);
    },
    // Why it is stopped, { cause, detail, ligne }, else null.
    get arret() {
      return arret;
    },
    // Its panel (lirePanneau() of controle.mjs). The same array as long as nothing changed.
    get controles() {
      return controles;
    },
    erreur: (id) => erreurs.get(id) ?? null,
    // [{ cle, de, texte, envoye }], the newest last, MESSAGES_MAX at most.
    messages: (id) => messages.get(id) ?? [],
    // The texts that the pupil reads in a control, [] when it is not shown.
    textes: (id) => textesMontres(controles, id, messages.get(id)),

    // Why agir() would do nothing, null when it would do it.
    refus,
    // By the pupil: a value written, a cursor moved, a button pressed (valeur null), one
    // held (true, then false), a group unfolded, a field sent with its button, which empties it
    // once its text is accepted. What the panel does not let them do is refused: gives why, else
    // null.
    agir(id, valeur) {
      const raison = refus(id, valeur);
      if (raison) return raison;
      const c = trouver(controles, id);
      if (c.type === 'touche' && valeur === c.valeur) return null; // told already
      donner(c, valeur);
      return null;
    },
    // A new program: its Jacdac modules start afresh, as after a power cut (modulesExternes.mjs).
    // Its panel stays: the extension hears it, and changes what it must. A promise: it has answered
    // since, or never will, being stopped; null: nothing to wait for, it is stopped, or without a
    // module.
    repartir() {
      const jacdac = ouverts.get('jacdac');
      jacdac?.repartir();
      return etat === 'marche' && jacdac?.modules.length > 0 ? attendreReponse() : null;
    },
    // [[id, valeur]]: its cursors, its numbers and its choices, folded or hidden ones too.
    reglages: () => reglagesDe(controles),
    // Those of a former device of the same extension, as the pupil would set them again; a value that
    // is not possible any more is ignored. Folded or hidden, a control gets its own all the same. As
    // repartir(): null when nothing has changed.
    rendre(reglages) {
      if (etat !== 'marche') return null;
      const changes = reglages.filter(([id, valeur]) => {
        const c = trouver(controles, id);
        if (!c || !REGLAGES.includes(c.type) || c.valeur === valeur) return false;
        return refusDe([{ ...c, visible: true }], id, valeur) === null;
      });
      changes.forEach(([id, valeur]) => donner(trouver(controles, id), valeur));
      return changes.length > 0 ? attendreReponse() : null;
    },
    // A field with a button is being written: told with the button only.
    ecrire(id, valeur) {
      if (refus(id, valeur)) return;
      controles = remplacer(controles, id, (c) => ({ ...c, valeur }));
      erreurs.delete(id);
      surChangement();
    },
    oublierErreur(id) {
      if (erreurs.delete(id)) surChangement();
    },
    // The files of the program shown.
    programme(nouveaux) {
      fichiers = nouveaux;
      donnerAppels();
    },
    // Starts again, with this code when it is given.
    relancer(nouveau = code) {
      code = nouveau;
      fermerPiece();
      demarrer();
      surChangement();
    },
    fermer() {
      fermerPiece();
      ouverts.forEach((ouvert) => ouvert.fermer());
      ouverts.clear();
    },
  };
}

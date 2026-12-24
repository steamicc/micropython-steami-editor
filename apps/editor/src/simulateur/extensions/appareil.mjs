// One device of an extension, as the page sees it: its room (piece.js), what its panel shows,
// and its radio (pair.mjs), which it only reaches through here. Every message of the room goes
// through controle.mjs first.
//
// The device is stopped, and says why (arret), when its code throws, when it does not answer
// any more (an endless loop), or when it sends what controle.mjs refuses. It stays on the air,
// silent, until it is started again or removed.
import { hexDe } from '../air.mjs';
import { ADV_IND, ERREURS, IRQ_SCAN_RESULT, SCAN_RSP } from '../puces/ble.mjs';
import { TEXTES_SIMULATEUR as TEXTES } from '../../textes/simulateur.fr.mjs';
import { argumentDe } from './appels.mjs';
import { ErreurConnexion, creerConnexions } from './connexions.mjs';
import { Refus, changerControle, creerDebit, ligneDe, lireMessage } from './controle.mjs';
import { refusDe, textesMontres, trouver } from './panneau.mjs';

// It is asked for a sign of life every PING_MS, and stopped after SILENCES of them without an
// answer. Counted, not timed: a computer that wakes up, or a hidden tab whose timers are
// slow, finds the answers waiting before the next one.
const PING_MS = 2000;
const SILENCES = 3;
// How long its worker may take to start.
const OUVERTURE_MS = 30_000;
const SCAN_US = 30_000;

export const MESSAGES_MAX = 50; // of a list
const SUIVIS_MAX = 10; // functions of the program: each one is looked for in its text

const T = TEXTES.simulateurExtensions;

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

// What the author reads when the radio refuses.
const refusDeLaRadio = (statut) =>
  ({
    [ERREURS.annoncePendantScan]: T.radio.annoncePendantScan,
    [ERREURS.scanPendantAnnonce]: T.radio.scanPendantAnnonce,
  })[statut] ?? T.radio.refus(statut);

// radio: creerPair(). adresseCarte: the board of this tab. ouvrirPiece, ligneDeSyntaxe: those of
// piece.js. surChangement(): what the panel shows changed; planifier(fn): calls fn at the next
// image. surPret({ nom, utile }): what the
// extension says of itself.
export function creerAppareil({
  radio,
  adresseCarte,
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
  let scan = null; // { reponses } while it scans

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
    scan = null;
    connexions.oublier();
    // Active again: the firmware stops what the radio does.
    radio.agir((ble) => ble.activer(true));
  }

  // cause: 'erreur', 'boucle', 'refus' or 'ouverture'. detail: for the author.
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

  const connexions = creerConnexions({
    radio,
    surNotification: (n, octets) => envoyer({ type: 'notification', n, octets }),
    surDepart: (lien) => envoyer({ type: 'depart', lien }),
  });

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

  // Each gives the status of the radio, 0 when it is done, or a promise (connexions.mjs).
  const RADIO = {
    annoncer: ({ donnees, reponse, intervalle }) =>
      radio.agir((ble) => ble.annoncer(intervalle * 1000, donnees, reponse, false)),
    arreterAnnonce: () => radio.agir((ble) => ble.annoncer(0, null)),
    scanner({ reponses }) {
      scan = { reponses };
      return radio.agir((ble) => {
        if (ble.scanne) ble.arreterScan();
        return ble.scanner(0, SCAN_US, SCAN_US, reponses);
      });
    },
    arreterScan() {
      // What it heard comes first, the turns of radio.ecouterValeurs() (harnais.js) being short.
      const statut = radio.agir((ble) => ble.arreterScan());
      scan = null;
      return statut;
    },
    // As on the board, connecting ends the scan.
    connecter(demande) {
      scan = null;
      return connexions.connecter(demande);
    },
    lire: (demande) => connexions.lire(demande),
    ecrire: (demande) => connexions.ecrire(demande),
    suivre: (demande, n) => connexions.suivre(demande, n),
    fermer: (demande) => connexions.fermer(demande),
  };

  const MESSAGES = {
    ouverte() {
      clearTimeout(minuterie);
      surveiller();
    },
    vivant() {
      silences = 0;
    },
    pret({ nom, utile }) {
      // Once: the page writes it in its base.
      if (etat !== 'demarrage') throw new Refus(T.messageInattendu);
      etat = 'marche';
      surPret({ nom, utile });
      redessiner();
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
      controles = m.controles;
      erreurs = new Map();
      messages = new Map();
      redessiner();
    },
    changer({ id, champs }) {
      controle(id);
      controles = remplacer(controles, id, (c) => changerControle(c, champs));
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
    radio({ action, n, ...demande }) {
      const fait = proteger(essai, (champs) => envoyer({ type: 'fait', n, ...champs }));
      const resultat = RADIO[action](demande, n);
      if (typeof resultat === 'number') {
        fait({ erreur: resultat === 0 ? null : refusDeLaRadio(resultat) });
        return;
      }
      resultat.then(
        (donne) => fait({ erreur: null, resultat: donne }),
        (e) => {
          if (!(e instanceof ErreurConnexion)) console.error(e);
          fait({ erreur: e.message, finie: Boolean(e.finie) });
        },
      );
    },
  };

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

  radio.ecouter((e) => {
    const { evenement, donnees } = e;
    connexions.evenement(e);
    if (evenement !== IRQ_SCAN_RESULT || !scan) return;
    const reponse = donnees.typeAnnonce === SCAN_RSP;
    if (reponse && !scan.reponses) return;
    const { adresse, rssi, typeAnnonce } = donnees;
    const connectable = typeAnnonce === ADV_IND;
    envoyer({
      type: 'annonce',
      annonce: { adresse: hexDe(adresse), rssi, reponse, connectable, donnees: donnees.donnees },
    });
  });

  function demarrer() {
    etat = 'demarrage';
    arret = null;
    controles = Object.freeze([]);
    erreurs = new Map();
    messages = new Map();
    suivis = new Map();
    actions = new Map();
    silences = 0;
    const n = essai;
    piece = ouvrirPiece({ code, radio: { adresse: radio.adresse, nom: radio.nom, adresseCarte } });
    const debit = creerDebit();
    piece.port.onmessage = proteger(n, ({ data }) => {
      try {
        debit();
        const message = lireMessage(data);
        MESSAGES[message.type](message, ligneDe(data));
      } catch (e) {
        // Anything else is an error of the editor, that these messages brought: stopped too.
        if (!(e instanceof Refus)) console.error(e);
        arreter('refus', e.message, ligneDe(data));
      }
    });
    minuterie = setTimeout(
      proteger(n, () => arreter('ouverture')),
      ouvertureMs,
    );
  }

  // 'arret' when it does not run, else as refusDe() (panneau.mjs).
  const refus = (id, valeur) => (etat === 'marche' ? refusDe(controles, id, valeur) : 'arret');

  demarrer();

  return {
    // 'demarrage' (its code is not ready yet), 'marche' or 'arret'.
    get etat() {
      return etat;
    },
    get code() {
      return code;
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
    // By the pupil: a value written, a cursor moved, a button pressed (valeur null), a group
    // unfolded, a field sent with its button, which empties it once its text is accepted.
    // What the panel does not let them do is refused: gives why, else null.
    agir(id, valeur) {
      const raison = refus(id, valeur);
      if (raison) return raison;
      const vider = Boolean(trouver(controles, id).bouton);
      if (valeur !== null) controles = remplacer(controles, id, (c) => ({ ...c, valeur }));
      numero += 1;
      actions.set(numero, { id, valeur, vider });
      envoyer({ type: 'action', id, valeur, n: numero, vider });
      surChangement();
      return null;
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
    fermer: fermerPiece,
  };
}

// The connections of the radio of a board and what goes through them, as NimBLE and the module
// bluetooth of the firmware do it (extmod/nimble/modbluetooth_nimble.c of micropython-steami,
// ble_gatts.c, ble_gattc.c and ble_att_svr.c of mynewt-nimble 42849560): the table of
// attributes of its server, the requests of its client, the notifications and indications.
// ble.mjs makes the connections. No pairing: an attribute that needs it refuses.
//
// maintenant(): the time of the board (ms). envoyer(adresse, message): a message of
// liaison.mjs for another board. produire(evenement, nombres, { octets, uuid, apres }): an
// event for the program, with the numbers of its tuple in their order; apres(resultat): what
// the stack does once the handler has returned resultat (a number, 0 for None).
import { CARACTERISTIQUES, DESCRIPTEURS, RAISONS, SERVICES } from '../liaison.mjs';

export const IRQ = Object.freeze({
  centralConnecte: 1,
  centralParti: 2,
  ecriture: 3,
  demandeLecture: 4,
  peripheriqueConnecte: 7,
  peripheriqueParti: 8,
  service: 9,
  servicesFinis: 10,
  caracteristique: 11,
  caracteristiquesFinies: 12,
  descripteur: 13,
  descripteursFinis: 14,
  lu: 15,
  lectureFinie: 16,
  ecritureFinie: 17,
  notification: 18,
  indication: 19,
  indicationFinie: 20,
  mtu: 21,
});

// OSError numbers (py/mperrno.h), as ble_hs_err_to_errno() gives them.
export const ERRNO = Object.freeze({
  tropDeServices: 7, // E2BIG
  memoire: 12, // ENOMEM
  occupe: 16, // EBUSY
  inactif: 19, // ENODEV
  invalide: 22, // EINVAL
  nonConnecte: 107, // ENOTCONN
  dejaEnCours: 114, // EALREADY
  refuse: -9, // BLE_HS_EAPP, which has no name
});

// Status of an operation: BLE_HS_ENOTCONN, BLE_HS_ETIMEOUT, and the ATT errors + 0x100.
export const NON_CONNECTE = 7;
export const DEPASSE = 13;
const ATT = 0x100;
const ERREURS_ATT = Object.freeze({
  poignee: ATT + 0x01, // no such handle
  lecture: ATT + 0x02, // not readable
  ecriture: ATT + 0x03, // not writable
  authentification: ATT + 0x05,
  demande: ATT + 0x06, // request not supported
  longueur: ATT + 0x0d,
});

// Flags of a characteristic (extmod/modbluetooth.h).
const LIRE = 0x0002;
const ECRIRE = 0x0008 | 0x0004;
const NOTIFIER = 0x0010;
const INDIQUER = 0x0020;
const LECTURE_SURE = 0x0200 | 0x0400; // encrypted, authenticated
const ECRITURE_SURE = 0x1000 | 0x2000;
const PROPRIETES = 0x7f; // those of the declaration
const ETENDUES = 0x0080 | 0x0100;

// A subscription (CCCD): its two bits, and a value changed that is not sent yet.
const ABONNE = 1; // to the notifications
const ABONNE_INDICATIONS = 2;
const MODIFIEE = 0x80;

const MTU_DEFAUT = 23;
const MTU_PREFEREE = 256; // MYNEWT_VAL_BLE_ATT_PREFERRED_MTU of the firmware
const MTU_MAX = 527;
const LONGUEUR_DEFAUT = 20; // MP_BLUETOOTH_DEFAULT_ATTR_LEN
const SERVICES_MAX = 8; // MP_BLUETOOTH_NIMBLE_MAX_SERVICES
const LIENS_MAX = 4; // MYNEWT_VAL_BLE_MAX_CONNECTIONS
const PROCEDURES_MAX = 4; // MYNEWT_VAL_BLE_GATT_MAX_PROCS
const PROCEDURE_MS = 30_000; // then NimBLE ends the connection
// The notifications and the writes without response on their way: the 12 buffers of NimBLE
// (MYNEWT_VAL_MSYS_1_BLOCK_COUNT), then ENOMEM.
export const EN_VOL = 12;
// The handle of a connection comes from the radio stack: 0x0801 on, as those of ST give it
// (à confirmer on a board).
export const PREMIERE_CONNEXION = 0x0801;
export const SANS_CONNEXION = 0xffff; // BLE_HS_CONN_HANDLE_NONE
export const ADRESSE_ALEATOIRE = 1;

const uuid16 = (n) => Uint8Array.of(n & 0xff, n >> 8);
const SERVICE = uuid16(0x2800);
const DEFINITION = uuid16(0x2803);
const CCCD = uuid16(0x2902);
const VIDE = new Uint8Array(0);

const memes = (a, b) => a.length === b.length && a.every((octet, i) => octet === b[i]);

export function creerGatt({ maintenant, envoyer, produire }) {
  // --- The table of attributes ------------------------------------------------------
  // [{ poignee, genre: 'service' | 'definition' | 'valeur' | 'descripteur' | 'cccd', uuid (of
  // the attribute), droits (flags), ... }], in the order of the handles.
  let attributs = [];
  let derniere = 0; // the last handle given
  let nbServices = 0;
  let nom = VIDE;

  const attribut = (poignee) => attributs.find((a) => a.poignee === poignee);
  // The value that gatts_read() and gatts_write() reach.
  const valeur = (poignee) => attributs.find((a) => a.poignee === poignee && a.donnees);

  function ajouter(champs) {
    derniere += 1;
    attributs.push({ poignee: derniere, ...champs });
    return derniere;
  }
  const memoire = () => ({ donnees: VIDE, capacite: LONGUEUR_DEFAUT, ajout: false });

  const ajouterService = (uuid) =>
    ajouter({ genre: 'service', uuid: SERVICE, droits: LIRE, contenu: uuid });
  // interne(): the value of an attribute of NimBLE itself, that the program is not asked for.
  function ajouterCaracteristique(uuid, droits, interne = null) {
    const definition = ajouter({ genre: 'definition', uuid: DEFINITION, droits: LIRE });
    const proprietes = (droits & PROPRIETES) | (droits & ETENDUES ? 0x80 : 0);
    Object.assign(attributs.at(-1), { proprietes, uuidValeur: uuid });
    attributs.at(-1).contenu = Uint8Array.of(proprietes, ...uuid16(definition + 1), ...uuid);
    const poignee = ajouter({ genre: 'valeur', uuid, droits, interne, ...memoire() });
    const permis = (droits & NOTIFIER ? ABONNE : 0) | (droits & INDIQUER ? ABONNE_INDICATIONS : 0);
    // Always just after the value.
    if (permis) ajouter({ genre: 'cccd', uuid: CCCD, droits: LIRE | ECRIRE, permis });
    return poignee;
  }

  // The services of NimBLE, first in the table: GAP (name, appearance) and GATT (service
  // changed). Registering again gives new handles: they go on from the last one.
  function servicesDeBase() {
    attributs = [];
    nbServices = 0;
    ajouterService(uuid16(0x1800));
    ajouterCaracteristique(uuid16(0x2a00), LIRE, () => nom);
    ajouterCaracteristique(uuid16(0x2a01), LIRE, () => Uint8Array.of(0, 0));
    ajouterService(uuid16(0x1801));
    ajouterCaracteristique(uuid16(0x2a05), INDIQUER, () => new Uint8Array(4));
  }

  function ecrireValeur(a, octets, parLePair) {
    if (!parLePair) {
      // The program may write more than the buffer, which grows.
      a.capacite = Math.max(a.capacite, octets.length);
      a.donnees = octets.slice();
      return;
    }
    const debut = a.ajout ? a.donnees : VIDE;
    const taille = Math.min(a.capacite, debut.length + octets.length);
    const suite = new Uint8Array(taille);
    suite.set(debut);
    suite.set(octets.subarray(0, taille - debut.length), debut.length);
    a.donnees = suite;
  }

  // --- The connections --------------------------------------------------------------
  // { conn (its handle), lien, adresse, central (this board is it), mtu, maMtu, echangee,
  // enVol, abonnements: handle of a value -> bits, indiquee (the value whose confirmation is
  // awaited, 0), procedures, rompu (this board ends it) }
  const liens = new Map(); // by handle
  let mtuPreferee = MTU_PREFEREE;
  let decouverte = false; // of characteristics: one at a time, on all the connections
  let entrants = []; // [{ adresse, message }]

  const lienDe = (id) => [...liens.values()].find((l) => l.lien === id);
  const dire = (l, type, champs) => envoyer(l.adresse, { type, lien: l.lien, ...champs });

  function fermer(l) {
    liens.delete(l.conn);
    // What was awaited fails first.
    if (l.indiquee && !l.central) {
      produire(IRQ.indicationFinie, [l.conn, l.indiquee, NON_CONNECTE]);
    }
    for (const p of l.procedures) echouer(l, p, NON_CONNECTE);
    produire(l.central ? IRQ.peripheriqueParti : IRQ.centralParti, [l.conn, ADRESSE_ALEATOIRE], {
      octets: l.adresse,
    });
  }

  // --- The client ------------------------------------------------------------------
  const FINS = [IRQ.servicesFinis, IRQ.caracteristiquesFinies, IRQ.descripteursFinis];

  // A procedure that ends without its answer. The handle of a read that fails is that of the
  // error: none here.
  function echouer(l, { type, handle, quoi }, statut) {
    if (type === 'faite') {
      if (quoi === CARACTERISTIQUES) decouverte = false;
      produire(FINS[quoi], [l.conn, statut]);
    } else if (type === 'lu') produire(IRQ.lectureFinie, [l.conn, 0, statut]);
    else if (type === 'ecrit') produire(IRQ.ecritureFinie, [l.conn, handle, statut]);
  }

  // Sends a request: type, that of its answer. Gives 0 or the error.
  function demander(conn, message, procedure) {
    const nombre = [...liens.values()].reduce((n, l) => n + l.procedures.length, 0);
    if (nombre >= PROCEDURES_MAX) return ERRNO.memoire;
    const l = liens.get(conn);
    if (!l) return ERRNO.nonConnecte;
    l.procedures.push({ ...procedure, limite: maintenant() + PROCEDURE_MS });
    dire(l, message.type, message);
    return 0;
  }

  // The first procedure that waits for this answer, taken out of the list; null for an
  // answer that nobody waits for any more.
  function repondue(l, type, quoi) {
    const rang = l.procedures.findIndex((p) => p.type === type && p.quoi === quoi);
    return rang < 0 ? null : l.procedures.splice(rang, 1)[0];
  }

  // A characteristic is told once the next one is known: its last handle comes just before.
  function donnerCaracteristique(l, p, fin) {
    if (!p.attente) return;
    const { b: poignee, c: proprietes, octets: uuid } = p.attente;
    p.attente = null;
    produire(IRQ.caracteristique, [l.conn, fin, poignee, proprietes], { uuid });
  }

  // --- The server ------------------------------------------------------------------
  const interdit = (a, droit, sure, refus) => {
    if (!a) return ERREURS_ATT.poignee;
    if (!(a.droits & droit)) return refus;
    return a.droits & sure ? ERREURS_ATT.authentification : 0;
  };

  function lire(l, poignee) {
    const repondre = (statut, octets = VIDE) =>
      dire(l, 'lu', { a: poignee, b: statut, octets: octets.slice(0, l.mtu - 1) });
    const a = attribut(poignee);
    const refus = interdit(a, LIRE, LECTURE_SURE, ERREURS_ATT.lecture);
    if (refus) repondre(refus);
    else if (a.genre === 'cccd') repondre(0, uuid16((l.abonnements.get(poignee - 1) ?? 0) & 3));
    else if (!a.donnees) repondre(0, a.contenu);
    else if (a.interne) repondre(0, a.interne());
    else {
      // The handler may write the value first, or refuse with an ATT error.
      produire(IRQ.demandeLecture, [l.conn, poignee], {
        apres: (erreur) => (erreur ? repondre(ATT + (erreur & 0xff)) : repondre(0, a.donnees)),
      });
    }
  }

  // repondre(statut), after the handler.
  function ecrire(l, poignee, octets, repondre) {
    const a = attribut(poignee);
    const refus = interdit(a, ECRIRE, ECRITURE_SURE, ERREURS_ATT.ecriture);
    if (refus) return repondre(refus);
    if (a.genre === 'cccd') {
      if (octets.length !== 2) return repondre(ERREURS_ATT.longueur);
      const bits = octets[0] | (octets[1] << 8);
      if (bits & ~a.permis) return repondre(ERREURS_ATT.demande);
      l.abonnements.set(poignee - 1, bits);
      return repondre(0);
    }
    ecrireValeur(a, octets, true);
    return produire(IRQ.ecriture, [l.conn, poignee], { apres: () => repondre(0) });
  }

  // From the first service on, up to its last attribute: [{ debut, fin, uuid }].
  function services() {
    const liste = [];
    for (const { poignee, genre, contenu } of attributs) {
      if (genre === 'service') liste.push({ debut: poignee, fin: poignee, uuid: contenu });
      else liste.at(-1).fin = poignee;
    }
    return liste;
  }

  // One indication at a time: the next value changed meanwhile, once it is confirmed.
  function suivante(l) {
    for (const [poignee, bits] of l.abonnements) {
      if (!(bits & MODIFIEE) || l.indiquee) continue;
      l.abonnements.set(poignee, bits & ~MODIFIEE);
      emettre(l, poignee, valeur(poignee).donnees, bits & ABONNE ? 'notifier' : 'indiquer');
    }
  }

  // type: 'notifier' or 'indiquer'.
  function emettre(l, poignee, octets, type) {
    const message = { type, a: poignee, octets: octets.slice(0, l.mtu - 3) };
    if (type === 'indiquer') {
      const erreur = demander(l.conn, message, { type: 'confirmer', handle: poignee });
      if (!erreur) l.indiquee = poignee;
      return erreur;
    }
    return enVol(l, message);
  }
  function enVol(l, message) {
    if (l.enVol >= EN_VOL) return ERRNO.memoire;
    l.enVol += 1;
    dire(l, message.type, message);
    return 0;
  }

  function mtuDuPair(l, mtu) {
    l.echangee = true;
    l.mtu = Math.max(MTU_DEFAUT, Math.min(l.maMtu, mtu));
    produire(IRQ.mtu, [l.conn, l.mtu]);
  }

  // --- What comes from the other board ----------------------------------------------
  const RECEVOIR = {
    rompre: (l) => fermer(l),
    recu: (l, { a }) => (l.enVol = Math.max(0, l.enVol - a)),
    mtu(l, { a }) {
      dire(l, 'mtuRendu', { a: l.maMtu });
      mtuDuPair(l, a);
    },
    mtuRendu(l, { a }) {
      if (repondue(l, 'mtuRendu')) mtuDuPair(l, a);
    },

    services(l, { octets: uuid }) {
      const liste = services();
      const dernier = liste.at(-1);
      for (const s of liste) {
        if (uuid.length && !memes(uuid, s.uuid)) continue;
        // Asked for all of them, the last one goes to the end of the handles.
        const fin = s === dernier && !uuid.length ? 0xffff : s.fin;
        dire(l, 'service', { a: s.debut, b: fin, octets: s.uuid });
      }
      dire(l, 'faite', { a: SERVICES });
    },
    caracteristiques(l, { a: debut, b: fin }) {
      for (const { poignee, genre, proprietes, uuidValeur } of attributs) {
        if (genre !== 'definition' || poignee < debut || poignee > fin) continue;
        const octets = uuidValeur;
        dire(l, 'caracteristique', { a: poignee, b: poignee + 1, c: proprietes, octets });
      }
      dire(l, 'faite', { a: CARACTERISTIQUES });
    },
    descripteurs(l, { a: debut, b: fin }) {
      for (const { poignee, uuid } of attributs) {
        if (poignee >= debut && poignee <= fin) {
          dire(l, 'descripteur', { a: poignee, octets: uuid });
        }
      }
      dire(l, 'faite', { a: DESCRIPTEURS });
    },
    service: (l, { a, b, octets: uuid }) => produire(IRQ.service, [l.conn, a, b], { uuid }),
    caracteristique(l, message) {
      const p = l.procedures.find((q) => q.quoi === CARACTERISTIQUES);
      if (!p) return;
      donnerCaracteristique(l, p, message.a - 1);
      if (!p.uuid || memes(p.uuid, message.octets)) p.attente = message;
    },
    descripteur: (l, { a, octets: uuid }) => produire(IRQ.descripteur, [l.conn, a], { uuid }),
    faite(l, { a: quoi, b: statut }) {
      const p = repondue(l, 'faite', quoi);
      if (!p) return;
      if (quoi === CARACTERISTIQUES) {
        donnerCaracteristique(l, p, p.fin);
        decouverte = false;
      }
      produire(FINS[quoi], [l.conn, statut]);
    },

    lire: (l, { a }) => lire(l, a),
    lu(l, { a, b: statut, octets }) {
      if (!repondue(l, 'lu')) return;
      if (!statut) produire(IRQ.lu, [l.conn, a], { octets });
      produire(IRQ.lectureFinie, [l.conn, a, statut]);
    },
    ecrire: (l, { a, octets }) => ecrire(l, a, octets, (b) => dire(l, 'ecrit', { a, b })),
    ecrit(l, { a, b: statut }) {
      if (repondue(l, 'ecrit')) produire(IRQ.ecritureFinie, [l.conn, a, statut]);
    },
    ecrireSansReponse: (l, { a, octets }) => ecrire(l, a, octets, () => dire(l, 'recu', { a: 1 })),

    notifier: (l, { a, octets }) =>
      produire(IRQ.notification, [l.conn, a], { octets, apres: () => dire(l, 'recu', { a: 1 }) }),
    indiquer: (l, { a, octets }) =>
      produire(IRQ.indication, [l.conn, a], { octets, apres: () => dire(l, 'confirmer', { a }) }),
    confirmer(l) {
      const p = repondue(l, 'confirmer');
      // As NimBLE: nothing is said for a characteristic without the flag, nor for another
      // indication than the last one.
      if (!p || !(attribut(p.handle)?.droits & INDIQUER) || l.indiquee !== p.handle) return;
      l.indiquee = 0;
      if (!l.central) produire(IRQ.indicationFinie, [l.conn, p.handle, 0]);
      suivante(l);
    },
  };

  servicesDeBase();

  return {
    // The radio is turned on: a new table, whose handles start again.
    demarrer() {
      derniere = 0;
      servicesDeBase();
      mtuPreferee = MTU_PREFEREE;
    },
    // The radio is turned off: the other boards are told, the program is not.
    arreter() {
      for (const l of liens.values()) {
        if (!l.rompu) dire(l, 'rompre', { a: RAISONS.parLePair });
      }
      liens.clear();
      entrants = [];
      decouverte = false;
    },

    get nombre() {
      return liens.size;
    },
    get plein() {
      return liens.size >= LIENS_MAX;
    },
    connait: (id) => lienDe(id) !== undefined,
    connecteA: (adresse) => [...liens.values()].some((l) => memes(l.adresse, adresse)),
    // A connection starts, the event told: ble.mjs.
    etablir(adresse, id, central) {
      let conn = PREMIERE_CONNEXION;
      while (liens.has(conn)) conn += 1;
      liens.set(conn, {
        ...{ conn, lien: id, adresse: adresse.slice(), central },
        ...{ mtu: MTU_DEFAUT, maMtu: mtuPreferee, echangee: false },
        ...{ enVol: 0, abonnements: new Map(), indiquee: 0, procedures: [], rompu: false },
      });
      produire(
        central ? IRQ.peripheriqueConnecte : IRQ.centralConnecte,
        [conn, ADRESSE_ALEATOIRE],
        { octets: adresse },
      );
    },

    // --- The messages ---------------------------------------------------------------
    // They wait in their order, until the program takes the event of the one before.
    recevoir(adresse, message) {
      entrants.push({ adresse, message: { a: 0, b: 0, c: 0, octets: VIDE, ...message } });
    },
    get attend() {
      return entrants.length > 0;
    },
    // Treats the first message: false without one. autres(adresse, message): for those of no
    // connection.
    avancer(autres) {
      const premier = entrants.shift();
      if (!premier) return false;
      const { adresse, message } = premier;
      const l = lienDe(message.lien);
      if (l && memes(l.adresse, adresse)) RECEVOIR[message.type]?.(l, message);
      else autres(adresse, message);
      return true;
    },
    // The requests without an answer for too long: NimBLE ends their connection.
    expirer(t) {
      for (const l of liens.values()) {
        const trop = l.procedures.filter((p) => p.limite <= t);
        if (trop.length === 0) continue;
        l.procedures = l.procedures.filter((p) => p.limite > t);
        for (const p of trop) {
          if (p.type === 'confirmer') {
            l.indiquee = 0;
            if (!l.central) produire(IRQ.indicationFinie, [l.conn, p.handle, DEPASSE]);
          } else echouer(l, p, DEPASSE);
        }
        this.deconnecter(l.conn);
      }
    },
    // The time of the first of them, null without one.
    echeance() {
      const limites = [...liens.values()].flatMap((l) => l.procedures.map((p) => p.limite));
      return limites.length > 0 ? Math.min(...limites) : null;
    },

    // --- What the program asks for: 0, or the error (ERRNO) --------------------------
    // gap_disconnect(). The event comes after what the other board has already sent.
    deconnecter(conn) {
      const l = liens.get(conn);
      if (!l) return ERRNO.nonConnecte;
      if (l.rompu) return ERRNO.dejaEnCours;
      l.rompu = true;
      dire(l, 'rompre', { a: RAISONS.parLePair });
      this.recevoir(l.adresse, { type: 'rompre', lien: l.lien, a: RAISONS.parLaCarte });
      return 0;
    },

    nommer: (octets) => (nom = octets.slice()),
    // config(mtu=): for the connections that have not exchanged theirs.
    get mtu() {
      return mtuPreferee;
    },
    reglerMtu(mtu) {
      if (!(mtu >= MTU_DEFAUT && mtu <= MTU_MAX)) return ERRNO.invalide;
      mtuPreferee = mtu;
      for (const l of liens.values()) if (!l.echangee) l.maMtu = mtu;
      return 0;
    },

    // gatts_register_services(): the table without those of the program, then service(),
    // caracteristique() and descripteur() in their order, which give their handle.
    inscrire() {
      if (liens.size > 0) return ERRNO.occupe;
      servicesDeBase();
      return 0;
    },
    // 0, or the error.
    service(uuid) {
      if (nbServices >= SERVICES_MAX) return ERRNO.tropDeServices;
      nbServices += 1;
      ajouterService(uuid.slice());
      return 0;
    },
    caracteristique: (uuid, droits) => ajouterCaracteristique(uuid.slice(), droits & 0xffff),
    // Its flags: read and write only.
    descripteur: (uuid, droits) =>
      ajouter({
        ...{ genre: 'descripteur', uuid: uuid.slice(), ...memoire() },
        droits: (droits & LIRE) | (droits & ECRIRE ? ECRIRE : 0),
      }),

    // gatts_read(): the value, empty for a handle without one. A value that appends is empty
    // once read.
    lireValeur(poignee) {
      const a = valeur(poignee);
      const lue = a?.donnees ?? VIDE;
      if (a?.ajout) a.donnees = VIDE;
      return lue;
    },
    ecrireValeur(poignee, octets) {
      const a = valeur(poignee);
      if (!a) return ERRNO.invalide;
      ecrireValeur(a, octets, false);
      return 0;
    },
    reglerTampon(poignee, capacite, ajout) {
      const a = valeur(poignee);
      if (!a) return ERRNO.invalide;
      Object.assign(a, { capacite, ajout, donnees: VIDE });
      return 0;
    },
    // Whether the handler is asked before the stack reads this value for an update.
    demandee: (poignee) => Boolean(valeur(poignee) && !valeur(poignee).interne),

    // gatts_write(send_update=True): the value has changed. Then, while aPrevenir() gives
    // true, prevenir(refuse) sends it to one more subscriber; refuse: the handler refused its
    // read. An indication may have to wait for the confirmation of the one before.
    changer(poignee) {
      for (const { abonnements } of liens.values()) {
        const bits = abonnements.get(poignee) ?? 0;
        if (bits & 3) abonnements.set(poignee, bits | MODIFIEE);
      }
    },
    aPrevenir: (poignee) => premierAPrevenir(poignee) !== undefined,
    prevenir(poignee, refuse) {
      const l = premierAPrevenir(poignee);
      const bits = l.abonnements.get(poignee) & ~MODIFIEE;
      l.abonnements.set(poignee, bits);
      // An error is not told: without a free buffer, this update is lost, as on the board.
      if (!refuse) {
        emettre(l, poignee, valeur(poignee).donnees, bits & ABONNE ? 'notifier' : 'indiquer');
      }
    },

    // gatts_notify() and gatts_indicate(): to this board, subscribed or not. octets null: the
    // value of the table.
    notifier(conn, poignee, octets, indiquer) {
      const a = valeur(poignee);
      if (!octets && !a) return ERRNO.refuse;
      if (poignee === 0) return ERRNO.invalide;
      if (!liens.has(conn)) return ERRNO.nonConnecte;
      const type = indiquer ? 'indiquer' : 'notifier';
      return emettre(liens.get(conn), poignee, octets ?? a.interne?.() ?? a.donnees, type);
    },

    // gattc_*: their answers come as events.
    chercherServices: (conn, uuid) =>
      demander(
        conn,
        { type: 'services', octets: uuid?.slice() ?? VIDE },
        { type: 'faite', quoi: SERVICES },
      ),
    chercherCaracteristiques(conn, debut, fin, uuid) {
      if (decouverte) return ERRNO.occupe;
      if (debut < 1 || debut > fin) return ERRNO.invalide;
      const erreur = demander(
        conn,
        { type: 'caracteristiques', a: debut, b: fin },
        { type: 'faite', quoi: CARACTERISTIQUES, fin, uuid: uuid?.slice(), attente: null },
      );
      decouverte = !erreur;
      return erreur;
    },
    // From the handle after debut, that of the value of a characteristic.
    chercherDescripteurs: (conn, debut, fin) =>
      debut + 1 > fin
        ? ERRNO.invalide
        : demander(
            conn,
            { type: 'descripteurs', a: debut + 1, b: fin },
            { type: 'faite', quoi: DESCRIPTEURS },
          ),
    lireDistant: (conn, handle) => demander(conn, { type: 'lire', a: handle }, { type: 'lu' }),
    // mode: 0 without response, 1 with. What is beyond the MTU is cut.
    ecrireDistant(conn, handle, octets, mode) {
      if (mode !== 0 && mode !== 1) return ERRNO.invalide;
      const l = liens.get(conn);
      if (!l) return ERRNO.nonConnecte;
      const contenu = { a: handle, octets: octets.slice(0, l.mtu - 3) };
      return mode === 0
        ? enVol(l, { type: 'ecrireSansReponse', ...contenu })
        : demander(conn, { type: 'ecrire', ...contenu }, { type: 'ecrit', handle });
    },
    echangerMtu(conn) {
      const l = liens.get(conn);
      if (!l) return ERRNO.nonConnecte;
      if (l.echangee) return ERRNO.dejaEnCours;
      const erreur = demander(conn, { type: 'mtu', a: l.maMtu }, { type: 'mtuRendu' });
      l.echangee = !erreur;
      return erreur;
    },
  };

  // The first board subscribed to this value that has not been told its change.
  function premierAPrevenir(poignee) {
    return [...liens.values()].find((l) => {
      const bits = l.abonnements.get(poignee) ?? 0;
      return bits & MODIFIEE && (bits & ABONNE || !l.indiquee);
    });
  }
}

// The Bluetooth radio of the STM32WB55, as the module bluetooth of the firmware drives it
// (NimBLE over the BLE HCI Layer stack, extmod/nimble/modbluetooth_nimble.c of
// micropython-steami): advertising, scanning, and the start of the connections; what goes
// through them is in gatt.mjs.
//
// The air: the other simulated boards (air.mjs), each with what it advertises since when
// (etats) and its distance. A board hears an advertising event of another one when it
// falls in one of its scan windows: a result for each event, and with an active scan the
// scan response after it. No loss, no noise; the RSSI comes from the distance only.
//
// maintenant(): the time of the board (ms). publier(annonce): what this board advertises
// from now on, { depuis, intervalle (ms, 0: nothing), connectable, adv, resp }, for the
// other boards. transmettre(adresse, message): a message of liaison.mjs for one of them.
import { RAISONS } from '../liaison.mjs';
import { ADRESSE_ALEATOIRE, IRQ, SANS_CONNEXION, creerGatt } from './gatt.mjs';

export const IRQ_SCAN_RESULT = 5;
export const IRQ_SCAN_DONE = 6;

// Advertising types of a result.
export const ADV_IND = 0;
export const ADV_SCAN_IND = 2;
export const SCAN_RSP = 4;

// An address of a simulated board is random static (two high bits set): its type.
export { ADRESSE_ALEATOIRE };

// The errors that gap_advertise() and gap_scan() raise, as OSError numbers:
// - ENODEV: the radio is not active;
// - EALREADY: a scan already runs (BLE_HS_EALREADY of NimBLE);
// - EBUSY: gap_scan() during a gap_connect();
// - ENOMEM: a connectable advertisement, or a gap_connect(), with 4 connections;
// - EIO: gap_connect() to a board already connected;
// - EINVAL: data longer than 31 bytes;
// - the stack of the WB55 cannot scan and advertise at once: gap_scan() during an
//   advertisement raises -642, gap_advertise() during a scan -524 (Command Disallowed),
//   as lib/steami/steami/radio.py of micropython-steami-lib says.
export const ERREURS = Object.freeze({
  inactif: 19,
  dejaEnCours: 114,
  occupe: 16,
  memoire: 12,
  dejaConnecte: 5,
  invalide: 22,
  scanPendantAnnonce: -642,
  annoncePendantScan: -524,
});

const DONNEES_MAX = 31; // legacy advertising
const INTERVALLE_MIN_MS = 20;
// Each advertising event comes 0 to 10 ms after its time (advDelay of the specification).
const DELAI_MAX_MS = 10;
// The events of the air older than this are forgotten: a program that does not look at
// the board for so long loses them, as a full queue of the board does.
const MEMOIRE_MS = 1000;
const FILE_MAX = 64;
// BLE_GAP_CONN_DUR_DFLT, for a gap_connect() of 0 ms.
const CONNEXION_MS = 30_000;
const PAS_D_ADRESSE = 0xff; // the address type of a connection that failed

// The RSSI at a distance (m): log-distance model, -64 dBm at 1 m and an exponent of 3, as
// measured between two V1c in one room (2026-12-23: -56, -64, -69 and -84 dBm at 0.5, 1, 2 and
// 4 m). It depends on the room: activites/ble-trilateration of the sample has -75 dBm and 3.99.
export const RSSI_1M = -64;
export const EXPOSANT = 3;
export const rssiA = (metres) =>
  Math.max(-127, Math.min(20, Math.round(RSSI_1M - 10 * EXPOSANT * Math.log10(metres))));

// The delay of the event k of an advertisement, 0 to 10 ms, the same each time it is asked.
function delai(adresse, depuis, k) {
  let h = (Math.floor(depuis * 1000) ^ (k * 0x9e3779b1)) >>> 0;
  for (const octet of adresse) h = Math.imul(h ^ octet, 0x01000193) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return ((h >>> 8) % 1000) / 100;
}

// The number of a connection: unique enough to know a late message of a former one.
const numeroDeLien = () => Math.floor(Math.random() * 0x100000000);

const cleDe = (adresse) => Array.from(adresse, (o) => o.toString(16).padStart(2, '0')).join(':');

export function creerBle({ maintenant, publier = () => {}, transmettre = () => {} }) {
  let actif = false;
  let annonce = null; // { depuis, intervalle, connectable, adv, resp }
  let scan = null; // { debut, fin, intervalle, fenetre, actif }
  let livre = -Infinity; // the events of the air are given up to this time
  // [{ temps, evenement, donnees }] of a scan, [{ temps, evenement, nombres, octets, uuid,
  // apres }] of a connection (gatt.mjs), in the order of time
  let file = [];
  // The events whose handler runs: more than one when a handler stops a scan.
  let donnes = [];
  // The gap_connect() that waits: { typeAdresse, adresse, lien, limite, demande (sent once) }.
  let connexion = null;
  const voisins = new Map(); // address -> { adresse, distance, etats: [annonce] }

  let instant = 0; // of the events of the connections
  const gatt = creerGatt({
    maintenant,
    envoyer: transmettre,
    produire: (evenement, nombres, suite = {}) =>
      file.push({ temps: instant, evenement, nombres, ...suite }),
  });

  function arreterAnnonce() {
    if (!annonce) return;
    annonce = null;
    publier({ depuis: maintenant(), intervalle: 0, connectable: false, adv: null, resp: null });
  }

  // The advertising events of another board in (debut, fin]: [{ t, etat }].
  function annoncesDe(voisin, debut, fin) {
    const trouvees = [];
    voisin.etats.forEach((etat, rang) => {
      const jusqua = voisin.etats[rang + 1]?.depuis ?? Infinity;
      const bas = Math.max(debut, etat.depuis);
      const haut = Math.min(fin, jusqua);
      if (!(etat.intervalle > 0) || bas >= haut) return;
      const premier = Math.max(0, Math.floor((bas - etat.depuis - DELAI_MAX_MS) / etat.intervalle));
      const dernier = Math.floor((haut - etat.depuis) / etat.intervalle);
      for (let k = premier; k <= dernier; k++) {
        const t = etat.depuis + k * etat.intervalle + delai(voisin.adresse, etat.depuis, k);
        if (t > bas && t <= haut && t < jusqua) trouvees.push({ t, etat });
      }
    });
    return trouvees;
  }

  // What the scan hears of them.
  function evenementsDe(voisin, debut, fin) {
    const trouves = [];
    const rssi = rssiA(voisin.distance);
    for (const { t, etat } of annoncesDe(voisin, debut, fin)) {
      if (!dansFenetre(t)) continue;
      const donnees = (genre, octets) => ({
        typeAdresse: ADRESSE_ALEATOIRE,
        adresse: voisin.adresse,
        typeAnnonce: genre,
        rssi,
        donnees: octets,
      });
      const genre = etat.connectable ? ADV_IND : ADV_SCAN_IND;
      trouves.push({ temps: t, evenement: IRQ_SCAN_RESULT, donnees: donnees(genre, etat.adv) });
      // Both kinds are scannable: the response, even an empty one.
      if (scan.actif) {
        const resp = etat.resp ?? new Uint8Array(0);
        trouves.push({ temps: t, evenement: IRQ_SCAN_RESULT, donnees: donnees(SCAN_RSP, resp) });
      }
    }
    return trouves;
  }

  function dansFenetre(t) {
    if (t < scan.debut || t > scan.fin) return false;
    return (t - scan.debut) % scan.intervalle < scan.fenetre;
  }

  // Too many results: the oldest ones are lost, never an event of a connection.
  function enfiler(evenements) {
    file.push(...evenements);
    let trop = file.length - FILE_MAX;
    if (trop > 0) file = file.filter((e) => e.evenement !== IRQ_SCAN_RESULT || trop-- <= 0);
  }

  // The connect in progress, up to t: its request goes at an advertising event of the other
  // board, and again at the next ones until it answers.
  function demanderConnexion(t) {
    const { typeAdresse, adresse, lien, limite } = connexion;
    const voisin = typeAdresse === ADRESSE_ALEATOIRE && voisins.get(cleDe(adresse));
    const fin = Math.min(t, limite);
    const debut = Math.max(livre, t - MEMOIRE_MS);
    if (voisin && annoncesDe(voisin, debut, fin).some(({ etat }) => etat.connectable)) {
      connexion.demande = true;
      transmettre(adresse, { type: 'connecter', lien });
    }
    if (t >= limite) abandonner(limite);
  }

  // The end of a connect without a connection: gap_connect(None), or too late.
  function abandonner(temps) {
    const { adresse, lien, demande } = connexion;
    connexion = null;
    // The other board may accept it later.
    if (demande) transmettre(adresse, { type: 'rompre', lien, a: RAISONS.abandon });
    file.push({
      temps,
      evenement: IRQ.peripheriqueParti,
      nombres: [SANS_CONNEXION, PAS_D_ADRESSE],
      octets: new Uint8Array(6),
    });
  }

  // The messages of no connection of this board: of one that starts, or that is over.
  function traiter(adresse, { type, lien }) {
    if (type === 'connecter') {
      if (!annonce?.connectable || gatt.connait(lien) || gatt.plein) return;
      arreterAnnonce();
      gatt.etablir(adresse, lien, false);
      transmettre(adresse, { type: 'accepter', lien });
    } else if (type === 'accepter' && lien === connexion?.lien) {
      connexion = null;
      gatt.etablir(adresse, lien, true);
    }
  }

  // The messages of the other boards, one at a time: the next one waits until the program has
  // taken the events of the one before, as on the board where its handler runs in the stack.
  function avancerLiens(t) {
    instant = t;
    const enAttente = () => donnes.length > 0 || file.some((e) => e.nombres);
    while (!enAttente() && gatt.avancer(traiter));
    if (!enAttente()) gatt.expirer(t);
  }

  // Gives what the air brought up to t.
  function avancer(t) {
    avancerLiens(Math.max(t, livre));
    if (t <= livre) return;
    if (connexion) demanderConnexion(t);
    if (scan) {
      const debut = Math.max(livre, scan.debut, t - MEMOIRE_MS);
      const fin = Math.min(t, scan.fin);
      if (fin > debut) {
        const nouveaux = [...voisins.values()].flatMap((v) => evenementsDe(v, debut, fin));
        enfiler(nouveaux.sort((a, b) => a.temps - b.temps));
      }
      if (t >= scan.fin) {
        enfiler([{ temps: scan.fin, evenement: IRQ_SCAN_DONE, donnees: null }]);
        scan = null;
      }
    }
    livre = t;
    // Of no use any more: the states that ended before what is given.
    for (const voisin of voisins.values()) {
      while (voisin.etats.length > 1 && voisin.etats[1].depuis < livre - MEMOIRE_MS) {
        voisin.etats.shift();
      }
    }
  }

  return {
    get actif() {
      return actif;
    },
    // active(): stopping the radio stops what it does, and starting it again too: the
    // firmware stops it first (mp_bluetooth_init()).
    activer(oui) {
      if (actif) {
        arreterAnnonce();
        scan = null;
        if (connexion) abandonner(maintenant());
        gatt.arreter();
        file = [];
        donnes = [];
      }
      actif = Boolean(oui);
      if (actif) gatt.demarrer();
      return actif;
    },

    // gap_advertise(): intervalleUs, adv and resp (Uint8Array, resp null without one).
    // adv null: stop. Gives 0, or the error (ERREURS).
    annoncer(intervalleUs, adv, resp, connectable) {
      if (!actif) return ERREURS.inactif;
      if (adv == null) {
        arreterAnnonce();
        return 0;
      }
      if (scan) {
        avancer(maintenant());
        if (scan) return ERREURS.annoncePendantScan;
      }
      if (adv.length > DONNEES_MAX || (resp?.length ?? 0) > DONNEES_MAX) return ERREURS.invalide;
      if (connectable && gatt.plein) return ERREURS.memoire;
      annonce = {
        depuis: maintenant(),
        intervalle: Math.max(INTERVALLE_MIN_MS, intervalleUs / 1000),
        connectable: Boolean(connectable),
        adv: adv.slice(),
        resp: resp ? resp.slice() : null,
      };
      publier({ ...annonce });
      return 0;
    },
    get annonce() {
      return annonce;
    },

    // gap_scan(): dureeMs 0 is endless; intervalleUs, fenetreUs: its windows.
    scanner(dureeMs, intervalleUs, fenetreUs, actifScan) {
      if (!actif) return ERREURS.inactif;
      avancer(maintenant());
      if (connexion) return ERREURS.occupe;
      if (scan) return ERREURS.dejaEnCours;
      if (annonce) return ERREURS.scanPendantAnnonce;
      const debut = maintenant();
      const intervalle = Math.max(2.5, intervalleUs / 1000);
      scan = {
        debut,
        fin: dureeMs > 0 ? debut + dureeMs : Infinity,
        intervalle,
        fenetre: Math.min(intervalle, Math.max(2.5, fenetreUs / 1000)),
        actif: Boolean(actifScan),
      };
      livre = Math.max(livre, debut);
      return 0;
    },
    // gap_scan(None): the end of the scan comes at once, after what it heard.
    arreterScan() {
      if (!actif) return ERREURS.inactif;
      const t = maintenant();
      avancer(t);
      if (scan) {
        scan.fin = t;
        avancer(t + 1e-6);
      }
      return 0;
    },
    get scanne() {
      return scan !== null;
    },

    // gap_connect(): to a board that advertises, during dureeMs at most. Its end comes as an
    // event, connected or not. During an advertisement, this board may refuse it, as it
    // refuses to scan (à confirmer): NimBLE does not.
    connecter(typeAdresse, adresse, dureeMs) {
      if (!actif) return ERREURS.inactif;
      if (scan) this.arreterScan();
      avancer(maintenant());
      if (connexion) return ERREURS.dejaEnCours;
      if (gatt.plein) return ERREURS.memoire;
      if (typeAdresse > 3) return ERREURS.invalide;
      if (gatt.connecteA(adresse)) return ERREURS.dejaConnecte;
      const limite = maintenant() + (dureeMs > 0 ? dureeMs : CONNEXION_MS);
      const lien = numeroDeLien();
      connexion = { typeAdresse, adresse: adresse.slice(), lien, limite, demande: false };
      return 0;
    },
    // gap_connect(None).
    annulerConnexion() {
      if (!actif) return ERREURS.inactif;
      if (!connexion) return ERREURS.dejaEnCours;
      abandonner(maintenant());
      return 0;
    },
    // gatts_register_services() starts: not while the radio does something.
    inscrire() {
      if (!actif) return ERREURS.inactif;
      avancer(maintenant());
      if (annonce || scan || connexion) return ERREURS.occupe;
      return gatt.inscrire();
    },
    // The attributes and the connections (gatt.mjs).
    gatt,
    // A message of another board (liaison.mjs), in the order it sent them.
    recevoir(adresse, message) {
      if (actif) gatt.recevoir(adresse, message);
    },

    // What the air says of another board: its address (6 bytes), its distance (m) and what
    // it advertises from depuis on (time of this board), as publier() gave it.
    entendre(adresse, distance, etat) {
      const cle = cleDe(adresse);
      if (!voisins.has(cle)) voisins.set(cle, { adresse: adresse.slice(), distance, etats: [] });
      const voisin = voisins.get(cle);
      voisin.distance = distance;
      if (!etat) return;
      const dernier = voisin.etats.at(-1);
      // The same told again, or a stop and a start in the same tick of the clock: the last.
      if (dernier?.depuis === etat.depuis) voisin.etats.pop();
      // In the order of time, whatever the order of the messages.
      voisin.etats.push({ ...etat, depuis: Math.max(etat.depuis, dernier?.depuis ?? -Infinity) });
    },

    // The time of the next event of the air, to wait no longer: null when nothing comes.
    echeance() {
      if (file.length > 0) return file[0].temps;
      if (gatt.attend) return maintenant();
      const delais = gatt.echeance();
      if (!scan && !connexion) return delais;
      let prochaine = Math.min(scan?.fin ?? Infinity, connexion?.limite ?? Infinity);
      if (delais !== null) prochaine = Math.min(prochaine, delais);
      for (const { adresse, etats } of voisins.values()) {
        if (!scan && cleDe(adresse) !== cleDe(connexion.adresse)) continue;
        const etat = etats.at(-1);
        if (!etat || !(etat.intervalle > 0)) continue;
        const k = Math.max(0, Math.ceil((livre - etat.depuis) / etat.intervalle));
        prochaine = Math.min(prochaine, etat.depuis + k * etat.intervalle + DELAI_MAX_MS);
      }
      return prochaine;
    },
    // The time of the first event up to t, after what the air brought; null without one.
    prochain(t) {
      avancer(t);
      return file.length > 0 ? file[0].temps : null;
    },
    // The first event: { temps, evenement, donnees }, donnees { typeAdresse, adresse,
    // typeAnnonce, rssi, donnees } for a result, null for the end of a scan. That of a
    // connection: { temps, evenement, nombres, octets, uuid } of gatt.mjs. Whoever reads
    // an event calls repondre() once its handler has returned.
    lire() {
      const evenement = file.shift() ?? null;
      if (evenement) donnes.push(evenement);
      return evenement;
    },
    // resultat: what the handler returned, 0 for None.
    repondre(resultat) {
      donnes.pop()?.apres?.(resultat);
    },
    // The end of a scan is among the events: gap_scan(None) gives them all before it returns,
    // as the firmware, whose handler runs in that call. aioble relies on it.
    get scanFini() {
      return file.some((e) => e.evenement === IRQ_SCAN_DONE);
    },
  };
}

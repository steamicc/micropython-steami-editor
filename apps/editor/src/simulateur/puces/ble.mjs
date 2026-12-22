// The Bluetooth radio of the STM32WB55, as the module bluetooth of the firmware drives it
// (NimBLE over the BLE HCI Layer stack, extmod/nimble/modbluetooth_nimble.c of
// micropython-steami): advertising and scanning only. The connections wait for step 8b.
//
// The air: the other simulated boards (air.mjs), each with what it advertises since when
// (etats) and its distance. A board hears an advertising event of another one when it
// falls in one of its scan windows: a result for each event, and with an active scan the
// scan response after it. No loss, no noise; the RSSI comes from the distance only.
//
// maintenant(): the time of the board (ms). publier(annonce): what this board advertises
// from now on, { depuis, intervalle (ms, 0: nothing), connectable, adv, resp }, for the
// other boards.

export const IRQ_SCAN_RESULT = 5;
export const IRQ_SCAN_DONE = 6;

// Advertising types of a result.
export const ADV_IND = 0;
export const ADV_SCAN_IND = 2;
export const SCAN_RSP = 4;

// An address of a simulated board is random static (two high bits set): its type.
export const ADRESSE_ALEATOIRE = 1;

// The errors that gap_advertise() and gap_scan() raise, as OSError numbers:
// - ENODEV: the radio is not active;
// - EALREADY: a scan already runs (BLE_HS_EALREADY of NimBLE);
// - EINVAL: data longer than 31 bytes;
// - the stack of the WB55 cannot scan and advertise at once: gap_scan() during an
//   advertisement raises -642, gap_advertise() during a scan -524 (Command Disallowed),
//   as lib/steami/steami/radio.py of micropython-steami-lib says.
export const ERREURS = Object.freeze({
  inactif: 19,
  dejaEnCours: 114,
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

// The RSSI at a distance (m): log-distance model, -75 dBm at 1 m and an exponent of 4, as
// measured with a STeaMi receiver in activites/ble-trilateration of the sample (Beacon_M1:
// -75 dBm at 1 m, n = 3.99).
export const RSSI_1M = -75;
export const EXPOSANT = 4;
export const rssiA = (metres) =>
  Math.max(-127, Math.min(20, Math.round(RSSI_1M - 10 * EXPOSANT * Math.log10(metres))));

// The delay of the event k of an advertisement, 0 to 10 ms, the same each time it is asked.
function delai(adresse, depuis, k) {
  let h = (Math.floor(depuis * 1000) ^ (k * 0x9e3779b1)) >>> 0;
  for (const octet of adresse) h = Math.imul(h ^ octet, 0x01000193) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return ((h >>> 8) % 1000) / 100;
}

const cleDe = (adresse) => Array.from(adresse, (o) => o.toString(16).padStart(2, '0')).join(':');

export function creerBle({ maintenant, publier = () => {} }) {
  let actif = false;
  let annonce = null; // { depuis, intervalle, connectable, adv, resp }
  let scan = null; // { debut, fin, intervalle, fenetre, actif }
  let livre = -Infinity; // the events of the air are given up to this time
  let file = []; // [{ temps, evenement, donnees }], in the order of time
  const voisins = new Map(); // address -> { adresse, distance, etats: [annonce] }

  function arreterAnnonce() {
    if (!annonce) return;
    annonce = null;
    publier({ depuis: maintenant(), intervalle: 0, connectable: false, adv: null, resp: null });
  }

  // The advertising events of the others in (debut, fin], in the scan.
  function evenementsDe(voisin, debut, fin) {
    const trouves = [];
    const rssi = rssiA(voisin.distance);
    voisin.etats.forEach((etat, rang) => {
      const jusqua = voisin.etats[rang + 1]?.depuis ?? Infinity;
      const bas = Math.max(debut, etat.depuis);
      const haut = Math.min(fin, jusqua);
      if (!(etat.intervalle > 0) || bas >= haut) return;
      const premier = Math.max(0, Math.floor((bas - etat.depuis - DELAI_MAX_MS) / etat.intervalle));
      const dernier = Math.floor((haut - etat.depuis) / etat.intervalle);
      for (let k = premier; k <= dernier; k++) {
        const t = etat.depuis + k * etat.intervalle + delai(voisin.adresse, etat.depuis, k);
        if (t <= bas || t > haut || t >= jusqua || !dansFenetre(t)) continue;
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
    });
    return trouves;
  }

  function dansFenetre(t) {
    if (t < scan.debut || t > scan.fin) return false;
    return (t - scan.debut) % scan.intervalle < scan.fenetre;
  }

  function enfiler(evenements) {
    file.push(...evenements);
    if (file.length > FILE_MAX) file = file.slice(-FILE_MAX);
  }

  // Gives what the air brought up to t.
  function avancer(t) {
    if (t <= livre) return;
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
    // active(): stopping the radio stops what it does.
    activer(oui) {
      if (!oui && actif) {
        arreterAnnonce();
        scan = null;
        file = [];
      }
      actif = Boolean(oui);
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

    // What the air says of another board: its address (6 bytes), its distance (m) and what
    // it advertises from depuis on (time of this board), as publier() gave it.
    entendre(adresse, distance, etat) {
      const cle = cleDe(adresse);
      if (!voisins.has(cle)) voisins.set(cle, { adresse: adresse.slice(), distance, etats: [] });
      const voisin = voisins.get(cle);
      voisin.distance = distance;
      if (!etat) return;
      const dernier = voisin.etats.at(-1);
      if (dernier?.depuis === etat.depuis) return; // the same, told again
      // In the order of time, whatever the order of the messages.
      voisin.etats.push({ ...etat, depuis: Math.max(etat.depuis, dernier?.depuis ?? -Infinity) });
    },

    // The time of the next event of the air, to wait no longer: null when nothing comes.
    echeance() {
      if (file.length > 0) return file[0].temps;
      if (!scan) return null;
      let prochaine = scan.fin;
      for (const { etats } of voisins.values()) {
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
    // typeAnnonce, rssi, donnees } for a result, null for the end of a scan.
    lire: () => file.shift() ?? null,
  };
}

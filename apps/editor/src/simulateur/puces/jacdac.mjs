// The Jacdac line of the board (USART1, its TX and RX on the single data wire) and the
// KittenBot modules of kit A plugged on it, frame by frame as the real modules answer
// (measured on kit A, 2026-12-16, bench V1c), behind the real jacdac library:
// - every 500 ms each module announces its services; the low nibble of its flags (0x031X)
//   counts the announces since it was plugged, up to 15, and the library sees a restart
//   when it goes down;
// - a get (0x1000 | register) gets a report, a set (0x2000 | register) with the flag ACK an
//   ACK (service 0x3F, command = crc of the frame); the broadcasts are ignored;
// - an event (0x8000 | counter << 8 | code) is sent 3 times, 20 ms apart (jacdac-c, not
//   measured on the kit);
// - the board reads back all that it writes: TX and RX share the line.
//
// modules: the keys of EMPLACEMENTS plugged for the program. lire(cle): what the panel sets
// for it, { branche, valeur }: 0 to 100 for a slider, a light or a magnet, clicks for a
// Rotary Button.
// anneau(cle, pixels, luminosite), identifier(cle): what the modules show. maintenant(): ms.

const CMD = 0x01;
const ACK = 0x02;
const CLASSE = 0x04;
const CONTROLE = 0;
const INDEX_ACK = 0x3f;
const GET = 0x1000;
const SET = 0x2000;
const EVENEMENT = 0x8000;
const IDENTIFIER = 0x81;
const PRODUIT = 0x181;
const LECTURE = 0x101;

const BOUTON = 0x1473a263;
const ENCODEUR = 0x10fa29c9;
const POTENTIOMETRE = 0x1f274746;
const LUMIERE = 0x17dc9a1c;
const AIMANT = 0x12fe180f;
const LED = 0x1609d4f0;

// services: in their order; produit: answer to 0x181, null when the module does not answer.
export const GENRES = Object.freeze({
  KeycapButton: { services: [BOUTON], produit: 926152985 },
  RotaryButton: { services: [ENCODEUR, BOUTON], produit: null },
  Slider: { services: [POTENTIOMETRE], produit: 1054684252 },
  LightSensor: { services: [LUMIERE], produit: 1017391393 },
  MagnetSensor: { services: [AIMANT], produit: 1018441315 },
  RgbRing: { services: [LED], produit: null },
});

// Two modules of each kind at most: 'Slider1', 'Slider2'...
export const EMPLACEMENTS = Object.freeze(
  Object.keys(GENRES).flatMap((genre) =>
    [1, 2].map((numero) => Object.freeze({ cle: `${genre}${numero}`, genre, numero })),
  ),
);

// The flags of an announce: 0x10 status LED, 0x100 ACK, 0x200 broadcast, + the counter.
const DRAPEAUX_ANNONCE = 0x0310;
const ANNONCES_MAX = 15;
const PERIODE_ANNONCE_MS = 500;
// The first announce after the module is powered: spread up to about 518 ms (measured).
const premiereAnnonce = (rang) => 37 + ((rang * 167) % 480);
const COPIES = 3;
const ECART_COPIES_MS = 20;
const MAINTIEN_MS = 500;
// A module answers a get or a set this long after the end of the frame (à confirmer).
const DELAI_REPONSE_MS = 1;
// The bits of a byte on the line: start, 8 data, stop.
const BITS_PAR_OCTET = 10;

const BAS = 0x01;
const HAUT = 0x02;
const TENU = 0x81;
const ACTIF = 0x01;
const INACTIF = 0x02;
// The kit magnet gives "active" at about -18.8 % (-6144 of i1.15), "inactive" back at 0;
// the threshold of "inactive" is à confirmer (the README says 0 below 12 %).
const SEUIL_AIMANT = 6144;

const PIXELS = 8;
const LUMINOSITE = 100; // u0.8, at the start and after a restart
const PUISSANCE_MA = 75;
const CRANS_PAR_TOUR = 20;

export function crc16(octets, debut, fin) {
  let c = 0xffff;
  for (let i = debut; i < fin; i++) {
    c ^= octets[i] << 8;
    for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c;
}

// A frame: id, 8 bytes; paquets: [{ index, commande, charge }].
export function trame(id, flags, paquets) {
  const taille = paquets.reduce((n, p) => n + ((4 + p.charge.length + 3) & ~3), 0);
  const octets = new Uint8Array(12 + taille);
  octets[2] = taille;
  octets[3] = flags;
  octets.set(id, 4);
  let p = 12;
  for (const { index, commande, charge } of paquets) {
    octets.set([charge.length, index, commande & 0xff, commande >> 8], p);
    octets.set(charge, p + 4);
    p += (4 + charge.length + 3) & ~3;
  }
  const c = crc16(octets, 2, octets.length);
  octets[0] = c & 0xff;
  octets[1] = c >> 8;
  return octets;
}

// The end of the frame at debut, -1 when there is none: frame_end() of jacdac.py.
function finDeTrame(octets, debut, n) {
  if (debut + 12 > n) return -1;
  const taille = octets[debut + 2];
  const fin = debut + 12 + taille;
  if (taille < 4 || fin > n) return -1;
  if ((octets[debut] | (octets[debut + 1] << 8)) !== crc16(octets, debut + 2, fin)) return -1;
  return fin;
}

const octetsDe = (n, taille) => Array.from({ length: taille }, (_, i) => (n >> (8 * i)) & 0xff);
const memeId = (a, b) => a.every((octet, i) => octet === b[i]);

// 8 bytes, distinct, stable: the first grows with the slot, as the order of devices().
function idDe(rang) {
  const id = [0x10 + 0x13 * rang];
  let x = 0x9e3779b1 ^ (rang * 0x85ebca6b);
  for (let i = 1; i < 8; i++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    id.push(x >>> 24);
  }
  return id;
}

export function creerLigneJacdac({ modules, lire, anneau, identifier, maintenant }) {
  let ouverte = false;
  let baud = 9600;
  let capacite = 64;
  let recus = []; // the bytes in the receive buffer
  let enRoute = []; // [{ temps, octets, cle }] in the order of temps: frames on the line

  const duree = (n) => (n * BITS_PAR_OCTET * 1000) / baud;

  const etats = modules.map((cle) => {
    const rang = EMPLACEMENTS.findIndex((e) => e.cle === cle);
    if (rang < 0) throw new Error(`jacdac: unknown module ${cle}`);
    const { genre } = EMPLACEMENTS[rang];
    return { cle, rang, genre, ...GENRES[genre], id: idDe(rang), branche: false };
  });

  function envoyer(temps, octets, cle) {
    const arrivee = { temps: temps + duree(octets.length), octets, cle };
    let i = enRoute.length;
    while (i > 0 && enRoute[i - 1].temps > arrivee.temps) i--;
    enRoute.splice(i, 0, arrivee);
  }

  const emettre = (m, temps, paquets) => envoyer(temps, trame(m.id, 0, paquets), m.cle);

  function evenement(m, index, code, charge, temps) {
    m.compteurs[index] = ((m.compteurs[index] ?? 0) % 127) + 1;
    const commande = EVENEMENT | (m.compteurs[index] << 8) | code;
    for (let k = 0; k < COPIES; k++) {
      emettre(m, temps + k * ECART_COPIES_MS, [{ index, commande, charge }]);
    }
  }

  const montrerAnneau = (m) => anneau(m.cle, m.pixels, m.luminosite);

  function allumer(m, t) {
    Object.assign(m, {
      branche: true,
      annonces: 0,
      prochaine: t + premiereAnnonce(m.rang),
      compteurs: {},
      appui: null,
      actif: false,
    });
    if (m.genre === 'RgbRing') {
      Object.assign(m, {
        pixels: new Uint8Array(3 * PIXELS),
        luminosite: LUMINOSITE,
        puissance: PUISSANCE_MA,
      });
      montrerAnneau(m);
    }
  }

  function eteindre(m, t) {
    m.branche = false;
    enRoute = enRoute.filter((e) => e.cle !== m.cle || e.temps <= t);
    if (m.genre === 'RgbRing') anneau(m.cle, new Uint8Array(3 * PIXELS), 0);
  }

  const indexBouton = (m) => m.services.indexOf(BOUTON) + 1;

  // What happened to a module up to t: plugged or not, its announces, its events.
  function suivre(m, t) {
    const { branche, valeur } = lire(m.cle);
    if (branche !== m.branche) (branche ? allumer : eteindre)(m, t);
    if (!m.branche) return;
    m.valeur = valeur;
    while (m.prochaine <= t) {
      m.annonces = Math.min(ANNONCES_MAX, m.annonces + 1);
      const drapeaux = octetsDe(DRAPEAUX_ANNONCE | m.annonces, 2);
      const charge = [...drapeaux, 0, 0, ...m.services.flatMap((s) => octetsDe(s, 4))];
      emettre(m, m.prochaine, [{ index: CONTROLE, commande: 0, charge }]);
      m.prochaine += PERIODE_ANNONCE_MS;
    }
    if (m.appui !== null) {
      while (m.maintien <= t) {
        evenement(m, indexBouton(m), TENU, octetsDe(m.maintien - m.appui, 4), m.maintien);
        m.maintien += MAINTIEN_MS;
      }
    }
    if (m.genre === 'MagnetSensor') {
      const actif = Math.abs(intensite(m)) >= SEUIL_AIMANT;
      if (actif !== m.actif) {
        m.actif = actif;
        evenement(m, 1, actif ? ACTIF : INACTIF, [], t);
      }
    }
  }

  // The magnet: i1.15, negative for the pole of the kit magnet.
  const intensite = (m) => -Math.round((m.valeur / 100) * 32767);

  function registre(m, service, reg) {
    if (service === BOUTON && reg === LECTURE) return octetsDe(m.appui === null ? 0 : 0xffff, 2);
    if (service === ENCODEUR && reg === LECTURE) return octetsDe(m.valeur, 4);
    if (service === ENCODEUR && reg === 0x180) return octetsDe(CRANS_PAR_TOUR, 2);
    // 8 bits of resolution: 0x00d8, 0x00da... measured on the kit slider.
    if (service === POTENTIOMETRE && reg === LECTURE) {
      return octetsDe(Math.round((m.valeur / 100) * 255) << 8, 2);
    }
    if (service === LUMIERE && reg === LECTURE) {
      return octetsDe(Math.round((m.valeur / 100) * 65535), 2);
    }
    if (service === AIMANT && reg === LECTURE) return octetsDe(intensite(m), 2);
    if (service === LED) {
      if (reg === 0x182) return octetsDe(PIXELS, 2);
      if (reg === 0x01) return [m.luminosite];
      if (reg === 0x07) return octetsDe(m.puissance, 2);
      if (reg === 0x02) return [...m.pixels];
    }
    return null;
  }

  function ecrireRegistre(m, service, reg, charge) {
    if (service !== LED) return;
    if (reg === 0x02) {
      m.pixels = new Uint8Array(3 * PIXELS);
      m.pixels.set(charge.slice(0, 3 * PIXELS));
    } else if (reg === 0x01 && charge.length >= 1) m.luminosite = charge[0];
    else if (reg === 0x07 && charge.length >= 2) m.puissance = charge[0] | (charge[1] << 8);
    else return;
    montrerAnneau(m);
  }

  function repondre(m, index, commande, charge, t) {
    if (index === CONTROLE) {
      if (commande === (GET | PRODUIT) && m.produit !== null) {
        emettre(m, t, [{ index, commande, charge: octetsDe(m.produit, 4) }]);
      } else if (commande === IDENTIFIER) identifier(m.cle);
      return;
    }
    const service = m.services[index - 1];
    if (service === undefined) return;
    const reg = commande & 0x0fff;
    if ((commande & 0xf000) === GET) {
      const valeur = registre(m, service, reg);
      if (valeur) emettre(m, t, [{ index, commande, charge: valeur }]);
    } else if ((commande & 0xf000) === SET) ecrireRegistre(m, service, reg, charge);
  }

  // A frame of the board, whose end is on the line at t.
  function recevoir(octets, debut, fin, t) {
    const flags = octets[debut + 3];
    if (!(flags & CMD) || flags & CLASSE) return;
    const id = octets.subarray(debut + 4, debut + 12);
    const m = etats.find((e) => e.branche && memeId(e.id, id));
    if (!m) return;
    const reponse = t + DELAI_REPONSE_MS;
    for (let p = debut + 12; p + 4 <= fin; p += (4 + octets[p] + 3) & ~3) {
      const commande = octets[p + 2] | (octets[p + 3] << 8);
      const charge = [...octets.subarray(p + 4, p + 4 + octets[p])];
      repondre(m, octets[p + 1], commande, charge, reponse);
    }
    if (flags & ACK) {
      const crc = octets[debut] | (octets[debut + 1] << 8);
      emettre(m, reponse, [{ index: INDEX_ACK, commande: crc, charge: [] }]);
    }
  }

  function avancer(t) {
    for (const m of etats) suivre(m, t);
    let n = 0;
    while (n < enRoute.length && enRoute[n].temps <= t) n++;
    for (const { octets } of enRoute.splice(0, n)) {
      if (!ouverte) continue;
      for (const octet of octets) if (recus.length < capacite) recus.push(octet);
    }
  }

  // Powered with the board.
  for (const m of etats) suivre(m, maintenant());

  return {
    // machine.UART(1, baud, rxbuf=capacite): a new receive buffer, empty.
    ouvrir(debit, taille) {
      avancer(maintenant());
      ouverte = true;
      baud = debit;
      capacite = taille;
      recus = [];
    },
    fermer() {
      avancer(maintenant());
      ouverte = false;
      recus = [];
    },
    disponibles() {
      avancer(maintenant());
      return recus.length;
    },
    // At most n bytes of the receive buffer.
    lire(n) {
      avancer(maintenant());
      return Uint8Array.from(recus.splice(0, n));
    },
    // Bytes of the board, from now on.
    ecrire(octets) {
      const t = maintenant();
      avancer(t);
      const fin = t + duree(octets.length);
      envoyer(t, Uint8Array.from(octets), null);
      for (let i = 0; i + 12 <= octets.length;) {
        const finTrame = finDeTrame(octets, i, octets.length);
        if (finTrame < 0) {
          i++;
          continue;
        }
        recevoir(octets, i, finTrame, fin);
        i = finTrame;
      }
    },
    // The button of a Keycap Button or a Rotary Button, at the time t.
    appuyer(cle, appuye, t) {
      const m = etats.find((e) => e.cle === cle);
      if (!m) return;
      suivre(m, t);
      if (!m.branche || appuye === (m.appui !== null)) return;
      if (appuye) {
        m.appui = t;
        m.maintien = t + MAINTIEN_MS;
        evenement(m, indexBouton(m), BAS, [], t);
      } else {
        evenement(m, indexBouton(m), HAUT, octetsDe(t - m.appui, 4), t);
        m.appui = null;
      }
    },
  };
}

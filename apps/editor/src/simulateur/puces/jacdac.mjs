// The KittenBot modules of kit A plugged on the Jacdac line of the board, frame by frame as
// the real modules answer (measured on kit A, 2026-12-16, bench V1c), behind the real jacdac
// library. Each kind is a description of a module (its services and registers) and a small
// behaviour (what the panel sets, the button held, the magnet); the line itself, its announces,
// gets, sets and events, is in ligneJacdac.mjs.
//
// modules: the keys of EMPLACEMENTS plugged for the program. lire(cle): what the panel sets
// for it, { branche, valeur }: 0 to 100 for a slider, a light or a magnet, clicks for a
// Rotary Button.
// anneau(cle, pixels, luminosite), identifier(cle): what the modules show. maintenant(): ms.
// autres: { surEcriture, surCommande, identifier }, those of the modules that the caller plugs
// itself on the line, as in ligneJacdac.mjs.
import { creerLigne } from './ligneJacdac.mjs';

export { crc16, trame } from './ligneJacdac.mjs';

const LECTURE = 0x101;

const MAINTIEN_MS = 500;
// A module blinks so long after identify(), one of the page too.
export const IDENTIFICATION_MS = 2000;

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

const octetsDe = (n, taille) => Array.from({ length: taille }, (_, i) => (n >> (8 * i)) & 0xff);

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

// 8 bytes, distinct, stable: the first grows with the slot, as the order of devices().
function idDe(rang, premier = 0x10 + 0x13 * rang) {
  const id = [premier];
  let x = 0x9e3779b1 ^ (rang * 0x85ebca6b);
  for (let i = 1; i < 8; i++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    id.push(x >>> 24);
  }
  return id;
}

// The registers of a service of each class, as the module has them when it starts:
// [number, bytes, writable by the program]. The value that the panel moves (0x101) starts at 0
// and is kept up to date by the behaviour.
const REGISTRES = {
  [BOUTON]: [[LECTURE, [0, 0], false]],
  [ENCODEUR]: [
    [LECTURE, [0, 0, 0, 0], false],
    [0x180, octetsDe(CRANS_PAR_TOUR, 2), false],
  ],
  [POTENTIOMETRE]: [[LECTURE, [0, 0], false]],
  [LUMIERE]: [[LECTURE, [0, 0], false]],
  [AIMANT]: [[LECTURE, [0, 0], false]],
  [LED]: [
    [0x02, new Array(3 * PIXELS).fill(0), true],
    [0x01, [LUMINOSITE], true],
    [0x07, octetsDe(PUISSANCE_MA, 2), true],
    [0x182, octetsDe(PIXELS, 2), false],
  ],
};

// What each class reads at 0x101, from what the panel sets and from the button.
// The magnet: i1.15, negative for the pole of the kit magnet.
const intensite = (valeur) => -Math.round((valeur / 100) * 32767);
const LECTURES = {
  [BOUTON]: ({ appui }) => octetsDe(appui === null ? 0 : 0xffff, 2),
  [ENCODEUR]: ({ valeur }) => octetsDe(valeur, 4),
  // 8 bits of resolution: 0x00d8, 0x00da... measured on the kit slider.
  [POTENTIOMETRE]: ({ valeur }) => octetsDe(Math.round((valeur / 100) * 255) << 8, 2),
  [LUMIERE]: ({ valeur }) => octetsDe(Math.round((valeur / 100) * 65535), 2),
  [AIMANT]: ({ valeur }) => octetsDe(intensite(valeur), 2),
};

// The first announce after the module is powered: spread up to about 518 ms (measured).
const premiereAnnonce = (rang) => 37 + ((rang * 167) % 480);

// The places of the modules of the page (modulesExternes.mjs), after those of kit A for the
// library, which sorts the ids: the last one of kit A starts with 225.
export const PLACES_EXTERNES = 16;
const PREMIER_EXTERNE = 226;
export function appareilExterne(place) {
  const rang = EMPLACEMENTS.length + place;
  return { id: idDe(rang, PREMIER_EXTERNE + place), premiereAnnonce: premiereAnnonce(rang) };
}

// That of a place of kit A, whoever answers for it: the engine, or the page.
export function appareilDuKit(cle) {
  const rang = EMPLACEMENTS.findIndex((e) => e.cle === cle);
  if (rang < 0) throw new Error(`jacdac: unknown module ${cle}`);
  return { id: idDe(rang), premiereAnnonce: premiereAnnonce(rang) };
}

function moduleDe({ cle, genre }) {
  const { services, produit } = GENRES[genre];
  return {
    cle,
    ...appareilDuKit(cle),
    produit,
    branche: false,
    services: services.map((classe) => ({ classe, registres: REGISTRES[classe] })),
  };
}

// What a kind does around its module: reads the panel, keeps the registers, holds the button,
// watches the magnet, shows the ring. Gives the behaviour of the line, with appuyer(appuye, t)
// and surEcriture(numero, octets) in addition, for the page and the line.
function comportementDe({ cle, genre }, { ligne, lire, anneau }) {
  const classes = GENRES[genre].services;
  const bouton = classes.indexOf(BOUTON);
  const aimant = classes.indexOf(AIMANT);
  const avecAnneau = classes.includes(LED);
  const etat = { branche: false, valeur: 0, appui: null, maintien: 0, actif: false };
  let pixels = new Uint8Array(3 * PIXELS);
  let luminosite = LUMINOSITE;

  const montrerAnneau = () => anneau(cle, pixels, luminosite);

  function lectures() {
    classes.forEach((classe, service) => {
      if (LECTURES[classe]) ligne.changer(cle, service, LECTURE, LECTURES[classe](etat));
    });
  }

  function brancher(oui) {
    etat.branche = oui;
    ligne.brancher(cle, oui);
    if (oui) {
      Object.assign(etat, { appui: null, actif: false });
      pixels = new Uint8Array(3 * PIXELS);
      luminosite = LUMINOSITE;
      if (avecAnneau) montrerAnneau();
    } else if (avecAnneau) anneau(cle, new Uint8Array(3 * PIXELS), 0);
  }

  return {
    avant() {
      const { branche, valeur } = lire(cle);
      if (branche !== etat.branche) brancher(branche);
      if (!etat.branche) return;
      etat.valeur = valeur;
      lectures();
    },
    apres(t) {
      if (etat.appui !== null) {
        while (etat.maintien <= t) {
          ligne.evenement(
            cle,
            bouton,
            TENU,
            octetsDe(etat.maintien - etat.appui, 4),
            etat.maintien,
          );
          etat.maintien += MAINTIEN_MS;
        }
      }
      if (aimant >= 0) {
        const actif = Math.abs(intensite(etat.valeur)) >= SEUIL_AIMANT;
        if (actif !== etat.actif) {
          etat.actif = actif;
          ligne.evenement(cle, aimant, actif ? ACTIF : INACTIF, [], t);
        }
      }
    },
    // The ring keeps 24 bytes of pixels, one of brightness, two of power, and nothing else.
    ...(avecAnneau && {
      ecriture(service, numero, octets) {
        if (numero === 0x02)
          return Uint8Array.from({ length: 3 * PIXELS }, (_, i) => octets[i] ?? 0);
        if (numero === 0x01) return octets.length >= 1 ? [octets[0]] : null;
        if (numero === 0x07) return octets.length >= 2 ? octets.slice(0, 2) : null;
        return octets;
      },
    }),
    surEcriture(numero, octets) {
      if (numero === 0x02) pixels = octets;
      else if (numero === 0x01) luminosite = octets[0];
      montrerAnneau();
    },
    // The button of a Keycap Button or a Rotary Button, at the time t.
    appuyer(appuye, t) {
      if (bouton < 0) return;
      ligne.suivre(cle, t);
      if (!etat.branche || appuye === (etat.appui !== null)) return;
      if (appuye) {
        etat.appui = t;
        etat.maintien = t + MAINTIEN_MS;
        ligne.evenement(cle, bouton, BAS, [], t);
      } else {
        ligne.evenement(cle, bouton, HAUT, octetsDe(t - etat.appui, 4), t);
        etat.appui = null;
      }
      lectures();
    },
  };
}

export function creerLigneJacdac({ modules, lire, anneau, identifier, autres, ...options }) {
  const comportements = new Map();
  const { maintenant } = options;
  const ligne = creerLigne({
    ...options,
    surEcriture(cle, service, numero, octets) {
      const comportement = comportements.get(cle);
      if (comportement) comportement.surEcriture(numero, octets);
      else autres.surEcriture(cle, service, numero, octets);
    },
    surCommande(cle, ...recu) {
      if (!comportements.has(cle)) autres.surCommande(cle, ...recu);
    },
    identifier: (cle) => (comportements.has(cle) ? identifier(cle) : autres.identifier(cle)),
  });
  for (const cle of modules) {
    const emplacement = EMPLACEMENTS.find((e) => e.cle === cle);
    if (!emplacement) throw new Error(`jacdac: unknown module ${cle}`);
    const comportement = comportementDe(emplacement, { ligne, lire, anneau });
    comportements.set(cle, comportement);
    ligne.poser(moduleDe(emplacement), comportement);
  }
  // Powered with the board.
  for (const cle of modules) ligne.suivre(cle, maintenant());

  return {
    ...ligne,
    appuyer: (cle, appuye, t) => comportements.get(cle)?.appuyer(appuye, t),
  };
}

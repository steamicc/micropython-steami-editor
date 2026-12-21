// The I2C bridge of the DAPLink chip of the board (STM32F103, at 0x3B), as its firmware
// answers it (source/board/steami/steami32.c of steamicc/DAPLink, release 2026-11-29.5):
// not a bank of registers, each write is a command, its first byte, and its arguments.
// A command that has work to do keeps the chip busy (bit BUSY of STATUS) for the time that
// it takes on the board; meanwhile, the chip takes only WHO_AM_I, GET_VERSION, STATUS
// and ERROR. A read gives the answer of the last command that has one.
//
// stockage: coteCarte() of stockage.mjs, the config zone and the file, which stay from one
// program to the next. maintenant(): ms.
import { TAILLE_CONFIG, TAILLE_FICHIER, TAILLE_NOM, TAILLE_SECTEUR } from '../stockage.mjs';

const WHO_AM_I = 0x01;
const GET_VERSION = 0x02;
const SET_FILENAME = 0x03;
const GET_FILENAME = 0x04;
const CLEAR_FLASH = 0x10;
const WRITE_DATA = 0x11;
const READ_SECTOR = 0x20;
const WRITE_CONFIG = 0x30;
const READ_CONFIG = 0x31;
const CLEAR_CONFIG = 0x32;
const STATUS = 0x80;
const ERROR_STATUS = 0x81;

const IDENTITE = 0x4c;
const STATUS_VERSION = 0x01;
const STATUS_BUSY = 0x80;
const MAUVAIS_PARAMETRE = 0x01;
const FICHIER_PLEIN = 0x20;
const MAUVAIS_NOM = 0x40;
const ECHEC = 0x80;

// The answer of GET_VERSION: 'STM1', then the release and its date, little-endian.
const RELEASE = 5;
const DATE = 20261129;
const VERSION = Uint8Array.from([
  ...'STM1'.split('').map((c) => c.charCodeAt(0)),
  ...[RELEASE, DATE].flatMap((n) => [0, 8, 16, 24].map((decalage) => (n >> decalage) & 0xff)),
]);

// The times of the board, in ms (estimates): about 6 ms a byte to append to the file
// (usb_file.py of the library), a 64 KB block erased in 150 ms (W25Q64JV, typical; 0.4 s at
// least, ~20 s for the whole flash, as UsbFile.clear() says), a page of the internal flash
// erased then written for the config zone.
const MS_PAR_OCTET = 6;
const MS_PAR_BLOC = 150;
const OCTETS_PAR_BLOC = 65536;
const MS_EFFACEMENT_MIN = 400;
const MS_NOM = 50;
const MS_CONFIG = 25;
const MS_LECTURE = 1;

// Characters that an 8.3 name may not have (filename_valid() of DAPLink).
const INTERDITS = new Set([
  0x22, 0x2a, 0x2b, 0x2c, 0x2e, 0x2f, 0x3a, 0x3b, 0x3c, 0x3d, 0x3e, 0x3f, 0x5b, 0x5c, 0x5d, 0x7c,
]);
const caractereValide = (c) =>
  !(c >= 0x61 && c <= 0x7a) && !(c < 0x20 && c !== 0x05) && !INTERDITS.has(c);
const nomValide = (nom) => ![0xe5, 0x00, 0x20].includes(nom[0]) && [...nom].every(caractereValide);

const motDe = (octets) => (octets[0] << 8) | octets[1];

export function creerDaplink({ stockage, maintenant }) {
  let occupeJusqua = -Infinity;
  let erreur = 0;
  let reponse = new Uint8Array(0);

  const occupe = () => maintenant() < occupeJusqua;
  const occuper = (ms) => {
    occupeJusqua = maintenant() + ms;
  };

  // The work of a command, which the chip does after it has taken it: its failure is
  // seen in ERROR until the next command, which clears it.
  const taches = {
    [SET_FILENAME](rx) {
      occuper(MS_NOM);
      if (rx.length !== TAILLE_NOM) erreur |= MAUVAIS_PARAMETRE;
      else if (!nomValide(rx)) erreur |= MAUVAIS_NOM;
      else stockage.ecrireNom(rx);
    },
    [GET_FILENAME]() {
      occuper(MS_LECTURE);
      reponse = stockage.lireNom();
    },
    [CLEAR_FLASH]() {
      const blocs = Math.ceil(stockage.taille() / OCTETS_PAR_BLOC);
      occuper(Math.max(MS_EFFACEMENT_MIN, MS_PAR_BLOC * blocs));
      stockage.effacerFichier();
      erreur &= ~FICHIER_PLEIN;
    },
    [WRITE_DATA](rx) {
      if (rx.length < 2) {
        erreur |= MAUVAIS_PARAMETRE;
        return;
      }
      const donnees = rx.subarray(1, 1 + rx[0]);
      occuper(MS_PAR_OCTET * donnees.length);
      if (stockage.taille() === TAILLE_FICHIER) erreur |= FICHIER_PLEIN;
      else stockage.ajouter(donnees);
    },
    [READ_SECTOR](rx) {
      occuper(MS_LECTURE);
      if (rx.length !== 2) erreur |= MAUVAIS_PARAMETRE;
      else if (motDe(rx) >= TAILLE_FICHIER / TAILLE_SECTEUR) erreur |= ECHEC;
      else reponse = stockage.lireSecteur(motDe(rx));
    },
    [READ_CONFIG](rx) {
      occuper(MS_LECTURE);
      if (rx.length !== 2) erreur |= MAUVAIS_PARAMETRE;
      else if (motDe(rx) + TAILLE_SECTEUR > TAILLE_CONFIG) erreur |= ECHEC;
      else reponse = stockage.lireConfig(motDe(rx), TAILLE_SECTEUR);
    },
    [WRITE_CONFIG](rx) {
      if (rx.length < 3 || rx[2] > rx.length - 3) {
        erreur |= MAUVAIS_PARAMETRE;
        return;
      }
      occuper(MS_CONFIG);
      const debut = motDe(rx);
      if (debut + rx[2] > TAILLE_CONFIG) erreur |= ECHEC;
      else stockage.ecrireConfig(debut, rx.subarray(3, 3 + rx[2]));
    },
    [CLEAR_CONFIG]() {
      occuper(MS_CONFIG);
      stockage.effacerConfig();
    },
  };

  // The commands answered at once, even when busy.
  const immediates = {
    [WHO_AM_I]: () => Uint8Array.of(IDENTITE),
    [GET_VERSION]: () => VERSION,
    [STATUS]: () => Uint8Array.of(STATUS_VERSION | (occupe() ? STATUS_BUSY : 0)),
    [ERROR_STATUS]() {
      const valeur = erreur;
      erreur = 0;
      return Uint8Array.of(valeur);
    },
  };

  return {
    ecrire([commande, ...arguments_]) {
      const rx = Uint8Array.from(arguments_);
      const immediate = immediates[commande];
      if (immediate) reponse = immediate();
      // An unknown command, or one sent while busy, is ignored.
      erreur &= ~ECHEC;
      if (!immediate && taches[commande] && !occupe()) taches[commande](rx);
    },
    lire: (n) => Uint8Array.from({ length: n }, (_, i) => reponse[i] ?? 0xff),
  };
}

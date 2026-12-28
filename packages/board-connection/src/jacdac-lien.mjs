// The Jacdac frames that the program of the board receives and sends, read in its memory through
// the debug port while it runs. The program (MicroPython, Arduino or MakeCode) keeps an exchange
// buffer and leaves its address in one word of the RAM. Contract:
// https://github.com/steamicc/micropython-steami-lib/blob/main/docs/superpowers/specs/2026-12-28-jacdac-usb-bridge-design.md
//
// Reading only: the place for the frames of the computer is left alone.
import { EN_TETE } from './jacdac-trames.mjs';

// Where the address may be: the common place, then the end of the RAM, used by the MakeCode
// programs made before it.
export const PLACES_JACDAC = Object.freeze([0x200327fc, 0x2002fffc]);

// The RAM that a program can use: SRAM1, then the open part of SRAM2A.
const RAM = [0x20000000, 0x20032800];
// Raises an interrupt of the board: one bit for each.
const NVIC_ISPR = 0xe000e200;

// The buffer, in words: the signature, the number of the interrupt, a frame for the computer, a
// frame for the board.
const SIGNATURE = [0x786d444a, 0xb0a6c0e9];
const TRAME = 3;
const TAILLE_ZONE = 4 * (TRAME + 2 * 64);
// One USB packet: the start of the buffer and a short frame, as most are.
const PREMIERE_LECTURE = 14;

// The size given by a program that starts: nobody has read its buffer yet.
const PERSONNE = 0xff;
const TRAME_MAX = 252;
// What the buffer and its queue may hold from before: this many frames are old ones.
const ANCIENNES = 11;

// Nothing to read: time before the next look.
export const PAUSE_JACDAC_MS = 10;
// No buffer: time before the next search. Short: until it is found, the board drops its frames, and
// a program may write a value only once.
export const RECHERCHE_JACDAC_MS = 100;
// No answer of the board: time before the next try.
export const ERREUR_JACDAC_MS = 1000;
// No frame for this long: the program is over, or waits, or its buffer is at the other place.
// Modules and the board announce themselves every 500 ms.
export const SILENCE_JACDAC_MS = 3000;

const tailleDe = (mot) => (mot >>> 16) & 0xff;
const estZone = (mots) => mots[0] === SIGNATURE[0] && mots[1] === SIGNATURE[1];

// acceder(fn): carte.accederMemoire. surTrame(octets): each frame, both ways, in their order.
// surDepart(): a program has just started its bus. surEtat(actif): frames come, or no more; told
// when it changes, the first time included.
// Gives { demarrer, arreter }: nothing is read of the board outside them.
export function creerLienJacdac({
  acceder,
  surTrame,
  surDepart = () => {},
  surEtat = () => {},
  maintenant = () => performance.now(),
  attendre = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms)),
}) {
  // Of the loop that runs, null when stopped: a new one never lets an old one go on.
  let boucle = null;
  let zone = 0; // the address of the buffer, 0 when it is not known
  let place = 0; // the rank of the place where the next search starts
  let anciennes = 0; // how many frames may still be old ones
  let derniere = 0; // when the last frame came, or the buffer was found
  let actif = null;

  function dire(nouveau) {
    if (nouveau === actif) return;
    actif = nouveau;
    surEtat(actif);
  }

  async function chercher({ lire }) {
    for (let i = 0; i < PLACES_JACDAC.length; i++) {
      const rang = (place + i) % PLACES_JACDAC.length;
      const [adresse] = await lire(PLACES_JACDAC[rang], 1);
      if (adresse % 4 || adresse < RAM[0] || adresse > RAM[1] - TAILLE_ZONE) continue;
      if (estZone(await lire(adresse, 2))) {
        place = rang;
        return adresse;
      }
    }
    return 0;
  }

  // The buffer of a program that is gone stays in the RAM: the next search starts elsewhere.
  function oublier() {
    zone = 0;
    place = (place + 1) % PLACES_JACDAC.length;
  }

  // { octets, depart }: the frame that waits, or null.
  async function prendre({ lire, ecrire }, adresse) {
    const mots = await lire(adresse, PREMIERE_LECTURE);
    if (!estZone(mots)) return null;
    const taille = tailleDe(mots[TRAME]);
    if (!taille) return { octets: null };
    let octets = null;
    if (taille <= TRAME_MAX - EN_TETE) {
      const nombre = Math.ceil((EN_TETE + taille) / 4);
      const tous = new Uint32Array(nombre);
      const lus = mots.slice(TRAME, TRAME + nombre);
      tous.set(lus);
      if (nombre > lus.length) {
        const suite = await lire(adresse + 4 * PREMIERE_LECTURE, nombre - lus.length);
        tous.set(suite, lus.length);
      }
      octets = new Uint8Array(tous.buffer, 0, EN_TETE + taille);
    }
    // The place is free: the board puts the next frame there.
    await ecrire(adresse + 4 * TRAME, new Uint32Array([0]));
    const interruption = mots[2] & 0xff;
    await ecrire(
      NVIC_ISPR + 4 * (interruption >> 5),
      new Uint32Array([(1 << (interruption & 31)) >>> 0]),
    );
    return { octets, depart: taille === PERSONNE };
  }

  // Gives the time before the next turn.
  async function tour(jeton) {
    if (!zone) {
      const trouvee = await acceder(chercher);
      if (boucle !== jeton) return 0;
      zone = trouvee;
      if (!zone) {
        dire(false);
        return RECHERCHE_JACDAC_MS;
      }
      anciennes = ANCIENNES;
      derniere = maintenant();
    }
    const adresse = zone;
    const lue = await acceder((memoire) => prendre(memoire, adresse));
    if (boucle !== jeton) return 0;
    if (!lue) {
      zone = 0; // another program runs: its buffer is somewhere else
      return 0;
    }
    if (lue.depart) {
      anciennes = 0;
      derniere = maintenant();
      surDepart();
    }
    if (!lue.octets) {
      // The queue is empty: what comes now is new.
      if (!lue.depart) anciennes = 0;
      if (maintenant() - derniere < SILENCE_JACDAC_MS) return PAUSE_JACDAC_MS;
      dire(false);
      oublier();
      return RECHERCHE_JACDAC_MS;
    }
    if (anciennes) {
      anciennes--;
      return 0;
    }
    derniere = maintenant();
    dire(true);
    surTrame(lue.octets);
    return 0;
  }

  async function tourner(jeton) {
    while (boucle === jeton) {
      let pause;
      try {
        pause = await tour(jeton);
      } catch {
        // A download, a board that restarts or sleeps... The buffer may still be there: its
        // signature is read again each time.
        if (boucle !== jeton) return;
        if (zone && maintenant() - derniere >= SILENCE_JACDAC_MS) {
          dire(false);
          oublier();
        }
        pause = zone ? ERREUR_JACDAC_MS / 4 : ERREUR_JACDAC_MS;
      }
      if (pause && boucle === jeton) await attendre(pause);
    }
  }

  return {
    demarrer() {
      if (boucle) return;
      boucle = {};
      zone = 0;
      place = 0;
      actif = null;
      void tourner(boucle);
    },
    arreter() {
      boucle = null;
    },
  };
}

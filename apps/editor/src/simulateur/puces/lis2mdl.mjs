// LIS2MDL: magnetometer, at the level of its registers (ST datasheet DS12144). Its driver
// reads raw int16 values, little-endian, of 1.5 mG (0.15 µT) each, from 0x68, with the bit 7
// of the address set for the auto-increment: the 128 registers wrap. The chip computes them,
// at each read, from the motion of the board (mouvement.mjs), less its hard-iron offsets.
import { creerAccesRegistres } from './bus.mjs';

const OFFSET = 0x45;
const WHO_AM_I = 0x4f;
const CFG_A = 0x60;
const CFG_C = 0x62;
const STATUS = 0x67;
const OUT = 0x68;
const OUT_TEMP = 0x6e;

const UT_PAR_LSB = 0.15;
const SOFT_RST = 0x20;
const REBOOT = 0x40;
const MODE = 0x03;
const CONTINU = 0x00;
const UNIQUE = 0x01;
const ZYXDA = 0x08;

const entier16 = (v) => Math.max(-32768, Math.min(32767, Math.round(v)));

// champ(): [x, y, z] in µT; temperature(): in °C.
export function creerLis2mdl({ champ, temperature }) {
  const r = new Uint8Array(128);
  const mot = (adresse, v) => {
    r[adresse] = v & 0xff;
    r[adresse + 1] = (v >> 8) & 0xff;
  };
  const lireMot = (adresse) => (((r[adresse + 1] << 8) | r[adresse]) << 16) >> 16;

  function reinitialiser() {
    r.fill(0);
    r[WHO_AM_I] = 0x40;
    r[CFG_A] = MODE; // idle
  }

  const mode = () => r[CFG_A] & MODE;

  // Idle keeps the last values; single measures once, then the chip is idle again.
  function mesurer() {
    if (mode() !== CONTINU && mode() !== UNIQUE) return;
    champ().forEach((ut, i) =>
      mot(OUT + 2 * i, entier16(ut / UT_PAR_LSB - lireMot(OFFSET + 2 * i))),
    );
    mot(OUT_TEMP, entier16((temperature() - 25) * 8));
    if (mode() === UNIQUE) r[CFG_A] |= MODE;
  }

  reinitialiser();
  return creerAccesRegistres({
    taille: r.length,
    avantLecture(registre) {
      if (registre >= OUT && registre < OUT_TEMP + 2) mesurer();
    },
    lireRegistre(registre) {
      if (registre === STATUS) return mode() === CONTINU || mode() === UNIQUE ? ZYXDA : 0;
      return r[registre];
    },
    ecrireRegistre(registre, valeur) {
      if (registre === CFG_A && valeur & SOFT_RST) {
        reinitialiser();
      } else if (
        (registre >= OFFSET && registre < OFFSET + 6) ||
        (registre >= CFG_A && registre <= CFG_C)
      ) {
        r[registre] = registre === CFG_A ? valeur & ~REBOOT : valeur;
      }
    },
  });
}

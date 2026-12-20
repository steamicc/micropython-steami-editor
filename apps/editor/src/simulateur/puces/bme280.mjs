// BME280: temperature, humidity and pressure, at the level of its registers (Bosch
// datasheet BST-BME280-DS002). The chip gives raw measures; its driver computes the
// values from them and from the trimming values. Here the raw measures are searched
// for, so that the driver finds the values that are asked for.
import { creerAccesRegistres } from './bus.mjs';

// Trimming values of the same order as those of a real chip.
const T = [27504, 26435, -1000];
const P = [36477, -10685, 3024, 2855, 140, -7, 15500, -14600, 6000];
const H = { h1: 75, h2: 370, h3: 0, h4: 313, h5: 50, h6: 30 };

const CHIP_ID = 0xd0;
const RESET = 0xe0;
const CTRL_HUM = 0xf2;
const CTRL_MEAS = 0xf4;
const MESURES = 0xf7;

// The formulas of the datasheet (4.2.3), in floating point.
function tFine(brut) {
  const v1 = (brut / 16384 - T[0] / 1024) * T[1];
  const v2 = (brut / 131072 - T[0] / 8192) ** 2 * T[2];
  return v1 + v2;
}
const temperature = (brut) => tFine(brut) / 5120;

function pression(brut, fine) {
  let v1 = fine / 2 - 64000;
  let v2 = (v1 * v1 * P[5]) / 32768 + v1 * P[4] * 2;
  v2 = v2 / 4 + P[3] * 65536;
  v1 = ((P[2] * v1 * v1) / 524288 + P[1] * v1) / 524288;
  v1 = (1 + v1 / 32768) * P[0];
  const p = ((1048576 - brut - v2 / 4096) * 6250) / v1;
  v1 = (P[8] * p * p) / 2147483648;
  v2 = (p * P[7]) / 32768;
  return (p + (v1 + v2 + P[6]) / 16) / 100;
}

function humidite(brut, fine) {
  let h = fine - 76800;
  h =
    (brut - (H.h4 * 64 + (H.h5 / 16384) * h)) *
    ((H.h2 / 65536) * (1 + (H.h6 / 67108864) * h * (1 + (H.h3 / 67108864) * h)));
  return Math.min(100, Math.max(0, h * (1 - (H.h1 * h) / 524288)));
}

// The raw measure for which the monotonic function f is the closest to cible.
function chercher(f, cible, max) {
  const croissante = f(max) > f(0);
  let bas = 0;
  let haut = max;
  while (bas < haut) {
    const milieu = (bas + haut) >> 1;
    if (f(milieu) < cible === croissante) bas = milieu + 1;
    else haut = milieu;
  }
  return bas;
}

// reglage(nom) gives what to measure: 'temperature', 'humidite' or 'pression'.
export function creerBme280(reglage) {
  const r = new Uint8Array(256);
  const mot = (adresse, v) => {
    r[adresse] = v & 0xff;
    r[adresse + 1] = (v >> 8) & 0xff;
  };
  const mesure20 = (adresse, v) => {
    r[adresse] = v >> 12;
    r[adresse + 1] = (v >> 4) & 0xff;
    r[adresse + 2] = (v & 0x0f) << 4;
  };

  function reinitialiser() {
    r.fill(0);
    r[CHIP_ID] = 0x60;
    T.forEach((v, i) => mot(0x88 + 2 * i, v));
    P.forEach((v, i) => mot(0x8e + 2 * i, v));
    r[0xa1] = H.h1;
    mot(0xe1, H.h2);
    r[0xe3] = H.h3;
    r[0xe4] = H.h4 >> 4;
    r[0xe5] = (H.h4 & 0x0f) | ((H.h5 & 0x0f) << 4);
    r[0xe6] = H.h5 >> 4;
    r[0xe7] = H.h6;
    // The values of a channel that has measured nothing.
    r[MESURES] = r[MESURES + 3] = r[MESURES + 6] = 0x80;
  }

  // Immediate: the status never says that a measure is going on.
  function mesurer() {
    const brutT = chercher(temperature, reglage('temperature'), 0xfffff);
    const fine = tFine(brutT);
    const brutP = chercher((b) => pression(b, fine), reglage('pression'), 0xfffff);
    const brutH = chercher((b) => humidite(b, fine), reglage('humidite'), 0xffff);
    mesure20(MESURES, (r[CTRL_MEAS] >> 2) & 7 ? brutP : 0x80000);
    mesure20(MESURES + 3, r[CTRL_MEAS] >> 5 ? brutT : 0x80000);
    const h = r[CTRL_HUM] & 7 ? brutH : 0x8000;
    r[MESURES + 6] = h >> 8;
    r[MESURES + 7] = h & 0xff;
  }

  reinitialiser();
  return creerAccesRegistres({
    taille: 256,
    // Normal mode: each read of the measures has new ones.
    avantLecture(registre) {
      if (registre >= MESURES && (r[CTRL_MEAS] & 3) === 3) mesurer();
    },
    lireRegistre: (registre) => r[registre],
    ecrireRegistre(registre, valeur) {
      if (registre === RESET) {
        if (valeur === 0xb6) reinitialiser();
      } else if (registre >= CTRL_HUM && registre <= 0xf5 && registre !== 0xf3) {
        r[registre] = valeur;
        const mode = valeur & 3;
        if (registre === CTRL_MEAS && (mode === 1 || mode === 2)) {
          // Forced mode: one measure, then the chip sleeps again.
          mesurer();
          r[CTRL_MEAS] &= ~3;
        }
      }
    },
  });
}

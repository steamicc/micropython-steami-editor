// ISM330DL: accelerometer and gyroscope, at the level of its registers (ST datasheet
// DocID031125). Its driver sets the ranges and reads raw int16 values, little-endian; the
// chip computes them, at each read, from the motion of the board (mouvement.mjs) and from
// the range in use, and saturates them as the chip does.
import { creerAccesRegistres } from './bus.mjs';

const WHO_AM_I = 0x0f;
const CTRL1_XL = 0x10;
const CTRL2_G = 0x11;
const CTRL3_C = 0x12;
const STATUS = 0x1e;
const OUT_TEMP = 0x20;
const OUT_G = 0x22;
const OUT_XL = 0x28;
const FIN_SORTIES = 0x2d;

// mg/LSB by the FS_XL bits of CTRL1_XL: 2 g, 16 g, 4 g, 8 g.
const SENSIBILITE_XL = [0.061, 0.488, 0.122, 0.244];
// mdps/LSB by the FS_G bits of CTRL2_G: 250, 500, 1000, 2000 dps; 125 dps with FS_125.
const SENSIBILITE_G = [8.75, 17.5, 35, 70];
const SENSIBILITE_G_125 = 4.375;
const FS_125 = 0x02;

const brut = (valeur, sensibilite) =>
  Math.max(-32768, Math.min(32767, Math.round(valeur / sensibilite)));

// mesurer(): { acceleration: [x, y, z] in g, rotation: [x, y, z] in dps } (mouvement.mjs);
// temperature(): in °C.
export function creerIsm330dl({ mesurer, temperature }) {
  const r = new Uint8Array(128);
  const mot = (adresse, v) => {
    r[adresse] = v & 0xff;
    r[adresse + 1] = (v >> 8) & 0xff;
  };

  function reinitialiser() {
    r.fill(0);
    r[WHO_AM_I] = 0x6a;
    // IF_INC: the address goes on by itself in a read of several bytes.
    r[CTRL3_C] = 0x04;
  }

  const accelerometre = () => r[CTRL1_XL] >> 4 !== 0;
  const gyroscope = () => r[CTRL2_G] >> 4 !== 0;

  // A powered-down part keeps its last values.
  function mesurerSorties() {
    const { acceleration, rotation } = mesurer();
    if (accelerometre()) {
      const sensibilite = SENSIBILITE_XL[(r[CTRL1_XL] >> 2) & 3] / 1000;
      acceleration.forEach((g, i) => mot(OUT_XL + 2 * i, brut(g, sensibilite)));
    }
    if (gyroscope()) {
      const fs = r[CTRL2_G] & FS_125 ? SENSIBILITE_G_125 : SENSIBILITE_G[(r[CTRL2_G] >> 2) & 3];
      rotation.forEach((dps, i) => mot(OUT_G + 2 * i, brut(dps, fs / 1000)));
    }
    if (accelerometre() || gyroscope()) mot(OUT_TEMP, brut(temperature() - 25, 1 / 256));
  }

  reinitialiser();
  return creerAccesRegistres({
    taille: r.length,
    avantLecture(registre) {
      if (registre >= OUT_TEMP && registre <= FIN_SORTIES) mesurerSorties();
    },
    lireRegistre(registre) {
      // New data at each read: XLDA, GDA and TDA as soon as a part is on.
      if (registre === STATUS) {
        return (
          (accelerometre() ? 1 : 0) | (gyroscope() ? 2 : 0) | (r[CTRL1_XL] | r[CTRL2_G] ? 4 : 0)
        );
      }
      return r[registre];
    },
    ecrireRegistre(registre, valeur) {
      if (registre === CTRL3_C && valeur & 1) reinitialiser();
      else if (registre !== WHO_AM_I && registre !== STATUS) r[registre] = valeur;
    },
  });
}

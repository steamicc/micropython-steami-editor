// The VL53L1X time-of-flight sensor of the board, as the vl53l1x driver of the library uses
// it: registers of 16-bit addresses, a measure every inter-measurement period (PERIODE_MS
// with the default configuration of the driver) once ranging is on, its result read from
// RESULT_RANGE_STATUS, then cleared. distance(): millimetres in front of the
// board, Infinity when nothing is seen (a status of signal failed, as the real chip gives
// beyond its range). maintenant(): ms.

const MODEL_ID = 0x010f;
const SOFT_RESET = 0x0000;
const OSC_CALIBRATE_VAL = 0x0022;
const GPIO_HV_MUX_CTRL = 0x0030;
const GPIO_TIO_HV_STATUS = 0x0031;
const SYSTEM_INTERRUPT_CLEAR = 0x0086;
const SYSTEM_START = 0x0087;
// 32 bits, big-endian: the period, in ticks of the clock that RESULT_OSC_CALIBRATE gives.
const INTERMEASUREMENT_PERIOD = 0x006c;
const RESULT_OSC_CALIBRATE = 0x00de;
const RESULT_RANGE_STATUS = 0x0089;
// In the block of the result, from RESULT_RANGE_STATUS: the distance, big-endian.
const DECALAGE_DISTANCE = 13;

const RANGING = 0x40;
// Bits 4:0 of the status, as the chip gives them: 9 valid, 4 signal failed.
const STATUT_VALIDE = 9;
const STATUT_SANS_SIGNAL = 4;
// Beyond, the real chip sees nothing in a room.
export const PORTEE_MM = 4000;
export const PERIODE_MS = 50;
// Not a value of a real chip: the one for which the period of the default configuration of
// the driver, 0x0f89, is PERIODE_MS.
const HORLOGE = 74;
// The end of the cursor of the panel: nothing in front of the board.
export const DISTANCE_MAX = 2000;

export function creerVl53l1x({ distance, maintenant }) {
  const registres = new Uint8Array(0x10000);
  registres[MODEL_ID] = 0xea;
  registres[MODEL_ID + 1] = 0xcc;
  registres[OSC_CALIBRATE_VAL + 1] = 0x01;
  registres[GPIO_HV_MUX_CTRL] = 0x01;
  registres[RESULT_OSC_CALIBRATE + 1] = HORLOGE;
  let pointeur = 0;
  let enService = true;
  // When ranging started, or since the last measure read.
  let depuis = null;

  const mesurer = () => {
    const mm = distance();
    const vu = Number.isFinite(mm) && mm >= 0 && mm <= PORTEE_MM;
    const valeur = vu ? Math.round(mm) : 0;
    registres[RESULT_RANGE_STATUS] = vu ? STATUT_VALIDE : STATUT_SANS_SIGNAL;
    registres[RESULT_RANGE_STATUS + DECALAGE_DISTANCE] = valeur >> 8;
    registres[RESULT_RANGE_STATUS + DECALAGE_DISTANCE + 1] = valeur & 0xff;
  };
  // The inverse of set_continuous(): ticks = floor(HORLOGE * ms * 43 / 40).
  const periode = () => {
    const tics = new DataView(registres.buffer).getUint32(INTERMEASUREMENT_PERIOD);
    return Math.round((tics * 40) / (HORLOGE * 43)) || PERIODE_MS;
  };
  const pret = () => enService && depuis !== null && maintenant() - depuis >= periode();

  const ecrireRegistre = (registre, valeur) => {
    if (registre === SOFT_RESET) {
      enService = (valeur & 0x01) !== 0;
      if (!enService) depuis = null;
      return;
    }
    if (!enService) return;
    if (registre === SYSTEM_START) {
      depuis = valeur & RANGING ? maintenant() : null;
    } else if (registre === SYSTEM_INTERRUPT_CLEAR) {
      if (valeur & 0x01 && depuis !== null) depuis = maintenant();
      return;
    } else if (
      registre === GPIO_TIO_HV_STATUS ||
      registre === MODEL_ID ||
      registre === MODEL_ID + 1 ||
      registre === RESULT_OSC_CALIBRATE ||
      registre === RESULT_OSC_CALIBRATE + 1
    ) {
      return;
    }
    registres[registre] = valeur;
  };

  const lireRegistre = (registre) => {
    if (registre === GPIO_TIO_HV_STATUS) {
      // Data ready is 1 for an active-high interrupt (polarity bit 4 at 0).
      const actifHaut = (registres[GPIO_HV_MUX_CTRL] & 0x10) === 0;
      return pret() === actifHaut ? 0x01 : 0x00;
    }
    return registres[registre];
  };

  return {
    ecrire([fort, faible, ...valeurs]) {
      pointeur = ((fort << 8) | (faible ?? 0)) & 0xffff;
      for (const valeur of valeurs) {
        ecrireRegistre(pointeur, valeur);
        pointeur = (pointeur + 1) & 0xffff;
      }
    },
    lire(n) {
      if (pointeur === RESULT_RANGE_STATUS) mesurer();
      return Uint8Array.from({ length: n }, () => {
        const valeur = lireRegistre(pointeur);
        pointeur = (pointeur + 1) & 0xffff;
        return valeur;
      });
    },
  };
}

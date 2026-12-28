// The BQ27441 battery gauge of the board, as the bq27441 driver of the library uses it:
// standard commands that read a little-endian word, the Control() sub-commands, the
// configuration mode (SET_CFGUPDATE, then SOFT_RESET) and the blocks of data memory with
// their checksum. etat(): { charge (%), enCharge (boolean), temperature (°C), consommation
// (mA the board draws on battery, consommation.mjs) }.
import { creerAccesRegistres } from './bus.mjs';

const CONTROL = 0x00;
const DATA_CLASS = 0x3e;
const DATA_BLOCK = 0x3f;
const BLOCK_DATA = 0x40;
const CHECKSUM = 0x60;

const SOUS_COMMANDES = {
  CONTROL_STATUS: 0x0000,
  DEVICE_TYPE: 0x0001,
  SET_CFGUPDATE: 0x0013,
  SOFT_RESET: 0x0042,
  EXIT_CFGUPDATE: 0x0043,
  EXIT_RESIM: 0x0044,
};
const DEVICE_ID = 0x0421;
// INITCOMP: the gauge has started, unsealed. The driver waits for it before a configuration.
const STATUS_INITCOMP = 1 << 7;

const FLAG_FC = 1 << 9;
const FLAG_BAT_DET = 1 << 3;
const FLAG_SOC1 = 1 << 2;
const FLAG_SOCF = 1 << 1;
const FLAG_DSG = 1 << 0;
const FLAG_CFGUPMODE = 1 << 4;

// The class State: its Design Capacity, big-endian, at this offset.
const CLASSE_STATE = 82;
const DECALAGE_CAPACITE = 10;
export const CAPACITE_MAH = 650;
// Average current: charging from USB, and the board alone by default (consommation.mjs).
export const COURANT_CHARGE_MA = 250;
export const COURANT_DECHARGE_MA = -75;
// The voltage of a LiPo cell: 3.3 V empty, 4.2 V full.
const TENSION_MV = (charge) => Math.round(3300 + 9 * charge);

export function creerBq27441({ etat }) {
  const memoire = new Uint8Array(128);
  // Data memory: 32 bytes a block, by class and block number.
  const blocs = new Map();
  const bloc = (classe, numero) => {
    const cle = `${classe}:${numero}`;
    if (!blocs.has(cle)) blocs.set(cle, new Uint8Array(32));
    return blocs.get(cle);
  };
  const state = bloc(CLASSE_STATE, 0);
  state[DECALAGE_CAPACITE] = CAPACITE_MAH >> 8;
  state[DECALAGE_CAPACITE + 1] = CAPACITE_MAH & 0xff;
  let classe = 0;
  let numero = 0;
  let sousCommande = 0;
  let configuration = false;

  const mot = (registre, valeur) => {
    const v = Math.round(valeur) & 0xffff;
    memoire[registre] = v & 0xff;
    memoire[registre + 1] = v >> 8;
  };
  const capacite = () => (state[DECALAGE_CAPACITE] << 8) | state[DECALAGE_CAPACITE + 1];

  const executer = () => {
    if (sousCommande === SOUS_COMMANDES.SET_CFGUPDATE) configuration = true;
    if (
      sousCommande === SOUS_COMMANDES.SOFT_RESET ||
      sousCommande === SOUS_COMMANDES.EXIT_CFGUPDATE ||
      sousCommande === SOUS_COMMANDES.EXIT_RESIM
    ) {
      configuration = false;
    }
  };

  // The words of the standard commands, from the panel, before each read.
  const calculer = () => {
    const { charge, enCharge, temperature, consommation = -COURANT_DECHARGE_MA } = etat();
    const soc = Math.min(100, Math.max(0, Math.round(charge)));
    const pleine = capacite();
    const restante = Math.round((pleine * soc) / 100);
    const courant = enCharge ? (soc >= 100 ? 0 : COURANT_CHARGE_MA) : -consommation;
    const tension = TENSION_MV(soc) + (enCharge ? 50 : 0);
    const dixiemesKelvin = (temperature + 273.15) * 10;
    let flags = FLAG_BAT_DET;
    if (!enCharge) flags |= FLAG_DSG;
    if (soc >= 100) flags |= FLAG_FC;
    if (soc <= 10) flags |= FLAG_SOC1;
    if (soc <= 2) flags |= FLAG_SOCF;
    if (configuration) flags |= FLAG_CFGUPMODE;

    if (sousCommande === SOUS_COMMANDES.DEVICE_TYPE) mot(CONTROL, DEVICE_ID);
    else if (sousCommande === SOUS_COMMANDES.CONTROL_STATUS) mot(CONTROL, STATUS_INITCOMP);
    else mot(CONTROL, 0);
    mot(0x02, dixiemesKelvin);
    mot(0x04, tension);
    mot(0x06, flags);
    mot(0x08, restante);
    mot(0x0a, pleine);
    mot(0x0c, restante);
    mot(0x0e, pleine);
    mot(0x10, courant);
    mot(0x12, COURANT_DECHARGE_MA);
    mot(0x14, -500);
    mot(0x18, (tension * courant) / 1000);
    mot(0x1c, soc);
    mot(0x1e, dixiemesKelvin);
    mot(0x20, (0x03 << 8) | 100); // State of health: 100 %, status « good ».
    mot(0x28, restante);
    mot(0x2a, restante);
    mot(0x2c, pleine);
    mot(0x2e, pleine);
    mot(0x30, soc);
    mot(0x3c, pleine);
    memoire[DATA_CLASS] = classe;
    memoire[DATA_BLOCK] = numero;
    memoire.set(bloc(classe, numero), BLOCK_DATA);
    const somme = bloc(classe, numero).reduce((s, o) => s + o, 0);
    memoire[CHECKSUM] = (255 - (somme & 0xff)) & 0xff;
  };

  return creerAccesRegistres({
    taille: memoire.length,
    avantLecture: calculer,
    lireRegistre: (registre) => memoire[registre],
    ecrireRegistre(registre, valeur) {
      if (registre === CONTROL) {
        sousCommande = (sousCommande & 0xff00) | valeur;
      } else if (registre === CONTROL + 1) {
        sousCommande = (sousCommande & 0x00ff) | (valeur << 8);
        executer();
      } else if (registre === DATA_CLASS) {
        classe = valeur;
      } else if (registre === DATA_BLOCK) {
        numero = valeur;
      } else if (registre >= BLOCK_DATA && registre < CHECKSUM && configuration) {
        bloc(classe, numero)[registre - BLOCK_DATA] = valeur;
      }
    },
  });
}

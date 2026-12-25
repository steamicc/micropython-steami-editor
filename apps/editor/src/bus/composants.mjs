// The chips of the board on its internal I2C bus, and what their registers hold. Each register is
// under the name of its constant in lib/<chip>/<chip>/const.py of the drivers, which
// src/simulateur/composants.essai.mjs compares with this.
import { TEXTES_BUS } from '../textes/bus.fr.mjs';

const R = TEXTES_BUS.registres;

const puce = (nom, registres, plus) => ({
  nom,
  article: 'le ',
  adressage: 8,
  registres,
  ...plus,
});

const COMPOSANTS = {
  0x76: puce('BME280', {
    REG_CHIP_ID: [0xd0, R.identite],
    REG_CTRL_HUM: [0xf2, R.humidite],
    REG_STATUS: [0xf3, R.etatMesure],
    REG_CTRL_MEAS: [0xf4, R.mesures],
    REG_DATA_START: [0xf7, R.donnees],
    REG_CALIB_TEMP_PRESS: [0x88, R.etalonnage],
    REG_CALIB_HUM: [0xe1, R.etalonnage],
  }),
  0x20: puce('MCP23009E', {
    MCP23009_GPIO: [0x09, R.broches],
    MCP23009_IODIR: [0x00, R.directionBroches],
    MCP23009_GPPU: [0x06, R.tiragesBroches],
  }),
  0x29: puce(
    'VL53L1X',
    {
      REG_MODEL_ID: [0x010f, R.identite],
      REG_GPIO_TIO_HV_STATUS: [0x0031, R.etatPret],
      REG_RESULT_RANGE_STATUS: [0x0089, R.distance],
      REG_SYSTEM_START: [0x0087, R.marcheArret],
    },
    { adressage: 16 },
  ),
  0x6b: puce(
    'ISM330DL',
    {
      REG_WHO_AM_I: [0x0f, R.identite],
      REG_STATUS_REG: [0x1e, R.etat],
      REG_OUTX_L_G: [0x22, R.rotation],
      REG_OUTX_L_XL: [0x28, R.acceleration],
      REG_OUT_TEMP_L: [0x20, R.temperature],
    },
    { article: 'l’' },
  ),
  // Bit 7 of the register: its driver sets it to read the field, for the auto-increment.
  0x1e: puce(
    'LIS2MDL',
    {
      LIS2MDL_WHO_AM_I: [0x4f, R.identite],
      LIS2MDL_STATUS_REG: [0x67, R.etat],
      LIS2MDL_OUTX_L_REG: [0x68, R.champ],
    },
    { masque: 0x7f },
  ),
  0x55: puce('BQ27441', {
    BQ27441_COMMAND_VOLTAGE: [0x04, R.tension],
    BQ27441_COMMAND_SOC: [0x1c, R.charge],
    BQ27441_COMMAND_FLAGS: [0x06, R.drapeaux],
  }),
  // Not registers: each writing is a command.
  0x3b: puce(
    TEXTES_BUS.pontDaplink,
    {
      CMD_WHO_AM_I: [0x01, R.identite],
      CMD_GET_VERSION: [0x02, R.version],
      CMD_READ_CONFIG: [0x31, R.configuration],
      REG_STATUS: [0x80, R.etat],
      REG_ERROR: [0x81, R.erreur],
    },
    { adressage: 'commande' },
  ),
  // V1a and V1b only.
  0x39: puce('APDS-9960', { APDS9960_REG_ID: [0x92, R.identite] }, { article: 'l’' }),
  // Bit 7 of the register asks for the auto-increment.
  0x5f: puce('WSEN-HIDS', { REG_DEVICE_ID: [0x0f, R.identite] }, { masque: 0x7f }),
  0x5d: puce('WSEN-PADS', { REG_DEVICE_ID: [0x0f, R.identite] }),
};

// Only the internal bus names a chip: a Qwiic module may have the address of one of them.
export const composantA = (bus, adresse) => (bus === 'I2CINT' && COMPOSANTS[adresse]) || null;

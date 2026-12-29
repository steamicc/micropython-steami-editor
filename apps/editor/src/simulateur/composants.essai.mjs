// The dictionary of the exchanges (src/bus/composants.mjs) says the registers that the drivers
// use: the same names and numbers as their sources, as the simulator has them.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { composantA } from '../bus/composants.mjs';

const { fichiers } = JSON.parse(
  await readFile(new URL('../../public/simulateur/lib.json', import.meta.url), 'utf8'),
);

// The folder of each driver, and the constant of the address of its chip.
const PUCES = [
  ['bme280', 'BME280_I2C_DEFAULT_ADDR'],
  ['mcp23009e', 'MCP23009_I2C_ADDR'],
  ['vl53l1x', 'VL53L1X_I2C_DEFAULT_ADDR'],
  ['ism330dl', 'ISM330DL_I2C_ADDR_HIGH'],
  ['lis2mdl', 'LIS2MDL_I2C_ADDR'],
  ['bq27441', 'BQ27441_I2C_ADDRESS'],
  ['daplink_bridge', 'DAPLINK_BRIDGE_DEFAULT_ADDR'],
  ['apds9960', 'APDS9960_I2C_ADDR'],
  ['wsen_hids', 'WSEN_HIDS_I2C_ADDRESS'],
  ['wsen_pads', 'WSEN_PADS_I2C_ADDR_SAO_HIGH'],
];

// NAME = const(0x..), as the drivers write their numbers: in const.py those of the programs, in
// device.py those of the driver alone, with an underscore that the dictionary does not show.
function constantes(puce) {
  const source = ['const.py', 'device.py'].map((nom) => fichiers[`/lib/${puce}/${nom}`]).join('\n');
  const lues = source.matchAll(/^_?(\w+) *= *const\((0x[0-9a-fA-F]+|\d+)\)/gm);
  return new Map([...lues].map(([, nom, valeur]) => [nom, Number(valeur)]));
}

for (const [puce, nomAdresse] of PUCES) {
  test(`the dictionary of ${puce} is that of its driver`, () => {
    const lues = constantes(puce);
    const composant = composantA('I2CINT', lues.get(nomAdresse));
    assert.ok(composant, `no chip at ${nomAdresse}`);
    for (const [nom, [numero]] of Object.entries(composant.registres)) {
      assert.equal(lues.get(nom), numero, nom);
    }
  });
}

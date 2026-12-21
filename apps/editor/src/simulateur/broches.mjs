// The pins of the STeaMi (STM32WB55RG): the names of boards/STEAM32_WB55RG/pins.csv of
// steamicc/micropython-steami, and the pin of the MCU of each.
const CARTE = {
  ACTIVATE_3V3_STLINK: 'B2',
  I2C_EXT_SCL: 'C0',
  I2C_EXT_SDA: 'C1',
  I2C_INT_SCL: 'B8',
  I2C_INT_SDA: 'B9',
  INT_ACC: 'C13',
  INT_DIST: 'B12',
  INT_EXPANDER: 'B0',
  INT_MAG: 'D1',
  JACDAC_DATA_TX: 'B6',
  JACDAC_DATA_RX: 'B7',
  MENU_BUTTON: 'A0',
  MIC_CLK: 'A3',
  MIC_IN: 'A10',
  P0: 'C4',
  P1: 'A5',
  P2: 'C5',
  P3: 'A2',
  P4: 'A4',
  P5: 'A7',
  P6: 'C3',
  P7: 'A9',
  P8: 'A15',
  P9: 'C2',
  P10: 'A6',
  P11: 'A8',
  P12: 'C6',
  P13: 'B13',
  P14: 'B14',
  P15: 'B15',
  P16: 'E4',
  P19: 'C0',
  P20: 'C1',
  CS_DISPLAY: 'D0',
  DATA_COMMAND_DISPLAY: 'B4',
  RST_DISPLAY: 'A12',
  RST_EXPANDER: 'B1',
  SERIAL_RX: 'B10',
  SERIAL_TX: 'B11',
  SPEAKER: 'A11',
  SPI_EXT_MISO: 'B14',
  SPI_EXT_MOSI: 'B15',
  SPI_EXT_SCK: 'B13',
  SPI_INT_MISO: 'B4',
  SPI_INT_MOSI: 'B5',
  SPI_INT_SCK: 'A1',
  LED1: 'C12',
  LED2: 'C11',
  LED3: 'C10',
  LED4: 'H3',
  LED_BLUE: 'C10',
  LED_GREEN: 'C11',
  LED_RED: 'C12',
  LED_BLE: 'H3',
  A_BUTTON: 'A7',
  B_BUTTON: 'A8',
  SW: 'A7',
  SW1: 'A7',
  SW2: 'A8',
  SW3: 'A0',
};

const MCU = /^(?:[ABC](?:\d|1[0-5])|D[01]|E4|H3)$/;

// The pin of the MCU ('A7') for a name of the board or of the MCU, null for another.
export function brocheMcu(nom) {
  if (Object.hasOwn(CARTE, nom)) return CARTE[nom];
  return MCU.test(nom) ? nom : null;
}

// The pins of the edge connector, in the order of the panel.
export const BORD = Object.freeze([...Array.from({ length: 17 }, (_, i) => `P${i}`), 'P19', 'P20']);

// The name on the edge connector of a pin of the MCU ('C5' -> 'P2'), null for another.
const BORD_DE = new Map(BORD.map((nom) => [CARTE[nom], nom]));
export const bordDe = (mcu) => BORD_DE.get(mcu) ?? null;

// The functions of the pins of the STM32WB55, from ports/stm32/boards/stm32wb55_af.csv of
// steamicc/micropython-steami (AF and ADC columns).
// The channel of ADC1 of each pin that has one.
export const CANAUX_ADC = Object.freeze({
  ...{ A0: 5, A1: 6, A2: 7, A3: 8, A4: 9, A5: 10, A6: 11, A7: 12, A8: 15, A9: 16 },
  ...{ C0: 1, C1: 2, C2: 3, C3: 4, C4: 13, C5: 14 },
});
// The TIMx_CHy that machine.PWM takes for a pin, [x, y]: the second one when there are two
// (pin_find_af_for_pwm() of machine_pwm.c); the CHyN do not count.
export const CANAUX_PWM = Object.freeze({
  ...{ A0: [2, 1], A1: [2, 2], A2: [2, 3], A3: [2, 4], A5: [2, 1], A6: [16, 1], A7: [17, 1] },
  ...{ A8: [1, 1], A9: [1, 2], A10: [1, 3], A11: [1, 4], A15: [2, 1], B3: [2, 2] },
  ...{ B8: [16, 1], B9: [17, 1], B10: [2, 3], B11: [2, 4] },
});

// The pins of the edge connector that the panel sets: a voltage for those of the ADC, a wire
// to GND for the inputs, but those of the buttons A and B, which have their own.
export const ANALOGIQUES = Object.freeze(BORD.filter((nom) => CARTE[nom] in CANAUX_ADC));
export const A_LA_MASSE = Object.freeze(BORD.filter((nom) => !['A7', 'A8'].includes(CARTE[nom])));
// The crocodile pads, pins of the expander of the D-pad: its GPx for each (const.py of steami).
export const PADS = Object.freeze({ P28: 0, P29: 1, P24: 2, P25: 3 });

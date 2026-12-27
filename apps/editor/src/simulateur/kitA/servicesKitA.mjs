// The Jacdac services of the modules of kit A, as in extensions/servicesJacdac.json (what a line
// says: scripts/servicesJacdac.mjs), without the registers to which these modules do not answer.
// The whole table is only loaded with an extension.
export const SERVICES_KIT_A = Object.freeze({
  button: [
    343122531,
    [
      ['ro', 'pressure', 257, 'u0.16', false],
      ['event', 'down', 1, '', false],
      ['event', 'up', 2, 'u32', false],
      ['event', 'hold', 129, 'u32', false],
    ],
  ],
  potentiometer: [522667846, [['ro', 'position', 257, 'u0.16', false]]],
  lightlevel: [400333340, [['ro', 'light_level', 257, 'u0.16', false]]],
  magneticfieldlevel: [
    318642191,
    [
      ['ro', 'strength', 257, 'i1.15', false],
      ['event', 'active', 1, '', false],
      ['event', 'inactive', 2, '', false],
    ],
  ],
  rotaryencoder: [
    284830153,
    [
      ['ro', 'position', 257, 'i32', false],
      ['const', 'clicks_per_turn', 384, 'u16', false],
    ],
  ],
  led: [
    369743088,
    [
      ['rw', 'pixels', 2, 'b', false],
      ['rw', 'brightness', 1, 'u0.8', false, 0.05],
      ['rw', 'max_power', 7, 'u16', true, 200],
      ['const', 'num_pixels', 386, 'u16', false],
    ],
  ],
});

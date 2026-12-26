// The Jacdac services of the modules of kit A, as in extensions/servicesJacdac.json (what a line
// says: scripts/servicesJacdac.mjs), without the registers to which these modules do not answer.
// The whole table is only loaded with an extension.
export const SERVICES_KIT_A = Object.freeze({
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
});

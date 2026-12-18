// Times, frequencies and ratios of the logic analyser as a French reader
// writes them: decimal comma, 4 significant digits at most.

const FACTEURS = { s: 1, ms: 1e3, µs: 1e6 };

// toPrecision(4) of 20000 is 2.000e+4: Number() reads it back as 20000.
const chiffres = (n, precision = 4) => String(Number(n.toPrecision(precision))).replace('.', ',');

function uniteDe(secondes) {
  if (secondes >= 1) return 's';
  if (secondes >= 1e-3) return 'ms';
  return 'µs';
}

export function formaterTemps(secondes, unite = uniteDe(secondes)) {
  return `${chiffres(secondes * FACTEURS[unite])} ${unite}`;
}

export function formaterFrequence(hz) {
  if (hz >= 1e6) return `${chiffres(hz / 1e6, 3)} MHz`;
  if (hz >= 1e3) return `${chiffres(hz / 1e3, 3)} kHz`;
  return `${chiffres(hz, 3)} Hz`;
}

// Six times evenly spread over the window [de, a] of samples, in ms, or in µs
// for a window shorter than 1 ms.
export function graduations({ de, a }, frequence) {
  const unite = (a - de) / frequence >= 1e-3 ? 'ms' : 'µs';
  return Array.from({ length: 6 }, (_, k) =>
    formaterTemps((de + (k * (a - de)) / 5) / frequence, unite),
  );
}

export const pourcent = (rapport) => String(Math.round(rapport * 1000) / 10).replace('.', ',');

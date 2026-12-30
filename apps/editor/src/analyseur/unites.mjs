// Times, frequencies and ratios of the logic analyser as a French reader
// writes them, with a decimal comma. Durations and frequencies are rounded to
// significant digits; instants (a sample from the start of the capture) to
// the sample period, so that no digit of a long capture is lost.

const FACTEURS = { s: 1, ms: 1e3, µs: 1e6 };

// A decimal comma, a narrow space between the thousands, and a real minus sign.
const virgule = (texte) => {
  const [entiere, decimales] = texte.replace('-', '\u2212').split('.');
  const groupee = entiere.replace(/\B(?=(\d{3})+$)/g, '\u202f');
  return decimales === undefined ? groupee : `${groupee},${decimales}`;
};

// toPrecision(4) of 999.95 is 1000; of 20000, 2.000e+4: Number() reads both
// back. zeros: keep the trailing zeros, which show the precision of a measure.
function chiffres(n, precision, zeros = false) {
  const texte = n.toPrecision(precision);
  return virgule(zeros && !texte.includes('e') ? texte : String(Number(texte)));
}

function uniteDe(secondes) {
  if (secondes >= 1) return 's';
  if (secondes >= 1e-3) return 'ms';
  return 'µs';
}

// A duration: 100 ms, 2 s.
export function formaterTemps(secondes) {
  const unite = uniteDe(secondes);
  return `${chiffres(secondes * FACTEURS[unite], 4)} ${unite}`;
}

// A measured duration: 1,000 ms, 950,0 µs. The unit is chosen after rounding:
// 999,95 µs is 1,000 ms.
export function formaterMesure(secondes) {
  const unite = uniteDe(Number(secondes.toPrecision(4)));
  return `${chiffres(secondes * FACTEURS[unite], 4, true)} ${unite}`;
}

// 100 kHz; zeros (a measure): 1,00 kHz.
export function formaterFrequence(hz, { zeros = false } = {}) {
  const arrondie = Number(hz.toPrecision(3));
  if (arrondie >= 1e6) return `${chiffres(hz / 1e6, 3, zeros)} MHz`;
  if (arrondie >= 1e3) return `${chiffres(hz / 1e3, 3, zeros)} kHz`;
  return `${chiffres(hz, 3, zeros)} Hz`;
}

// The time of sample i, in ms with 3 decimals as in the CSV (csvDeCapture):
// exact up to 1 MHz. front: the sample at 0 ms, the edge of a triggered capture; those before it
// have a negative time.
export function formaterInstant(i, frequence, front = 0) {
  return `${virgule((((i - front) / frequence) * 1000).toFixed(3))} ms`;
}

// Decimals that write a multiple of `pas` (in the unit) exactly: 0 for 1, 2
// for 0,01.
const decimalesDe = (pas) => Math.max(0, Math.ceil(-Math.log10(pas) - 1e-9));

// Six times evenly spread over the window [de, a] of samples, in ms, in s for a
// window of 1 s or more, or in µs for one shorter than 1 ms. Each one is rounded to the sample period,
// then all are written with the fewest decimals that keep them exact. front: as formaterInstant().
export function graduations({ de, a }, frequence, front = 0) {
  const unite = uniteDe((a - de) / frequence);
  const periode = FACTEURS[unite] / frequence;
  const resolution = decimalesDe(periode);
  const valeurs = Array.from(
    { length: 6 },
    (_, k) => Math.round(de - front + (k * (a - de)) / 5) * periode,
  );
  let decimales = 0;
  while (
    decimales < resolution &&
    valeurs.some((v) => Math.abs(v * 10 ** decimales - Math.round(v * 10 ** decimales)) > 1e-6)
  ) {
    decimales += 1;
  }
  return valeurs.map((v) => `${virgule(v.toFixed(decimales))} ${unite}`);
}

export const pourcent = (rapport) => virgule(String(Math.round(rapport * 1000) / 10));

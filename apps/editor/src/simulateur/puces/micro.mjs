// The sound at the IMP34DT05 microphone of the board, for python/_im34dt05.py, which takes
// the place of the C module of the firmware. Three sources, whose powers add up:
// - the sound of the room, a tone of the panel (level in dB SPL, frequency);
// - the buzzer of the board, while it sounds, at its frequency;
// - a clap of the hands, a short burst of noise.
// Times: in ms of the board (reel() of carte.mjs). The samples are those of the stream of
// the module after its filter, at the volume given: a sine of amplitude A reads
// 20 log10(A / 32768) dBFS, and the driver turns dBFS into dB SPL with the datasheet
// sensitivity (-26 dBFS at 94 dB SPL) and the gain 2 * volume.

export const ECHANTILLONS_PAR_MS = 16;
const PLEINE_ECHELLE = 32768;
const MAX = 32767;
// dBFS = dB SPL + 20 log10(2 * volume) - 120.
const REFERENCE_DB = 120;

// Levels at the microphone, estimates of the simulator: the buzzer is a few millimetres
// away; a clap near the board.
export const BUZZER_DB = 90;
export const CLAQUEMENT_DB = 100;
export const CLAQUEMENT_MS = 30;
// The noise of a clap has no frequency of its own: the FFT finds one of its components.
const CLAQUEMENT_HZ = 2000;

// The amplitude of a sine of level db (dB SPL) after the filter, at this volume.
export function amplitude(db, volume) {
  if (volume <= 0) return 0;
  const dbfs = db + 20 * Math.log10(2 * volume) - REFERENCE_DB;
  return Math.min(MAX, PLEINE_ECHELLE * 10 ** (dbfs / 20));
}

// reglage(nom): son (dB SPL), frequenceSon (Hz). claquement(): the time of the last clap,
// in ms of the board (-Infinity: none). sons(): the notes of the buzzer, [{ debut, fin,
// hz }], oldest first; hz 0: silence.
export function creerMicro({ reglage, claquement, sons }) {
  // The sources at the time t: [{ db, hz, bruit }].
  function sources(t) {
    const liste = [{ db: reglage('son'), hz: reglage('frequenceSon'), bruit: false }];
    for (const { debut, fin, hz } of sons()) {
      if (hz > 0 && debut <= t && t < fin) liste.push({ db: BUZZER_DB, hz, bruit: false });
    }
    const clap = claquement();
    if (clap <= t && t < clap + CLAQUEMENT_MS) {
      liste.push({ db: CLAQUEMENT_DB, hz: CLAQUEMENT_HZ, bruit: true });
    }
    return liste;
  }

  // The times of [debut, fin] where the sound is looked at: each ms, and at least one.
  function instants(debut, fin) {
    const n = Math.max(1, Math.ceil(fin - debut));
    return Array.from({ length: n }, (_, i) => debut + ((i + 0.5) * (fin - debut)) / n);
  }

  return {
    // Mean of the squares of the samples of [debut, fin].
    carre(debut, fin, volume) {
      const t = instants(debut, fin);
      let somme = 0;
      for (const instant of t) {
        let puissance = 0;
        for (const s of sources(instant)) puissance += amplitude(s.db, volume) ** 2 / 2;
        somme += Math.min(puissance, (MAX * MAX) / 2);
      }
      return somme / t.length;
    },

    // Largest absolute sample of [debut, fin].
    crete(debut, fin, volume) {
      let crete = 0;
      for (const instant of instants(debut, fin)) {
        let somme = 0;
        for (const s of sources(instant)) somme += amplitude(s.db, volume);
        crete = Math.max(crete, Math.min(Math.round(somme), PLEINE_ECHELLE));
      }
      return crete;
    },

    // The frequency of the loudest source of [debut, fin], in Hz; -1 for silence.
    frequence(debut, fin, volume) {
      const energies = new Map();
      for (const instant of instants(debut, fin)) {
        for (const s of sources(instant)) {
          const e = amplitude(s.db, volume) ** 2;
          energies.set(s.hz, (energies.get(s.hz) ?? 0) + e);
        }
      }
      let meilleure = -1;
      let max = 0;
      for (const [hz, e] of energies) {
        if (e > max) [meilleure, max] = [hz, e];
      }
      return meilleure;
    },

    // n samples from the time debut, one each 1/16 ms, into a list of whole numbers.
    echantillons(debut, n, volume) {
      const sortie = new Int16Array(n);
      for (let i = 0; i < n; i++) {
        const t = debut + i / ECHANTILLONS_PAR_MS;
        let x = 0;
        for (const s of sources(t)) {
          const a = amplitude(s.db, volume);
          // The noise: the same samples at the same time.
          x += s.bruit
            ? a * Math.SQRT2 * Math.sin(t * 7919.3 + Math.sin(t * 104.7) * 1000)
            : a * Math.sin((2 * Math.PI * s.hz * t) / 1000);
        }
        sortie[i] = Math.max(-PLEINE_ECHELLE, Math.min(MAX, Math.round(x)));
      }
      return sortie;
    },
  };
}

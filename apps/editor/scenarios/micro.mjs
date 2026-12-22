// Scenarios of the examples of the microphone (IMP34DT05): the pupil sets the sound of the
// room from the panel (regler son, in dB SPL, 40 at the start, a quiet room; frequenceSon, in
// Hz, 440 at the start) and claps the hands (declencher claquement: 100 dB for 30 ms). The
// microphone also hears the buzzer of the board (90 dB SPL, puces/micro.mjs).
import { TEXTES } from '../src/textes/fr.mjs';

const SON = TEXTES.simulateurSonCoupe;

export default {
  'microphone/driver-partage': [{ texte: 'Lus : 16' }, { texte: 'Lus : 16' }],
  'microphone/niveau': [
    { ecran: 'change' },
    { texte: '\n40.0' },
    { regler: { son: 75 } },
    { texte: '\n75.0' },
  ],
  // 40 dB: below the 50 dB SPL of frequency().
  'microphone/frequence': [
    { texte: 'son trop faible\n' },
    { regler: { son: 70 } },
    { texte: '\n440 Hz\n' },
    { regler: { frequenceSon: 1000 } },
    { texte: '\n1000 Hz\n' },
  ],
  'microphone/echantillons': [{ texte: '1600 échantillons, de -33 à 33\n' }, { fin: true }],
  'microphone/claquements': [
    { attendre: 200 },
    { declencher: 'claquement' },
    { texte: 'Claquement 1\n' },
    { attendre: 200 },
    { declencher: 'claquement' },
    { texte: 'Claquement 2\n' },
  ],
  'imp34dt05/voice-activity-detector': [
    { texte: 'Parler près de la carte.\n' },
    { led: 'eteinte' },
    // The first frame gives the background noise: the voice comes after it.
    { attendre: 500 },
    { regler: { son: 70 } },
    { texte: 'Voix\n' },
    { led: 'verte' },
    { regler: { son: 40 } },
    { texte: 'Silence (parole de ' },
    { led: 'eteinte' },
  ],
  // The buzzer plays three sounds, which the microphone hears.
  'activites/buzzer-self-test': [
    { texte: 'Niveau de fond : 40.0 dB SPL\n' },
    { texte: SON },
    { texte: 'Joué 2000 Hz, entendu 2000.0 Hz (90 dB SPL) : OK\n' },
    { texte: 'Joué 4000 Hz, entendu 4000.0 Hz (90 dB SPL) : OK\n' },
    { texte: 'Bilan : 3/3 sons reconnus - AUTO-TEST RÉUSSI\n' },
    { ecran: 'fige' },
    { fin: true },
  ],
  'activites/clap-led': [
    { texte: 'Taper des mains près de la carte.\n' },
    { led: 'eteinte' },
    { declencher: 'claquement' },
    { texte: 'Claquement 1 : LED allumée\n' },
    { led: 'bleue' },
    { attendre: 500 },
    { declencher: 'claquement' },
    { texte: 'Claquement 2 : LED éteinte\n' },
    { led: 'eteinte' },
  ],
  'activites/sound-meter': [
    { texte: '40.0 dB SPL (max 40.0)\n' },
    { regler: { son: 85 } },
    { texte: '85.0 dB SPL (max 85.0)\n' },
    { ecran: 'change' },
    { regler: { son: 50 } },
    { texte: '50.0 dB SPL (max 85.0)\n' },
  ],
  // Two measures of the same note before it is shown.
  'activites/tuner': [
    { texte: 'Faire un son' },
    { regler: { son: 70 } },
    { texte: '440.0 Hz  A4 +0 cents\n' },
    { regler: { frequenceSon: 260 } },
    { texte: '260.0 Hz  C4 -11 cents\n' },
  ],
};

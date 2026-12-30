// Scenarios of the I-Novmicro examples: what a pupil does on the board and what must be seen.
// The page is muted: its message shows that the program reached tone().
import { groupe } from '../scripts/scenario.mjs';
import { TEXTES } from '../src/textes/fr.mjs';

const SON = TEXTES.simulateurSonCoupe;

// A tune that loops: the first note is played, then the program is left running a while.
const melodie = [{ texte: SON }, { attendre: 1500 }];

export default {
  'inovmicro/i01-led': [{ led: 'bleue' }, { led: 'eteinte' }, { led: 'bleue' }],
  // The external LED are on pins that the simulated board does not show: the program must
  // run its rounds without error.
  'inovmicro/i02-premier-circuit-breadboard': [{ attendre: 2500 }],
  'inovmicro/i03-boutons': [
    { led: 'eteinte' },
    // A first: red, and B has no effect while A is held.
    { tenir: 'A' },
    { led: 'rouge' },
    { tenir: 'B' },
    { attendre: 200 },
    { led: 'rouge' },
    // Releasing A only: B is still held, but the round is not over.
    { relacher: 'A' },
    { attendre: 200 },
    { led: 'rouge' },
    { relacher: 'B' },
    { led: 'eteinte' },
    // B first: blue, and A has no effect.
    { tenir: 'B' },
    { led: 'bleue' },
    { tenir: 'A' },
    { attendre: 200 },
    { led: 'bleue' },
    { relacher: 'B' },
    { relacher: 'A' },
    { led: 'eteinte' },
  ],
  // A voltage on P3 (0 to 3.3 V): 32776 at the 1.65 V of the start.
  'inovmicro/i04-capteur-lumiere': [
    { texte: '32776' },
    { regler: { tensionP3: 3.3 } },
    { texte: '65535' },
    { regler: { tensionP3: 0 } },
    { texte: '\n0\n' },
  ],
  // The LED on P10 follows the potentiometer on P3.
  'inovmicro/i05-potentiometre': [
    { texte: '32776' },
    { signal: 'P10 : PWM 1 kHz, 50 %' },
    { regler: { tensionP3: 3.3 } },
    { texte: '65535' },
    { signal: 'P10 : PWM 1 kHz, 100 %' },
  ],
  'inovmicro/i06-code-morse': [
    { texte: 'Émetteur Morse prêt' },
    { appuyer: 'A' },
    { texte: '.' },
    { texte: SON },
    { attendre: 200 },
    { appuyer: 'B' },
    { texte: '-' },
    { attendre: 400 },
    // SOS
    { appuyer: 'A' },
    { texte: '.' },
    { attendre: 200 },
    { appuyer: 'A' },
    { texte: '.' },
    { attendre: 200 },
    { appuyer: 'A' },
    { texte: '.' },
    { attendre: 200 },
    { appuyer: 'B' },
    { texte: '-' },
    { attendre: 400 },
    { appuyer: 'B' },
    { texte: '-' },
    { attendre: 400 },
    { appuyer: 'B' },
    { texte: '-' },
  ],
  'inovmicro/i07-musique': melodie,
  'inovmicro/i07-musique-kirby': melodie,
  'inovmicro/i07-musique-mario': melodie,
  'inovmicro/i07-musique-pacman': melodie,
  'inovmicro/i07-musique-zelda': melodie,
  'inovmicro/i09-inclinaison': [
    // Flat, screen up.
    { ecran: 'change' },
    // Each face down in turn: the orientation and the three axes change on the screen.
    { regler: { tangage: 90 } },
    { ecran: 'change' },
    { regler: { tangage: -90 } },
    { ecran: 'change' },
    { regler: { tangage: 0, roulis: 90 } },
    { ecran: 'change' },
    { regler: { roulis: -90 } },
    { ecran: 'change' },
    { regler: { roulis: 0, tangage: 180 } },
    { ecran: 'change' },
    { regler: { tangage: 0 } },
    { ecran: 'change' },
    // A shake is over 1,5 g: the beep.
    { declencher: 'secousse' },
    { texte: SON },
  ],
  'inovmicro/i10-texte-ecran': [{ ecran: 'change' }, { fin: true }],
  'inovmicro/i11-thermometre': [
    { ecran: 'change' },
    // The gauge, the value and the comfort message follow the temperature.
    { regler: { temperature: 10 } },
    { ecran: 'change' },
    { regler: { temperature: 18 } },
    { ecran: 'change' },
    { regler: { temperature: 23 } },
    { ecran: 'change' },
    { regler: { temperature: 28 } },
    { ecran: 'change' },
    { regler: { temperature: 40 } },
    { ecran: 'change' },
  ],
  // From one end to the other, on output 1 of the servo module.
  'inovmicro/i13-servomoteur': [
    { ajouter: 'servo', appareil: 'servo' },
    { texte: '0\n' },
    { montre: { bras1: 0 }, appareil: 'servo' },
    { texte: '180\n' },
    { montre: { bras1: 180 }, appareil: 'servo' },
  ],
  'inovmicro/i14-minuteur': [
    { ecran: 'change' }, // the menu
    { appuyer: 'UP' }, // ignored
    { attendre: 300 },
    { appuyer: 'A' },
    { ecran: 'change' }, // 03:00
    { attendre: 1200 },
    { ecran: 'change' }, // the time goes down
    // The shortest time is 3 min: the alarm, then the menu again.
    { texte: SON, delai: 190000 },
    { ecran: 'fige', delai: 10000 },
    { appuyer: 'UP' }, // the menu is back: ignored
    { attendre: 300 },
    { appuyer: 'B' },
    { ecran: 'change' }, // 06:00
  ],
  'inovmicro/premier-programme': [
    { led: 'eteinte' },
    { tenir: 'A' },
    { led: 'rouge' },
    { tenir: 'B' },
    { led: 'bleue' },
    { relacher: 'A' },
    { led: 'verte' },
    { relacher: 'B' },
    { led: 'eteinte' },
  ],
  'inovmicro/t06-bases-micropython': [
    { texte: 'Rouge (A) ou bleu (B) ?' },
    { appuyer: 'UP' }, // ignored
    { attendre: 200 },
    { appuyer: 'A' },
    { led: 'rouge' },
    // The draw is random: « Gagné ! » or « Perdu ! », both end with ' !'.
    { texte: ' !', delai: 4000 },
    { texte: 'Rouge (A) ou bleu (B) ?', delai: 4000 },
    { appuyer: 'B' },
    { led: 'bleue' },
    { texte: ' !', delai: 4000 },
  ],
  'inovmicro/i15-collecte-donnees': [
    { texte: 'Prêt. Appuyer sur A pour démarrer.' },
    { appuyer: 'A' },
    { texte: '0;21.5;1013.0;45.0' },
    { fichier: 'temps_s;temperature_C;pression_hPa;humidite_pct\n0;21.5;1013.0;45.0\n' },
    { appuyer: 'A' },
    { texte: 'Pause.' },
  ],
  // The station: the collecting board starts first, then shows each measure of the other one, that
  // sends it every 4 to 6 seconds.
  ...groupe(
    {
      emettrice: 'inovmicro/i16-station-emettrice',
      collectrice: 'inovmicro/i16-station-collectrice',
    },
    [
      { ecran: 'change', carte: 'collectrice' },
      ...[21, 30].flatMap((temperature) => [
        { regler: { temperature }, carte: 'emettrice' },
        { texte: `Envoi temp = ${temperature}`, carte: 'emettrice', delai: 12000 },
        { ecran: 'change', carte: 'emettrice' },
        { texte: ` : temp = ${temperature}`, carte: 'collectrice' },
        { ecran: 'change', carte: 'collectrice' },
      ]),
    ],
    { emettrice: 2000 },
  )('emettrice', 'collectrice'),
};

// Scenarios of the examples of the battery gauge (BQ27441): the pupil sets the charge from
// the panel (regler batterie, in %) and plugs the USB cable in (regler enCharge: 1). The board
// draws 75 mA on battery, 9 to 14 mA more for each LED and 63 mA more while the buzzer sounds
// (puces/consommation.mjs); it takes 250 mA while it charges. The backlight never goes out, and
// the sensors draw nothing more: battery-screen, battery-distance and battery-temp-humidity find
// no difference.
import { TEXTES } from '../src/textes/fr.mjs';

const SON = TEXTES.simulateurSonCoupe;

export default {
  'batterie/niveau': [
    { texte: '80 %  4.02 V  -75 mA\n' },
    { regler: { batterie: 30, enCharge: 1 } },
    { texte: '30 %  3.62 V  250 mA  (en charge)' },
  ],
  'bq27441/charging-monitor': [
    { texte: 'Sur batterie, 80 %, -75 mA, vide 6h56' },
    { ecran: 'change' },
    { regler: { enCharge: 1 } },
    { texte: 'En charge, 80 %, +250 mA, plein 31min' },
    { ecran: 'change' },
    { regler: { batterie: 100 } },
    { texte: 'Plein, 100 %, +0 mA' },
  ],
  'bq27441/low-battery-alert': [
    { texte: 'Charge : 80 %' },
    { regler: { batterie: 15 } },
    { texte: 'Charge : 15 % - faible' },
    { led: 'rouge' },
    { regler: { batterie: 3 } },
    { texte: 'Charge : 3 % - CRITIQUE' },
    { texte: SON },
  ],
  // The need is drawn at random: LEFT answers it, right or wrong. Below 10 %, the creature
  // dies at the end of the round, and the program ends.
  'bq27441/tamagotchi': [
    { texte: SON },
    { ecran: 'change' },
    { attendre: 1500 },
    { appuyer: 'LEFT' },
    { ecran: 'change' },
    { regler: { batterie: 5 } },
    { fin: true, delai: 20000 },
  ],
  'activites/battery-buzzer': [
    { texte: '==== Mesure consommation buzzer ====' },
    { texte: 'Conso témoin (buzzer OFF): 75.00 mA', delai: 10000 },
    // The beeps sound half of the time: the average depends on when it is read.
    { texte: 'Fréq : 200 Hz | Durée: 200 ms | Conso: ', delai: 15000 },
    { ecran: 'change' },
  ],
  'activites/battery-distance': [
    { texte: 'Consommation capteur OFF: 75.00 mA', delai: 15000 },
    { regler: { distance: 300 } },
    { texte: 'Distance: 300 mm, consommation capteur ON: 75.00 mA', delai: 15000 },
    { ecran: 'change' },
  ],
  // A first result after 95 s: 8 averages of 10 s, with their 2 s of rest.
  'activites/battery-led': [
    { led: 'rouge', delai: 20000 },
    { texte: 'Témoin : 75.00 mA', delai: 120000 },
    { texte: "Rouge: 84.00 mA soit 9.00 mA d'écart avec témoin" },
    { texte: "Toutes LEDs: 111.00 mA soit 36.00 mA d'écart avec témoin" },
    { ecran: 'change' },
  ],
  'activites/battery-screen': [
    { texte: '1. Moyenne consommation écran vide : 75.00 mA', delai: 20000 },
    { texte: '2. Moyenne consommation écran avec texte : 75.00 mA', delai: 20000 },
    { texte: '3. Moyenne consommation plein écran : 75.00 mA', delai: 20000 },
    { ecran: 'change' },
  ],
  'activites/battery-temp-humidity': [
    { texte: 'Consommation capteur OFF: 75.00 mA', delai: 10000 },
    { texte: 'Temp: 21.5C, consommation TEMP: 75.00 mA', delai: 10000 },
    { regler: { humidite: 70 } },
    { texte: 'Hum: 70.0%, consommation HUM: 75.00 mA', delai: 10000 },
  ],
};

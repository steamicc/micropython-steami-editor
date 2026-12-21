// Scenarios of the examples of the time-of-flight sensor (VL53L1X): the pupil moves a hand in
// front of the board from the panel (regler distance, in mm; 2000, the end of the cursor:
// nothing in front). The sound is silent in the simulator: its message shows that the
// program reached tone().
const SON = 'Le son n’est pas encore simulé';
const RIEN = 2000;

export default {
  'distance/mesure': [
    { texte: '500\n' },
    { regler: { distance: 120 } },
    { texte: '\n120\n' },
    { regler: { distance: RIEN } },
    { texte: '\n-1\n' },
  ],
  'distance/proximite': [
    { led: 'eteinte' },
    { regler: { distance: 50 } },
    { led: 'rouge' },
    { regler: { distance: 300 } },
    { led: 'eteinte' },
  ],
  'ecran/titre-valeur-barre': [
    { ecran: 'change' },
    { ecran: 'fige' },
    { regler: { distance: 200 } },
    { ecran: 'change' },
  ],
  // no_tone() at the start already says that the sound is silent.
  'vl53l1x/parking-sensor': [
    { texte: SON },
    { texte: 'VL53L1X : radar de recul' },
    { texte: 'Distance : 500 mm' },
    { regler: { distance: 100 } },
    { texte: 'Distance : 100 mm' },
    // Nothing in front: the driver gives 0.
    { regler: { distance: RIEN } },
    { texte: 'Distance : 0 mm' },
  ],
  'vl53l1x/proximity-alert': [
    { texte: 'Distance : 500 mm' },
    { texte: SON },
    { regler: { distance: 100 } },
    { texte: 'Distance : 100 mm' },
    { regler: { distance: RIEN } },
    { texte: 'Distance : -1 mm' },
  ],
  'vl53l1x/radar-screen': [
    { ecran: 'change' },
    { regler: { distance: 150 } },
    { ecran: 'change' },
    { regler: { distance: RIEN } },
    { ecran: 'change' },
  ],
  'inovmicro/i08-theremine': [
    { texte: 'Thérémine prêt' },
    // 500 mm, at the end of the range: it sounds.
    { texte: SON },
    { regler: { distance: 100 } },
    { attendre: 300 },
  ],
  'inovmicro/i08-theremine-ecran': [
    { texte: 'Thérémine prêt' },
    { texte: SON },
    { ecran: 'change' },
    { regler: { distance: 200 } },
    { ecran: 'change' },
    { regler: { distance: RIEN } },
    { ecran: 'change' },
  ],
  'inovmicro/i12-alarme-mouvement': [
    { texte: 'Alarme prête' },
    { appuyer: 'MENU' },
    { texte: 'Alarme ARMÉE' },
    { regler: { distance: 100 } },
    { texte: 'Présence détectée !' },
    { regler: { distance: RIEN } },
    { attendre: 800 },
    { declencher: 'secousse' },
    { texte: 'Mouvement détecté !' },
    { appuyer: 'MENU' },
    { texte: 'Alarme DÉSARMÉE' },
  ],
  'carte/toutes-les-cartes': [
    { texte: 'Capteur de température : BME280' },
    { texte: 'Distance : 500 mm' },
    { regler: { distance: 250 } },
    { texte: 'Distance : 250 mm' },
  ],
};

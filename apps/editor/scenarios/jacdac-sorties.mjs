// Scenarios of the Jacdac examples that drive a module of kit B: Power, Relay, Haptic, RGB
// Strip. As in jacdac.mjs, { ajouter } names the module of the site that the program has
// plugged. The Power module comes by itself with those that ask for more current than the
// board gives (Relay, RGB Strip): no step needs it.
export default {
  // The states that the pupil chooses in the panel, then back to the normal one.
  'communication/jacdac-alimentation': [
    { ajouter: 'power', appareil: 'power' },
    { texte: 'Module Power : alimente les modules' },
    { regler: { essais: true }, appareil: 'power' },
    { regler: { etat: 'OVERLOAD' }, appareil: 'power' },
    { texte: 'Module Power : surcharge' },
    { texte: 'Surcharge : débrancher un servo ou une bande de LED' },
    { regler: { etat: 'OVERPROVISION' }, appareil: 'power' },
    { texte: 'Module Power : une autre source alimente déjà les modules' },
    { regler: { etat: 'DISALLOWED' }, appareil: 'power' },
    { texte: 'Module Power : coupé' },
    { regler: { etat: 'POWERING' }, appareil: 'power' },
    { texte: 'Module Power : alimente les modules' },
  ],
  // The console gives the state read in the module.
  'communication/jacdac-relais': [
    { ajouter: 'relay', appareil: 'relais' },
    { texte: 'Contact fermé : True' },
    { montre: { contact: 'Contact fermé' }, appareil: 'relais' },
    { texte: 'Contact fermé : False' },
    { montre: { contact: 'Contact ouvert' }, appareil: 'relais' },
    { texte: 'Contact fermé : True' },
    { montre: { contact: 'Contact fermé' }, appareil: 'relais' },
    { fin: true, delai: 25000 },
    { montre: { contact: 'Contact ouvert' }, appareil: 'relais' },
  ],
  'communication/jacdac-vibreur': [
    { ajouter: 'haptic', appareil: 'vibreur' },
    { texte: 'Vibration à 40 %' },
    { montre: { force: 40 }, appareil: 'vibreur' },
    { montre: { derniere: '400 ms à 40 %' }, appareil: 'vibreur' },
    { montre: { force: 0 }, appareil: 'vibreur' },
    { texte: 'Vibration à 100 %' },
    { montre: { force: 100 }, appareil: 'vibreur' },
    { fin: true },
    { montre: { force: 0 }, appareil: 'vibreur' },
  ],
  // The strip takes its length and its low brightness from the program. The moving dot is only on
  // the strip, whose colors no step reads: only that the three turns end without error.
  'communication/jacdac-bande': [
    { ajouter: 'rgb-strip', appareil: 'bande' },
    { montre: { leds: '10 LED, luminosité 10 %' }, appareil: 'bande' },
    { fin: true, delai: 15000 },
  ],
  // By day, the lamp stays off; in the dark, it is on for the 5 s of the slider at the left,
  // that the ring counts.
  'communication/jacdac-minuterie': [
    { ajouter: 'relay', appareil: 'lampe' },
    { ecran: 'change' },
    { attendre: 1000 },
    { regler: { LightSensor1: 100 } },
    { ecran: 'fige' },
    { appuyer: 'KeycapButton1' },
    { ecran: 'change' },
    { ecran: 'change' },
    { anneau: 'eteinte', delai: 1000 },
    { montre: { contact: 'Contact ouvert' }, appareil: 'lampe' },
    { regler: { LightSensor1: 0 } },
    { ecran: 'fige' },
    { appuyer: 'KeycapButton1' },
    { anneau: 'jaune' },
    { montre: { contact: 'Contact fermé' }, appareil: 'lampe' },
    { anneau: ['jaune', 'eteinte'] },
    { montre: { contact: 'Contact fermé' }, appareil: 'lampe' },
    { anneau: 'eteinte', delai: 8000 },
    { montre: { contact: 'Contact ouvert' }, appareil: 'lampe' },
  ],
  // No step reads the colors of the rope, but the screen says who wins: 15 presses more than the
  // other one, not 14.
  'communication/jacdac-tir-corde': [
    { ajouter: 'rgb-strip', appareil: 'corde' },
    { montre: { leds: '30 LED' }, appareil: 'corde' },
    ...Array.from({ length: 4 }, () => ({ ecran: 'change' })), // 3, 2, 1, TIREZ !
    ...Array.from({ length: 14 }, () => ({ appuyer: 'KeycapButton1' })),
    { ecran: 'fige' },
    { appuyer: 'KeycapButton1' },
    { ecran: 'change' },
    { attendre: 2500 },
    { appuyer: 'RotaryButton1' },
    { ecran: 'change' },
  ],
  // Stronger when the magnet is near, a long vibration on the treasure. Once it is found, the
  // screen stays the same until the press, even without magnet.
  'communication/jacdac-tresor-aveugle': [
    { ajouter: 'haptic', appareil: 'vibreur' },
    { ecran: 'change' },
    { ecran: 'fige' },
    { montre: { derniere: 'Pas encore' }, appareil: 'vibreur' },
    { regler: { MagnetSensor1: 50 } },
    { montre: { derniere: '80 ms à 70 %' }, appareil: 'vibreur' },
    { ecran: 'change' },
    { ecran: 'fige' },
    { regler: { MagnetSensor1: 90 } },
    { montre: { force: 100 }, appareil: 'vibreur' },
    { montre: { derniere: '1504 ms à 100 %' }, appareil: 'vibreur' },
    { ecran: 'change' },
    { regler: { MagnetSensor1: 0 } },
    { attendre: 500 },
    { ecran: 'fige' },
    { appuyer: 'KeycapButton1' },
    { ecran: 'change' },
  ],
};

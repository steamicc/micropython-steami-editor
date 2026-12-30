// Scenarios of the examples that measure the air, the soil or the light with a Jacdac module,
// alone or with a servo or a relay that acts on it. Env Sensor, Moisture Sensor, Solar Sensor,
// pH Sensor, Relay and Servo are extensions of the site: { ajouter } names the one that the
// program has brought. The modules of kit A are set as in jacdac.mjs, and the experiments
// (exao/) are started as in exao.mjs.
//
// The beeps are not checked, nor what the screen says: only that it changes with the module.
const PRET_MS = 1500; // see exao.mjs

export default {
  // --- The module alone --------------------------------------------------------------

  'communication/jacdac-environnement': [
    { ajouter: 'env-sensor', appareil: 'air' },
    { texte: '22.0 °C  45 %' },
    { regler: { temperature: 30.5, humidite: 80 }, appareil: 'air' },
    { texte: '30.5 °C  80 %' },
    { regler: { temperature: -5 }, appareil: 'air' },
    { texte: '-5.0 °C  80 %' },
  ],
  'communication/jacdac-humidite-sol': [
    { ajouter: 'moisture-sensor', appareil: 'sonde' },
    { texte: 'Humidité du sol : 50 %' },
    { regler: { humidite: 0 }, appareil: 'sonde' },
    { texte: 'Humidité du sol : 0 %' },
    { regler: { humidite: 100 }, appareil: 'sonde' },
    { texte: 'Humidité du sol : 100 %' },
  ],
  'communication/jacdac-ph': [
    { ajouter: 'ph-sensor', appareil: 'sonde' },
    { texte: 'pH : 7.0' },
    { regler: { ph: 4.2 }, appareil: 'sonde' },
    { texte: 'pH : 4.2' },
    { regler: { ph: 9.5 }, appareil: 'sonde' },
    { texte: 'pH : 9.5' },
  ],
  'communication/jacdac-soleil': [
    { ajouter: 'solar-sensor', appareil: 'solaire' },
    { texte: 'Lumière : 50 %' },
    { regler: { lumiere: 0 }, appareil: 'solaire' },
    { texte: 'Lumière : 0 %' },
    { regler: { lumiere: 100 }, appareil: 'solaire' },
    { texte: 'Lumière : 100 %' },
  ],

  // --- On the screen -----------------------------------------------------------------

  // Dry, the soil is kept with A; watered, with B.
  'communication/jacdac-plante': [
    { ajouter: 'moisture-sensor', appareil: 'sonde' },
    { ecran: 'change' },
    { ecran: 'fige' },
    { regler: { humidite: 20 }, appareil: 'sonde' },
    { ecran: 'change' },
    { ecran: 'fige' },
    { appuyer: 'A' },
    { texte: 'Terre sèche : 20' },
    { ecran: 'change' },
    { regler: { humidite: 60 }, appareil: 'sonde' },
    { attendre: 500 },
    { appuyer: 'B' },
    { texte: 'Terre arrosée : 60' },
  ],
  // The best direction, then another one, and A forgets the record.
  'communication/jacdac-chasse-soleil': [
    { ajouter: 'solar-sensor', appareil: 'solaire' },
    { ecran: 'change' },
    { ecran: 'fige' },
    { regler: { lumiere: 80 }, appareil: 'solaire' },
    { ecran: 'change' },
    { ecran: 'fige' },
    { regler: { lumiere: 40 }, appareil: 'solaire' },
    { ecran: 'change' },
    { ecran: 'fige' },
    { appuyer: 'A' },
    { ecran: 'change' },
  ],

  // --- With a servo ------------------------------------------------------------------

  // From 10 to 40 °C, and no further.
  'communication/jacdac-thermometre-aiguille': [
    { ajouter: 'env-sensor', appareil: 'air' },
    { ajouter: 'servo', appareil: 'aiguille' },
    { montre: { bras1: 108 }, appareil: 'aiguille' },
    { regler: { temperature: 5 }, appareil: 'air' },
    { montre: { bras1: 180 }, appareil: 'aiguille' },
    { regler: { temperature: 25 }, appareil: 'air' },
    { montre: { bras1: 90 }, appareil: 'aiguille' },
    { regler: { temperature: 45 }, appareil: 'air' },
    { montre: { bras1: 0 }, appareil: 'aiguille' },
  ],
  // The slider asks for 25 °C: the window opens above, and stays ajar in a humid air. Then it asks
  // for 15 °C.
  'communication/jacdac-serre': [
    { ajouter: 'env-sensor', appareil: 'air' },
    { ajouter: 'servo', appareil: 'fenetre' },
    { regler: { Slider1: 52 } },
    { anneau: 'bleue' },
    { montre: { bras1: 0 }, appareil: 'fenetre' },
    { regler: { temperature: 27 }, appareil: 'air' },
    { anneau: 'verte' },
    { montre: { bras1: 36 }, appareil: 'fenetre' },
    { regler: { temperature: 30 }, appareil: 'air' },
    { anneau: 'rouge' },
    { montre: { bras1: 90 }, appareil: 'fenetre' },
    { regler: { temperature: 20, humidite: 80 }, appareil: 'air' },
    { anneau: 'verte' },
    { montre: { bras1: 27 }, appareil: 'fenetre' },
    { regler: { humidite: 79 }, appareil: 'air' },
    { anneau: 'bleue' },
    { ecran: 'fige' },
    { regler: { Slider1: 0 } },
    { ecran: 'change' },
    { montre: { bras1: 90 }, appareil: 'fenetre' },
  ],

  // --- With a relay ------------------------------------------------------------------

  // It starts above 24 °C, 2 more than the first measure, and stops at 23.5; A, then B, move that.
  'communication/jacdac-ventilation': [
    { ajouter: 'env-sensor', appareil: 'air' },
    { ajouter: 'relay', appareil: 'relais' },
    { ecran: 'change' },
    { ecran: 'fige' },
    { regler: { temperature: 23.8 }, appareil: 'air' },
    { ecran: 'change' },
    { montre: { contact: 'Contact ouvert' }, appareil: 'relais' },
    { ecran: 'fige' },
    { regler: { temperature: 24.5 }, appareil: 'air' },
    { montre: { contact: 'Contact fermé' }, appareil: 'relais' },
    { ecran: 'fige' },
    { regler: { temperature: 23.8 }, appareil: 'air' },
    { ecran: 'change' },
    { montre: { contact: 'Contact fermé' }, appareil: 'relais' },
    { regler: { temperature: 23.4 }, appareil: 'air' },
    { montre: { contact: 'Contact ouvert' }, appareil: 'relais' },
    { appuyer: 'A' },
    { attendre: 500 },
    { appuyer: 'A' },
    { montre: { contact: 'Contact fermé' }, appareil: 'relais' },
    { appuyer: 'B' },
    { attendre: 500 },
    { appuyer: 'B' },
    { montre: { contact: 'Contact ouvert' }, appareil: 'relais' },
  ],
  // A dose of 3 s under 30 %. In the pause that follows, 40 % is enough, until the knob asks for 42.
  // The 5 doses that tell that the tank is empty would take 2 minutes.
  'communication/jacdac-arrosage': [
    { ajouter: 'moisture-sensor', appareil: 'sonde' },
    { ajouter: 'relay', appareil: 'pompe' },
    { anneau: ['bleue', 'eteinte'] },
    { montre: { contact: 'Contact ouvert' }, appareil: 'pompe' },
    { regler: { humidite: 20 }, appareil: 'sonde' },
    { montre: { contact: 'Contact fermé' }, appareil: 'pompe' },
    { anneau: ['rouge', 'eteinte'] }, // orange
    { montre: { contact: 'Contact ouvert' }, appareil: 'pompe' },
    { regler: { humidite: 40 }, appareil: 'sonde' },
    { anneau: ['bleue', 'eteinte'] },
    { regler: { RotaryButton1: 6 } },
    { anneau: ['rouge', 'eteinte'] },
  ],

  // --- The experiments ---------------------------------------------------------------

  // One module, that of the house: the runs bring only one of each extension, even for the two
  // EnvSensor of this program. The box of the outside stays empty.
  'exao/isolation-maquette': [
    { ajouter: 'env-sensor', appareil: 'maison' },
    { texte: 'serie;temps_s;dedans_c;dehors_c' },
    { attendre: PRET_MS },
    { ecran: 'fige' },
    { regler: { temperature: 35 }, appareil: 'maison' },
    { ecran: 'change' },
    { appuyer: 'A' },
    { texte: '1;0;35.0;' },
    { regler: { temperature: 30.5 }, appareil: 'maison' },
    { texte: '1;10;30.5;', delai: 15000 },
    { fichier: '\n1;0;35.0;\n1;10;30.5;\n' },
    { appuyer: 'A' }, // stops
    { attendre: 500 },
    { appuyer: 'A' }, // another insulation
    { texte: '2;0;30.5;' },
  ],
  'exao/station-meteo': [
    { ajouter: 'env-sensor', appareil: 'dehors' },
    { regler: { pression: 990, LightSensor1: 25 } },
    { texte: 'temperature_c;humidite_pct;pression_hpa;vent_tr_min;lumiere_pct' },
    { attendre: PRET_MS },
    { ecran: 'fige' },
    { regler: { temperature: 12.3, humidite: 81 }, appareil: 'dehors' },
    { ecran: 'change' },
    { appuyer: 'LEFT' }, // the light
    { ecran: 'change' },
    { appuyer: 'A' },
    { texte: '0;0;12.3;81.0;990.0;;25.0' },
    { fichier: '\n0;0;12.3;81.0;990.0;;25.0' },
  ],
  // The board warms its sensor by 4.7 degrees: the air is at 20.0.
  'exao/assechement-sol': [
    { ajouter: 'moisture-sensor', appareil: 'sonde' },
    { regler: { temperature: 24.7, humidite: 45 } },
    { texte: 'temps_s;reprise;humidite_sol_pct;temperature_c;humidite_air_pct' },
    { attendre: PRET_MS },
    { ecran: 'fige' },
    { regler: { humidite: 35 }, appareil: 'sonde' },
    { ecran: 'change' },
    { appuyer: 'A' },
    { texte: '0;0;35.0;20.0;59.' },
    { fichier: '\n0;0;35.0;20.0;59.' },
  ],
  // The light of the room, then that of the lamp: four times less at twice the distance gives the
  // same product.
  'exao/inverse-carre': [
    { ajouter: 'solar-sensor', appareil: 'solaire' },
    { regler: { lumiere: 5 }, appareil: 'solaire' },
    { texte: 'point;distance_cm;lumiere_pct;fond_pct;corrigee_pct;produit' },
    { ecran: 'change' }, // a press before the first page is forgotten
    { appuyer: 'B' },
    { texte: 'Écart-type : lumière 0.00 point', delai: 12000 },
    { regler: { lumiere: 45 }, appareil: 'solaire' },
    { regler: { distance: 200 } },
    { appuyer: 'A' },
    { texte: '1;20.0;45.00;5.00;40.00;16000', delai: 12000 },
    { regler: { lumiere: 15 }, appareil: 'solaire' },
    { regler: { distance: 400 } },
    { attendre: 500 }, // the first point is written: a press before that is forgotten
    { appuyer: 'A' },
    { texte: '2;40.0;15.00;5.00;10.00;16000', delai: 12000 },
    { fichier: '\n1;20.0;45.00;5.00;40.00;16000\n2;40.0;15.00;5.00;10.00;16000\n' },
  ],
  // Five measures under 15 %, one every 2 s, then a dose of 3 s: its two lines come after it.
  'exao/arrosage': [
    { ajouter: 'moisture-sensor', appareil: 'sonde' },
    { ajouter: 'relay', appareil: 'pompe' },
    { texte: 'temps_s;humidite_sol_pct;pompe;doses' },
    { attendre: PRET_MS },
    { appuyer: 'A' },
    { texte: '0;50.0;0;0' },
    { montre: { contact: 'Contact ouvert' }, appareil: 'pompe' },
    { regler: { humidite: 10 }, appareil: 'sonde' },
    { montre: { contact: 'Contact fermé' }, appareil: 'pompe', delai: 20000 },
    { montre: { contact: 'Contact ouvert' }, appareil: 'pompe' },
    { texte: ';10.0;1;1' },
    { texte: ';10.0;0;1' },
    { fichier: ';10.0;0;1\n' },
  ],
};

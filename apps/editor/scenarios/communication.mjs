// Scenarios of the "communication" examples (console and graph, I2C buses, SPI, radio).
import { groupe } from '../scripts/scenario.mjs';

// Each board has started; its buttons and its radio are ready a little later.
const prets = (...cartes) => [
  ...cartes.map((carte) => ({ texte: '[STeaMi] Board V1c', carte })),
  { attendre: 2000 },
];

export default {
  'communication/console': [
    { texte: 'Bonjour !' },
    { regler: { temperature: 20 } },
    { texte: '@Graph:Température:2' },
    { regler: { temperature: 30 } },
    { texte: '@Graph:Température:3' },
  ],
  'communication/i2c-externe': [{ texte: 'Modules :' }, { fin: true }],
  'communication/i2c-interne': [
    { texte: 'Carte : V1c' },
    { texte: 'Adresses :' },
    { texte: '0x76' },
    { fin: true },
  ],
  'communication/spi2': [
    { texte: "Envoyé : b'STeaMi'" },
    // The simulated SPI2 has no wire between P14 and P15: it reads zeros (simulator
    // limit), so only the line is checked, not the text b'STeaMi' that the board returns.
    { texte: 'Reçu   : b' },
    { fin: true },
  ],
  // The same program on two boards: each one prints what the other sends, after the end of
  // the address of the sender.
  ...groupe({ a: 'communication/radio-texte', b: 'communication/radio-texte' }, [
    ...prets('a', 'b'),
    { appuyer: 'A', carte: 'a' },
    { texte: ' : Bonjour !', carte: 'b' },
    // The text scrolls first: the buttons are read after it.
    { ecran: 'fige', carte: 'b', delai: 20_000 },
    { appuyer: 'B', carte: 'b' },
    { texte: ' : Salut !', carte: 'a' },
  ])('a'),
  ...groupe({ a: 'communication/radio-nombre', b: 'communication/radio-nombre' }, [
    ...prets('a', 'b'),
    { appuyer: 'A', carte: 'a' },
    { texte: 'Envoi : ', carte: 'a' },
    { texte: ' : ', carte: 'b' },
  ])('a'),
  ...groupe({ a: 'communication/radio-mesures', b: 'communication/radio-mesures' }, [
    { regler: { temperature: 21.5 }, carte: 'a' },
    ...prets('a', 'b'),
    { appuyer: 'A', carte: 'a' },
    { texte: 'Envoi temp = 21.5', carte: 'a' },
    { texte: ' temp : 21.5 °C', carte: 'b' },
    { appuyer: 'B', carte: 'b' },
    { texte: 'Envoi hum = ', carte: 'b' },
    { texte: ' hum : ', carte: 'a' },
  ])('a'),
  // A beacon at 2 m: the scan finds it, with the strength of its signal at that distance.
  'communication/ble-voisins': {
    cartes: { balise: 'activites/ble-beacon' },
    retards: { moi: 2500 },
    etapes: [
      { distance: { moi: 2 }, carte: 'balise' },
      // It listens for 5 s first.
      { texte: '-87 dBm STeaMi-', delai: 10_000 },
      { texte: '1 appareils trouvés' },
      { fin: true },
    ],
  },
};

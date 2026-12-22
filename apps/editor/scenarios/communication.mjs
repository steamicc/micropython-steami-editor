// Scenarios of the "communication" examples (console and graph, I2C buses, SPI, radio,
// a phone: an extension of the simulator).
import { groupe } from '../scripts/scenario.mjs';

// Each board has started; its buttons and its radio are ready a little later.
const prets = (...cartes) => [
  ...cartes.map((carte) => ({ texte: '[STeaMi] Board V1c', carte })),
  { attendre: 2000 },
];

// The pupil takes the phone, looks for the board, and connects: the only board is chosen.
const telephone = (nom) => [
  { ajouter: 'telephone', appareil: 'telephone' },
  { appuyer: 'chercher', appareil: 'telephone' },
  { montre: { appareils: nom }, appareil: 'telephone' },
  { appuyer: 'connecter', appareil: 'telephone' },
  { montre: { etat: `Connecté à ${nom}` }, appareil: 'telephone' },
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
  // The value is read, then followed; the board advertises again for a second connection.
  'communication/ble-temperature': [
    { regler: { temperature: 25 } },
    { texte: 'Température : 25.0 °C' },
    ...telephone('STeaMi-temp'),
    { texte: 'Connexion de' },
    { montre: { temperature: '25 °C' }, appareil: 'telephone' },
    { regler: { temperature: -3.5 } },
    { montre: { temperature: '-3,5 °C' }, appareil: 'telephone' },
    { appuyer: 'deconnecter', appareil: 'telephone' },
    { texte: 'Déconnexion' },
    { appuyer: 'connecter', appareil: 'telephone' },
    { texte: 'Connexion de' },
    { montre: { temperature: '-3,5 °C' }, appareil: 'telephone' },
  ],
  'communication/ble-telephone': [
    { regler: { temperature: 25 } },
    { texte: 'Adresse MAC : ' },
    ...telephone('WB55-UART'),
    { montre: { textes: '25.0' }, appareil: 'telephone' },
    { regler: { temperature: 30 } },
    { montre: { textes: '30.0' }, appareil: 'telephone' },
    { regler: { envoi: 'Bonjour' }, appareil: 'telephone' },
    { montre: { textes: 'Bonjour' }, appareil: 'telephone' },
  ],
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

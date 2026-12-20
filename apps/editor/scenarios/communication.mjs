// Scenarios of the "communication" examples (console and graph, I2C buses, SPI).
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
};

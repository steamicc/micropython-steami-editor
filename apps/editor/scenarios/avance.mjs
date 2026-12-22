// Scenarios of the "avance" examples (interrupts, free memory, timer, asyncio tasks).
export default {
  // idle() waits for the next interrupt, every ms: far fewer turns than without it.
  'avance/attente': [
    { texte: 'Réveils avec idle() :' },
    { texte: 'Tours sans idle() :' },
    { fin: true },
  ],
  'avance/interruption': [
    { texte: 'Appuyer sur A pendant 10 secondes' },
    { appuyer: 'A' },
    { texte: 'Fronts descendants :', delai: 15000 },
    { fin: true },
  ],
  // Native and viper run as plain Python, which the console says first.
  'avance/duree-boucle': [
    { texte: 'tournent ici en Python ordinaire' },
    { texte: 'viper : 49995000 en' },
    { texte: 'somme_viper(100000) : ' },
    { fin: true },
  ],
  'avance/memoire-libre': [
    { texte: 'Tas pour les objets :' },
    { texte: 'Libre au départ :' },
    { texte: 'Écran :' },
    { texte: 'État : OK' },
    { texte: "Libre après l'écran :" },
    { texte: 'Température :' },
    { texte: 'Libre après Temperature :' },
    { fin: true },
  ],
  'avance/timer': [
    { led: 'verte' },
    { led: 'eteinte' },
    { texte: 'Appels du callback :', delai: 6000 },
    { led: 'eteinte' },
    { fin: true },
  ],
  'avance/trois-taches': [
    { led: 'bleue' },
    { led: 'eteinte' },
    { ecran: 'change' },
    { appuyer: 'A' },
    { texte: 'Appuis sur A : 1' },
    { appuyer: 'A' },
    { texte: 'Appuis sur A : 2' },
    { regler: { temperature: 35 } },
    { ecran: 'change', delai: 4000 }, // the screen is redrawn every 2 s
    { fin: true, delai: 40000 },
    { led: 'eteinte' },
  ],
};

// Scenarios of the "carte" examples (shared drivers, first program, board revision).
export default {
  'carte/forcer-release': [
    { texte: '[STeaMi] Board V1c (forced by Steami.begin())' },
    { fin: true },
  ],
  'carte/drivers-partages': [
    { texte: 'Pas de capteur de lumière sur cette carte' },
    { regler: { temperature: 20 } },
    { texte: 'Température :' },
    { regler: { temperature: 30 } },
    { texte: 'Température : 3' },
  ],
  'carte/premier-programme': [
    { regler: { temperature: 20 } },
    { ecran: 'change' },
    { texte: '2' },
    { regler: { temperature: 35 } },
    { ecran: 'change', delai: 3000 },
    { texte: '3' },
  ],
  'carte/version': [{ texte: 'V1c' }, { ecran: 'change' }, { fin: true }],
  // A file never named: get_filename() raises UnicodeError, the bridge has answered.
  'carte/mes-drivers': [
    { texte: 'Fichier du disque USB : pas encore nommé' },
    { texte: 'Fichier du disque USB : pas encore nommé' },
  ],
};

// Scenarios of the "kit-cyber" examples: boards that talk by radio (scenario.mjs, cartes).
// Most of them print nothing and scroll what they receive on the screen: the malicious board
// of chapter 5 (ESPION), which prints every named value that it hears, and the listener
// (ECOUTEUR), which prints every frame, show what goes through the air.
import { groupe } from '../scripts/scenario.mjs';

const ESPION = 'kit-cyber/ch05-malveillante';
const ECOUTEUR = 'kit-cyber/ecouteur';
const PRET = '[STeaMi] Board V1c';
// Their scrolls and the decryption take seconds in the simulator, as on the board.
const LONG = 20_000;

// The frame of a text, as the listener prints it: its bytes in hexadecimal.
const trame = (texte) => Buffer.from(texte).toString('hex').toUpperCase();
// Each board has started; its buttons and its radio are ready a little later: a press before
// its first reading of the buttons is not counted.
const prets = (...cartes) => [
  ...cartes.map((carte) => ({ texte: PRET, carte })),
  { attendre: 2000 },
];
// The state of the safe, « fermé » or « ouvert », in the middle of its screen: the icons of the
// radio, at the top, also change when it refuses a password.
const ETAT = [100, 140];

// The safe and the board that opens it, seen from the safe: its servo module is on its board only.
const verrou = (coffre, emettrice, ouvre) => ({
  [coffre]: {
    cartes: { emettrice },
    etapes: [
      { texte: PRET },
      { texte: PRET, carte: 'emettrice' },
      { ajouter: 'servo', appareil: 'verrou' },
      { attendre: 2000 },
      { montre: { bras1: 0 }, appareil: 'verrou' },
      { appuyer: 'B', carte: 'emettrice' },
      { attendre: 3000 },
      { montre: { bras1: 0 }, appareil: 'verrou' },
      { appuyer: 'A', carte: 'emettrice' },
      { attendre: 1000 },
      { montre: { bras1: ouvre ? 90 : 0 }, appareil: 'verrou' },
    ],
  },
});

export default {
  // The same program on every board: A sends « Bonjour ! », that the others scroll.
  ...groupe(
    {
      a: 'kit-cyber/ch03-premier-programme',
      b: 'kit-cyber/ch03-premier-programme',
      ecoute: ECOUTEUR,
    },
    [
      ...prets('a', 'b'),
      { texte: 'ECOUTEUR READY STeaMi-', carte: 'ecoute' },
      { ecran: 'fige', carte: 'b' },
      { appuyer: 'A', carte: 'a' },
      { texte: trame('Bonjour !'), carte: 'ecoute' },
      { ecran: 'change', carte: 'b' },
    ],
  )('a', 'ecoute'),

  // The bank: the balance of the client, and the spy that hears both.
  ...groupe(
    { client: 'kit-cyber/ch04-client', serveur: 'kit-cyber/ch04-serveur', espion: ESPION },
    [
      ...prets('client', 'serveur', 'espion'),
      { ecran: 'fige', carte: 'client' },
      { appuyer: 'A', carte: 'client' },
      { texte: 'demande_solde : abcdef', carte: 'espion' },
      { texte: 'reponse_solde : cent vingt cinq', carte: 'espion' },
      { texte: 'abcdef : cent vingt cinq', carte: 'espion' },
      { ecran: 'change', carte: 'client' },
    ],
  )('client', 'serveur', 'espion'),

  // Caesar: the spy hears encrypted texts only.
  ...groupe(
    { client: 'kit-cyber/ch06-client', serveur: 'kit-cyber/ch06-serveur', espion: ESPION },
    [
      ...prets('client', 'serveur', 'espion'),
      { ecran: 'fige', carte: 'client' },
      { appuyer: 'A', carte: 'client' },
      { texte: 'ghpdqgh_vrogh : defghi', carte: 'espion' },
      { texte: 'uhsrqvh_vrogh : fhqw ylqjw flqt', carte: 'espion' },
      { ecran: 'change', carte: 'client' },
    ],
  )('client', 'serveur'),
  // The starting programs: the bank of chapter 4, in clear.
  ...groupe(
    {
      client: 'kit-cyber/ch06-client-depart',
      serveur: 'kit-cyber/ch06-serveur-depart',
      espion: ESPION,
    },
    [
      ...prets('client', 'serveur', 'espion'),
      { appuyer: 'A', carte: 'client' },
      { texte: 'demande_solde : abcdef', carte: 'espion' },
      { texte: 'reponse_solde : cent vingt cinq', carte: 'espion' },
    ],
  )('client', 'serveur'),

  // The safe opens with the right password only.
  ...groupe({ coffre: 'kit-cyber/ch07-coffre-fort', emettrice: 'kit-cyber/ch07-emettrice' }, [
    ...prets('coffre', 'emettrice'),
    { ecran: 'fige', lignes: ETAT, carte: 'coffre' },
    { appuyer: 'B', carte: 'emettrice' },
    { attendre: 3000 },
    { ecran: 'fige', lignes: ETAT, carte: 'coffre' },
    { appuyer: 'A', carte: 'emettrice' },
    { ecran: 'change', lignes: ETAT, carte: 'coffre' },
  ])('emettrice'),
  ...verrou('kit-cyber/ch07-coffre-fort', 'kit-cyber/ch07-emettrice', true),
  // The dictionary attack: password is the eighth word.
  ...groupe({ coffre: 'kit-cyber/ch07-coffre-fort', attaquante: 'kit-cyber/ch08-attaquante' }, [
    ...prets('coffre', 'attaquante'),
    { ecran: 'fige', lignes: ETAT, carte: 'coffre' },
    { ecran: 'change', lignes: ETAT, carte: 'coffre', delai: LONG },
  ])('attaquante'),

  // The fingerprint of the password opens the safe.
  ...groupe({ coffre: 'kit-cyber/ch09-coffre-fort', emettrice: 'kit-cyber/ch09-emettrice' }, [
    ...prets('coffre', 'emettrice'),
    { ecran: 'fige', lignes: ETAT, carte: 'coffre' },
    { appuyer: 'B', carte: 'emettrice' },
    { attendre: 3000 },
    { ecran: 'fige', lignes: ETAT, carte: 'coffre' },
    { appuyer: 'A', carte: 'emettrice' },
    { ecran: 'change', lignes: ETAT, carte: 'coffre' },
  ])('emettrice'),
  ...verrou('kit-cyber/ch09-coffre-fort', 'kit-cyber/ch09-emettrice', true),
  // The starting programs: the password in clear, and a fingerprint left empty: closed.
  ...groupe(
    {
      coffre: 'kit-cyber/ch09-coffre-fort-depart',
      emettrice: 'kit-cyber/ch09-emettrice-depart',
      ecoute: ECOUTEUR,
    },
    [
      ...prets('coffre', 'emettrice'),
      { texte: 'ECOUTEUR READY STeaMi-', carte: 'ecoute' },
      { appuyer: 'A', carte: 'emettrice' },
      { texte: trame('password'), carte: 'ecoute' },
      { attendre: 1000 },
      { ecran: 'fige', lignes: ETAT, carte: 'coffre' },
    ],
  )('emettrice'),
  ...verrou('kit-cyber/ch09-coffre-fort-depart', 'kit-cyber/ch09-emettrice-depart', false),

  // The remote calculator; the client sends its calculation at the start, then with A.
  ...groupe(
    { client: 'kit-cyber/ch10-client', serveur: 'kit-cyber/ch10-serveur', espion: ESPION },
    [
      ...prets('client', 'serveur', 'espion'),
      { texte: 'CALCUL : 3*(2+7)', carte: 'espion' },
      { texte: 'RESULTAT : 27', carte: 'espion' },
      // The result scrolls first: the buttons are read after it.
      { ecran: 'fige', carte: 'client', delai: LONG },
      { appuyer: 'A', carte: 'client' },
      { texte: 'CALCUL : 3*(2+7)', carte: 'espion' },
      { texte: 'RESULTAT : 27', carte: 'espion' },
    ],
    { client: 2000 },
  )('client', 'serveur'),
  // The injection: 2, so the server has run the lines that draw a skull on its screen (it
  // answers erreur when one of them fails). It also runs those sent at the start: its screen
  // may show the skull before any step.
  ...groupe(
    {
      malveillante: 'kit-cyber/ch11-malveillante',
      serveur: 'kit-cyber/ch10-serveur',
      espion: ESPION,
    },
    [
      ...prets('malveillante', 'serveur', 'espion'),
      { appuyer: 'A', carte: 'malveillante' },
      { texte: 'CALCUL : 1+1', carte: 'espion' },
      { texte: "steami_screen.face('skull')", carte: 'espion' },
      { texte: 'RESULTAT : 2', carte: 'espion' },
    ],
  )('malveillante'),
  ...groupe(
    {
      malveillante: 'kit-cyber/ch11-malveillante-depart',
      serveur: 'kit-cyber/ch10-serveur',
      espion: ESPION,
    },
    [
      ...prets('malveillante', 'serveur', 'espion'),
      { appuyer: 'A', carte: 'malveillante' },
      { texte: 'CALCUL : 3*(2+7)', carte: 'espion' },
      { texte: 'RESULTAT : 27', carte: 'espion' },
    ],
  )('malveillante'),
  // The filter refuses the injection.
  ...groupe(
    {
      serveur: 'kit-cyber/ch12-serveur',
      malveillante: 'kit-cyber/ch11-malveillante',
      espion: ESPION,
    },
    [
      ...prets('malveillante', 'serveur', 'espion'),
      { appuyer: 'A', carte: 'malveillante' },
      { texte: 'CALCUL : 1+1', carte: 'espion' },
      { texte: 'RESULTAT : erreur', carte: 'espion' },
    ],
  )('serveur'),
  ...groupe(
    {
      serveur: 'kit-cyber/ch12-serveur-depart',
      malveillante: 'kit-cyber/ch11-malveillante',
      espion: ESPION,
    },
    [
      ...prets('malveillante', 'serveur', 'espion'),
      { appuyer: 'A', carte: 'malveillante' },
      { texte: 'CALCUL : 1+1', carte: 'espion' },
      { texte: 'RESULTAT : 2', carte: 'espion' },
    ],
  )('serveur'),

  // RSA: the server first, then the client, which sends its key once, at the start.
  ...groupe(
    {
      client: 'kit-cyber/ch13-client-cles',
      serveur: 'kit-cyber/ch13-serveur-cles',
      espion: ESPION,
    },
    [
      ...prets('client', 'serveur', 'espion'),
      { texte: 'CLE : (', carte: 'espion', delai: LONG },
      { texte: 'CLE : (', carte: 'espion', delai: LONG },
    ],
    { client: 2000 },
  )('client', 'serveur'),
  ...groupe(
    { client: 'kit-cyber/ch13-client', serveur: 'kit-cyber/ch13-serveur', espion: ESPION },
    [
      ...prets('client', 'serveur', 'espion'),
      { texte: 'CLE : (', carte: 'espion', delai: LONG },
      { texte: 'CLE : (', carte: 'espion', delai: LONG },
      { attendre: 1000 },
      { appuyer: 'A', carte: 'client' },
      { texte: 'clair : MDP_SET', carte: 'serveur', delai: LONG },
      { attendre: 5000 },
      { appuyer: 'B', carte: 'client' },
      { texte: 'clair : MDP_GET', carte: 'serveur', delai: LONG },
    ],
    { client: 2000 },
  )('client', 'serveur'),
  ...groupe(
    {
      client: 'kit-cyber/ch13-client-depart',
      serveur: 'kit-cyber/ch13-serveur-depart',
      espion: ESPION,
    },
    [
      ...prets('client', 'serveur', 'espion'),
      { texte: 'CLE : (', carte: 'espion', delai: LONG },
      { texte: 'CLE : (', carte: 'espion', delai: LONG },
    ],
    { client: 2000 },
  )('client', 'serveur'),

  // Certificates: the client keeps the first one.
  ...groupe(
    { client: 'kit-cyber/ch14-client', serveur: 'kit-cyber/ch14-serveur', espion: ESPION },
    [
      ...prets('client', 'serveur', 'espion'),
      { texte: 'SCERTIFICAT : SRV;', carte: 'espion', delai: LONG },
      { texte: 'certificat recu : SRV;', carte: 'client', delai: LONG },
      { ecran: 'fige', carte: 'client', delai: LONG },
      { appuyer: 'A', carte: 'client' },
      { ecran: 'change', carte: 'client', delai: LONG },
    ],
    { client: 2000 },
  )('client', 'serveur'),
  // Mallory sends its certificate first, and reads the password.
  ...groupe(
    {
      malveillante: 'kit-cyber/ch14-malveillante',
      serveur: 'kit-cyber/ch14-serveur',
      client: 'kit-cyber/ch14-client',
    },
    [
      ...prets('malveillante', 'serveur', 'client'),
      { texte: 'certificat recu : SRV;', carte: 'client', delai: LONG },
      // Its 10 certificates sent, its screen rests.
      { ecran: 'fige', carte: 'malveillante', delai: 40_000 },
      { appuyer: 'A', carte: 'client' },
      { ecran: 'change', carte: 'malveillante', delai: LONG },
    ],
    { client: 3000 },
  )('malveillante'),
  ...groupe(
    { client: 'kit-cyber/ch14-client-depart', serveur: 'kit-cyber/ch14-serveur-depart' },
    [
      ...prets('client', 'serveur'),
      { attendre: 3000 },
      { appuyer: 'A', carte: 'client' },
      { texte: 'clair : MDP_SET', carte: 'serveur', delai: LONG },
    ],
    { client: 2000 },
  )('client', 'serveur'),
  ...groupe(
    { malveillante: 'kit-cyber/ch14-malveillante-depart', client: 'kit-cyber/ch14-client' },
    [
      ...prets('malveillante', 'client'),
      { texte: 'certificat recu : SRV;', carte: 'client', delai: LONG },
    ],
    { client: 2000 },
  )('malveillante'),

  // The authority signs the certificate of the server, that the client checks.
  ...groupe(
    {
      ca: 'kit-cyber/ch15-ca',
      serveur: 'kit-cyber/ch15-serveur',
      client: 'kit-cyber/ch15-client',
      espion: ESPION,
    },
    [
      ...prets('ca', 'serveur', 'client', 'espion'),
      { texte: 'SVALIDER : SRV;', carte: 'espion', delai: LONG },
      { texte: 'certificat valide : SRV;', carte: 'client', delai: LONG },
    ],
    { serveur: 1500, client: 6000 },
  )('ca', 'serveur', 'client'),
  ...groupe(
    { client: 'kit-cyber/ch15-client-depart', serveur: 'kit-cyber/ch15-serveur-depart' },
    [
      ...prets('client', 'serveur'),
      { texte: 'certificat recu : SRV;', carte: 'client', delai: LONG },
    ],
    { client: 2000 },
  )('client', 'serveur'),
};

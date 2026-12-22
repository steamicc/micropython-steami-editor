// The texts of the extension « Carte radio » (steamicc/steami-simulator-extensions), as a pupil
// reads them.
export const CARTE_RADIO = {
  nom: 'Carte radio',
  groupe: 'Groupe',
  groupeFaux: 'Un nombre entier, de 0 à 255.',
  message: 'Envoyer un message',
  envoyerValeur: 'Envoyer une valeur',
  nomValeur: 'Nom de la valeur',
  envoyer: { texte: 'Envoyer', nom: 'Envoyer le message' },
  vide: 'Écrire d’abord un message.',
  tropLong: (octets) =>
    `Message trop long : ${octets} octets, 128 au plus (une lettre accentuée en prend 2).`,
  messages: 'Messages',
  aucunMessage: 'Aucun message pour l’instant.',
  envoye: 'Envoyé',
};

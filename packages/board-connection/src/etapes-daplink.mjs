// Étapes de la mise à jour du DAPLink, guidée à la main : le navigateur ne
// peut pas flasher le DAPLink, la personne copie le firmware sur le lecteur
// MAINTENANCE. Les mêmes étapes servent tous les hôtes ; chacun les affiche
// avec ses propres composants.
//
// Chaque texte est une liste de morceaux, à afficher dans l'ordre :
// - { texte } : texte simple ;
// - { fort } : texte mis en évidence (nom d'un bouton, d'un lecteur) ;
// - { code } : nom de fichier ;
// - { lien, texte } : lien de l'hôte, lien valant 'firmware' (le fichier à
//   télécharger, sous le nom NOM_FIRMWARE_DAPLINK) ou 'depannage' (page de
//   dépannage de l'hôte).
// texteMorceaux() en donne le texte brut.

export const NOM_FIRMWARE_DAPLINK = 'stm32f103xb_steami32_if_crc.bin';

// Mots de l'hôte, avec leur valeur par défaut :
// - telecharger : texte du lien vers le firmware ;
// - derniereEtape : ce qu'il faut faire une fois le DAPLink à jour ;
// - depannage : vrai si l'hôte a une page de dépannage (lien « voir le
//   dépannage » à la fin du recours START_BL.ACT).
export const LIBELLES_DAPLINK = Object.freeze({
  telecharger: 'Télécharger le firmware',
  derniereEtape:
    "Relancer la connexion à la carte, puis choisir la carte si la fenêtre de connexion s'ouvre.",
  depannage: false,
});

const texte = (t) => ({ texte: t });
const fort = (t) => ({ fort: t });
const code = (t) => ({ code: t });

const fige = (morceaux) => Object.freeze(morceaux.map((m) => Object.freeze(m)));

// { titre, etapes, recours } : etapes, les quatre étapes numérotées ;
// recours, le paragraphe qui les suit (lecteur MAINTENANCE absent).
// Libellés absents, vides ou d'un autre type : LIBELLES_DAPLINK.
export function etapesDaplink(libelles = {}) {
  const l = { ...LIBELLES_DAPLINK };
  for (const cle of ['telecharger', 'derniereEtape']) {
    const valeur = libelles?.[cle];
    if (typeof valeur === 'string' && valeur !== '') l[cle] = valeur;
  }
  if (typeof libelles?.depannage === 'boolean') l.depannage = libelles.depannage;

  const recours = [
    texte('Si le lecteur '),
    fort('MAINTENANCE'),
    texte(" n'apparaît pas, ou pour ne pas débrancher la batterie, créer un fichier vide nommé "),
    code('START_BL.ACT'),
    texte(' sur le lecteur de la carte ('),
    fort('STEAMI'),
    texte(') : la carte redémarre sur le lecteur '),
    fort('MAINTENANCE'),
  ];
  if (l.depannage)
    recours.push(texte(' ('), { lien: 'depannage', texte: 'voir le dépannage' }, texte(').'));
  else recours.push(texte('.'));

  return Object.freeze({
    titre: 'Mise à jour du DAPLink',
    etapes: Object.freeze([
      fige([
        { lien: 'firmware', texte: l.telecharger },
        texte(' : le fichier '),
        code(NOM_FIRMWARE_DAPLINK),
        texte(' arrive dans le dossier des téléchargements.'),
      ]),
      fige([
        texte('Débrancher le câble USB de la carte, puis le rebrancher en maintenant le bouton '),
        fort('Reset'),
        texte(' enfoncé : un lecteur '),
        fort('MAINTENANCE'),
        texte(' apparaît à la place du lecteur de la carte ('),
        fort('STEAMI'),
        texte(
          '). Relâcher alors le bouton. Si une batterie est branchée, la débrancher aussi : sinon la carte reste alimentée et le lecteur ',
        ),
        fort('MAINTENANCE'),
        texte(" n'apparaît pas."),
      ]),
      fige([
        texte('Copier le fichier téléchargé sur le lecteur '),
        fort('MAINTENANCE'),
        texte(', puis attendre que le lecteur de la carte revienne.'),
      ]),
      fige([texte(l.derniereEtape)]),
    ]),
    recours: fige(recours),
  });
}

// Texte brut d'une liste de morceaux.
export function texteMorceaux(morceaux) {
  return morceaux.map((m) => m.texte ?? m.fort ?? m.code ?? '').join('');
}

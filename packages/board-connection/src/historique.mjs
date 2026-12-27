// Les lignes tapées à la console « >>> », en fonctions pures sur { lignes, position, brouillon }.
// position : rang de la ligne montrée, lignes.length quand il n'y en a pas ; brouillon : ce qui
// était en cours de frappe avant de remonter.
export const LIMITE_HISTORIQUE = 100;

export const HISTORIQUE_VIDE = Object.freeze({
  lignes: Object.freeze([]),
  position: 0,
  brouillon: '',
});

// Une ligne est partie. Ni les lignes vides ni la répétition de la dernière ne sont gardées.
export function ajouter({ lignes }, ligne) {
  const suivantes =
    ligne.trim() === '' || ligne === lignes.at(-1)
      ? lignes
      : [...lignes, ligne].slice(-LIMITE_HISTORIQUE);
  return { lignes: suivantes, position: suivantes.length, brouillon: '' };
}

// ↑ et ↓ : { historique, texte }, le texte à montrer dans le champ. texte : celui du moment.
export function monter(historique, texte) {
  const { lignes, position } = historique;
  if (position === 0) return { historique, texte };
  const brouillon = position === lignes.length ? texte : historique.brouillon;
  return {
    historique: { lignes, position: position - 1, brouillon },
    texte: lignes[position - 1],
  };
}

export function descendre(historique, texte) {
  const { lignes, position, brouillon } = historique;
  if (position === lignes.length) return { historique, texte };
  return {
    historique: { ...historique, position: position + 1 },
    texte: position + 1 === lignes.length ? brouillon : lignes[position + 1],
  };
}

// Le champ, { historique, texte, proposition }, une fois proposé ce décalage : { texte }, ou null
// hors d'un bloc. Ce qui a été tapé avant son arrivée se place après lui ; resté seul dans le
// champ, il part avec le bloc.
export function proposer(saisie, proposition) {
  const reste = saisie.proposition?.texte === saisie.texte ? '' : saisie.texte;
  const devant = proposition && !/^\s|\n/.test(reste) ? proposition.texte : '';
  return { ...saisie, proposition, texte: devant + reste };
}

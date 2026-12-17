// The lines typed in the console, as pure functions on { lignes, position,
// brouillon }. position: index of the line shown, lignes.length when none is;
// brouillon: what was being typed before going up.
export const LIMITE_HISTORIQUE = 100;

export const HISTORIQUE_VIDE = Object.freeze({
  lignes: Object.freeze([]),
  position: 0,
  brouillon: '',
});

// A line was sent. Empty lines and repeats of the last one are not kept.
export function ajouter({ lignes }, ligne) {
  const suivantes =
    ligne.trim() === '' || ligne === lignes.at(-1)
      ? lignes
      : [...lignes, ligne].slice(-LIMITE_HISTORIQUE);
  return { lignes: suivantes, position: suivantes.length, brouillon: '' };
}

// ↑ and ↓: { historique, texte }, the text to show in the field. texte: the
// one shown now.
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

// The field, { historique, texte, proposition }, once the indentation proposed
// is this one: { texte }, or null out of a block. What was typed before it came
// goes after it; left alone in the field, it leaves with the block.
export function proposer(saisie, proposition) {
  const reste = saisie.proposition?.texte === saisie.texte ? '' : saisie.texte;
  const devant = proposition && !/^\s|\n/.test(reste) ? proposition.texte : '';
  return { ...saisie, proposition, texte: devant + reste };
}

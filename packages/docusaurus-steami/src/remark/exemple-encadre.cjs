// Les pages Arduino peuvent intercaler une explication entre le croquis et ses
// commandes. Retrouver le fichier du même exemple, dans la section courante.
function emplacementArduino(enfants, index, noeud) {
  const id = noeud.attributes.find((attribut) => attribut.name === 'id')?.value;
  if (typeof id !== 'string') return -1;

  for (let i = index - 1; i >= 0; i -= 1) {
    const candidat = enfants[i];
    if (candidat.type === 'heading' || candidat.name === 'EssayerExemple') break;
    const source = candidat.data?.sourceFile;
    if (candidat.type === 'code' && source?.includes(`/${id}/`)) return i;
  }

  return -1;
}

module.exports = function remarkExempleEncadre() {
  function parcourir(parent) {
    if (!parent.children) return;
    const enfants = parent.children;
    for (let i = 0; i < enfants.length; i += 1) {
      const noeud = enfants[i];
      if (noeud.type === 'mdxJsxFlowElement' && noeud.children.length === 0) {
        const code =
          noeud.name === 'EssayerMicroPython' && enfants[i - 1]?.type === 'code'
            ? i - 1
            : noeud.name === 'EssayerExemple'
              ? emplacementArduino(enfants, i, noeud)
              : -1;
        if (code >= 0) {
          noeud.children.push(enfants[code]);
          enfants[code] = noeud;
          enfants.splice(i, 1);
          i -= 1;
        }
      }
      parcourir(noeud);
    }
  }

  return parcourir;
};

// Where the name of an error is in the program, which only gives its line. Over the analysis of
// portee.mjs. Pure.
//
// placeDuNom(analyse, nom, genre, ligne) -> { nom, genre, de, a }, or null when it is not there, or
//   there twice. genre: 'nom', 'membre' or 'import'; a 'membre' may come back as an 'import'.
export function placeDuNom(analyse, nom, genre, ligne) {
  const places = [];
  analyse.arbre.iterate({
    enter({ name, node }) {
      if (!/^(VariableName|PropertyName)$/.test(name) || analyse.lire(node) !== nom) return;
      if (analyse.texte.slice(0, node.from).split('\n').length !== ligne) return;
      const dansUnImport = node.parent.name === 'ImportStatement';
      // steami raises an AttributeError for from steami import Ledd.
      if (genre !== 'nom' && dansUnImport) places.push([node, 'import']);
      else if ((name === 'PropertyName') === (genre === 'membre')) places.push([node, genre]);
    },
  });
  // Of a name alone, the first one is as good.
  if (places.length === 0 || (genre !== 'nom' && places.length > 1)) return null;
  const [[node, trouve]] = places;
  return { nom, genre: trouve, de: analyse.depuis(node.from), a: analyse.depuis(node.to) };
}

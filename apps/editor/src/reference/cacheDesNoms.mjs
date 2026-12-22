// Whether a program hides names: it gives some, or reads some, without writing them. Over the
// analysis of portee.mjs. Pure.
//
// cacheDesNoms(analyse) -> { noms, membres }. noms: a name alone may come from there; membres:
//   a name after a dot may too, or the program also runs on something else than the board.
const DES_NOMS = /^(exec|execfile|globals|locals)$/;
const DES_MEMBRES = /^__(setattr|dict)__$/;
const AUTRE_SYSTEME =
  /\bsys\s*\.\s*(implementation|platform|version)|\bfrom\s+sys\s+import\b[^]*\b(implementation|platform|version)/;

const lus = new WeakMap(); // Analyse -> { noms, membres }

function lire({ arbre, lire: texteDe }) {
  let noms = false;
  let membres = false;
  arbre.iterate({
    enter({ name, node }) {
      if (name === 'ImportStatement') {
        noms ||= node.getChild('*') !== null;
        membres ||= AUTRE_SYSTEME.test(texteDe(node));
      } else if (name === 'VariableName') {
        const nom = texteDe(node);
        noms ||= DES_NOMS.test(nom);
        // dir may be a variable.
        const demande = nom === 'dir' && node.parent.name === 'CallExpression';
        membres ||= demande || nom === 'setattr';
      } else if (name === 'PropertyName') {
        // builtins.exec(), or the exec() of something else.
        const nom = texteDe(node);
        noms ||= DES_NOMS.test(nom) && texteDe(node.parent).startsWith('builtins.');
        membres ||= DES_MEMBRES.test(nom) || DES_NOMS.test(nom) || /^(setattr|dir)$/.test(nom);
      } else if (name === 'MemberExpression') membres ||= AUTRE_SYSTEME.test(texteDe(node));
    },
  });
  return { noms, membres: membres || noms };
}

export function cacheDesNoms(analyse) {
  if (!lus.has(analyse)) lus.set(analyse, lire(analyse));
  return lus.get(analyse);
}

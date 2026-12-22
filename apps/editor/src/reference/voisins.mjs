// The names close to one that does not exist.

// One letter more, less or changed, or two neighbours in the wrong order.
export function aUneLettre(un, autre) {
  if (un.length > autre.length) return aUneLettre(autre, un);
  if (autre.length - un.length > 1) return false;
  let i = 0;
  while (i < un.length && un[i] === autre[i]) i += 1;
  if (un.length < autre.length) return un.slice(i) === autre.slice(i + 1);
  if (un.slice(i + 1) === autre.slice(i + 1)) return true;
  return un[i] === autre[i + 1] && un[i + 1] === autre[i] && un.slice(i + 2) === autre.slice(i + 2);
}

export const aLesMemesLettres = (un, autre) => un.toLowerCase() === autre.toLowerCase();

// The only one, or null: of two, nobody knows which.
export const seul = (noms) => (noms.length === 1 ? noms[0] : null);

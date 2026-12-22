// Which entries and groups of the Exemples tab are open, by their keys. Outside a search,
// those the student opened; during a search, every one found but those closed since.

export const AUCUN_GROUPE = Object.freeze({
  ouverts: Object.freeze([]),
  fermes: Object.freeze([]),
});

// At first, where a beginner starts: the first group of the first entry.
export function groupesDefaut(index) {
  const entree = index.entrees[0].cle;
  const groupe = index.groupes.find((g) => g.entree === entree);
  return { ouverts: [entree, ...(groupe ? [groupe.cle] : [])], fermes: [] };
}

export function groupeOuvert(groupes, cle, enRecherche) {
  return enRecherche ? !groupes.fermes.includes(cle) : groupes.ouverts.includes(cle);
}

export function basculerGroupe(groupes, cle, enRecherche) {
  const liste = enRecherche ? 'fermes' : 'ouverts';
  const cles = groupes[liste];
  return {
    ...groupes,
    [liste]: cles.includes(cle) ? cles.filter((c) => c !== cle) : [...cles, cle],
  };
}

// Another search: what was closed in the last one shows again.
export function toutRouvrir(groupes) {
  return { ...groupes, fermes: [] };
}

// Where an example is that did not come from the list: its group ({ cle, entree }).
export function ouvrirGroupe(groupes, { cle, entree }) {
  return [entree, cle].reduce(
    (g, c) => (groupeOuvert(g, c, false) ? g : basculerGroupe(g, c, false)),
    groupes,
  );
}

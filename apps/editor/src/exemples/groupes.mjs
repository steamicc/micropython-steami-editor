// Which groups of the Exemples tab are open. Outside a search, those the
// student opened; during a search, every group found but those closed since.
import { CLE_DEBUT } from './catalogue.mjs';

export const GROUPES_DEFAUT = Object.freeze({
  ouverts: Object.freeze([CLE_DEBUT]),
  fermes: Object.freeze([]),
});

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

// The group of an example that did not come from the list.
export function ouvrirGroupe(groupes, cle) {
  return groupeOuvert(groupes, cle, false) ? groupes : basculerGroupe(groupes, cle, false);
}

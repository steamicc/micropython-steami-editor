// Logique pure du composant <Bloc> (testée dans logique.test.mjs).

// Échelle d'affichage : le texte des blocs, de 16 px dans l'éditeur (12pt),
// s'affiche à 0,7 fois la taille du texte de la page. Une seule échelle pour
// tous les blocs : leurs tailles relatives sont celles de l'éditeur.
export const TEXTE_EDITEUR_PX = 16;
export const TAILLE_TEXTE = 0.7;

// Entrée d'un bloc isolé dans les données de greffon/blocs.cjs (manifeste
// static/blocs/blocs-isoles.json, avec la taille naturelle de l'image) ; un type
// absent fait échouer le build avec un message qui dit comment le générer.
export function entreeDuBloc(donnees, type) {
  const entree = donnees?.blocsIsoles?.[type];
  if (!entree) {
    throw new Error(
      `<Bloc type="${type}"> : « ${type} » est absent de static/blocs/blocs-isoles.json : ` +
        'lancer le workflow Blocs.',
    );
  }
  return entree;
}

// Hauteur affichée (CSS, en em) d'une image de hauteur naturelle `hauteur` px.
export function hauteurAffichee(hauteur) {
  return `${Number(((hauteur * TAILLE_TEXTE) / TEXTE_EDITEUR_PX).toFixed(4))}em`;
}

// Nom de l'image d'un bloc isolé dans static/blocs/ (même règle que fichierBloc
// de greffon/blocs.cjs) : `display_steami_show` → `bloc__display_steami_show`.
export function fichierBloc(type) {
  return `bloc__${type}`;
}

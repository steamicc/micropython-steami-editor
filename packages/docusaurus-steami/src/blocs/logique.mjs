// Logique pure du composant <Blocs> (testée dans logique.test.mjs).

export const ONGLETS = ['blocs', 'micropython'];

// Onglet ouvert au chargement : « Blocs », sauf lien #micropython.
export function ongletInitial(hash) {
  return hash === '#micropython' ? 'micropython' : 'blocs';
}

// Navigation au clavier dans une rangée d'onglets (ARIA APG Tabs) :
// flèches gauche/droite en boucle, Début et Fin vers les extrémités.
export function ongletVise(touche, actif, nombre) {
  if (nombre <= 0) return null;
  if (touche === 'ArrowRight') return (actif + 1) % nombre;
  if (touche === 'ArrowLeft') return (actif - 1 + nombre) % nombre;
  if (touche === 'Home') return 0;
  if (touche === 'End') return nombre - 1;
  return null;
}

// Entrée du manifeste (données de plugins/blocs du site) et code d'un sample
// (`<page>/<exemple>`) ; un sample absent fait échouer le build avec un message
// qui dit comment le générer.
export function entreeDuManifeste(donnees, sample) {
  const entree = donnees?.manifeste?.[sample];
  if (!entree || typeof donnees.codes?.[sample] !== 'string') {
    throw new Error(
      `<Blocs sample="${sample}"> : « ${sample} » est absent de static/blocs/blocs.json ` +
        '(ou son .py manque) : lancer le workflow Blocs.',
    );
  }
  return { ...entree, code: donnees.codes[sample] };
}

// Texte de l'image affichée. Le programme MakeCode peut avoir une autre forme (événements au lieu
// d'une boucle) : altMakecode (facultatif) le décrit, sinon alt vaut pour les deux images.
export function texteImage({ alt, altMakecode }, makecode) {
  return (makecode && altMakecode) || alt;
}

// Nom des produits d'un sample dans static/blocs/ (même règle que
// fichierBlocs de plugins/blocs du site) : `carte/version` → `carte__version`.
export function fichierBlocs(sample) {
  return sample.replace('/', '__');
}

// Propriétés d'EssayerMicroPython pour un sample : le code régénéré, les liens
// vers l'éditeur de blocs et vers l'exemple dans STeaMi Python (son programme écrit
// à la main, main.py) et, si le programme modifie durablement la carte, la
// question « Lancer quand même » (texte vide = aucune question).
export function proprietesEssai(sample, code, confirmation) {
  return {
    id: `blocs/${sample}`,
    code,
    vittascience: 'blocs',
    exemple: sample,
    confirmation: confirmation || undefined,
  };
}

// Changing project without losing work, without React: every way to open another
// project goes through here (the toolbar, an example, a file of the board, a link).
//
// The controller opens the other project, and refuses ('bloque') to leave one whose
// work is not saved. The question is then the state of this module, until the student
// answers: { question: true }, or null.
import { TEXTES } from '../textes/fr.mjs';

const QUESTION = { question: true };

// ouvrirProjet, creerEtOuvrir: those of the controller. dire: shows a message.
export function creerChangement({ ouvrirProjet, creerEtOuvrir, dire }) {
  let attente = null; // what the question is about: { action, suites }
  const abonnes = new Set();

  function poser(suivante) {
    attente?.suites.signal?.removeEventListener('abort', oublier);
    attente = suivante;
    attente?.suites.signal?.addEventListener('abort', oublier);
    for (const f of abonnes) f();
  }

  // The question goes with what it was asked for (another link came meanwhile).
  function oublier() {
    poser(null);
  }

  async function changer(action, suites, options = {}) {
    const { apres, signal } = suites;
    const siEchec =
      suites.siEchec ?? (() => dire({ texte: TEXTES.operationEchouee, erreur: true }));
    const siOccupe = suites.siOccupe ?? siEchec;
    if (signal?.aborted) return;
    try {
      const resultat = await action(options);
      if (resultat === 'bloque') {
        if (!signal?.aborted) poser({ action, suites });
      } else if (resultat === 'absent') dire({ texte: TEXTES.projetIntrouvable, erreur: true });
      else if (resultat === 'occupe') siOccupe();
      else if (resultat === 'ok') apres?.();
    } catch {
      siEchec();
    }
  }

  return {
    getEtat: () => (attente ? QUESTION : null),
    abonner(f) {
      abonnes.add(f);
      return () => abonnes.delete(f);
    },
    // suites, for both, all optional: apres (the project is open), siAnnule (the student
    // stays), siEchec (by default, a message), siOccupe (another change is under way; by
    // default, siEchec), signal (aborted: the change is given up, if it is not too late).
    //
    // Opens a new project: the starter program, or { nom, fichiers }.
    creer: (nouveau, suites = {}) => changer((options) => creerEtOuvrir(nouveau, options), suites),
    // Opens a project of the browser.
    ouvrir: (id, suites = {}) => changer((options) => ouvrirProjet(id, options), suites),
    // The answers to the question.
    quitter() {
      if (!attente) return undefined;
      const { action, suites } = attente;
      poser(null);
      return changer(action, suites, { quitterSansEnregistrer: true });
    },
    rester() {
      if (!attente) return;
      const { siAnnule } = attente.suites;
      poser(null);
      siAnnule?.();
    },
  };
}

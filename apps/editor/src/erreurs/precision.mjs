// What the editor knows of a program makes the explanation of its error (explications.mjs)
// precise: the sentence of the checker for a syntax error, what to write instead of an unknown name.
// Without React: useErreur.js wires it.
//
// creerPrecision({ chargeurNoms, leVerificateur }) -> preciser(explication, fichiers): a promise of
//   the precise explanation, the same object when nothing better is known; null when there is
//   nothing to look for. fichiers: [{ nom, contenu }], as they are on screen: they may have changed
//   since the run. chargeurNoms, leVerificateur: see reference/chargement.mjs and
//   verification/controle.mjs.
// vuDeLErreur(explication, vus) -> the one of vus, { id, fichiers } or nothing, that has the file
//   of the error, or null.
import { aideDe, messageDe } from '../verification/message.mjs';

const DE_SYNTAXE = ['SyntaxError', 'IndentationError'];

const fichierDe = ({ fichier }, fichiers) => fichiers.find(({ nom }) => nom === fichier);

export function vuDeLErreur(explication, vus) {
  const lien = explication?.lien;
  if (!lien) return null;
  return vus.find((vu) => vu?.id === lien.projet && fichierDe(lien, vu.fichiers)) ?? null;
}

export function creerPrecision({ chargeurNoms, leVerificateur }) {
  // The name is in the title already.
  async function preciserNom(explication, fichiers) {
    const { type, nom, lien } = explication;
    const { fichier, ligne } = lien;
    try {
      const noms = await chargeurNoms.charger();
      const inconnu = noms?.deLErreur({ type, nom, ligne }, { fichier, fichiers });
      return inconnu ? { ...explication, conseil: aideDe(inconnu) } : explication;
    } catch {
      return explication;
    }
  }

  // The same mistake: the line of MicroPython is the one of the error. With cause « autre » the
  // list of things to check says more, so it stays.
  async function preciserSyntaxe(explication, fichiers) {
    const { lien } = explication;
    const { nom, contenu } = fichierDe(lien, fichiers);
    const reponse = await leVerificateur().verifierApres({
      ...{ nom, contenu, fichiers },
      curseur: null,
    });
    const faute = reponse?.faute;
    if (!faute || faute.cause === 'autre' || faute.ligneMoteur !== lien.ligne) return explication;
    return { ...explication, conseil: messageDe(faute), lien: { ...lien, ligne: faute.ligne } };
  }

  return function preciser(explication, fichiers) {
    if (!explication?.lien || !fichierDe(explication.lien, fichiers)) return null;
    if (explication.nom) return preciserNom(explication, fichiers);
    return DE_SYNTAXE.includes(explication.type) ? preciserSyntaxe(explication, fichiers) : null;
  };
}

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
const DEBUT = Symbol('debut');
const FIN = Symbol('fin');

const fichierDe = ({ fichier }, fichiers) => fichiers.find(({ nom }) => nom === fichier);
const lignesDe = (texte) => texte.replace(/\r\n?/g, '\n').split('\n');
const estReel = (valeur) => typeof valeur === 'string' && valeur.trim() !== '';

function voisinNonVide(lignes, index, pas) {
  for (let i = index + pas; i >= 0 && i < lignes.length; i += pas) {
    if (lignes[i].trim() !== '') return lignes[i];
  }
  return pas < 0 ? DEBUT : FIN;
}

function contexteDe(lignes, numero) {
  const i = numero - 1;
  return {
    avant: i > 0 ? lignes[i - 1] : DEBUT,
    apres: i + 1 < lignes.length ? lignes[i + 1] : FIN,
    avantNonVide: voisinNonVide(lignes, i, -1),
    apresNonVide: voisinNonVide(lignes, i, 1),
  };
}

function scoreContexte(ref, cand) {
  let score = 0;
  if (estReel(ref.avant) && cand.avant === ref.avant) score += 2;
  if (estReel(ref.apres) && cand.apres === ref.apres) score += 2;
  if (estReel(ref.avantNonVide) && cand.avantNonVide === ref.avantNonVide) score += 1;
  if (estReel(ref.apresNonVide) && cand.apresNonVide === ref.apresNonVide) score += 1;
  return score;
}

function contexteComplet(ref, cand) {
  const avantOk = !estReel(ref.avantNonVide) || cand.avantNonVide === ref.avantNonVide;
  const apresOk = !estReel(ref.apresNonVide) || cand.apresNonVide === ref.apresNonVide;
  return avantOk && apresOk && (estReel(ref.avantNonVide) || estReel(ref.apresNonVide));
}

// Realigns a 1-based line number from the executed revision of a file onto its
// current text. Returns { etat, ligne } where ligne is null whenever the match
// is missing or ambiguous, so an innocent line is never highlighted.
export function recalerLigne(sourceExecutee, sourceActuelle, ligne) {
  if (typeof sourceActuelle !== 'string' || !Number.isInteger(ligne) || ligne < 1) {
    return { etat: 'introuvable', ligne: null };
  }
  const act = lignesDe(sourceActuelle);
  if (typeof sourceExecutee !== 'string') {
    return ligne <= act.length ? { etat: 'exacte', ligne } : { etat: 'introuvable', ligne: null };
  }
  if (sourceExecutee === sourceActuelle) {
    return { etat: 'exacte', ligne };
  }
  const exec = lignesDe(sourceExecutee);
  if (ligne > exec.length) {
    return { etat: 'introuvable', ligne: null };
  }
  const cible = exec[ligne - 1];
  const occurrencesExec = exec.filter((l) => l === cible).length;
  const candidats = [];
  for (let i = 0; i < act.length; i += 1) {
    if (act[i] === cible) candidats.push(i + 1);
  }
  if (!candidats.length) {
    return { etat: 'modifiee', ligne: null };
  }
  if (cible.trim() !== '' && occurrencesExec === 1 && candidats.length === 1) {
    const k = candidats[0];
    return { etat: k === ligne ? 'exacte' : 'decalee', ligne: k };
  }
  const ref = contexteDe(exec, ligne);
  const supprimee = candidats.length < occurrencesExec;
  let meilleur = 0;
  let retenus = [];
  for (const k of candidats) {
    const cand = contexteDe(act, k);
    if (supprimee && !contexteComplet(ref, cand)) continue;
    const score = scoreContexte(ref, cand);
    if (score > meilleur) {
      meilleur = score;
      retenus = [k];
    } else if (score > 0 && score === meilleur) {
      retenus.push(k);
    }
  }
  if (retenus.length === 1) {
    const k = retenus[0];
    return { etat: k === ligne ? 'exacte' : 'decalee', ligne: k };
  }
  return { etat: 'ambigue', ligne: null };
}

export function recalerLien(lien, sourcesExecutees, fichiersActuels) {
  if (!lien || !fichiersActuels) return { etat: 'introuvable', ligne: null };
  const actuel = fichierDe(lien, fichiersActuels);
  if (!actuel) return { etat: 'introuvable', ligne: null };
  const execute = sourcesExecutees ? fichierDe(lien, sourcesExecutees)?.contenu : null;
  return recalerLigne(execute, actuel.contenu, lien.ligne);
}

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

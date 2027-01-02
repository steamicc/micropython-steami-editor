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
import { pythonLanguage } from '@codemirror/lang-python';
import { aideDe, messageDe } from '../verification/message.mjs';

const DE_SYNTAXE = ['SyntaxError', 'IndentationError'];
const DEBUT = Symbol('debut');
const FIN = Symbol('fin');
const COMPOSES = new Set([
  'IfStatement',
  'ForStatement',
  'WhileStatement',
  'WithStatement',
  'TryStatement',
  'FunctionDefinition',
  'ClassDefinition',
  'MatchStatement',
  'MatchClause',
]);
const CORPS = new Set(['Body', 'MatchBody']);
const LITTERAUX = new Set(['String', 'FormatString']);

const fichierDe = ({ fichier }, fichiers) => fichiers.find(({ nom }) => nom === fichier);
const normaliser = (texte) => texte.replace(/\r\n?/g, '\n');
const estReel = (valeur) => typeof valeur === 'string' && valeur.trim() !== '';
const estIgnorable = (ligne) => {
  const t = ligne.trim();
  return t === '' || t.startsWith('#');
};

function indentation(ligne) {
  let n = 0;
  for (const c of ligne) {
    if (c === ' ') n += 1;
    else if (c === '\t') n += 4;
    else break;
  }
  return n;
}

function debutCodeLigne(lignes, numero) {
  let offset = 0;
  for (let i = 0; i < numero - 1; i += 1) offset += lignes[i].length + 1;
  const ligne = lignes[numero - 1];
  return offset + ligne.match(/^[ \t]*/)[0].length;
}

function aErreurDans(arbre, de, a) {
  let erreur = false;
  arbre.iterate({
    from: de,
    to: a,
    enter(n) {
      if (n.type.isError && n.from < a && n.to > de) {
        erreur = true;
        return false;
      }
      if (n.type.isError && n.from === n.to && n.from >= de && n.from <= a) {
        erreur = true;
        return false;
      }
      return undefined;
    },
  });
  return erreur;
}

// Extracts a normalized header for a Lezer Body/MatchBody node, skipping comments
// and normalizing whitespace only outside string literals.
// Returns null if the header contains a syntax error or cannot be determined.
function enteteBloc(texte, arbre, noeudBloc) {
  const parent = noeudBloc.parent;
  if (!parent || texte[noeudBloc.from] !== ':') return null;
  let debut = parent.from;
  let prev = noeudBloc.prevSibling;
  while (prev && !CORPS.has(prev.name)) prev = prev.prevSibling;
  if (prev) debut = prev.to;
  const fin = noeudBloc.from;
  if (fin <= debut || aErreurDans(arbre, debut, fin)) return null;
  const zones = [];
  arbre.iterate({
    from: debut,
    to: fin,
    enter(n) {
      if (n.name === 'Comment' || LITTERAUX.has(n.name)) {
        zones.push({
          de: Math.max(n.from, debut),
          a: Math.min(n.to, fin),
          litteral: LITTERAUX.has(n.name),
        });
        return false;
      }
      return undefined;
    },
  });
  let entete = '';
  const ajouterSyntaxe = (morceau) => {
    const normalise = morceau.replace(/\s+/g, ' ');
    if (!normalise) return;
    if (entete.endsWith(' ') && normalise.startsWith(' ')) entete += normalise.slice(1);
    else entete += normalise;
  };
  let curseur = debut;
  for (const { de, a, litteral } of zones) {
    if (de > curseur) ajouterSyntaxe(texte.slice(curseur, de));
    if (litteral) entete += texte.slice(de, a);
    else if (entete && !entete.endsWith(' ')) entete += ' ';
    curseur = Math.max(curseur, a);
  }
  if (curseur < fin) ajouterSyntaxe(texte.slice(curseur, fin));
  entete = entete.trim();
  if (!entete) return null;
  return `${parent.name}:${entete}`;
}

// Enclosing Python block headers from innermost to outermost, computed from the
// Lezer Python syntax tree. Returns null when the enclosing block is indeterminate.
function chaineBlocs(texte, lignes, arbre, numero) {
  const pos = debutCodeLigne(lignes, numero);
  const indent = indentation(lignes[numero - 1]);
  const chaine = [];
  const parentsAvecCorps = new Set();
  for (let noeud = arbre.resolveInner(pos, 1); noeud; noeud = noeud.parent) {
    if (noeud.type.isError && noeud.from <= pos && pos <= noeud.to) return null;
    if (CORPS.has(noeud.name) && noeud.from < pos) {
      const entete = enteteBloc(texte, arbre, noeud);
      if (!entete) return null;
      chaine.push(entete);
      if (noeud.parent) parentsAvecCorps.add(noeud.parent.from);
    } else if (COMPOSES.has(noeud.name) && !parentsAvecCorps.has(noeud.from)) {
      if (aErreurDans(arbre, noeud.from, Math.min(noeud.to, pos))) return null;
    }
  }
  if (indent > 0 && chaine.length === 0 && aErreurDans(arbre, 0, pos)) return null;
  return chaine;
}

const blocsEgaux = (a, b) =>
  a !== null && b !== null && a.length === b.length && a.every((ligne, i) => ligne === b[i]);

function voisinCode(lignes, index, pas) {
  for (let i = index + pas; i >= 0 && i < lignes.length; i += pas) {
    if (!estIgnorable(lignes[i])) return lignes[i];
  }
  return pas < 0 ? DEBUT : FIN;
}

function contexteDe(texte, lignes, arbre, numero) {
  const i = numero - 1;
  return {
    avant: i > 0 ? lignes[i - 1] : DEBUT,
    apres: i + 1 < lignes.length ? lignes[i + 1] : FIN,
    avantCode: voisinCode(lignes, i, -1),
    apresCode: voisinCode(lignes, i, 1),
    blocs: chaineBlocs(texte, lignes, arbre, numero),
  };
}

function scoreContexte(ref, cand) {
  let score = 0;
  if (estReel(ref.avant) && cand.avant === ref.avant) score += 2;
  if (estReel(ref.apres) && cand.apres === ref.apres) score += 2;
  if (estReel(ref.avantCode) && cand.avantCode === ref.avantCode) score += 1;
  if (estReel(ref.apresCode) && cand.apresCode === ref.apresCode) score += 1;
  return score;
}

function contexteComplet(ref, cand) {
  const avantOk = !estReel(ref.avantCode) || cand.avantCode === ref.avantCode;
  const apresOk = !estReel(ref.apresCode) || cand.apresCode === ref.apresCode;
  return avantOk && apresOk && (estReel(ref.avantCode) || estReel(ref.apresCode));
}

// Realigns a 1-based line number from the executed revision of a file onto its
// current text. Returns { etat, ligne } where ligne is null whenever the match
// is missing or ambiguous, so an innocent line is never highlighted.
export function recalerLigne(sourceExecutee, sourceActuelle, ligne) {
  if (typeof sourceActuelle !== 'string' || !Number.isInteger(ligne) || ligne < 1) {
    return { etat: 'introuvable', ligne: null };
  }
  const actTexte = normaliser(sourceActuelle);
  const act = actTexte.split('\n');
  if (typeof sourceExecutee !== 'string') {
    return ligne <= act.length ? { etat: 'exacte', ligne } : { etat: 'introuvable', ligne: null };
  }
  if (sourceExecutee === sourceActuelle) {
    return { etat: 'exacte', ligne };
  }
  const execTexte = normaliser(sourceExecutee);
  const exec = execTexte.split('\n');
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
  const arbreExec = pythonLanguage.parser.parse(execTexte);
  const arbreAct = pythonLanguage.parser.parse(actTexte);
  const ref = contexteDe(execTexte, exec, arbreExec, ligne);
  if (ref.blocs === null) {
    return { etat: 'ambigue', ligne: null };
  }
  // Single-statement file shifted only by comments or blank lines.
  if (
    cible.trim() !== '' &&
    occurrencesExec === 1 &&
    candidats.length === 1 &&
    !estReel(ref.avantCode) &&
    !estReel(ref.apresCode) &&
    act.every((l, i) => i === candidats[0] - 1 || estIgnorable(l))
  ) {
    const k = candidats[0];
    return { etat: k === ligne ? 'exacte' : 'decalee', ligne: k };
  }
  const supprimee = candidats.length < occurrencesExec;
  let meilleur = 0;
  let retenus = [];
  for (const k of candidats) {
    const cand = contexteDe(actTexte, act, arbreAct, k);
    if (!blocsEgaux(ref.blocs, cand.blocs)) continue;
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

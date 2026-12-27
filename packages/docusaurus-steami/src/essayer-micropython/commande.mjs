// Ligne « >>> » sous la console : une commande tapée par le lecteur, exécutée
// par la carte après un programme, avec les variables qu'il a laissées.
//
// La commande passe par le REPL brut du paquet, comme les programmes : compile()
// en mode 'single' fait afficher la valeur d'une expression, comme le REPL.
// Plusieurs lignes passent en mode 'exec', qui les accepte toutes.
import { commenceUnBloc, indentationApres } from '@steamicc/board-connection/bloc';
import { messageFrancais } from '@steamicc/board-connection/carte-logique';
import {
  estOccupee,
  peutArreter,
  traduireMessageCarte,
} from '@steamicc/board-connection/deroulement';

// Nom de la commande dans une trace.
export const FICHIER = '<console>';

// Un texte JSON est aussi un littéral Python, accents compris.
export function codeCommande(texte) {
  const mode = texte.includes('\n') ? 'exec' : 'single';
  return `exec(compile(${JSON.stringify(`${texte}\n`)}, '${FICHIER}', '${mode}'))`;
}

// Le traceback sans la ligne de l'exec() ci-dessus, que le lecteur n'a pas tapée.
export function nettoyerTrace(trace) {
  return trace.replace(/^ {2}File "<stdin>", line 1, in <module>\r?\n/m, '');
}

// Ce que la console montre de la commande, avec les invites de MicroPython.
export function echo(texte) {
  return `>>> ${texte.split('\n').join('\n... ')}\n`;
}

// Entrée : null si la commande est complète, sinon ce qu'il faut ajouter au
// champ. Comme au REPL, une ligne finie par « : » ouvre un bloc, qu'une ligne
// vide termine.
export function suiteDeBloc(texte) {
  const derniere = texte.slice(texte.lastIndexOf('\n') + 1);
  const dansUnBloc = texte.includes('\n') && derniere.trim() !== '';
  return dansUnBloc || commenceUnBloc(derniere) ? `\n${indentationApres(derniere)}` : null;
}

// Pourquoi la ligne ne peut rien envoyer, ou 'prete'.
export function etatSaisie({ etatCarte, etat, pileOccupee }) {
  if (etat.commande) return 'commande';
  if (peutArreter(etat)) return 'programme';
  if (!etatCarte.connectee) return 'deconnectee';
  if (estOccupee(etat) || etatCarte.occupee || etatCarte.connexion || pileOccupee) return 'occupee';
  return 'prete';
}

// Exécute la commande et ajoute son résultat à la console affichée. false : elle
// n'est pas partie (le texte reste dans le champ).
export async function commander(saisi, { carte, session, creerRepl, pileOccupee = () => false }) {
  const texte = saisi.replace(/\r\n?/g, '\n').trimEnd();
  if (!texte) return false;
  const { etat } = session;
  if (etatSaisie({ etatCarte: carte.etat, etat, pileOccupee: pileOccupee() }) !== 'prete') {
    return false;
  }
  // Même essai que le programme : sa console continue.
  const { jeton } = session;
  const changer = (partie) => session.changer(jeton, partie);
  // L'erreur précédente rejoint la sortie, sinon la suite s'écrirait au-dessus.
  const avant = etat.sortie + (etat.traceback ?? '');
  const saut = avant && !avant.endsWith('\n') ? '\n' : '';
  session.ajouterSortie(jeton, `${etat.traceback ?? ''}${saut}${echo(texte)}`);
  changer({
    etape: 'programme',
    commande: true,
    traceback: null,
    message: null,
    erreur: null,
    // Le prochain essai repart de zéro.
    programmeLance: true,
  });
  try {
    const { erreur, arrete } = await session.obtenirRepl(creerRepl).executer(codeCommande(texte), {
      surSortie: (recu) => session.ajouterSortie(jeton, recu),
    });
    // Arrêtée : le bouton, ou l'autre bloc lancé, affiche la suite.
    if (!arrete) changer({ etape: 'fini', traceback: erreur && nettoyerTrace(erreur) });
  } catch (err) {
    changer({
      etape: 'fini',
      erreur: traduireMessageCarte(messageFrancais(err, 'ecriture')),
    });
  } finally {
    session.retenir({ commande: false });
  }
  return true;
}

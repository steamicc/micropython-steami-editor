// Ce que veut dire l'erreur Python affichée dans la console, avec les mots du paquet
// @steamicc/board-connection : les mêmes que dans l'éditeur en ligne.
import { creerExplications } from '@steamicc/board-connection/erreurs';
import { FICHIER_PRINCIPAL } from '@steamicc/board-connection/traceback';
import { FICHIER } from './commande.mjs';

const { erreurExpliquee } = creerExplications();

// traceback : celui de la session, ou null. fichiers : les fichiers annexes du bloc. Renvoie
// { titre, conseil, lieu }, ou null quand il n'y a rien à expliquer. lieu : la ligne du
// programme, null hors de lui.
export function explicationDe(traceback, fichiers = []) {
  if (!traceback) return null;
  const lancement = {
    fichiers: [FICHIER_PRINCIPAL, ...fichiers.map(({ nom }) => nom)],
    enMemoire: true,
  };
  // La ligne « >>> » : « ligne 1 » serait celle de la commande.
  const commande = traceback.includes(`File "${FICHIER}"`);
  const explication = erreurExpliquee({
    [commande ? 'traceConsole' : 'traceback']: traceback,
    lancement,
  });
  if (!explication) return null;
  const { titre, conseil, lien } = explication;
  if (!lien) return { titre, conseil, lieu: null };
  const { fichier, ligne } = lien;
  // Sans fichier annexe, la page ne nomme pas le programme.
  const suite = fichier === FICHIER_PRINCIPAL ? '' : ` de ${fichier}`;
  return { titre, conseil, lieu: `Ligne ${ligne}${suite}` };
}

import { TEXTES } from '../src/textes/fr.mjs';

const agir = async (page, menu, action) => {
  await page.getByRole('button', { name: menu, exact: true }).click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
};

// Opens the "…" menu of a file and picks an action. cle: 'renommer' or 'supprimer'.
export const agirFichier = (page, cle, nom) =>
  agir(page, TEXTES.actionsFichier(nom), `${TEXTES[cle]} ${nom}`);

// The same for a file of the board. cle: 'telecharger' or 'supprimer'.
export const agirCarte = (page, cle, nom) =>
  agir(page, TEXTES.carteNom.actions(nom), TEXTES.carteNom[cle](nom));

// Connecter or Déconnecter, in the box under the state of the board. cle:
// 'connecter' or 'deconnecter'.
export async function agirLiaison(page, cle) {
  const bouton = page.getByRole('button', { name: TEXTES[cle], exact: true });
  if (!(await bouton.isVisible())) await page.locator('.etat-carte').click();
  await bouton.click();
}

// « Essayer » goes to the simulator until a board is connected: the tests of the board
// choose it first, as a student does.
export const choisirCarte = (page) =>
  page.getByRole('button', { name: TEXTES.cibles.carte.nom, exact: true }).click();

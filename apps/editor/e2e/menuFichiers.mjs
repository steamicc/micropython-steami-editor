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

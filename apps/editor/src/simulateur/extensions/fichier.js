// The file of an extension, for its author. Where the browser gives a handle on it (Chromium),
// it is read again without asking for it.
import { CODE_MAX } from './controle.mjs';

// One byte too many is enough to refuse it.
const texteDe = (fichier) => fichier.slice(0, CODE_MAX + 1).text();

const TYPES = [{ accept: { 'text/javascript': ['.mjs', '.js'] } }];

// champ: an <input type="file">, for the browsers without a handle. Resolves to a file of
// creerExtensions() (extensions.mjs), or to null when none is chosen.
export async function choisirFichier(champ) {
  if (window.showOpenFilePicker) {
    try {
      const [poignee] = await window.showOpenFilePicker({ types: TYPES });
      return {
        nom: poignee.name,
        lire: async () => texteDe(await poignee.getFile()),
        relisible: true,
      };
    } catch (e) {
      if (e.name === 'AbortError') return null;
    }
  }
  return new Promise((resolve) => {
    champ.value = '';
    champ.onchange = () => {
      const [fichier] = champ.files;
      resolve(fichier ? { nom: fichier.name, lire: () => texteDe(fichier) } : null);
    };
    champ.oncancel = () => resolve(null);
    champ.click();
  });
}

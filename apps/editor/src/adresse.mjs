// What the address of the page asks for: the view (#preparer), a share link (#projet=,
// #p=), an example (?exemple=). It is followed here only; the short link, which stays in
// the address until its project is open, is read by ouverture.mjs. No React here.
//
// Nothing is read before creerAdresse is called, and nothing is removed before it is
// asked for: the page may be reloaded once before the app is mounted.
import { exempleAOuvrir, retirerExemple } from './exemples/catalogue.mjs';
import { lireLienDeAdresse } from './projet/partage.mjs';

const PREPARER = '#preparer';

// peutQuitterPreparer: false when « Préparer les cartes » must stay on screen.
export function creerAdresse({ peutQuitterPreparer, fenetre = globalThis.window }) {
  const { location, history } = fenetre;
  const lireVue = () => (location.hash === PREPARER ? 'preparer' : 'editeur');
  let vue = lireVue();
  const abonnes = new Set();

  function suivre() {
    const suivante = lireVue();
    // A board being prepared: stay. A link pasted then is given up with the address.
    if (vue === 'preparer' && suivante !== 'preparer' && !peutQuitterPreparer()) {
      history.replaceState(history.state, '', PREPARER);
      return;
    }
    vue = suivante;
    for (const f of [...abonnes]) f();
  }

  return {
    // 'preparer' or 'editeur'.
    vue: () => vue,
    // f is called at each change of the address that is followed.
    abonner(f) {
      const premier = abonnes.size === 0;
      if (premier) fenetre.addEventListener('hashchange', suivre);
      abonnes.add(f);
      // Nobody listened until now (React subscribes after the first paint): an
      // address changed in between would wait for the next change.
      if (premier && lireVue() !== vue) suivre();
      return () => {
        abonnes.delete(f);
        if (abonnes.size === 0) fenetre.removeEventListener('hashchange', suivre);
      };
    },
    // Takes the long link, once: it leaves the address. See lireLienDeAdresse. The short
    // one stays there while its copy is read (ouverture.mjs).
    prendreLien: () => lireLienDeAdresse(location, history),
    // See exempleAOuvrir. The address keeps it until retirerExemple.
    exemple: () => exempleAOuvrir(location),
    retirerExemple: () => retirerExemple(location, history),
  };
}

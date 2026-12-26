// The panel of a description of kit A, in the page and without waiting: the same controls as for an
// extension, read by the same functions (extensions/controle.mjs, extensions/panneau.mjs). It has
// no lists (panneau.ajouter()) nor fields with a button: no module of the kit needs them.
import { Refus, changerControle, lirePanneau } from '../extensions/controle.mjs';
import { refusDe, remplacer, tenues, trouver } from '../extensions/panneau.mjs';
import { TEXTES_SIMULATEUR as TEXTES } from '../../textes/simulateur.fr.mjs';

const actionsDe = (liste) =>
  liste.flatMap(({ id, action, contenu, options }) => [
    ...(action ? [[id, action]] : []),
    ...actionsDe(contenu ?? options ?? []),
  ]);

// tour: creerTour(). surChangement(): what vue shows changed, once a turn. Gives { api, vue }: api,
// as panneau of an extension; vue, what the page shows, as creerAppareil() gives it.
export function creerPanneauDirect({ tour, surChangement }) {
  let controles = Object.freeze([]);
  let actions = new Map(); // id -> its function
  let erreurs = new Map(); // id -> the sentence shown under the control

  const redessiner = () => tour.noter('panneau', surChangement);
  function connu(id) {
    const c = trouver(controles, id);
    if (!c) throw new Refus(TEXTES.simulateurExtensions.controleInconnu(id));
    return c;
  }
  const refus = (id, valeur) => refusDe(controles, id, valeur);

  const mettre = (liste, id, valeur) => remplacer(liste, id, (c) => ({ ...c, valeur }));

  // As garderTenues() of extensions/harnais.js: a button held stays so in the panel that comes; the
  // function of one that is no longer there hears that it is released.
  function garderTenues(suite) {
    let gardee = suite;
    for (const id of tenues(controles)) {
      if (trouver(suite, id)?.type === 'touche') gardee = mettre(gardee, id, true);
      else {
        controles = mettre(controles, id, false);
        actions.get(id)?.(false);
      }
    }
    return gardee;
  }

  function jouerAction(id, valeur) {
    if (valeur !== null) controles = mettre(controles, id, valeur);
    redessiner();
    const phrase = actions.get(id)?.(valeur);
    if (typeof phrase === 'string') erreurs.set(id, phrase);
    else erreurs.delete(id);
  }

  return {
    api: Object.freeze({
      decrire(liste) {
        const suivantes = new Map(actionsDe(liste));
        controles = garderTenues(lirePanneau(liste));
        actions = suivantes;
        erreurs = new Map();
        redessiner();
      },
      changer(id, champs) {
        connu(id);
        controles = remplacer(controles, id, (c) => changerControle(c, champs));
        redessiner();
      },
      lire: (id) => connu(id).valeur,
    }),
    vue: {
      // The same array as long as nothing changed.
      get controles() {
        return controles;
      },
      erreur: (id) => erreurs.get(id) ?? null,
      refus,
      // By the pupil: why it is refused, else null. A held button is told once down, once up.
      agir(id, valeur) {
        const raison = refus(id, valeur);
        if (raison) return raison;
        const { type, valeur: avant } = trouver(controles, id);
        if (type !== 'touche' || valeur !== avant) tour.jouer(jouerAction, id, valeur);
        return null;
      },
    },
  };
}

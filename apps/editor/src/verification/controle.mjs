// The check of a program: Pyright says where the mistake is and which names are unknown,
// MicroPython decides whether there is a mistake. On the page, one for all.
// creerPyright({ surPret }): see pyright.mjs; moteur: the client of verificateur.mjs.
//
// verifier({ nom, contenu, fichiers, curseur }) -> { faute, enCours, noms }, or null: no
//   checker, or a more recent request took the place. faute, enCours: see trancher.mjs and
//   enCours.mjs; noms: see traduire.mjs, empty with a mistake, or without Pyright.
// verifierApres(demande) -> the same, for the output: never in the place of what is typed.
// ecouterPret(fn) -> stop(): fn() when Pyright gets ready after requests made without it.
import { traduire } from './traduire.mjs';

const ESSAIS_MAX = 5;

// A text that our reading does not stand: the general message, never a check that stops.
function lire(...recu) {
  try {
    return traduire(...recu);
  } catch (erreur) {
    console.error(erreur);
    return { ecriture: null, noms: [] };
  }
}

export function creerControle({ creerPyright, moteur }) {
  const ecoutes = new Set();
  const pyright = creerPyright({ surPret: () => ecoutes.forEach((fn) => fn()) });
  let numero = 0;
  let derniere = null; // promise of the answer to the latest request

  async function demander({ nom, contenu, fichiers, curseur }) {
    numero += 1;
    const mien = numero;
    moteur.preparer(); // both load at the same time
    const erreurs = await pyright.analyser({ nom, contenu, fichiers });
    if (mien !== numero) return null;
    const { ecriture, noms } = lire(contenu, erreurs ?? [], nom);
    const reponse = await moteur.verifier(contenu, curseur, ecriture);
    if (mien !== numero || !reponse) return null;
    return { ...reponse, noms: reponse.faute ? [] : noms };
  }

  function verifier(demande) {
    derniere = demander(demande);
    return derniere;
  }

  async function verifierApres(demande) {
    for (let i = 0; i < ESSAIS_MAX; i += 1) {
      for (let vue = null; vue !== derniere;) {
        vue = derniere;
        await vue;
      }
      const mien = numero + 1;
      const reponse = await verifier(demande);
      if (reponse || mien === numero) return reponse;
    }
    return null;
  }

  return {
    verifier,
    verifierApres,
    ecouterPret(fn) {
      ecoutes.add(fn);
      return () => ecoutes.delete(fn);
    },
    reessayer() {
      pyright.reessayer();
      moteur.reessayer();
    },
  };
}

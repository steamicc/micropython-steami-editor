// The check of a program: the checker says where the mistake is and which names are unknown,
// MicroPython decides whether there is a mistake. On the page, one for all.
// creerChercheur({ surPret }): the checker, see moteurDeVerification.mjs; moteur: MicroPython,
// the client of verificateur.mjs; chargeurNoms: the unknown names, see creerChargeurNoms() of
// reference/chargement.mjs.
//
// verifier({ nom, contenu, fichiers, curseur, montree }) -> { faute, enCours }, or null: no
//   checker, or a more recent request took the place. faute: the only one to show, or null: the
//   mistake of trancher.mjs, or else an unknown name (nomMontre.mjs), none without the checker or
//   while the names load; enCours: it may only be what is not written yet. curseur: null when
//   nothing is being written; montree: the mistake shown until now, or null.
// verifierApres(demande) -> the same, for the output: never in the place of what is typed.
// ecouterPret(fn) -> stop(): fn() when the checker, or the names, get ready after requests
//   made without them.
import { DE_NOMS } from './constats.mjs';
import { nomMontre } from './nomMontre.mjs';
import { traduire } from './traduire.mjs';

const ESSAIS_MAX = 5;
// Among them, one is shown.
const NOMS_MAX = 20;

// A text that our reading does not stand: the general message, never a check that stops.
function essayer(lire, defaut) {
  try {
    return lire();
  } catch (erreur) {
    console.error(erreur);
    return defaut;
  }
}

export function creerControle({ creerChercheur, moteur, chargeurNoms }) {
  const ecoutes = new Set();
  const prevenir = () => ecoutes.forEach((fn) => fn());
  const chercheur = creerChercheur({ surPret: prevenir });
  let attendus = false; // an answer went without the names, which are loading
  let numero = 0;
  let derniere = null; // promise of the answer to the latest request

  // No answer waits for them: they load with the first check, then when one needs them.
  function nomsDe(constats, demande) {
    if (!constats.some(({ sorte }) => DE_NOMS.includes(sorte))) return [];
    const noms = chargeurNoms.deja();
    if (noms) return noms.duProgramme(constats, demande, { max: NOMS_MAX });
    if (!attendus) {
      attendus = true;
      chargeurNoms.charger().then((venus) => {
        attendus = false;
        if (venus) prevenir();
      });
    }
    return [];
  }

  async function demander({ nom, contenu, fichiers, curseur, montree = null }) {
    if (numero === 0) chargeurNoms.charger();
    numero += 1;
    const mien = numero;
    moteur.preparer(); // all load at the same time
    const constats = await chercheur.analyser({ nom, contenu, fichiers });
    if (mien !== numero) return null;
    const ecriture = essayer(() => traduire(contenu, constats ?? []), null);
    const reponse = await moteur.verifier(contenu, curseur, ecriture);
    if (mien !== numero || !reponse) return null;
    if (reponse.faute || !constats) return reponse;
    const noms = essayer(() => nomsDe(constats, { nom, contenu, fichiers }), []);
    return nomMontre(noms, { contenu, curseur, montree });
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
      chercheur.reessayer();
      moteur.reessayer();
    },
  };
}

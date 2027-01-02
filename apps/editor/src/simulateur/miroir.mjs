// The simulator in mirror: while presenting, what runs on the board runs in the simulator too,
// driven there by the teacher (its sensors are not those of the board). The console stays that of
// the board. Without React: useMiroir.js wires it.
//
// creerMiroir(simulateur) -> miroir. simulateur: see simulateur.mjs.
// placer(situation): where the page is now, { presentation, cible: 'carte' or 'simulateur',
//   connectee, isolation, ouverte (the editor is there, the engine can be loaded) }. It loads the
//   engine for the mirror, and stops a simulation that nobody looks at any more.
// suivre(carte, { attendReponse }): the actions of the board (useCarte.js) with those of the
//   simulator, to use in their place, in the mirror or not. attendReponse: a line typed now is
//   an answer to the program of the board, not a command: the simulator gets it once the board
//   has taken it, and Ctrl-C stops both. Ctrl-D: the simulator stops until the next run.
// actif: the simulator has to follow the board. arretPossible: it runs its program.
// vue({ carteTourne }): what the panel says: 'suit', 'chargement' (the engine was never loaded
//   yet: the board runs alone), 'prochain' (the board runs a program that the simulator does not
//   have: it follows the next run), 'echec' (the loading failed: the next run tries again),
//   'indisponible' (no simulator in this page), or null out of the mirror.
// erreurSeule({ carteEnErreur, sortie }): the line that tells an error that the board did not
//   have, or null. sortie: the output of the simulator.
// quitter(): the page closes. version, abonner: of what the mirror itself changes.
import { TEXTES_SIMULATEUR as TEXTES } from '../textes/simulateur.fr.mjs';

const PERSONNE = Object.freeze({
  ...{ presentation: false, cible: null, connectee: false },
  ...{ isolation: null, ouverte: false },
});

const surCarte = ({ presentation, cible }) => presentation && cible === 'carte';
// Not the connection: the board unplugged, the simulator goes on.
const regardee = (situation) => situation.cible === 'simulateur' || surCarte(situation);
const enMiroir = (situation) => Boolean(surCarte(situation) && situation.connectee);

const derniereLigne = (texte) =>
  texte
    .split('\n')
    .map((l) => l.trim())
    .findLast(Boolean) ?? '';

// The last line of the traceback (the error itself), or the one by which the engine said it
// broke (simulateurArrete), or else the last one of the output.
function texteArret(traceback, sortie) {
  const ligne = derniereLigne(traceback ?? sortie);
  const dejaDit = TEXTES.simulateurArrete('');
  return TEXTES.miroirArret(ligne.startsWith(dejaDit) ? ligne.slice(dejaDit.length) : ligne);
}

export function creerMiroir(simulateur) {
  let situation = PERSONNE;
  // The last run that the mirror started (simulateur.lancement), to tell it from one started
  // under the target Simulateur.
  let lance = null;
  let version = 0;
  const abonnes = new Set();

  function publier() {
    version += 1;
    for (const fn of abonnes) fn();
  }

  const aLui = () => lance !== null && lance === simulateur.lancement;

  function etat() {
    if (!enMiroir(situation)) return null;
    if (situation.isolation !== 'ok') return 'indisponible';
    if (simulateur.etat === 'pret' || simulateur.etat === 'execution') return 'suit';
    if (simulateur.echecChargement) return 'echec';
    // The reload that follows a program: a run waits for the engine, the board does not.
    return simulateur.dejaCharge ? 'suit' : 'chargement';
  }

  function placer(suivante) {
    const avant = situation;
    if (Object.keys(PERSONNE).every((cle) => avant[cle] === suivante[cle])) return;
    situation = suivante;
    if (regardee(avant) && !regardee(situation)) {
      simulateur.arreter();
      lance = null;
    }
    // What the simulator runs must be what the board runs.
    if (surCarte(situation) && !surCarte(avant) && !aLui()) simulateur.arreter();
    const aCharger = (s) => enMiroir(s) && s.ouverte;
    if (aCharger(situation) && !aCharger(avant)) simulateur.preparer();
    publier();
  }

  // After the board and without waiting for it.
  function lancer(projet) {
    const maintenant = etat();
    // Its run before, that waits for the first loading, gives way to this one.
    const attend = aLui() && simulateur.arretPossible;
    if (maintenant === 'chargement' && !attend) {
      simulateur.preparer();
      return;
    }
    if (maintenant === null || maintenant === 'indisponible') return;
    simulateur.executer(projet);
    lance = simulateur.lancement;
    publier();
  }

  function arreter() {
    if (surCarte(situation) && aLui()) simulateur.arreter();
  }

  // The board runs its main.py, which may be another program.
  function redemarrer() {
    arreter();
    lance = null;
    publier();
  }

  // The program of the simulator asks the same question, and nobody can answer it there. An
  // answer that the board refuses goes back to its field: it is not given.
  async function repondre(texte, envoi) {
    const celui = lance;
    const accepte = await envoi;
    if (accepte && enMiroir(situation) && aLui() && lance === celui) simulateur.repondre(texte);
    return accepte;
  }

  return {
    placer,
    quitter: () => placer(PERSONNE),
    get actif() {
      return enMiroir(situation);
    },
    // Even with the board unplugged.
    get arretPossible() {
      return Boolean(surCarte(situation) && aLui() && simulateur.arretPossible);
    },
    vue({ carteTourne, carteDemarre = false }) {
      const maintenant = etat();
      if (maintenant !== 'suit') return maintenant;
      if (carteTourne && !aLui()) return 'prochain';
      if (
        carteDemarre &&
        !carteTourne &&
        aLui() &&
        (simulateur.etat === 'execution' || simulateur.fin === 'fin')
      ) {
        return 'avance';
      }
      return maintenant;
    },
    erreurSeule({ carteEnErreur, sortie }) {
      if (!enMiroir(situation) || !aLui() || simulateur.fin !== 'erreur' || carteEnErreur)
        return null;
      return texteArret(simulateur.traceback, sortie);
    },
    suivre: (carte, { attendReponse }) => ({
      ...carte,
      // ligne: the board observes it; the simulator of the mirror takes the project as it is.
      essayerProjet(projet, ...ligne) {
        carte.essayerProjet(projet, ...ligne);
        lancer(projet);
      },
      envoyerProjet(projet) {
        carte.envoyerProjet(projet);
        lancer(projet);
      },
      arreter() {
        carte.arreter();
        arreter();
      },
      saisie: {
        ...carte.saisie,
        onEnvoyer(texte) {
          const envoi = carte.saisie.onEnvoyer(texte);
          return attendReponse ? repondre(texte, envoi) : envoi;
        },
        onCtrlC() {
          carte.saisie.onCtrlC();
          if (attendReponse) arreter();
        },
        onCtrlD() {
          carte.saisie.onCtrlD();
          redemarrer();
        },
      },
    }),
    get version() {
      return version;
    },
    abonner(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
  };
}

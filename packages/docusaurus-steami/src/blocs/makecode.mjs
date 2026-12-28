// MakeCode pour la carte STeaMi (makecode.steami.cc), vu d'une page du site : adresses, choix de
// l'éditeur, et compilation d'un programme dans un cadre caché. Sans React.
import { ErreurLecteur } from '@steamicc/board-connection/carte-logique';

export const MAKECODE = 'https://makecode.steami.cc';

// Le nom d'un exemple dans MakeCode : `bases/conditions` → `bases-conditions`.
export const nomMakeCode = (sample) => sample.replace(/\//g, '-');

export const lienMakeCode = (sample) => `${MAKECODE}/#example:/examples/${nomMakeCode(sample)}`;

// nofooter : sans le pied de page de Microsoft.
export const adresseSimulateur = (code) =>
  `${MAKECODE}/run.html?lang=fr&nofooter=1&code=${encodeURIComponent(code)}`;

// ---- L'éditeur choisi, le même dans toutes les pages ----

export const EDITEURS = [
  { id: 'vittascience', libelle: 'Vittascience' },
  { id: 'makecode', libelle: 'MakeCode' },
];
const CLE = 'steami-editeur-blocs';

/** Choix partagé par les programmes de la page, et gardé d'une visite à l'autre si possible. */
export function creerChoix(fenetre = globalThis) {
  const abonnes = new Set();
  const lire = () => {
    try {
      return fenetre.localStorage.getItem(CLE) === 'makecode' ? 'makecode' : 'vittascience';
    } catch {
      return 'vittascience';
    }
  };
  let choix = null;
  return {
    get editeur() {
      choix ??= lire();
      return choix;
    },
    choisir(editeur) {
      choix = editeur;
      try {
        fenetre.localStorage.setItem(CLE, editeur);
      } catch {
        // Stockage refusé : le choix vaut pour cette page.
      }
      abonnes.forEach((rappel) => rappel());
    },
    abonner(rappel) {
      abonnes.add(rappel);
      return () => abonnes.delete(rappel);
    },
  };
}

// ---- Compiler ----

const ATTENTE_MS = 60000;
const INJOIGNABLE = 'MakeCode ne répond pas. Vérifier la connexion à Internet, puis recommencer.';

/**
 * Compilateur de la page : compiler(code) rend le texte du .hex. Le cadre caché (compile.html de
 * MakeCode) s'ouvre au premier programme et reste, les suivants sont presque immédiats ; après un
 * silence, il est refait au prochain essai.
 */
export function creerCompilateur({ fenetre = globalThis, attente = ATTENTE_MS } = {}) {
  let cadre = null;
  let numero = 0;

  function ouvrir() {
    const element = fenetre.document.createElement('iframe');
    element.hidden = true;
    element.title = 'Compilation MakeCode';
    // Une page isolée (« Simuler » en MicroPython) refuse sinon le cadre d'un autre site.
    element.credentialless = true;
    element.src = `${MAKECODE}/compile.html`;
    const pret = new Promise((resolve) => {
      const ecouter = (evenement) => {
        if (evenement.source !== element.contentWindow) return;
        if (evenement.data?.type !== 'steami-compile-ready') return;
        fenetre.removeEventListener('message', ecouter);
        resolve();
      };
      fenetre.addEventListener('message', ecouter);
    });
    fenetre.document.body.append(element);
    return { element, pret };
  }

  return function compiler(code) {
    cadre ??= ouvrir();
    const { element, pret } = cadre;
    numero += 1;
    const id = numero;
    return new Promise((resolve, reject) => {
      const finir = (suite, valeur) => {
        fenetre.clearTimeout(minuterie);
        fenetre.removeEventListener('message', ecouter);
        suite(valeur);
      };
      const ecouter = ({ source, data }) => {
        if (source !== element.contentWindow) return;
        if (data?.type !== 'steami-compiled' || data.id !== id) return;
        if (data.hex) finir(resolve, data.hex);
        else
          finir(
            reject,
            new ErreurLecteur(`MakeCode n’a pas pu compiler ce programme : ${data.error}`),
          );
      };
      const minuterie = fenetre.setTimeout(() => {
        element.remove();
        if (cadre?.element === element) cadre = null;
        finir(reject, new ErreurLecteur(INJOIGNABLE));
      }, attente);
      fenetre.addEventListener('message', ecouter);
      void pret.then(() =>
        element.contentWindow?.postMessage({ type: 'steami-compile', id, code }, MAKECODE),
      );
    });
  };
}

/** Un cadre de MakeCode peut s'afficher ici : non si la page est isolée et que le navigateur refuse les cadres sans identifiants. */
export function cadrePossible(fenetre = globalThis) {
  return !fenetre.crossOriginIsolated || 'credentialless' in fenetre.HTMLIFrameElement.prototype;
}

// ---- Avant d'effacer MicroPython ----

export const TEXTE_REMPLACE =
  'MakeCode remplace MicroPython sur la carte et efface les fichiers qui y sont enregistrés. ' +
  'Vittascience et STeaMi Python proposeront de réinstaller MicroPython.';

/** Question posée avant l'envoi : une fois par visite, et chaque fois si le programme lui-même modifie la carte. */
export function questionAvantEnvoi(confirmation, dejaDit) {
  return [confirmation, dejaDit ? '' : TEXTE_REMPLACE].filter(Boolean).join(' ') || undefined;
}

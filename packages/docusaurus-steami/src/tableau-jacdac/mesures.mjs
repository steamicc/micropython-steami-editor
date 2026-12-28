// Ce que les dessins et les courbes tirent des valeurs du tableau : des nombres, une échelle, et
// les trente dernières secondes. Les textes viennent de board-connection : ils sont seuls à dire
// une valeur, il n'y a rien d'autre à lire sur la carte.
import { TEXTES_JACDAC } from '@steamicc/board-connection/jacdac-textes';

export const DUREE_MS = 30_000;
// Entre deux valeurs plus éloignées, la première a duré : la courbe fait une marche, pas une pente.
const PENTE_MS = 300;

const { actif: ACTIF, alimentation: ALIMENTATION } = TEXTES_JACDAC.mots;

const nombres = (texte) =>
  (texte.match(/-?\d+(?:,\d+)?/g) ?? []).map((n) => Number(n.replace(',', '.')));
const nombre = ({ texte }) => nombres(texte)[0] ?? null;
const rangDe = (mots) => (valeur) => {
  const trouve = Object.keys(mots).find((rang) => mots[rang] === valeur.texte);
  return trouve === undefined ? null : Number(trouve);
};

// base : l'échelle au repos. pas : elle s'agrandit par bonds de cette taille, sinon jamais.
const echelle = (base, unite, plus = {}) => ({ base, unite, ...plus });
const POURCENT = echelle([0, 100], '\u00a0%');

// Par classe de service. genre : son dessin. lire(valeur) : ce que le dessin et la courbe suivent,
// ou null. echelle : absente quand il n'y a rien à tracer.
const SERVICES = {
  0x1609d4f0: { genre: 'led', lire: ({ couleurs }) => couleurs ?? null },
  0x126f00e0: { genre: 'ruban', lire: ({ couleurs }) => (couleurs?.length ? couleurs : null) },
  0x1f274746: { genre: 'curseur', lire: nombre, echelle: POURCENT },
  0x10fa29c9: {
    genre: 'rotatif',
    lire: nombre,
    echelle: echelle([-10, 10], ' crans', { pas: 10 }),
  },
  0x1421bac7: {
    genre: 'temperature',
    lire: nombre,
    echelle: echelle(null, '\u00a0°C', { pas: 5 }),
  },
  0x16c810b8: { genre: 'humidite', lire: nombre, echelle: POURCENT },
  0x1473a263: { genre: 'bouton', lire: nombre, echelle: POURCENT },
  0x17dc9a1c: { genre: 'lumiere', lire: nombre, echelle: POURCENT },
  0x126c4cb2: { genre: 'ligne', lire: nombre, echelle: POURCENT },
  // Un servomoteur va de 0 à 180°, un autre de -90 à 90°. « activé » seul : son angle n'est pas lu.
  0x12fc9103: {
    genre: 'servo',
    lire: nombre,
    echelle: echelle([0, 180], '°', { siNegatif: [-90, 90] }),
  },
  0x1f140409: {
    genre: 'accelerometre',
    lire({ texte }) {
      const axes = nombres(texte);
      return axes.length === 3 ? axes : null;
    },
    echelle: echelle([-2, 2], '\u00a0g', { pas: 2 }),
  },
  0x183fe656: { genre: 'relais', lire: rangDe(ACTIF), echelle: echelle([0, 1], null) },
  0x1fa4c95a: { genre: 'alimentation', lire: rangDe(ALIMENTATION) },
  0x183fc4a2: {
    genre: 'vibreur',
    lire: ({ texte }) => (texte === TEXTES_JACDAC.finVibration ? 0 : 1),
  },
  0x12fe180f: {
    genre: 'aimant',
    lire: nombre,
    echelle: echelle([0, 100], '\u00a0%', { siNegatif: [-100, 100] }),
  },
  0x1d4aa3b3: { genre: 'sol', lire: nombre, echelle: POURCENT },
  0x141a6b8a: {
    genre: 'distance',
    lire: nombre,
    echelle: echelle([0, 50], '\u00a0cm', { pas: 50 }),
  },
  0x1e9778c5: { genre: 'ph', lire: nombre, echelle: echelle([0, 14], '', { avant: 'pH\u00a0' }) },
};

const INCONNU = { genre: 'inconnu', lire: () => null };
const connu = (classe) => (Object.hasOwn(SERVICES, classe) ? SERVICES[classe] : INCONNU);

export const genreDe = (classe) => connu(classe).genre;
export const seTrace = (classe) => Boolean(connu(classe).echelle);
/** Un nombre, trois pour l'accéléromètre, les couleurs des LED ; null quand rien n'est lu. */
export const mesureDe = ({ classe, valeur }) => (valeur ? connu(classe).lire(valeur) : null);

/** { min, max, texte } pour ces valeurs ; texte : null quand l'échelle n'apprend rien. */
export function echelleDe(classe, valeurs) {
  const { base, unite, avant = '', pas, siNegatif } = connu(classe).echelle;
  const tout = valeurs.flat();
  let [min, max] =
    siNegatif && tout.some((v) => v < 0) ? siNegatif : (base ?? [Infinity, -Infinity]);
  if (pas && tout.length) {
    min = Math.min(min, Math.floor(Math.min(...tout) / pas) * pas);
    max = Math.max(max, Math.ceil(Math.max(...tout) / pas) * pas);
  }
  if (!Number.isFinite(min)) [min, max] = [0, pas];
  // Une température ronde et immobile : la courbe a quand même de la place.
  if (min === max) max += pas;
  return { min, max, texte: unite === null ? null : `${avant}${min} à ${max}${unite}` };
}

/** Où est cette valeur sur son échelle, de 0 à 1. */
export const partDe = (valeur, { min, max }) =>
  Math.min(1, Math.max(0, (valeur - min) / (max - min)));

/**
 * Où va la bulle de l'accéléromètre, vue de face : [x, y] vers la droite et vers le bas, 1 au plus.
 * Elle monte vers le côté haut : bord gauche en bas (x = -1 g), elle part à droite ; bord bas en
 * bas (y = 1 g), elle part en haut.
 */
export function bulleDe([x, y]) {
  const norme = Math.max(1, Math.hypot(x, y));
  return [-x / norme, -y / norme];
}

/**
 * Les couleurs des LED du dessin d'un ruban, max au plus : prises d'un bout à l'autre s'il y en a
 * davantage. Une couleur seule est celle de tout le ruban.
 */
export function repartir(couleurs, max) {
  const n = couleurs.length;
  if (n > 1 && n <= max) return couleurs;
  return Array.from({ length: max }, (_, i) => couleurs[Math.round((i * (n - 1)) / (max - 1))]);
}

export const cleDe = (module, service) => `${module.id} ${service.index}`;

/**
 * Les mesures des dernières secondes, notées à chaque changement du tableau. Le temps s'arrête
 * avec le programme : ses dernières valeurs restent à l'écran.
 */
export function creerHistorique({ maintenant = () => performance.now() } = {}) {
  let suites = new Map(); // clé -> [{ t, v }], du plus ancien au plus récent
  let arret = null;
  const instant = () => arret ?? maintenant();
  return {
    noter(modules) {
      const t = instant();
      const gardees = new Map();
      for (const module of modules) {
        for (const service of module.services) {
          const v = seTrace(service.classe) ? mesureDe(service) : null;
          if (v === null) continue;
          const cle = cleDe(module, service);
          const suite = suites.get(cle) ?? [];
          if (String(suite.at(-1)?.v) !== String(v)) suite.push({ t, v });
          // Le point d'avant la fenêtre dit la valeur à son début.
          while (suite.length > 1 && suite[1].t <= t - DUREE_MS) suite.shift();
          gardees.set(cle, suite);
        }
      }
      suites = gardees;
    },
    marcher(oui) {
      if (oui) arret = null;
      else arret ??= maintenant();
    },
    instant,
    /** Les points de la fenêtre, prêts à relier : [{ x, v }], x de 0 (il y a 30 s) à 1 (maintenant). */
    points(cle) {
      const fin = instant();
      const debut = fin - DUREE_MS;
      const suite = suites.get(cle) ?? [];
      const points = [];
      const poser = (t, v) => points.push({ x: Math.max(0, (t - debut) / DUREE_MS), v });
      suite.forEach(({ t, v }, i) => {
        const suivant = suite[i + 1]?.t ?? fin;
        if (suivant <= debut) return;
        poser(t, v);
        if (suivant - t > PENTE_MS || i === suite.length - 1) {
          poser(i === suite.length - 1 ? fin : suivant - 50, v);
        }
      });
      return points;
    },
  };
}

// The repository of an extension, from the address that a pupil pastes to the text of its
// extension.mjs. Three kinds of forges, on known hosts only, always in https:
// - GitHub: raw.githubusercontent.com, which keeps a file for 5 minutes;
// - GitLab (gitlab.com and the forge of the French ministry): the API, since the /-/raw/
//   address of the second one cannot be read by a page (no CORS header);
// - Forgejo (codeberg.org): the API.
//
// The page asks, never the room of the extension, without cookies nor referrer, and only when
// the pupil adds or updates an extension.
import { CODE_MAX } from './controle.mjs';

const FICHIER = 'extension.mjs';
const DELAI_MS = 20_000;

// The forge of the ministry answers 20 requests a minute to an address without an account,
// which a whole class shares: it says 429 beyond. ESSAIS in all; the wait doubles each time,
// and is random, for the machines of the class not to come back together.
const ESSAIS = 5;
const ATTENTE_MS = 5000;
const ATTENTE_MAX_MS = 90_000;

// code: a key of TEXTES.simulateurExtensions.erreurs.
export class ErreurDepot extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const enchaine = (segments) => segments.map(encodeURIComponent).join('/');

// lire(segments of the address, after the name of the host) -> { projet, ref, chemin (a folder or
// a file, as segments) }, null for a page that is neither. fichier(): the address of a file.
// temoin(): one that answers when the repository is there.
const GENRES = {
  github: {
    lire([compte, depot, genre, ref, ...chemin]) {
      if (genre !== undefined && !(['tree', 'blob'].includes(genre) && ref)) return null;
      return { projet: [compte, depot], ref, chemin };
    },
    fichier: ({ projet, ref, chemin }) =>
      `https://raw.githubusercontent.com/${enchaine([...projet, ref ?? 'HEAD', ...chemin])}`,
    // The same 404 for everything: a repository that has a README is there.
    temoin: ({ projet, ref }) =>
      `https://raw.githubusercontent.com/${enchaine([...projet, ref ?? 'HEAD', 'README.md'])}`,
  },
  gitlab: {
    lire(segments) {
      const tiret = segments.indexOf('-');
      const projet = tiret < 0 ? segments : segments.slice(0, tiret);
      const [genre, ref, ...chemin] = tiret < 0 ? [] : segments.slice(tiret + 1);
      if (tiret >= 0 && !(['tree', 'blob'].includes(genre) && ref)) return null;
      return { projet, ref, chemin };
    },
    fichier: ({ hote, projet, ref, chemin }) =>
      `https://${hote}/api/v4/projects/${encodeURIComponent(projet.join('/'))}/repository/files/${encodeURIComponent(chemin.join('/'))}/raw?ref=${encodeURIComponent(ref ?? 'HEAD')}`,
    // « 404 Project Not Found », or « 404 File Not Found ».
    absence: (corps) => (/file not found/i.test(corps) ? 'sansFichier' : 'introuvable'),
  },
  forgejo: {
    lire([compte, depot, src, genre, ref, ...chemin]) {
      if (src !== undefined && !(src === 'src' && ['branch', 'tag'].includes(genre) && ref)) {
        return null;
      }
      return { projet: [compte, depot], ref, chemin };
    },
    fichier: ({ hote, projet, ref, chemin }) =>
      `https://${hote}/api/v1/repos/${enchaine(projet)}/raw/${enchaine(chemin)}${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`,
    temoin: ({ hote, projet }) => `https://${hote}/api/v1/repos/${enchaine(projet)}`,
  },
};

const HOTES = {
  'github.com': 'github',
  'gitlab.com': 'gitlab',
  'forge.apps.education.fr': 'gitlab',
  'codeberg.org': 'forgejo',
};
const FORGES = Object.keys(HOTES);
// Where a request of this module may end, redirected or not.
const HOTES_LUS = ['raw.githubusercontent.com', ...FORGES.filter((h) => h !== 'github.com')];

// The address of a repository, as it is given or copied from the address bar (a branch, a
// folder, a file) -> { cle, lieu, url, temoin, genre }. cle: the same for the same file; lieu:
// what the pupil reads, 'github.com/owner/repo/folder'; url: that of the file. A branch
// whose name has a « / » is not understood: its first part is taken for the branch.
// Throws an ErreurDepot: 'adresse', 'https' or 'forge'.
export function lireAdresse(texte) {
  const saisi = texte.trim();
  let url;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(saisi) ? saisi : `https://${saisi}`);
  } catch {
    throw new ErreurDepot('adresse');
  }
  if (url.protocol !== 'https:') throw new ErreurDepot('https');
  const hote = url.hostname.replace(/^www\./, '');
  const nom = Object.hasOwn(HOTES, hote) ? HOTES[hote] : null;
  if (!nom || url.port || url.username || url.password) throw new ErreurDepot('forge');

  let segments;
  try {
    segments = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    throw new ErreurDepot('adresse');
  }
  if (segments.some((s) => s.includes('/') || s.includes('\\') || s === '.' || s === '..')) {
    throw new ErreurDepot('adresse');
  }
  const genre = GENRES[nom];
  const lu = segments.length >= 2 ? genre.lire(segments) : null;
  if (!lu || lu.projet.length < 2) throw new ErreurDepot('adresse');
  const projet = [...lu.projet.slice(0, -1), lu.projet.at(-1).replace(/\.git$/, '')];
  if (projet.includes('')) throw new ErreurDepot('adresse');
  const estFichier = /\.m?js$/.test(lu.chemin.at(-1) ?? '');
  const chemin = estFichier ? lu.chemin : [...lu.chemin, FICHIER];
  const depot = { hote, projet, ref: lu.ref, chemin };
  const dossier = estFichier && lu.chemin.at(-1) !== FICHIER ? lu.chemin : chemin.slice(0, -1);
  const lieu = [hote, ...projet, ...dossier].join('/') + (lu.ref ? ` (${lu.ref})` : '');
  const fichier = genre.fichier(depot);
  return Object.freeze({
    cle: fichier,
    lieu,
    url: fichier,
    genre: nom,
    temoin: genre.temoin?.(depot) ?? null,
  });
}

// How long to wait after a 429, in ms. The forges known here do not let a page read
// Retry-After nor ratelimit-reset: used when they do.
export function attenteApres(reponse, essai, { hasard = Math.random, maintenant = Date.now } = {}) {
  const base = ATTENTE_MS * 2 ** essai;
  const lire = (nom) => Number(reponse.headers.get(nom) ?? NaN);
  const secondes = [lire('retry-after'), lire('ratelimit-reset') - maintenant() / 1000];
  const dit = secondes.find((s) => s > 0) ?? 0;
  return Math.round(Math.min(ATTENTE_MAX_MS, Math.max(base, dit * 1000) + hasard() * base));
}

const pause = (ms, signal) =>
  new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const minuterie = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(minuterie);
        reject(signal.reason);
      },
      { once: true },
    );
  });

// The text of a response, CODE_MAX bytes at most.
async function lireTexte(reponse) {
  if (Number(reponse.headers.get('content-length')) > CODE_MAX) throw new ErreurDepot('taille');
  const morceaux = [];
  let taille = 0;
  const lecteur = reponse.body.getReader();
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    taille += value.length;
    if (taille > CODE_MAX) {
      lecteur.cancel().catch(() => {});
      throw new ErreurDepot('taille');
    }
    morceaux.push(value);
  }
  return new Blob(morceaux).text();
}

// The extension of a repository (lireAdresse()), as text. essais: 1 not to wait after a 429.
// surAttente(ms): a wait starts; 0: it ends. signal: the pupil gives up. Throws an
// ErreurDepot: 'introuvable', 'introuvableOuVide' (when the forge does not say which),
// 'sansFichier', 'occupee', 'taille', 'reseau' or 'forgeEnPanne'.
export async function telecharger(
  depot,
  {
    recuperer = (...args) => fetch(...args),
    attendre = pause,
    surAttente = () => {},
    essais = ESSAIS,
    delai = DELAI_MS,
    signal,
  } = {},
) {
  async function demander(url) {
    const limite = AbortSignal.timeout(delai);
    let reponse;
    try {
      reponse = await recuperer(url, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-cache',
        signal: signal ? AbortSignal.any([signal, limite]) : limite,
      });
    } catch {
      signal?.throwIfAborted();
      throw new ErreurDepot('reseau');
    }
    if (reponse.url && !HOTES_LUS.includes(new URL(reponse.url).hostname)) {
      throw new ErreurDepot('forge');
    }
    return reponse;
  }

  async function absence(reponse) {
    const { absence: selonCorps } = GENRES[depot.genre];
    if (selonCorps) return selonCorps(await reponse.text().catch(() => ''));
    const temoin = await demander(depot.temoin).catch(() => null);
    return temoin?.ok ? 'sansFichier' : 'introuvableOuVide';
  }

  for (let essai = 0; ; essai += 1) {
    const reponse = await demander(depot.url);
    if (reponse.ok) {
      try {
        return await lireTexte(reponse);
      } catch (e) {
        signal?.throwIfAborted();
        throw e instanceof ErreurDepot ? e : new ErreurDepot('reseau');
      }
    }
    if (reponse.status === 429) {
      if (essai + 1 >= essais) throw new ErreurDepot('occupee');
      const ms = attenteApres(reponse, essai);
      surAttente(ms);
      try {
        await attendre(ms, signal);
      } finally {
        surAttente(0);
      }
      continue;
    }
    if ([401, 403, 404].includes(reponse.status)) throw new ErreurDepot(await absence(reponse));
    throw new ErreurDepot('forgeEnPanne');
  }
}

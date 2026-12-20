// Installation des bibliothèques d'un programme dans /flash/lib, comme
// « mpremote mip install » : seuls les fichiers absents ou différents sont
// téléchargés, puis écrits.
//
// Sans DOM ni accès au réseau : une bibliothèque est décrite par la page,
// { nom, fichiers: [{ nom, sha256, lire }], condition }. nom d'un fichier : relatif
// à /flash/lib, avec au plus un dossier, créé au besoin (« wsen_pads/device.mpy ») ;
// sha256 : empreinte attendue, en hexadécimal ; lire() : ses octets (Uint8Array),
// téléchargés au besoin. condition, facultative : 'v1ab' pour une bibliothèque
// installée sur les seules V1a/V1b, quels que soient les imports (travaillerSurCarte).
import { ErreurLecteur } from './carte-logique.mjs';

// Dossier des bibliothèques sur la carte, dans le sys.path de MicroPython.
const DOSSIER = '/flash/lib';

async function sha256Hex(octets) {
  const condense = await globalThis.crypto.subtle.digest('SHA-256', octets);
  return [...new Uint8Array(condense)].map((o) => o.toString(16).padStart(2, '0')).join('');
}

// L'empreinte couvre aussi la taille : un fichier tronqué est refusé.
async function telecharger({ nom, sha256, lire, bibliotheque }) {
  let contenu;
  try {
    contenu = await lire();
  } catch {
    throw new ErreurLecteur(
      `Impossible de télécharger la bibliothèque ${bibliotheque} : vérifier la connexion à Internet, puis réessayer.`,
      'telechargement',
    );
  }
  if ((await sha256Hex(contenu)) !== sha256) {
    throw new ErreurLecteur(
      `Le fichier ${nom} de la bibliothèque ${bibliotheque} n'est pas celui attendu : recharger la page, puis réessayer.`,
      'empreinte',
    );
  }
  return { nom, contenu };
}

// Fichiers demandés, une seule fois chacun. Deux bibliothèques peuvent partager
// un fichier, pas en demander deux contenus différents. La casse est ignorée,
// comme par le FAT de la carte.
function rassembler(dependances) {
  const fichiers = new Map();
  for (const { nom: bibliotheque, fichiers: liste } of dependances) {
    for (const f of liste) {
      const cle = f.nom.toLowerCase();
      const sha256 = f.sha256.toLowerCase();
      const deja = fichiers.get(cle);
      if (!deja) fichiers.set(cle, { ...f, sha256, bibliotheque });
      else if (deja.sha256 !== sha256) {
        throw new ErreurLecteur(
          `Les bibliothèques ${deja.bibliotheque} et ${bibliotheque} demandent deux versions différentes du fichier ${f.nom} : elles ne peuvent pas être installées ensemble.`,
        );
      }
    }
  }
  return [...fichiers.values()];
}

// Pause (ms) entre deux appels de continuer() pendant le téléchargement.
const SURVEILLANCE_MS = 50;

// Résultat de la promesse, ou null dès que continuer() renvoie false : un
// téléchargement peut durer, ou ne jamais finir.
async function tantQue(continuer, promesse) {
  let minuterie;
  const arret = new Promise((resoudre) => {
    minuterie = setInterval(() => {
      if (!continuer()) resoudre(null);
    }, SURVEILLANCE_MS);
  });
  try {
    return await Promise.race([promesse, arret]);
  } finally {
    clearInterval(minuterie);
  }
}

// Installe ce qui manque. Renvoie 'a-jour' (rien à écrire), 'installees' ou
// 'arrete' (continuer() a renvoyé false).
// - surEtape(noms) : appelée une fois, seulement s'il y a quelque chose à
//   installer, avec les noms des bibliothèques concernées ;
// - surEcriture() : appelée une fois, juste avant la première écriture ; entre
//   surEtape et elle, rien n'est envoyé à la carte ;
// - continuer() : false arrête le téléchargement, ou avant la prochaine écriture ;
// - libre() : false si une autre action a pris la carte (repl.ecrireFichier).
//
// Tout est téléchargé et vérifié avant la première écriture. Un arrêt entre
// deux fichiers ne laisse que des fichiers complets (repl.ecrireFichier) :
// l'essai suivant écrit ceux qui manquent.
export async function installerDependances(
  repl,
  dependances,
  { surEtape, surEcriture, continuer = () => true, libre } = {},
) {
  const fichiers = rassembler(dependances);
  if (!fichiers.length) return 'a-jour';
  const empreintes = await repl.empreintesLib(fichiers.map(({ nom }) => nom));
  if (!continuer()) return 'arrete';
  const manquants = fichiers.filter(({ nom, sha256 }) => empreintes[nom] !== sha256);
  if (!manquants.length) return 'a-jour';

  surEtape?.([...new Set(manquants.map(({ bibliotheque }) => bibliotheque))]);
  const telecharges = await tantQue(continuer, Promise.all(manquants.map(telecharger)));
  if (!telecharges || !continuer()) return 'arrete';
  surEcriture?.();
  for (const { nom, contenu } of telecharges) {
    if (!continuer()) return 'arrete';
    await repl.ecrireFichier(`${DOSSIER}/${nom}`, contenu, { libre });
  }
  return continuer() ? 'installees' : 'arrete';
}

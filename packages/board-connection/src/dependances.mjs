// Installation des bibliothèques d'un programme dans /flash/lib, comme
// « mpremote mip install » : seuls les fichiers absents ou différents sont
// téléchargés, puis écrits.
//
// Sans DOM ni accès au réseau : une bibliothèque est décrite par la page,
// { nom, fichiers: [{ nom, sha256, lire }] }. nom : nom simple du fichier dans
// /flash/lib ; sha256 : empreinte attendue, en hexadécimal ; lire() : ses
// octets (Uint8Array), téléchargés au besoin.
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
    );
  }
  if ((await sha256Hex(contenu)) !== sha256) {
    throw new ErreurLecteur(
      `Le fichier ${nom} de la bibliothèque ${bibliotheque} n'est pas celui attendu : recharger la page, puis réessayer.`,
    );
  }
  return { nom, contenu };
}

// Installe ce qui manque. Renvoie 'a-jour' (rien à écrire), 'installees' ou
// 'arrete' (continuer() a renvoyé false).
// - surEtape(noms) : appelée une fois, seulement s'il y a quelque chose à
//   installer, avec les noms des bibliothèques concernées ;
// - continuer() : false arrête avant le téléchargement ou la prochaine écriture.
//
// Tout est téléchargé et vérifié avant la première écriture. Un arrêt entre
// deux fichiers ne laisse que des fichiers complets (repl.ecrireFichier) :
// l'essai suivant écrit ceux qui manquent.
export async function installerDependances(
  repl,
  dependances,
  { surEtape, continuer = () => true } = {},
) {
  const fichiers = dependances.flatMap(({ nom: bibliotheque, fichiers: liste }) =>
    liste.map((f) => ({ ...f, sha256: f.sha256.toLowerCase(), bibliotheque })),
  );
  if (!fichiers.length) return 'a-jour';
  const empreintes = await repl.empreintesLib(fichiers.map(({ nom }) => nom));
  if (!continuer()) return 'arrete';
  const manquants = fichiers.filter(({ nom, sha256 }) => empreintes[nom] !== sha256);
  if (!manquants.length) return 'a-jour';

  surEtape?.([...new Set(manquants.map(({ bibliotheque }) => bibliotheque))]);
  const telecharges = await Promise.all(manquants.map(telecharger));
  for (const { nom, contenu } of telecharges) {
    if (!continuer()) return 'arrete';
    await repl.ecrireFichier(`${DOSSIER}/${nom}`, contenu);
  }
  return continuer() ? 'installees' : 'arrete';
}

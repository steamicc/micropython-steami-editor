// Fonctions pures pour le composant EssayerMicroPython : les liens vers l'interface
// Vittascience et l'éditeur, les bibliothèques servies par le wiki. Les décisions sur la carte
// viennent du paquet @steamicc/board-connection.

// --- Vittascience -----------------------------------------------------------

// Interface STeaMi de Vittascience en cours de développement. Le programme y est
// importé en mode code, puis traduit en blocs (mode mixte).
// Chemin /steami/ : à la racine du site, l'interface ne reconnaît pas son nom.
const URL_VITTASCIENCE_BASE = 'https://vittascience.steami.cc/steami/';
export const URL_VITTASCIENCE = `${URL_VITTASCIENCE_BASE}?mode=code`;

// base64url de l'UTF-8, sans remplissage. Pas de Buffer : la fonction tourne
// aussi dans le navigateur.
function base64url(texte) {
  let binaire = '';
  for (const octet of new TextEncoder().encode(texte)) binaire += String.fromCharCode(octet);
  return btoa(binaire).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Fichiers annexes que Vittascience sait recevoir : des modules Python à plat
// (« show_lines.py »). Il les envoie sur la carte avec le programme quand celui-ci
// les importe, et son simulateur peut les importer.
const MODULE_ANNEXE = /^[A-Za-z_][A-Za-z0-9_]*\.py$/;

export function annexesPourVittascience(fichiers) {
  return fichiers.every((f) => MODULE_ANNEXE.test(f.nom));
}

// Lien qui ouvre le programme dans l'éditeur de Vittascience : le code voyage
// dans le fragment #code=<base64url de l'UTF-8>, jamais envoyé au serveur, et les
// fichiers annexes dans &files=<base64url du JSON {"nom.py": "contenu"}>.
// mode : 'code' (éditeur de code, par défaut) ou 'blocks' (éditeur de blocs).
export function lienVittascience(code, fichiers = [], mode = 'code') {
  if (mode !== 'code' && mode !== 'blocks') {
    throw new Error(`lienVittascience : mode inconnu (${mode}), attendu code ou blocks`);
  }
  let lien = `${URL_VITTASCIENCE_BASE}?mode=${mode}#code=${base64url(code)}`;
  if (fichiers.length > 0) {
    const annexes = Object.fromEntries(fichiers.map((f) => [f.nom, f.contenu]));
    lien += `&files=${base64url(JSON.stringify(annexes))}`;
  }
  return lien;
}

// Lien Vittascience de la barre de commandes : par défaut l'éditeur de code, avec
// 'blocs' l'éditeur de blocs.
export function modeVittascience(vittascience) {
  return vittascience === 'blocs' ? 'blocks' : 'code';
}

// --- Éditeur en ligne --------------------------------------------------------

// Éditeur MicroPython du wiki : ?exemple=<page>/<exemple> ouvre l'aperçu d'un exemple du
// sample (« Exemple introuvable » si le catalogue de l'éditeur ne le connaît pas encore).
const URL_EDITEUR = 'https://python.steami.cc/';
const ID_EXEMPLE = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function lienEditeur(id) {
  if (typeof id !== 'string' || !ID_EXEMPLE.test(id)) {
    throw new Error(
      `lienEditeur : identifiant d'exemple mal formé (${id}), attendu <page>/<exemple>`,
    );
  }
  return `${URL_EDITEUR}?exemple=${id}`;
}

// Lien qui ouvre un programme de la page dans un nouveau projet de l'éditeur : le projet,
// encodé au build par plugins/projet-editeur du site, reste dans le fragment de l'adresse.
export function lienProjet(projet) {
  return `${URL_EDITEUR}#projet=${projet}`;
}

// --- Bibliothèques ------------------------------------------------------------

// Noms de l'attribut dependances (JSON, '["jacdac"]') posé par le plugin remark ;
// [] sans attribut, null s'il est mal formé.
export function lireDependances(valeur) {
  if (valeur === undefined) return [];
  let noms;
  try {
    noms = JSON.parse(valeur);
  } catch {
    return null;
  }
  return Array.isArray(noms) && noms.every((nom) => typeof nom === 'string') ? noms : null;
}

// Durée maximale d'un téléchargement (ms), contenu compris : au-delà, un réseau
// qui ne répond rien compte comme une panne.
const DELAI_MS = 10_000;

// Octets d'un fichier du site, revalidé auprès du serveur : après un déploiement,
// recharger la page ne doit pas redonner l'ancien fichier du cache.
async function telecharger(url, recuperer) {
  const reponse = await recuperer(url, {
    cache: 'no-cache',
    signal: AbortSignal.timeout(DELAI_MS),
  });
  // Fichier retiré par un déploiement : aucun octet, donc une empreinte fausse, et
  // le paquet demande de recharger la page. Une erreur accuserait la connexion.
  if (reponse.status === 404) return new Uint8Array();
  if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
  return new Uint8Array(await reponse.arrayBuffer());
}

// `dependances` d'essayer() (@steamicc/board-connection) pour ces noms, suivies des
// pilotes V1a/V1b servis : ceux-ci vont avec chaque envoi, et le paquet ne les
// installe que sur ces cartes (condition 'v1ab'). index : { bibliotheques, pilotes },
// chacun { "<nom>": [{ nom, sha256 }] } (données de plugins/bibliotheques du site) ;
// base : adresse de /micropython/lib/. Rien n'est téléchargé avant lire(), et le
// paquet vérifie les empreintes. Une bibliothèque absente de l'index lève une
// erreur, qui fait échouer le build.
export function dependancesPour(noms, index, base, recuperer = (...a) => globalThis.fetch(...a)) {
  const fichiersDe = (nom, fichiers) =>
    fichiers.map((f) => ({
      nom: f.nom,
      sha256: f.sha256,
      lire: () => telecharger(`${base}${nom}/${f.nom}`, recuperer),
    }));
  const bibliotheques = index?.bibliotheques ?? {};
  const importees = noms.map((nom) => {
    if (!Object.hasOwn(bibliotheques, nom)) {
      throw new Error(
        `EssayerMicroPython : bibliothèque ${nom} absente de static/micropython/lib, ` +
          'lancer "npm run prebuild"',
      );
    }
    return { nom, fichiers: fichiersDe(nom, bibliotheques[nom]) };
  });
  const pilotes = Object.entries(index?.pilotes ?? {}).map(([nom, fichiers]) => ({
    nom,
    condition: 'v1ab',
    fichiers: fichiersDe(nom, fichiers),
  }));
  return [...importees, ...pilotes];
}

/**
 * La console d'un bloc reste-t-elle, même vide ? Oui dès que son programme a tourné, jusqu'au
 * prochain essai : la ligne « >>> » sert après un programme qui n'a rien affiché.
 * gardee : la réponse d'avant ; actif : ce bloc a la carte ; etape : celle de la session.
 */
export function consoleGardee(gardee, { actif, etape }) {
  if (!actif) return false;
  if (etape === 'programme') return true;
  // Arrêt en cours ou programme fini : rien de neuf. Toute autre étape ouvre un nouvel essai.
  return (etape === 'arret' || etape === 'fini') && gardee;
}

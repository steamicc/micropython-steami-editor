// Fonctions pures du composant EssayerExemple (sans DOM, testables avec node).
// etatWebUSB, messageErreur et TamponLignes viennent de la page « Téléverser » du Codespace
// (steamicc/arduino-steami-devcontainer, .devcontainer/source/flasher/). Les messages de
// messageErreur s'en écartent volontairement : ton neutre (infinitifs, sans « vous »), comme le
// reste du wiki, et conseil corrigé pour un accès refusé (SecurityError).

import { ECHECS, dire, texteDe } from './dits.mjs';

export { CONSEIL_REINITIALISATION, ECHECS } from './dits.mjs';

// 'absent' : le navigateur n'a pas WebUSB (Firefox, Safari) ;
// 'iframe' : WebUSB existe mais la page est dans un cadre (aperçu de
// Codespaces), où l'accès USB est interdit.
export function etatWebUSB(nav, estFenetrePrincipale) {
  if (!nav?.usb) return 'absent';
  if (!estFenetrePrincipale) return 'iframe';
  return 'ok';
}

export const TEXTE_ACCES_REFUSE = texteDe(dire('acces-refuse'));

// Messages de la connexion partagée (carte.mjs), écrits pour les pages
// Arduino. Exportés pour que le composant MicroPython les reformule
// (traduireMessageCarte) : il n'a pas de .bin.
export const MESSAGE_SANS_CARTE = texteDe(dire('sans-carte'));
export const MESSAGE_FLASH_EN_COURS = texteDe(dire('flash-en-cours'));
export const MESSAGE_DEBRANCHEE = texteDe(dire('debranchee'));
export const MESSAGE_DAPJS_INTROUVABLE = texteDe(dire('dapjs-introuvable'));

// Le dit d'une erreur de Chrome (WebUSB ou DAP.js) reconnue ; null pour les autres.
function reconnaitre(err) {
  const nom = err?.name || '';
  const message = err?.message || String(err);

  if (nom === 'NotFoundError' && /No device selected/i.test(message)) return dire('aucun-choix');
  if (nom === 'NotFoundError' && /disconnected/i.test(message)) return dire('debranchee-usb');
  if (nom === 'SecurityError' && /permissions policy/i.test(message)) return dire('usb-interdit');
  if (nom === 'SecurityError') return dire('acces-refuse');
  if (nom === 'NetworkError' && /claim interface/i.test(message)) return dire('deja-utilisee');
  if (
    /transfer error|controlTransfer(In|Out)|transfer(In|Out)|device unavailable|disconnected/i.test(
      message,
    )
  ) {
    return dire('transfert');
  }
  return null;
}

// Traduit les erreurs de Chrome (WebUSB et DAP.js) en français.
export function messageErreur(err) {
  return texteDe(reconnaitre(err)) ?? (err?.message || String(err));
}

// Erreur dont le message est déjà en français et dit quoi faire : affichée telle quelle.
// raison : son code (raisonErreur), pour agir selon la cause sans comparer le message.
// dit : ce que dit le message (dits.mjs), null pour celui d'un hôte.
export class ErreurLecteur extends Error {
  constructor(message, raison = 'autre', dit = null) {
    super(message);
    this.name = 'ErreurLecteur';
    this.raison = raison;
    this.dit = dit;
  }
}

// Une ErreurLecteur du paquet : son message est la phrase du dit.
export const erreurPour = (dit, raison) => new ErreurLecteur(texteDe(dit), raison, dit);

// Raison d'une erreur : un code stable, alors que le texte peut changer. La liste
// est dans le README ; 'autre' pour une erreur sans code.
export function raisonErreur(err) {
  if (err?.name === 'ErreurLecteur') return err.raison ?? 'autre';
  const code = reconnaitre(err)?.code ?? 'autre';
  return code === 'debranchee-usb' ? 'debranchee' : code;
}

export const MESSAGE_DAPLINK_DECALE = texteDe(dire('daplink-decale'));

// Message à afficher pour une erreur survenue pendant une étape (connexion,
// televersement, console, ecriture ou redemarrage). Ce que messageErreur ne traduit pas (erreurs de
// DAP.js, comme « Flash error ») devient une phrase en français qui dit quoi
// faire, suivie du message d'origine.
export function messageFrancais(err, etape = 'televersement') {
  if (err?.name === 'ErreurLecteur') return err.message;
  return texteDe(ditDe(err, etape));
}

// Ce que dit ce message : null pour une ErreurLecteur d'un hôte, qui a écrit le sien.
export function ditDe(err, etape = 'televersement') {
  if (err?.name === 'ErreurLecteur') return err.dit ?? null;
  const connue = reconnaitre(err);
  if (connue) return connue;
  return dire('echec', {
    etape: Object.hasOwn(ECHECS, etape) ? etape : 'televersement',
    brut: err?.message || String(err),
  });
}

// Télécharge un .bin servi par le site. cache: 'no-cache' revalide auprès du
// serveur : après un changement de version, on n'envoie pas un ancien .bin
// gardé par le navigateur. quoi / introuvable : ce qui est téléchargé, pour
// les messages d'erreur. dits : { echec, introuvable(statut) }, ce qu'ils disent, s'ils
// sont du paquet.
export async function telechargerBin(href, recuperer, { quoi, introuvable, dits }) {
  let reponse;
  try {
    reponse = await recuperer(href, { cache: 'no-cache' });
    if (reponse.ok) return await reponse.arrayBuffer();
  } catch {
    throw new ErreurLecteur(
      `Impossible de télécharger ${quoi} : vérifier la connexion à Internet, puis réessayer.`,
      'telechargement',
      dits?.echec,
    );
  }
  throw new ErreurLecteur(
    `${introuvable} sur le site (erreur ${reponse.status}) : recharger la page, puis réessayer.`,
    'telechargement',
    dits?.introuvable(reponse.status),
  );
}

// Télécharge le firmware MicroPython épinglé par le site.
export function telechargerFirmware(href, recuperer = fetch) {
  return telechargerBin(href, recuperer, {
    quoi: 'MicroPython',
    introuvable: 'Firmware MicroPython introuvable',
    dits: {
      echec: dire('telechargement-micropython'),
      introuvable: (statut) => dire('introuvable-micropython', { statut }),
    },
  });
}

// La carte se libère quand plus aucun composant n'est affiché, jamais pendant
// une connexion ou un téléversement.
export function peutLiberer({ abonnes, occupee, connectee }) {
  return abonnes === 0 && peutDeconnecter({ occupee, connectee });
}

// Le bouton « Déconnecter » ne sert que carte connectée, et jamais pendant
// une connexion ou un téléversement : un flash interrompu peut laisser la
// carte inutilisable.
export function peutDeconnecter({ occupee, connectee }) {
  return !occupee && connectee;
}

// Tampon de lignes pour la console série : le flux arrive par morceaux
// arbitraires, on ne rend que des lignes complètes.
// Une ligne plus longue est coupée : un texte sans retour à la ligne grossirait sans limite.
export const LONGUEUR_LIGNE_MAX = 2000;

function couperLigne(ligne) {
  if (ligne.length <= LONGUEUR_LIGNE_MAX) return [ligne];
  const parties = [];
  for (let i = 0; i < ligne.length; i += LONGUEUR_LIGNE_MAX) {
    parties.push(ligne.slice(i, i + LONGUEUR_LIGNE_MAX));
  }
  return parties;
}

export class TamponLignes {
  #maxLignes;
  #lignes = [];
  #reste = '';

  constructor(maxLignes = 2000) {
    this.#maxLignes = maxLignes;
  }

  // Ajoute un morceau de texte et renvoie les lignes qu'il vient de compléter.
  ajouter(texte) {
    const morceaux = (this.#reste + texte).split('\n').flatMap(couperLigne);
    this.#reste = morceaux.pop();
    this.#lignes.push(...morceaux);
    if (this.#lignes.length > this.#maxLignes) {
      this.#lignes.splice(0, this.#lignes.length - this.#maxLignes);
    }
    return morceaux;
  }

  vider() {
    this.#lignes = [];
    this.#reste = '';
  }

  // Les lignes complètes, puis la ligne en cours si elle a du texte (print(x, end=' ')).
  get lignes() {
    return this.#reste ? [...this.#lignes, this.#reste] : [...this.#lignes];
  }
}

// État de la carte affiché sous chaque exemple, avec une pastille de couleur
// et toujours un libellé :
// - 'connexion' : tentative de connexion en cours (la fenêtre de choix est
//   ouverte ou DAP.js se connecte, le bouton est grisé) ;
// - 'deconnectee' : pas de carte connectée ;
// - 'televersement' : carte connectée et réservée par un téléversement,
//   téléchargement du .bin compris ;
// - 'programme' : carte connectée et libre, le dernier téléversement réussi
//   est celui de cet exemple, et la console série est lue (elle l'est
//   toujours quand la carte est connectée et libre) ; seul l'exemple dont le
//   programme tourne l'affiche ;
// - 'connectee' : les autres cas, carte connectée.
export function statutCarte({ connexion, connectee, occupee, programmeActif }, id) {
  if (connexion) return 'connexion';
  if (!connectee) return 'deconnectee';
  if (occupee) return 'televersement';
  if (programmeActif === id) return 'programme';
  return 'connectee';
}

// Message annoncé (région aria-live) sous l'exemple id, null s'il n'y en a
// pas. Seul l'exemple cliqué en dernier en a un :
// - pendant un téléversement lancé depuis lui ;
// - « Programme téléversé. » quand son programme tourne ;
// - « Carte connectée. » après une connexion réussie depuis lui, tant
//   qu'aucun exemple n'a été téléversé : l'état de la carte n'a pas de
//   région aria-live, c'est la seule annonce de la connexion.
// Jamais avec une erreur, qui s'annonce elle-même.
export function messageStatut(etat, id) {
  if (etat.dernierClic !== id || etat.erreur) return null;
  if (statutCarte(etat, id) === 'televersement') return 'Téléversement en cours…';
  if (!etat.connectee || etat.occupee) return null;
  if (etat.programmeActif === id) return 'Programme téléversé.';
  if (etat.programmeActif === null) return 'Carte connectée.';
  return null;
}

// Le voyant d'activité série accompagne la console : il n'est affiché que
// sous l'exemple dont le programme tourne, ou, tant qu'aucun exemple n'a été
// téléversé (le programme d'avant tourne encore), sous l'exemple cliqué en
// dernier. Sinon, chaque exemple de la page aurait son voyant, qui clignoterait
// pour un programme qui n'est pas le sien.
export function voyantVisible({ connectee, programmeActif, dernierClic }, id) {
  if (!connectee) return false;
  return programmeActif === null ? dernierClic === id : programmeActif === id;
}

export const LIBELLES_STATUT = Object.freeze({
  connexion: 'connexion…',
  deconnectee: 'déconnectée',
  connectee: 'connectée',
  televersement: 'téléversement',
  programme: 'programme en cours',
});

// Progression du flash (0 à 1, émise par DAP.js) en pourcentage entier,
// arrondi vers le bas : 100 % seulement quand DAP.js annonce la fin.
// null : pas de téléversement en cours.
export function pourcentage(progression) {
  if (progression === null || progression === undefined) return null;
  const valeur = Number(progression);
  if (!Number.isFinite(valeur)) return 0;
  return Math.min(100, Math.max(0, Math.floor(valeur * 100)));
}

export const TEXTE_PREPARATION = texteDe(dire('preparation-carte'));

// Ce qu'affiche la barre pendant un téléversement. DAP.js n'émet de
// progression qu'une fois l'écriture commencée : avant (téléchargement du
// .bin, connexion au processeur, effacement), elle reste à null ou à 0 pendant
// plusieurs secondes. La barre est alors indéterminée (valeur : null, la
// <progress> n'a pas d'attribut value) avec le texte TEXTE_PREPARATION ; elle
// passe au pourcentage dès qu'il n'est plus nul.
export function affichageProgression(progression) {
  const pct = pourcentage(progression);
  if (!pct) return { valeur: null, texte: TEXTE_PREPARATION };
  return { valeur: pct, texte: `${pct}\u00a0%` };
}

// DAP.js émet une progression par paquet USB (des centaines par
// téléversement) : l'état ne change que quand le pourcentage affiché change.
export function progressionChangee(avant, apres) {
  return pourcentage(avant) !== pourcentage(apres);
}

// Intervalle minimal entre deux clignotements du voyant d'activité série :
// la console est lue en continu, par paquets de 62 octets au plus ; sans
// limite, la page se redessinerait à chaque paquet.
export const INTERVALLE_ACTIVITE_MS = 100;

// Faut-il signaler les données série arrivées à l'instant maintenant (ms) ?
// derniere : instant du dernier signal, null s'il n'y en a pas encore eu.
// Les données reçues moins de intervalle ms après un signal ne font pas
// clignoter le voyant : un flux continu le fait clignoter au plus dix fois
// par seconde. Une horloge qui recule (heure du système changée) signale
// aussi, pour que le voyant ne reste pas éteint.
export function activiteASignaler(maintenant, derniere, intervalle = INTERVALLE_ACTIVITE_MS) {
  if (derniere === null || maintenant < derniere) return true;
  return maintenant - derniere >= intervalle;
}

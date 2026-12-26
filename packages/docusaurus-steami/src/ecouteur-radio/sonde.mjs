// Pilotage d'une carte sonde USB (MicroPython par le REPL brut ou Arduino
// précompilé installé par DAPLink) au-dessus de la connexion WebUSB partagée
// `@steamicc/board-connection/carte`.
//
// Une seule carte à la fois par page : si un autre bouton de la page utilise
// déjà la carte, un message explicite l'indique sans perturber l'autre bloc.

import { parserLigneSonde } from './decodeur.mjs';

export const ID_ECOUTEUR = 'ecouteur-radio';

export const MESSAGE_AUTRE_CARTE =
  "Une autre carte ou un autre programme de cette page utilise déjà la liaison USB : arrêter ou déconnecter l'autre bloc avant d'écouter.";

/**
 * MicroPython ne répond pas sur la carte (programme Arduino, pas de REPL) :
 * l'interface propose alors d'installer la sonde Arduino.
 */
export class ErreurSansMicroPython extends Error {
  constructor(message = 'MicroPython ne répond pas sur cette carte.') {
    super(message);
    this.name = 'ErreurSansMicroPython';
  }
}

/**
 * Découpe un flux de texte ou d'octets UTF-8 en lignes complètes et transmet
 * chaque événement reconnu de la sonde (prete, firmware_ancien, sans_radio, trame).
 */
export function creerLecteurLignesSonde({ surTrame, surPrete, surFirmwareAncien, surSansRadio }) {
  let reste = '';
  const decodeur = new TextDecoder('utf-8');

  function traiterTexte(morceau) {
    if (!morceau) return;
    reste += morceau;
    let fin = reste.indexOf('\n');
    while (fin !== -1) {
      const ligne = reste.slice(0, fin);
      reste = reste.slice(fin + 1);
      const evt = parserLigneSonde(ligne);
      if (evt) {
        if (evt.type === 'trame') surTrame?.(evt.octets, evt.rssi);
        else if (evt.type === 'prete') surPrete?.(evt.nom);
        else if (evt.type === 'firmware_ancien') surFirmwareAncien?.();
        else if (evt.type === 'sans_radio') surSansRadio?.();
      }
      fin = reste.indexOf('\n');
    }
  }

  function ajouterOctets(octets) {
    traiterTexte(decodeur.decode(octets, { stream: true }));
  }

  function vider() {
    reste = '';
  }

  return { traiterTexte, ajouterOctets, vider };
}

/**
 * Vérifie que la liaison USB partagée de la page est libre pour l'écouteur.
 */
export function verifierCarteDisponible({
  etatCarte,
  sessionMpyOccupee = false,
  pileOccupee = false,
}) {
  if (etatCarte.occupee || sessionMpyOccupee || pileOccupee) {
    return MESSAGE_AUTRE_CARTE;
  }
  if (etatCarte.connectee && etatCarte.programmeActif && etatCarte.programmeActif !== ID_ECOUTEUR) {
    return MESSAGE_AUTRE_CARTE;
  }
  return null;
}

// Une carte qui démarre ou dont le programme avale Ctrl-C ne répond pas au
// premier essai : Ctrl-C est renvoyé pendant cette fenêtre avant de conclure
// que MicroPython est absent.
const FENETRE_INVITE_MS = 6000;
const DELAI_RELANCE_MS = 500;
const dormir = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));

/**
 * Démarre la sonde MicroPython en RAM par le REPL brut de `carte.mjs` (rien
 * n'est écrit en flash). Retourne `{ arreter }`.
 */
export async function demarrerSondeMicroPython({
  fenetreInvite = FENETRE_INVITE_MS,
  delaiRelance = DELAI_RELANCE_MS,
  carte,
  creerRepl,
  code,
  urlDapjs,
  surTrame,
  surPrete,
  surFirmwareAncien,
  surSansRadio,
  surErreur,
  surFin,
}) {
  if (!code) {
    throw new Error(
      'Le programme de sonde MicroPython ne fait pas encore partie des exemples épinglés du wiki.',
    );
  }
  if (!carte.etat.connectee) {
    await carte.connecter(ID_ECOUTEUR, urlDapjs);
    if (!carte.etat.connectee) {
      throw new Error(carte.etat.erreur || 'Connexion à la carte annulée ou impossible.');
    }
  }

  const repl = creerRepl();
  let actif = true;
  const lecteur = creerLecteurLignesSonde({
    surTrame: (octets, rssi) => {
      if (actif) surTrame?.(octets, rssi);
    },
    surPrete: (nom) => {
      if (actif) surPrete?.(nom);
    },
    surFirmwareAncien: () => {
      if (!actif) return;
      surFirmwareAncien?.();
      void arreter();
    },
    surSansRadio: () => {
      if (!actif) return;
      surSansRadio?.();
      void arreter();
    },
  });

  const fin = Date.now() + fenetreInvite;
  for (;;) {
    if (await repl.interrompre()) break;
    if (!carte.etat.connectee) {
      throw new Error('Carte sonde déconnectée pendant la connexion.');
    }
    if (Date.now() >= fin) {
      throw new ErreurSansMicroPython('MicroPython ne répond pas sur cette carte.');
    }
    await dormir(delaiRelance);
  }

  const arreter = async () => {
    if (!actif) return;
    actif = false;
    lecteur.vider();
    try {
      await repl.arreter();
    } catch {
      // Carte débranchée pendant l'arrêt.
    }
    surFin?.();
  };

  // Lance le programme en arrière-plan ; sa sortie passe au fil de l'eau dans lecteur.
  void repl
    .executer(code, {
      surSortie: (texte) => {
        if (actif) lecteur.traiterTexte(texte);
      },
    })
    .then(({ erreur, arrete }) => {
      if (!actif) return;
      actif = false;
      if (erreur && !arrete) {
        surErreur?.(`Erreur sur la carte sonde : ${erreur.trim()}`);
      }
      surFin?.();
    })
    .catch((err) => {
      if (!actif) return;
      actif = false;
      surErreur?.(err?.message || 'Erreur lors de la lecture de la carte sonde.');
      surFin?.();
    });

  return { arreter };
}

/**
 * Installe la sonde Arduino précompilée sur la carte par DAPLink puis lit les
 * trames sur la liaison série WebUSB (après la resynchronisation qui suit le flash).
 */
export async function demarrerSondeArduino({
  carte,
  urlDapjs,
  urlBin,
  telecharger,
  surTrame,
  surPrete,
  surSansRadio,
  surFin,
}) {
  if (!carte.etat.connectee) {
    await carte.connecter(ID_ECOUTEUR, urlDapjs);
    if (!carte.etat.connectee) {
      throw new Error(carte.etat.erreur || 'Connexion à la carte annulée ou impossible.');
    }
  }

  let actif = true;
  const lecteur = creerLecteurLignesSonde({
    surTrame: (octets, rssi) => {
      if (actif) surTrame?.(octets, rssi);
    },
    surPrete: (nom) => {
      if (actif) surPrete?.(nom);
    },
    surSansRadio: () => {
      if (!actif) return;
      surSansRadio?.();
      arreter();
    },
  });

  // L'écouteur série est branché avant le téléversement pour ne pas rater la
  // ligne ECOUTEUR READY émise au redémarrage de la carte.
  const retirerEcoute = carte.ecouterSerie((octets) => {
    if (actif) lecteur.ajouterOctets(octets);
  });

  const arreter = () => {
    if (!actif) return;
    actif = false;
    retirerEcoute?.();
    lecteur.vider();
    surFin?.();
  };

  try {
    await carte.televerser(ID_ECOUTEUR, () => telecharger(urlBin));
    if (carte.etat.erreur || !carte.etat.connectee) {
      arreter();
      throw new Error(carte.etat.erreur || "Échec de l'installation de la sonde Arduino.");
    }
  } catch (err) {
    arreter();
    throw err;
  }

  return { arreter };
}

/**
 * Reprend l'écoute avec la sonde Arduino déjà installée (sans flash) : la
 * carte est redémarrée pour que ECOUTEUR READY et le nom de la sonde
 * reviennent sur la liaison série.
 */
export async function reprendreSondeArduino({ carte, surTrame, surPrete, surSansRadio, surFin }) {
  let actif = true;
  const lecteur = creerLecteurLignesSonde({
    surTrame: (octets, rssi) => {
      if (actif) surTrame?.(octets, rssi);
    },
    surPrete: (nom) => {
      if (actif) surPrete?.(nom);
    },
    surSansRadio: () => {
      if (!actif) return;
      surSansRadio?.();
      arreter();
    },
  });
  const retirerEcoute = carte.ecouterSerie((octets) => {
    if (actif) lecteur.ajouterOctets(octets);
  });
  const arreter = () => {
    if (!actif) return;
    actif = false;
    retirerEcoute?.();
    lecteur.vider();
    surFin?.();
  };
  try {
    await carte.redemarrer();
  } catch (err) {
    arreter();
    throw err;
  }
  return { arreter };
}

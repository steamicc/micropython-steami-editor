// Tests de ce que le wiki garde du déroulement du bouton « Vérifier la pile
// radio » : ses libellés, les textes qu'ils donnent et la vérification unique
// de la page. Le parcours lui-même est testé dans le paquet
// @steamicc/board-connection (pile-radio.test.mjs et voisins).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { ETAT_INITIAL_PILE } from '@steamicc/board-connection/pile-radio';
import { LIBELLE_RENVOI, LIBELLES_WIKI, TEXTES_WIKI, parcoursPile } from './deroulement.mjs';

const lire = (chemin) => readFileSync(new URL(chemin, import.meta.url), 'utf8');

// Textes que le wiki affichait avant de passer au paquet (relevés sur
// src/components/PileRadio/deroulement.mjs avant la migration) : avec
// LIBELLES_WIKI, le paquet doit rendre exactement les mêmes octets.
const TEXTES_AVANT_PAQUET = {
  LIBELLE_RENVOI: 'la page « Avec DapLink-EasyFlash »',
  TEXTE_ANNULE:
    "Vérification arrêtée. Le programme de la carte a été remplacé : téléverser l'exemple pour l'essayer.",
  TEXTE_CARTE_PERDUE_PILE:
    'La carte a été déconnectée : la rebrancher, puis cliquer de nouveau sur « Vérifier la pile radio ».',
  TEXTE_CONFIRMATION_VERIFICATION:
    "La vérification remplace le programme de la carte par un programme de lecture, et efface toute la mémoire du programme : MicroPython et ses fichiers compris. La pile radio n'est pas touchée. Après la vérification, téléverser de nouveau l'exemple.",
  TEXTE_DAPLINK_GUIDE:
    'Suivre les étapes ci-dessous pour mettre à jour le DAPLink, puis cliquer de nouveau sur « Vérifier la pile radio ».',
  TEXTE_ECHEC_OPERATEUR:
    "Le programme de lecture de la pile radio n'a pas pu être écrit sur la carte : cliquer de nouveau sur « Vérifier la pile radio ».",
  TEXTE_EMPREINTE_PILE:
    "La pile radio téléchargée depuis le wiki n'est pas celle attendue : rien n'a été effacé sur la carte. Recharger la page, puis cliquer de nouveau sur « Vérifier la pile radio », ou : Installer la pile radio avec DapLink-EasyFlash : voir la page « Avec DapLink-EasyFlash ».",
  TEXTE_EPINGLAGE_PILE_ILLISIBLE:
    'Impossible de lire la version de la pile radio proposée par le wiki : vérifier la connexion à Internet, puis recharger la page.',
  TEXTE_FUS_OCCUPE:
    'Le FUS de la carte est en train de modifier la pile radio : ne pas débrancher la carte, attendre deux minutes, puis cliquer de nouveau sur « Vérifier la pile radio ».',
  TEXTE_FUS_TRAVAILLE:
    "Le FUS de la carte travaille encore après l'installation : ne pas débrancher la carte, attendre quelques minutes, puis cliquer de nouveau sur « Vérifier la pile radio ».",
  TEXTE_INSTALLATION_ANNULEE:
    "Aucune installation n'a eu lieu : la pile radio de la carte n'a pas changé. Le programme de lecture occupe encore la carte : téléverser l'exemple pour l'essayer.",
  TEXTE_MICROPYTHON_OCCUPE:
    'Un programme MicroPython se prépare sur la carte depuis cette page : attendre la fin de sa préparation, puis cliquer de nouveau sur « Vérifier la pile radio ».',
  TEXTE_OPERATEUR_MUET:
    'Le programme de lecture de la pile radio ne répond pas : débrancher puis rebrancher la carte, puis cliquer de nouveau sur « Vérifier la pile radio ».',
  TEXTE_PILE_ABSENTE_APRES:
    "Aucune pile radio n'est lue après l'installation. Cliquer de nouveau sur « Vérifier la pile radio » pour la réinstaller, ou : Installer la pile radio avec DapLink-EasyFlash : voir la page « Avec DapLink-EasyFlash ».",
  TEXTE_PILE_ARRETEE:
    "La pile radio de la carte est arrêtée et ne redémarre pas. Installer la pile radio avec DapLink-EasyFlash : voir la page « Avec DapLink-EasyFlash ». Téléverser ensuite l'exemple.",
  TEXTE_PILE_PEUT_ETRE_ARRETEE:
    "L'installation s'est interrompue après l'effacement de l'ancienne pile : la pile radio est peut-être effacée, ou en place mais arrêtée. Cliquer de nouveau sur « Vérifier la pile radio » pour la relancer ou la réinstaller, ou : Installer la pile radio avec DapLink-EasyFlash : voir la page « Avec DapLink-EasyFlash ».",
  TEXTE_PILE_PEUT_ETRE_EFFACEE:
    "L'installation s'est interrompue après l'effacement de l'ancienne pile : la pile radio est peut-être effacée. Installer la pile radio avec DapLink-EasyFlash : voir la page « Avec DapLink-EasyFlash ».",
  TEXTE_PLUS_TARD:
    "Installation de la pile radio reportée. Le programme de la carte a été remplacé : téléverser l'exemple pour l'essayer.",
  TEXTE_RELANCE_RATEE:
    "Si l'exemple ne démarre pas le BLE, cliquer de nouveau sur « Vérifier la pile radio » pour relancer la pile.",
  TEXTE_SANS_REPONSE:
    "Le programme de lecture ne répond plus après l'installation, ce qui ne veut pas dire qu'elle a échoué. Téléverser l'exemple : s'il démarre le BLE, la pile radio est en place.",
  TEXTE_TELECHARGEMENT_PILE:
    "Impossible de télécharger la pile radio depuis le wiki : rien n'a été effacé sur la carte. Vérifier la connexion à Internet, puis cliquer de nouveau sur « Vérifier la pile radio ».",
  texteAJour:
    "La pile radio est à jour (BLE HCI Layer 1.20.0). Téléverser l'exemple pour l'essayer.",
  texteAutrePile:
    "La carte a la pile radio 1.19.0 après l'installation, et non 1.20.0. Installer la pile radio avec DapLink-EasyFlash : voir la page « Avec DapLink-EasyFlash ».",
  'texteEchecInstallation(255)':
    "L'installation de la pile radio a échoué : Erreur inconnue du FUS (code 0xFF). Installer la pile radio avec DapLink-EasyFlash : voir la page « Avec DapLink-EasyFlash ».",
  'texteEchecInstallation(3)':
    "L'installation de la pile radio a échoué : Signature non valide : l'image n'est pas reconnue. Installer la pile radio avec DapLink-EasyFlash : voir la page « Avec DapLink-EasyFlash ».",
  'texteEchecInstallation(4)':
    "L'installation de la pile radio a échoué : Pas assez de place pour installer l'image, à cause de l'image déjà installée. Installer la pile radio avec DapLink-EasyFlash : voir la page « Avec DapLink-EasyFlash ».",
  texteFini: "Pile radio BLE HCI Layer 1.20.0 installée. Téléverser l'exemple pour l'essayer.",
  'texteFusRefuse(0.0.0, inconnu)':
    "Le FUS de la carte (version 0.0.0) n'est pas reconnu par ce bouton, et DapLink-EasyFlash v1.4.1 le refuse aussi. Rien n'a été installé et la pile radio n'a pas été effacée : mettre la carte de côté, son traitement est à définir. Le programme de la carte a été remplacé : téléverser l'exemple pour l'essayer.",
  'texteFusRefuse(0.5.3, ancien)':
    "Le FUS de la carte (version 0.5.3) est trop ancien pour ce bouton. Installer la pile radio avec DapLink-EasyFlash : voir la page « Avec DapLink-EasyFlash ». DapLink-EasyFlash met d'abord le FUS à jour vers la version 1.2.0. Téléverser ensuite l'exemple.",
  'texteFusRefuse(1.1.0, ancien)':
    "Le FUS de la carte (version 1.1.0) est trop ancien pour ce bouton. Installer la pile radio avec DapLink-EasyFlash : voir la page « Avec DapLink-EasyFlash ». DapLink-EasyFlash met d'abord le FUS à jour vers la version 1.2.0. Téléverser ensuite l'exemple.",
  'texteFusRefuse(2.0.0, recent)':
    "Le FUS de la carte (version 2.0.0) est plus récent que celui que ce bouton sait traiter (1.2). DapLink-EasyFlash v1.4.1 le refuse aussi, et renvoie vers STM32CubeProgrammer par USB, que le wiki ne décrit pas. Rien n'a été installé et la pile radio n'a pas été effacée : mettre la carte de côté, son traitement est à définir. Le programme de la carte a été remplacé : téléverser l'exemple pour l'essayer.",
};

// Mêmes entrées que TEXTES_AVANT_PAQUET, calculées avec les textes du wiki.
function textesAffiches(t) {
  const textes = { LIBELLE_RENVOI };
  for (const [cle, valeur] of Object.entries(t)) {
    if (typeof valeur === 'string') textes[cle] = valeur;
  }
  for (const [cle, fus, avis] of [
    ['texteFusRefuse(1.1.0, ancien)', { majeur: 1, mineur: 1, sous: 0 }, 'ancien'],
    ['texteFusRefuse(0.5.3, ancien)', { majeur: 0, mineur: 5, sous: 3 }, 'ancien'],
    ['texteFusRefuse(2.0.0, recent)', { majeur: 2, mineur: 0, sous: 0 }, 'recent'],
    ['texteFusRefuse(0.0.0, inconnu)', { majeur: 0, mineur: 0, sous: 0 }, 'inconnu'],
  ]) {
    textes[cle] = t.texteFusRefuse(fus, avis);
  }
  textes.texteAJour = t.texteAJour({ pile: 'BLE HCI Layer', version: '1.20.0' });
  textes.texteFini = t.texteFini({ pile: 'BLE HCI Layer' }, '1.20.0');
  for (const code of [3, 4, 255]) {
    textes[`texteEchecInstallation(${code})`] = t.texteEchecInstallation(code);
  }
  textes.texteAutrePile = t.texteAutrePile('1.19.0', '1.20.0');
  return textes;
}

describe('libellés du wiki', () => {
  it('chaque texte affiché est celui d avant le paquet, octet pour octet', () => {
    assert.deepEqual(textesAffiches(TEXTES_WIKI), TEXTES_AVANT_PAQUET);
  });

  it('le bouton et le renvoi sont ceux du wiki', () => {
    assert.equal(LIBELLES_WIKI.action, 'Vérifier la pile radio');
    assert.equal(LIBELLES_WIKI.renvoi, LIBELLE_RENVOI);
    assert.ok(Object.isFrozen(LIBELLES_WIKI));
  });

  // Sans libelles, le paquet prendrait ses mots neutres (« relancer la
  // vérification », « le site ») : les messages du parcours changeraient.
  it('pile-radio/index.jsx passe LIBELLES_WIKI à parcoursPile.verifier', () => {
    const source = lire('./index.jsx');
    const appel = source.match(/parcoursPile\.verifier\(id, \{([\s\S]*?)\n\s*\}\);/);
    assert.ok(appel, 'appel de parcoursPile.verifier introuvable');
    assert.match(appel[1], /^\s*libelles: LIBELLES_WIKI,$/m);
    assert.doesNotMatch(appel[1], /automatique/);
  });
});

describe('vérification de la page', () => {
  it('parcoursPile est une session du paquet, au repos', () => {
    assert.equal(parcoursPile.etat, ETAT_INITIAL_PILE);
    for (const nom of ['verifier', 'confirmer', 'annuler', 'abonner', 'oublierErreur']) {
      assert.equal(typeof parcoursPile[nom], 'function', nom);
    }
  });
});

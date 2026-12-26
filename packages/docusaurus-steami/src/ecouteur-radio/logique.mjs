// Logique pure du composant <EcouteurRadio> (sans DOM ni WebUSB/Web Bluetooth),
// testable directement par `node --test`.

import { etatWebUSB } from '@steamicc/board-connection/carte-logique';
import { LIBELLES_GENRE, formaterContenu, octetsVersHex } from './decodeur.mjs';

export const LIMITE_MESSAGES = 5000;
export const LIGNES_GRAND_ECRAN = 12;
export const CLE_FILTRE_GROUPE = 'wiki-steami:ecouteur-radio:groupe';
export const VERSION_MIN_FIRMWARE = '0.72.0';
// Pages du wiki STeaMi (adresseWiki donne l'adresse complète sur un autre site).
export const URL_MISE_A_JOUR_FIRMWARE = '/docs/software/micropython/demarrer/installation';
export const URL_PILE_RADIO = '/docs/software/preparer/pile-radio';
export const URL_DRAPEAU_CHROME = 'chrome://flags/#enable-experimental-web-platform-features';
export const NB_COULEURS_GROUPE = 8;

/**
 * Détecte la disponibilité de Web Bluetooth et du scan des annonces (`requestLEScan`).
 * Retourne :
 *   - 'disponible' : `navigator.bluetooth.requestLEScan` présent
 *   - 'sans_scan'  : `navigator.bluetooth` présent, sans `requestLEScan` (réglage Chrome requis)
 *   - 'absent'     : Web Bluetooth absent (Firefox, Safari, contexte non sécurisé)
 */
export function etatWebBluetooth(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav || !nav.bluetooth) return 'absent';
  if (typeof nav.bluetooth.requestLEScan === 'function') return 'disponible';
  return 'sans_scan';
}

// Mode « Écouter avec le navigateur » (Web Bluetooth, requestLEScan) : désactivé.
// Essais au banc du 2026-12-12 (wikilab#390) : Chrome sous Linux rejette le scan aussitôt
// (InvalidStateError), même avec le réglage expérimental. Le code reste prêt : passer à true
// quand le scan sera stable dans Chrome, après un nouvel essai au banc.
export const MODE_NAVIGATEUR_ACTIF = false;

// Le mode carte USB passe par la liaison WebUSB des boutons « Essayer sur la carte » :
// disponible seulement si le navigateur a WebUSB et que la page n'est pas dans une iframe
// (etatWebUSB d'EssayerExemple renvoie alors 'ok').
export function sondeUsbDisponible(nav, estFenetrePrincipale) {
  return etatWebUSB(nav, estFenetrePrincipale) === 'ok';
}

export function indiceCouleurGroupe(groupe) {
  const n = Number(groupe);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.trunc(n) % NB_COULEURS_GROUPE;
}

export function formaterHeure(horodatageMs) {
  const d = new Date(horodatageMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function formaterEcouleSecondes(ecouleMs) {
  const ms = Math.max(0, Number(ecouleMs) || 0);
  return (ms / 1000).toFixed(3);
}

/**
 * Lit le filtre de groupe mémorisé ('tous' ou entier '0'..'255').
 */
export function lireFiltreStocke(stockage) {
  try {
    const brut = stockage?.getItem(CLE_FILTRE_GROUPE);
    if (!brut || brut === 'tous') return 'tous';
    if (/^\d+$/.test(brut)) {
      const n = Number(brut);
      if (n >= 0 && n <= 255) return String(n);
    }
  } catch {
    // Stockage inaccessible (navigation privée stricte, etc.).
  }
  return 'tous';
}

export function enregistrerFiltreStocke(stockage, valeur) {
  try {
    stockage?.setItem(CLE_FILTRE_GROUPE, valeur === 'tous' ? 'tous' : String(valeur));
  } catch {
    // Ignoré si le stockage est verrouillé.
  }
}

/**
 * Ajoute un ou plusieurs messages à l'historique en respectant la limite (5 000).
 * Retourne `{ messages, tronque }`.
 */
export function ajouterMessages(liste, ajouts, limite = LIMITE_MESSAGES) {
  if (!ajouts || ajouts.length === 0) {
    return { messages: liste, tronque: false };
  }
  const combine = [...liste, ...ajouts];
  if (combine.length > limite) {
    return {
      messages: combine.slice(combine.length - limite),
      tronque: true,
    };
  }
  return { messages: combine, tronque: false };
}

/**
 * Filtre les messages selon le groupe choisi ('tous' ou numéro de groupe).
 * Retourne `{ visibles, masques, groupesPresents }`.
 */
export function filtrerMessages(messages, filtreGroupe) {
  const ensemble = new Set();
  for (const m of messages) {
    ensemble.add(m.groupe);
  }
  const groupesPresents = Array.from(ensemble).sort((a, b) => a - b);

  if (filtreGroupe === 'tous' || filtreGroupe === null || filtreGroupe === undefined) {
    return { visibles: messages, masques: 0, groupesPresents };
  }
  const cible = Number(filtreGroupe);
  if (!Number.isInteger(cible) || cible < 0 || cible > 255) {
    return { visibles: messages, masques: 0, groupesPresents };
  }
  const visibles = [];
  let masques = 0;
  for (const m of messages) {
    if (m.groupe === cible) visibles.push(m);
    else masques += 1;
  }
  return { visibles, masques, groupesPresents };
}

function echapperCsv(valeur) {
  const texte = valeur === null || valeur === undefined ? '' : String(valeur);
  if (/[",\r\n]/.test(texte)) {
    return `"${texte.replace(/"/g, '""')}"`;
  }
  return texte;
}

function rssiResume(trames) {
  if (!Array.isArray(trames) || trames.length === 0) return '';
  const valeurs = trames
    .map((t) => t?.rssi)
    .filter((r) => typeof r === 'number' && Number.isFinite(r));
  if (valeurs.length === 0) return '';
  return valeurs.join(';');
}

function tramesHexResume(trames) {
  if (!Array.isArray(trames) || trames.length === 0) return '';
  return trames.map((t) => octetsVersHex(t.octets)).join(';');
}

/**
 * Construit un export CSV (UTF-8 avec BOM pour Excel/LibreOffice).
 * Colonnes : heure, ecoule_s, groupe, expediteur, statut, genre, nom, valeur, trames, rssi.
 */
export function construireCsv(messages, debutMs = null) {
  const entete = [
    'heure',
    'ecoule_s',
    'groupe',
    'expediteur',
    'statut',
    'genre',
    'nom',
    'valeur',
    'trames',
    'rssi',
  ].join(',');
  const base = debutMs ?? (messages.length > 0 ? messages[0].recuA : 0);
  const lignes = [entete];
  for (const m of messages) {
    const ecoule = formaterEcouleSecondes(m.recuA - base);
    const valeurExport = m.complet ? (m.corpsValide ? (m.texteValeur ?? m.valeur ?? '') : '') : '';
    const ligne = [
      formaterHeure(m.recuA),
      ecoule,
      m.groupe,
      m.nomRadio,
      m.complet ? 'complet' : 'incomplet',
      LIBELLES_GENRE[m.genre] ?? String(m.genre),
      m.nom ?? '',
      valeurExport,
      tramesHexResume(m.trames),
      rssiResume(m.trames),
    ]
      .map(echapperCsv)
      .join(',');
    lignes.push(ligne);
  }
  return `\uFEFF${lignes.join('\r\n')}\r\n`;
}

/**
 * Construit un export JSON structuré contenant l'heure, le temps écoulé,
 * le message et toutes ses trames brutes (hex et RSSI).
 */
export function construireJson(messages, debutMs = null) {
  const base = debutMs ?? (messages.length > 0 ? messages[0].recuA : 0);
  const entrees = messages.map((m) => ({
    heure: formaterHeure(m.recuA),
    ecoule_ms: Math.max(0, Math.round(m.recuA - base)),
    groupe: m.groupe,
    expediteur: m.nomRadio,
    numero: m.numero,
    complet: m.complet,
    genre: m.genre,
    libelle_genre: LIBELLES_GENRE[m.genre] ?? String(m.genre),
    nom: m.nom ?? null,
    valeur: m.complet && m.corpsValide ? m.valeur : null,
    contenu: formaterContenu(m),
    trames: (m.trames ?? []).map((t) => ({
      index: t.index,
      total: t.total,
      hex: octetsVersHex(t.octets),
      rssi: t.rssi ?? null,
    })),
  }));
  return JSON.stringify(entrees, null, 2);
}

/**
 * Résume le texte affiché sur une ligne pour un message complet ou incomplet.
 */
export function texteLigneMessage(message) {
  if (!message.complet) {
    return `Message incomplet (${message.recues}/${message.total} trames reçues)`;
  }
  if (!message.corpsValide) {
    return 'Corps non décodable en UTF-8';
  }
  const contenu = formaterContenu(message);
  return contenu === '' ? '(texte vide)' : contenu;
}

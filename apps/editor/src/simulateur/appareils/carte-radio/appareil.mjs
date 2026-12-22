// « Carte radio »: a board that sends and hears the messages of steami.Radio, for a program
// that runs in a single tab. It sends as radio.py of the library: it waits for a quiet air,
// then holds each frame for a while, several times over, and hears nothing meanwhile.
import { hexDe } from '../../air.mjs';
import { IRQ_SCAN_RESULT } from '../../puces/ble.mjs';
import { GROUPE_DEFAUT, estGroupe, groupeDuProgramme } from './groupe.mjs';
import {
  CORPS_MAX,
  GENRES,
  annonceDe,
  corpsDe,
  creerAssembleur,
  encoder,
  lireCorps,
  trameDans,
} from './messages.mjs';

// Of radio.py: _MSG_HOLD_MS, _MSG_ROUNDS, _MSG_INTERVAL_MS, _MSG_QUIET_MS, _MSG_WAIT_MAX_MS,
// and the scan.
const TENUE_MS = 200;
const TOURS = 3;
const INTERVALLE_US = 30_000;
const CALME_MS = 300;
const ATTENTE_MAX_MS = 3000;
const SCAN_US = 30_000;

export const MESSAGES_MAX = 50;

// What the pupil typed -> { genre, nom, valeur }: a text without a name; with one, a number
// when it is written as one (21, 21.5 or 21,5), else a text.
export function lireSaisie(nom, texte) {
  if (!nom) return { genre: GENRES.texte, nom: null, valeur: texte };
  const nombre = texte.trim().replace(',', '.');
  if (/^[+-]?\d+$/.test(nombre)) {
    return { genre: GENRES.entier, nom, valeur: BigInt(nombre.replace('+', '')) };
  }
  if (/^[+-]?(\d+\.\d*|\.\d+)$/.test(nombre) && Number.isFinite(Number(nombre))) {
    return { genre: GENRES.decimal, nom, valeur: Number(nombre) };
  }
  return { genre: GENRES.texteNomme, nom, valeur: texte };
}

// A value as print() of the program shows it.
const montrer = (genre, valeur) =>
  genre === GENRES.decimal && Number.isInteger(valeur) && Math.abs(valeur) < 1e16
    ? `${valeur}.0`
    : String(valeur);

// radio: creerPair(); carte: the address of the board of this tab (hexDe()).
export function creerCarteRadio({ radio, carte, surChangement }) {
  const { horloge } = radio;
  const expediteur = parseInt(radio.adresse.replaceAll(':', '').slice(-4), 16);
  const assembleur = creerAssembleur();
  let numero = Math.floor(Math.random() * 256);
  let groupe = GROUPE_DEFAUT;
  let choisi = false; // by the pupil: it follows nothing any more
  let duProgramme = null; // the last group read in the program
  let ailleurs = null; // { groupe, expediteur } of a message heard in another group
  let messages = Object.freeze([]);
  let rang = 0;
  let derniere = -Infinity; // when a frame of another board was heard
  let file = []; // the messages to send, each its advertisements
  let envoi = null; // { depuis, etape } of the first one of them
  let minuterie = null;

  function changerGroupe(n) {
    if (n === groupe) return;
    groupe = n;
    ailleurs = null;
    surChangement();
  }

  // { de (null: this device), nom, texte }
  function noter(message) {
    messages = Object.freeze([...messages, { cle: rang++, ...message }].slice(-MESSAGES_MAX));
    surChangement();
  }

  function entendre({ adresse, donnees }) {
    const trame = trameDans(donnees);
    if (!trame) return;
    derniere = horloge();
    const recu = assembleur.ajouter(trame, derniere);
    if (!recu) return;
    const de = `STeaMi-${recu.expediteur.toString(16).toUpperCase().padStart(4, '0')}`;
    if (recu.groupe !== groupe) {
      if (choisi || hexDe(adresse) !== carte) {
        ailleurs = Object.freeze({ groupe: recu.groupe, de });
        surChangement();
        return;
      }
      changerGroupe(recu.groupe);
    }
    ailleurs = null;
    const lu = lireCorps(recu.genre, recu.corps);
    if (lu) noter({ de, nom: lu.nom, texte: montrer(recu.genre, lu.valeur) });
  }

  radio.ecouter(({ evenement, donnees }) => {
    if (evenement === IRQ_SCAN_RESULT) entendre(donnees);
  });
  const ecouterAir = () => radio.agir((ble) => ble.scanner(0, SCAN_US, SCAN_US, false));
  ecouterAir();

  const plusTard = (ms) => (minuterie = setTimeout(avancerEnvoi, ms));

  function avancerEnvoi() {
    const [annonces] = file;
    if (envoi.etape < 0) {
      // A board that sends hears nothing: its message first.
      const calme = horloge() - derniere >= CALME_MS;
      if (!calme && horloge() - envoi.depuis < ATTENTE_MAX_MS) {
        plusTard(CALME_MS / 6);
        return;
      }
      radio.agir((ble) => ble.arreterScan());
    }
    envoi.etape += 1;
    if (envoi.etape < TOURS * annonces.length) {
      const annonce = annonces[envoi.etape % annonces.length];
      radio.agir((ble) => ble.annoncer(INTERVALLE_US, annonce, null, false));
      plusTard(TENUE_MS);
      return;
    }
    radio.agir((ble) => ble.annoncer(0, null));
    ecouterAir();
    file.shift();
    envoi = null;
    envoyerSuivant();
  }

  function envoyerSuivant() {
    if (envoi || file.length === 0) return;
    envoi = { depuis: horloge(), etape: -1 };
    avancerEnvoi();
  }

  return {
    // Its name for the other boards, as Radio.name().
    nom: radio.nom,
    get groupe() {
      return groupe;
    },
    get ailleurs() {
      return ailleurs;
    },
    // [{ cle, de, nom, texte }], the newest last, MESSAGES_MAX at most. de null: sent by this
    // device; nom null: a text alone. The same array as long as nothing changed.
    get messages() {
      return messages;
    },
    // By the pupil.
    choisirGroupe(n) {
      if (!estGroupe(n)) return;
      choisi = true;
      changerGroupe(n);
    },
    // The program of the page has these files now.
    programme(fichiers) {
      const lu = groupeDuProgramme(fichiers);
      if (lu === null || lu === duProgramme) return;
      duProgramme = lu;
      if (!choisi) changerGroupe(lu);
    },
    // Sends a text, or a value when nom is not empty, after those that wait. Gives null, or the
    // number of bytes of a message too long, which is not sent.
    envoyer(nom, texte) {
      const saisie = lireSaisie(nom.replaceAll('\0', '').trim(), texte);
      const corps = corpsDe(saisie.genre, saisie.nom, saisie.valeur);
      if (corps.length > CORPS_MAX) return corps.length;
      const trames = encoder({ groupe, expediteur, numero, genre: saisie.genre, corps });
      numero = (numero + 1) & 0xff;
      file.push(trames.map(annonceDe));
      // As it goes on the air: a float has 6 digits.
      const { valeur } = lireCorps(saisie.genre, corps);
      noter({ de: null, nom: saisie.nom, texte: montrer(saisie.genre, valeur) });
      envoyerSuivant();
      return null;
    },
    fermer() {
      clearTimeout(minuterie);
      file = [];
    },
  };
}

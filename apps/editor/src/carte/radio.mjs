// The DAPLink and the radio stack of the board connected, against the ones the
// site pins (epinglage/daplink.json and pile-radio.json, copies of the wiki's).
// A board behind gets a line under the code, with a link to « Préparer la
// carte » (#preparer). Never a question, and never at the cost of a program:
// - the DAPLink answers its command 0x9F, read once per connection (useCarte);
// - the radio is read by MicroPython (stm.rfcore_fw_version), once per
//   connection, at the first Essayer or Envoyer, when the sequence already
//   holds the raw REPL of a board at rest, just before the program or the
//   files leave (essai.mjs, envoi.mjs).
import { decisionEncart, estSteami } from '@steamicc/board-connection/daplink';
import { decisionRadio, lireRadio } from '@steamicc/board-connection/radio-repl';

// numeroSerie: of the USB device; daplink: answer of 0x9F (DataView), null or
// undefined when it could not be read; radio: reading of lireRadio, null when
// MicroPython could not give it (absent, mute, too old), undefined before;
// epingles: { daplink: { release, numero, date }, pile: { version, secteurs } }.
// Gives the lines to show, in this order: 'daplink', 'pile-radio'. A board that
// is not a STeaMi (micro:bit, another DAPLink) gets none.
export function avertissementsCarte({ numeroSerie, daplink, radio, epingles }) {
  if (!estSteami(numeroSerie)) return [];
  const lignes = [];
  if (
    epingles?.daplink &&
    decisionEncart({ numeroSerie, reponse: daplink ?? null, epingle: epingles.daplink }).proposer
  ) {
    lignes.push('daplink');
  }
  // Without a reading, nothing is known: decisionRadio says 'inconnu'.
  if (decisionRadio(radio ?? null, epingles?.pile ?? null) === 'a-installer') {
    lignes.push('pile-radio');
  }
  return lignes;
}

const ETAT_VIDE = Object.freeze({
  connexion: 0,
  connectee: false,
  numeroSerie: null,
  daplink: null,
  radio: undefined,
  radioDemandee: false,
  fermes: Object.freeze([]),
});

// What the connection learnt of the board, for the lines. Each connection gets
// a jeton: a reading that ends after the next connection is ignored.
export function creerSuiviCarte(epingles) {
  let etat = ETAT_VIDE;
  let avertissements = [];
  const abonnes = new Set();
  function changer(partie) {
    etat = Object.freeze({ ...etat, ...partie });
    const lignes = avertissementsCarte({ ...etat, epingles }).filter(
      (l) => !etat.fermes.includes(l),
    );
    // Same array while nothing changes (useSyncExternalStore).
    if (lignes.join() !== avertissements.join()) avertissements = Object.freeze(lignes);
    for (const fn of [...abonnes]) fn();
  }
  const courante = (jeton) => etat.connexion !== 0 && jeton === etat.connexion;
  return {
    get etat() {
      return etat;
    },
    get avertissements() {
      return avertissements;
    },
    abonner(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
    // A new connection: what was known of the board before is forgotten.
    connecter(numeroSerie) {
      const connexion = etat.connexion + 1;
      changer({ ...ETAT_VIDE, connexion, connectee: true, numeroSerie });
      return connexion;
    },
    oublier() {
      changer({ ...ETAT_VIDE, connexion: etat.connexion + 1 });
    },
    noterDaplink(jeton, reponse) {
      if (courante(jeton)) changer({ daplink: reponse ?? null });
    },
    // The jeton of the connection when its radio is still to read, null
    // otherwise; asked once per connection, and never for another board.
    radioALire() {
      if (etat.connexion === 0 || etat.radioDemandee || !estSteami(etat.numeroSerie)) return null;
      changer({ radioDemandee: true });
      return etat.connexion;
    },
    noterRadio(jeton, lecture) {
      if (courante(jeton)) changer({ radio: lecture ?? null });
    },
    // Closed for the connection.
    fermer(ligne) {
      if (!etat.fermes.includes(ligne)) changer({ fermes: [...etat.fermes, ligne] });
    },
  };
}

// Reads the radio of the board, once per connection, with the REPL the
// sequence holds (board at rest, raw REPL). Code of the editor (interne): it is
// not the program of the student. lireRadio never rejects; it gives null on a
// MicroPython without stm.rfcore_fw_version, or when the board does not answer.
export async function lireRadioUneFois(suivi, repl, lire = lireRadio) {
  const jeton = suivi?.radioALire() ?? null;
  if (jeton === null) return;
  const lecture = await lire({
    executer: (code, options) => repl.executer(code, { ...options, interne: true }),
  });
  suivi.noterRadio(jeton, lecture);
}

// Follows the connection of the board (carte.mjs): a new one forgets what was
// known and reads the DAPLink (0x9F), only on a STeaMi; a board gone forgets
// everything. Called after each connection and on every change of the board:
// only a change of carte.etat.connectee counts. The command goes in the queue
// of the USB commands of the board, between two reads of the serial port: it
// stops nothing.
export async function suivreConnexion(suivi, carte) {
  const { connectee } = carte.etat;
  if (connectee === suivi.etat.connectee) return;
  if (!connectee) {
    suivi.oublier();
    return;
  }
  const { numeroSerie } = carte;
  const jeton = suivi.connecter(numeroSerie);
  if (!estSteami(numeroSerie)) return;
  let reponse = null;
  try {
    reponse = await carte.lireReponseVersionDaplink();
  } catch {
    // Unknown: no line.
  }
  suivi.noterDaplink(jeton, reponse);
}

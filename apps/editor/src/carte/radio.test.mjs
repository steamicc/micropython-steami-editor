import assert from 'node:assert/strict';
import test from 'node:test';
import { COMMANDE_RADIO } from '@steamicc/board-connection/radio-repl';
import {
  DELAI_RADIO_MS,
  avertissementsCarte,
  creerSuiviCarte,
  lireRadioUneFois,
  relireConnexion,
  suivreConnexion,
} from './radio.mjs';

const STEAMI = '0839000012345678';
const EPINGLES = Object.freeze({
  daplink: { release: '2026-11-29.5', numero: 5, date: 20261129 },
  pile: { version: '1.20.0', secteurs: 20 },
});

// The answer of the DAPLink to its command 0x9F; without STM1 when numero is null.
function reponseDaplink(numero, date) {
  const vue = new DataView(new ArrayBuffer(64));
  if (numero === null) return vue;
  [0x9f, ...new TextEncoder().encode('STM1')].forEach((o, i) => vue.setUint8(i, o));
  vue.setUint32(5, numero, true);
  vue.setUint32(9, date, true);
  return vue;
}

const DAPLINK_EPINGLE = reponseDaplink(5, 20261129);
const DAPLINK_ANCIEN = reponseDaplink(3, 20261125);

const lecture = (version, fus = { majeur: 1, mineur: 2, sous: 0 }) => ({
  fus,
  pile: { version, secteurs: null, type: null },
});

const avertissements = (partie) =>
  avertissementsCarte({
    numeroSerie: STEAMI,
    daplink: DAPLINK_EPINGLE,
    radio: lecture('1.20.0'),
    epingles: EPINGLES,
    ...partie,
  });

test('a board up to date gets no line', () => {
  assert.deepEqual(avertissements({}), []);
});

test('an older DAPLink gets the DAPLink line', () => {
  assert.deepEqual(avertissements({ daplink: DAPLINK_ANCIEN }), ['daplink']);
});

test('a DAPLink without the version command is an older one', () => {
  assert.deepEqual(avertissements({ daplink: reponseDaplink(null) }), ['daplink']);
});

test('a DAPLink that could not be read says nothing', () => {
  assert.deepEqual(avertissements({ daplink: null }), []);
  assert.deepEqual(avertissements({ daplink: undefined }), []);
});

test('a radio stack to install gets the radio stack line', () => {
  assert.deepEqual(avertissements({ radio: lecture('1.13.0') }), ['pile-radio']);
  assert.deepEqual(avertissements({ radio: lecture('0.0.0') }), ['pile-radio']);
});

test('both lines, DAPLink first', () => {
  assert.deepEqual(avertissements({ daplink: DAPLINK_ANCIEN, radio: lecture('1.13.0') }), [
    'daplink',
    'pile-radio',
  ]);
});

// Review Focus 4: no MicroPython, or a mute one, is not a missing radio stack.
test('no radio reading (MicroPython absent or mute) gives no radio stack line', () => {
  assert.deepEqual(avertissements({ radio: null }), []);
  assert.deepEqual(avertissements({ radio: undefined }), []);
  assert.deepEqual(avertissements({ daplink: DAPLINK_ANCIEN, radio: null }), ['daplink']);
});

test('a FUS the editor cannot handle, or a newer stack, gives no radio stack line', () => {
  assert.deepEqual(
    avertissements({ radio: lecture('1.13.0', { majeur: 1, mineur: 1, sous: 0 }) }),
    [],
  );
  assert.deepEqual(
    avertissements({ radio: lecture('1.13.0', { majeur: 2, mineur: 0, sous: 0 }) }),
    [],
  );
  assert.deepEqual(avertissements({ radio: lecture('1.21.0') }), []);
});

// Review Focus 5: a micro:bit or another DAPLink is not a STeaMi.
test('a serial number that does not start with 0839 gives no line at all', () => {
  assert.deepEqual(
    avertissements({
      numeroSerie: '9900000012345678',
      daplink: reponseDaplink(null),
      radio: lecture('0.0.0'),
    }),
    [],
  );
  assert.deepEqual(avertissements({ numeroSerie: null, daplink: DAPLINK_ANCIEN }), []);
});

test('without a pin, nothing is judged', () => {
  assert.deepEqual(
    avertissements({
      daplink: DAPLINK_ANCIEN,
      radio: lecture('1.13.0'),
      epingles: { daplink: null, pile: null },
    }),
    [],
  );
});

// --- What the connection learnt ----------------------------------------------

test('the lines of the connection, until one is closed', () => {
  const suivi = creerSuiviCarte(EPINGLES);
  const jeton = suivi.connecter(STEAMI);
  assert.deepEqual(suivi.avertissements, []);
  suivi.noterDaplink(jeton, DAPLINK_ANCIEN);
  assert.deepEqual(suivi.avertissements, ['daplink']);
  suivi.noterRadio(jeton, lecture('1.13.0'));
  assert.deepEqual(suivi.avertissements, ['daplink', 'pile-radio']);
  suivi.fermer('daplink');
  assert.deepEqual(suivi.avertissements, ['pile-radio']);
});

test('a new connection forgets the readings and the closed lines', () => {
  const suivi = creerSuiviCarte(EPINGLES);
  const jeton = suivi.connecter(STEAMI);
  suivi.noterDaplink(jeton, DAPLINK_ANCIEN);
  suivi.fermer('daplink');
  const suivant = suivi.connecter(STEAMI);
  assert.deepEqual(suivi.avertissements, []);
  suivi.noterDaplink(suivant, DAPLINK_ANCIEN);
  assert.deepEqual(suivi.avertissements, ['daplink']);
  suivi.oublier();
  assert.deepEqual(suivi.avertissements, []);
});

test('a reading of an older connection is ignored', () => {
  const suivi = creerSuiviCarte(EPINGLES);
  const ancien = suivi.connecter(STEAMI);
  suivi.connecter(STEAMI);
  suivi.noterDaplink(ancien, DAPLINK_ANCIEN);
  suivi.noterRadio(ancien, lecture('1.13.0'));
  assert.deepEqual(suivi.avertissements, []);
});

test('the subscribers hear every change', () => {
  const suivi = creerSuiviCarte(EPINGLES);
  let n = 0;
  const fin = suivi.abonner(() => {
    n += 1;
  });
  const jeton = suivi.connecter(STEAMI);
  suivi.noterDaplink(jeton, DAPLINK_ANCIEN);
  suivi.fermer('daplink');
  fin();
  suivi.oublier();
  assert.equal(n, 3);
});

// --- The radio, read once per connection --------------------------------------

function fauxRepl(sortie) {
  const appels = [];
  return {
    appels,
    async executer(code, options) {
      appels.push({ code, interne: options.interne });
      options.surSortie?.(sortie);
      return { erreur: null, arrete: false };
    },
  };
}

const SORTIE_1_13 = 'FUS (1, 2, 0, 0, 0)\r\nPILE (1, 13, 0, 0, 2)\r\n';

test('the radio is read once per connection, as code of the editor', async () => {
  const suivi = creerSuiviCarte(EPINGLES);
  suivi.connecter(STEAMI);
  const repl = fauxRepl(SORTIE_1_13);
  await lireRadioUneFois(suivi, repl);
  await lireRadioUneFois(suivi, repl);
  assert.deepEqual(repl.appels, [{ code: COMMANDE_RADIO, interne: true }]);
  assert.deepEqual(suivi.avertissements, ['pile-radio']);
  suivi.connecter(STEAMI);
  await lireRadioUneFois(suivi, repl);
  assert.equal(repl.appels.length, 2);
});

test('the radio of a board that is not a STeaMi is never read', async () => {
  const suivi = creerSuiviCarte(EPINGLES);
  suivi.connecter('9900000012345678');
  const repl = fauxRepl(SORTIE_1_13);
  await lireRadioUneFois(suivi, repl);
  assert.deepEqual(repl.appels, []);
});

test('nothing is read without a connection, nor without a follow-up', async () => {
  const repl = fauxRepl(SORTIE_1_13);
  await lireRadioUneFois(creerSuiviCarte(EPINGLES), repl);
  await lireRadioUneFois(undefined, repl);
  assert.deepEqual(repl.appels, []);
});

test('a MicroPython without stm.rfcore_fw_version gives no radio stack line', async () => {
  const suivi = creerSuiviCarte(EPINGLES);
  suivi.connecter(STEAMI);
  const repl = {
    async executer() {
      return { erreur: 'AttributeError', arrete: false };
    },
  };
  await lireRadioUneFois(suivi, repl);
  assert.deepEqual(suivi.avertissements, []);
});

// --- The DAPLink, read once per connection ------------------------------------

function fausseCarte(numeroSerie, reponse) {
  const carte = {
    etat: { connectee: false },
    numeroSerie,
    lectures: 0,
    async lireReponseVersionDaplink() {
      carte.lectures += 1;
      return reponse;
    },
  };
  return carte;
}

test('the DAPLink is read once per connection', async () => {
  const suivi = creerSuiviCarte(EPINGLES);
  const carte = fausseCarte(STEAMI, DAPLINK_ANCIEN);
  carte.etat = { connectee: true };
  await suivreConnexion(suivi, carte);
  await suivreConnexion(suivi, carte);
  assert.equal(carte.lectures, 1);
  assert.deepEqual(suivi.avertissements, ['daplink']);
  carte.etat = { connectee: false };
  await suivreConnexion(suivi, carte);
  assert.deepEqual(suivi.avertissements, []);
  carte.etat = { connectee: true };
  await suivreConnexion(suivi, carte);
  assert.equal(carte.lectures, 2);
});

test('the DAPLink of a board that is not a STeaMi is never read', async () => {
  const suivi = creerSuiviCarte(EPINGLES);
  const carte = fausseCarte('9900000012345678', reponseDaplink(null));
  carte.etat = { connectee: true };
  await suivreConnexion(suivi, carte);
  assert.equal(carte.lectures, 0);
  assert.deepEqual(suivi.avertissements, []);
});

test('a DAPLink read that fails says nothing', async () => {
  const suivi = creerSuiviCarte(EPINGLES);
  const carte = fausseCarte(STEAMI, null);
  carte.lireReponseVersionDaplink = async () => {
    throw new Error('USB');
  };
  carte.etat = { connectee: true };
  await suivreConnexion(suivi, carte);
  assert.deepEqual(suivi.avertissements, []);
});

// A board that never answers the reading: only arreter() ends it.
function replMuet() {
  const appels = [];
  let finir = null;
  return {
    appels,
    executer(code, options) {
      appels.push({ code, interne: options.interne });
      return new Promise((resoudre) => {
        finir = resoudre;
      });
    },
    async arreter() {
      appels.push('arreter');
      finir?.({ erreur: null, arrete: true });
      return true;
    },
  };
}

test('a reading that does not end in time is given up: no line, never read again', async () => {
  const suivi = creerSuiviCarte(EPINGLES, { delaiRadio: 20 });
  suivi.connecter(STEAMI);
  const repl = replMuet();
  await lireRadioUneFois(suivi, repl);
  assert.deepEqual(repl.appels, [{ code: COMMANDE_RADIO, interne: true }, 'arreter']);
  assert.equal(suivi.etat.radio, null);
  assert.deepEqual(suivi.avertissements, []);
  await lireRadioUneFois(suivi, repl);
  assert.equal(repl.appels.length, 2);
});

test('a reading that throws, or a stop that fails, gives no line', async () => {
  const suivi = creerSuiviCarte(EPINGLES, { delaiRadio: 20 });
  suivi.connecter(STEAMI);
  const repl = replMuet();
  repl.arreter = async () => {
    throw new Error('USB');
  };
  await lireRadioUneFois(suivi, repl);
  assert.equal(suivi.etat.radio, null);
  const autre = creerSuiviCarte(EPINGLES);
  autre.connecter(STEAMI);
  await lireRadioUneFois(autre, repl, {
    lire: async () => {
      throw new Error('REPL');
    },
  });
  assert.equal(autre.etat.radio, null);
});

test('the time limit of the radio reading is a few seconds', () => {
  assert.ok(DELAI_RADIO_MS >= 1000 && DELAI_RADIO_MS <= 5000);
  assert.equal(creerSuiviCarte(EPINGLES).delaiRadio, DELAI_RADIO_MS);
});

test('after a preparation of the board connected, its lines are read again (final review I-3)', async () => {
  const suivi = creerSuiviCarte(EPINGLES);
  const carte = fausseCarte(STEAMI, DAPLINK_ANCIEN);
  carte.etat = { connectee: true };
  await suivreConnexion(suivi, carte);
  const jeton = suivi.radioALire();
  suivi.noterRadio(jeton, lecture('1.13.0'));
  suivi.fermer('daplink');
  assert.deepEqual(suivi.avertissements, ['pile-radio']);
  assert.equal(suivi.radioALire(), null);

  // The DAPLink and the radio stack are now the pinned ones, same connection.
  carte.reponse = DAPLINK_EPINGLE;
  carte.lireReponseVersionDaplink = async () => {
    carte.lectures += 1;
    return DAPLINK_EPINGLE;
  };
  await relireConnexion(suivi, carte);
  assert.equal(carte.lectures, 2);
  assert.deepEqual(suivi.avertissements, []);
  assert.equal(suivi.etat.connectee, true);
  assert.equal(suivi.etat.fermes.length, 0);
  // The radio is read again at the next Essayer or Envoyer.
  assert.notEqual(suivi.radioALire(), null);

  // A board gone meanwhile: nothing is read.
  carte.etat = { connectee: false };
  await relireConnexion(suivi, carte);
  assert.equal(carte.lectures, 2);
  assert.equal(suivi.etat.connectee, false);
});

// The preparation of one board of a series, without DOM: bilan, then DAPLink,
// radio stack, MicroPython and revision code, in this order (conception « Préparer
// les cartes »). The screen (Preparer.jsx) gives the board, asks the questions and
// shows what changer() tells; the series (serie.mjs) keeps the outcome.
//
// Rules:
// - a serial number that is not a STeaMi's (estSteami) is refused: nothing is
//   done, and it does not enter the series;
// - the DAPLink first, and nothing else while it is not the pinned one (no way
//   to skip it): demander('daplink') waits for the guided steps and the
//   reconnection by the screen. The same board back: new bilan. Another board:
//   the first one stays « inachevée : DAPLink » (carteBranchee does it) and
//   the new one is prepared as a new board;
// - a FUS read by MicroPython that the parcours would refuse: set aside, with
//   nothing done (0.5, 1.0, 1.1: DapLink-EasyFlash);
// - the radio stack whenever it is not the pinned one: behind, other, newer
//   (the parcours installs the pinned one), or unknown (MicroPython absent,
//   silent, or without stm.rfcore_fw_version: the parcours reads it through
//   the operator and does nothing if it is up to date). Ready only on fin 'fini'
//   or 'a-jour', never on etat.etape 'fini' (the end 'sans-reponse' sets it
//   too); any other end is a failure with the message of the parcours;
// - MicroPython when it is not the pinned one, and always after the radio
//   stack step (the operator erases it); then its version is read back;
// - the revision code, by MicroPython: written on a V1c without one only
//   (revision.mjs). Whatever else is found, the board is ready, with a note, unless
//   settings of its zone are still to be put back (failure);
// - the drivers of the V1a and V1b boards last, once the pinned firmware no longer
//   holds them (deps.pilotes): the board is asked its revision (repl.estV1ab), and
//   on a V1a or V1b the missing files are installed. « Sans objet » otherwise, the
//   board asked nothing when no driver is served. A failure (network, writing) is
//   a failure of the board, which a new preparation resumes;
// - the versions « après » are only the ones read after a step: a step that
//   failed leaves its component (and MicroPython, erased by the operator or
//   by the flash) unknown (null);
// - abandon() true (the screen was left): the run stops at the next step,
//   the board « inachevée ».
import { decisionFus } from '@steamicc/board-connection/pile-radio-logique';
import { decisionRadio, lireRadio } from '@steamicc/board-connection/radio-repl';
import {
  decisionFirmware,
  decisionMiseAJour,
} from '@steamicc/board-connection/micropython-logique';
import { estSteami } from '@steamicc/board-connection/daplink';
import { installerDependances } from '@steamicc/board-connection/dependances';
import { TEXTES } from '../textes/fr.mjs';
import { configurerRevision } from './revision.mjs';
import { ETAPES } from './serie.mjs';

// The id under which the board shows the errors of this screen.
export const ID_PREPARER = 'preparer';

// Time given to the reading of the radio by MicroPython, and to MicroPython
// to answer after its installation (attempts of interrompre, ms between).
// essaisBilan, pauseBilan: the same for the first reading of the board. Its
// connection has just restarted it (DELAIS_DEROULEMENT.demarrage of the
// package), and MicroPython ignores Ctrl-C while it starts: a single attempt
// read up-to-date boards as « non trouvé », then erased them to install
// MicroPython again (micropython-steami-editor#281). Each attempt without an
// answer lasts about 1.6 s: four of them cover the 6 s of « Essayer ».
export const DELAIS_PREPARATION = Object.freeze({
  radio: 3000,
  relectureDaplink: 500,
  essaisMicroPython: 10,
  pauseMicroPython: 1000,
  essaisBilan: 4,
  pauseBilan: 100,
});

// { numero, date } of the command 0x9F -> « 2026-11-29.5 », null if unknown.
export function texteDaplink(version) {
  if (!version) return null;
  const d = String(version.date);
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}.${version.numero}`;
}

const texteFus = ({ majeur, mineur, sous }) => `${majeur}.${mineur}.${sous}`;

function raisonFus(fus) {
  if (!fus) return TEXTES.raisonFusInconnu('?');
  return decisionFus(fus) === 'ancien'
    ? TEXTES.raisonFusAncien(texteFus(fus))
    : TEXTES.raisonFusInconnu(texteFus(fus));
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// The radio read by MicroPython, null when it cannot be (or past the delay:
// the reading is stopped, the REPL is freed).
async function lireRadioLimitee(repl, delai) {
  const EXPIRE = Symbol('expire');
  let minuterie = null;
  const expire = new Promise((r) => {
    minuterie = setTimeout(() => r(EXPIRE), delai);
  });
  try {
    const lue = lireRadio(repl);
    const resultat = await Promise.race([lue, expire]);
    if (resultat !== EXPIRE) return resultat;
    lue.catch(() => {});
    await repl.arreter().catch(() => {});
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(minuterie);
  }
}

// MicroPython: { present, version } (version null without steami.version).
// essais: attempts of interrompre while the board does not answer, pause (ms)
// between them; they stop once the board is gone.
async function lireMicroPython(repl, { essais = 1, pause = 0, attendre = dormir, carte } = {}) {
  for (let essai = 1; ; essai++) {
    try {
      if (await repl.interrompre()) break;
    } catch {
      return { present: false, version: null };
    }
    if (essai >= essais || (carte && !carte.etat.connectee)) {
      return { present: false, version: null };
    }
    await attendre(pause);
  }
  try {
    return { present: true, version: await repl.lireVersion() };
  } catch {
    return { present: true, version: null };
  }
}

// deps:
// - carte: the shared connection (etat, numeroSerie, lireVersionDaplink,
//   flasherFirmware), given as it is to the radio stack parcours (it flashes
//   the operator and the installation .hex with it);
// - installerFirmware(id, url): installs MicroPython, carte.flasherFirmware
//   by default (the editor gives the one that checks the sha256 of the
//   pinned firmware, firmware.mjs);
// - repl(): the REPL of the current connection (another board, another REPL);
// - pilotes: null when the pinned firmware holds the drivers, otherwise
//   async () => the `dependances` of the drivers (bibliotheques.mjs), read from
//   the index of the site;
// - epingles: { daplink: { release, numero, date }, pile: { version,
//   secteurs }, micropython: { version, url } };
// - parcoursPile: creerParcoursPile() of the screen; depsPile: the deps of
//   its verifier (urls, ...), completed here with carte, automatique: true
//   (the start of the series is the only confirmation), forcer, libelles;
// - serie: creerSerie() (serie.mjs);
// - copiesZone: creerCopiesZone() (copiesZone.mjs);
// - demander(type, donnees): a question of the screen, its answer.
//   'deja-preparee' ('recommencer' or anything else), 'daplink' (the guided
//   steps: 'reconnectee' once the screen connected a board again, anything
//   else ends the board as unfinished);
// - changer(vue): what the screen shows of the board (see vueInitiale);
// - forcer: development flag, the radio step and its install even when up to
//   date (localStorage 'steami-pile-radio-forcer', see Preparer.jsx);
// - abandon(): true once the screen is left (optional);
// - attendre(ms), delais: injectable.
// Gives { numeroSerie, resultat, raison, etape, versionsApres }: resultat of
// the series ('prete', 'inachevee', 'a-mettre-de-cote', 'echec') or
// 'refusee' (not a STeaMi), 'deja-preparee' (left as it is).
export async function preparerCarte(deps) {
  let numero = deps.carte.numeroSerie;
  for (;;) {
    const fin = await preparerUne(numero, deps);
    if (fin.autre === undefined) return fin;
    numero = fin.autre;
  }
}

const LIGNES_VIDES = Object.freeze({
  daplink: { etat: 'attente', version: null },
  pile: { etat: 'attente', version: null },
  micropython: { etat: 'attente', version: null },
  revision: { etat: 'attente', version: null },
  pilotes: { etat: 'attente', version: null },
});

// The view of a board. etape: 'bilan', 'daplink', 'pile', 'micropython',
// 'revision', 'pilotes', 'fini'; installation: the board must not be unplugged.
export function vueInitiale(numeroSerie = null) {
  return {
    numeroSerie,
    etape: 'bilan',
    lignes: LIGNES_VIDES,
    installation: false,
    release: null,
    resultat: null,
    raison: null,
    // The line of a board already in the summary, resumed.
    deja: null,
  };
}

async function preparerUne(numero, deps) {
  const { carte, serie, epingles, demander } = deps;
  const delais = { ...DELAIS_PREPARATION, ...deps.delais };
  const attendre = deps.attendre ?? dormir;
  let vue = vueInitiale(numero);
  const changer = (partie) => {
    vue = { ...vue, ...partie };
    deps.changer?.(vue);
  };
  const ligne = (nom, partie) => changer({ lignes: { ...vue.lignes, [nom]: partie } });

  // The steps that installed something (the summary says « réinstallée »
  // for a version installed again).
  const installees = [];
  // The outcome, kept in the series (except for a board refused or kept).
  const finir = (resultat, { raison = null, etape = null, versionsApres = null } = {}) => {
    if (!['refusee', 'deja-preparee'].includes(resultat)) {
      serie.noterResultat(numero, { resultat, raison, versionsApres, installees });
    }
    changer({ etape: 'fini', installation: false, resultat, raison });
    return { numeroSerie: numero, resultat, raison, etape, versionsApres };
  };

  if (!estSteami(numero)) {
    // The board in progress, if any, was left for this one.
    if (serie.etat.enCours) serie.carteQuittee(serie.etat.enCours);
    changer({ etape: 'fini', resultat: 'refusee', raison: TEXTES.carteNonSteami });
    return {
      numeroSerie: numero,
      resultat: 'refusee',
      raison: TEXTES.carteNonSteami,
      etape: null,
      versionsApres: null,
    };
  }

  // A board already in the summary (échec, à mettre de côté, inachevée) is
  // resumed, and the screen says so.
  const ancienne = serie.etat.cartes.find((l) => l.numeroSerie === numero);
  const deja =
    ancienne && ancienne.resultat !== 'prete' && ancienne.resultat !== null
      ? { ...ancienne }
      : null;
  if (deja) changer({ deja });
  if (serie.carteBranchee(numero) === 'deja-preparee') {
    // What the summary knows of it (« prête »), rather than lines « à vérifier ». The
    // board is not read again: it may have changed since (MicroPython erased).
    const lignes = {};
    for (const nom of ETAPES) {
      lignes[nom] = { etat: 'retenu', version: ancienne?.apres?.[nom] ?? null };
    }
    // Not read, or told, at its preparation (a series of an older editor has no code).
    if (!lignes.revision.version) lignes.revision.etat = 'non-lue';
    if (!lignes.pilotes.version) lignes.pilotes.etat = 'non-lue';
    else if (ancienne.raison) lignes.revision.etat = 'signalee';
    changer({ etape: 'question', lignes });
    if ((await demander('deja-preparee', { numeroSerie: numero })) !== 'recommencer') {
      changer({ etape: 'fini', resultat: 'deja-preparee' });
      return { numeroSerie: numero, resultat: 'deja-preparee', raison: null, etape: null };
    }
    serie.recommencer(numero);
  }

  const perdue = (etape) => finir('inachevee', { etape });
  const abandonne = () => deps.abandon?.() === true;

  // 1. Bilan, and the DAPLink until it is the pinned one.
  let bilan;
  for (;;) {
    changer({ etape: 'bilan', lignes: LIGNES_VIDES, release: null });
    bilan = await faireBilan(deps, delais, ligne);
    if (!carte.etat.connectee || abandonne()) return perdue(null);
    // The versions before: the first ones seen are kept (a board back after
    // its DAPLink, or resumed later).
    const avant = serie.etat.cartes.find((l) => l.numeroSerie === numero)?.avant ?? {};
    serie.noterBilan(numero, {
      ...avant,
      daplink: avant.daplink ?? bilan.daplink.version,
      pile: avant.pile ?? bilan.pile.version,
      micropython:
        avant.micropython ??
        (bilan.micropython.present ? bilan.micropython.version : TEXTES.versionAbsente),
    });
    if (!epingles.daplink) {
      return finir('echec', { raison: TEXTES.raisonDaplinkEpingle, etape: 'daplink' });
    }
    if (bilan.daplink.decision === 'a-jour') break;

    serie.noterEtape(numero, 'daplink');
    ligne('pile', { ...vue.lignes.pile, etat: 'bloque' });
    ligne('micropython', { ...vue.lignes.micropython, etat: 'bloque' });
    ligne('revision', { ...vue.lignes.revision, etat: 'bloque' });
    ligne('pilotes', { ...vue.lignes.pilotes, etat: 'bloque' });
    changer({ etape: 'daplink', release: epingles.daplink.release });
    const reponse = await demander('daplink', {
      numeroSerie: numero,
      release: epingles.daplink.release,
    });
    if (reponse !== 'reconnectee' || !carte.etat.connectee) return perdue('daplink');
    const nouveau = carte.numeroSerie;
    // Another board: carteBranchee leaves this one unfinished at its step.
    if (nouveau !== numero) return { autre: nouveau };
  }

  if (!epingles.pile) {
    return finir('echec', { raison: TEXTES.raisonPileEpingle, etape: 'pile' });
  }

  // 2. A FUS the parcours would refuse, known from MicroPython: set aside.
  if (['fus-ancien', 'fus-inconnu'].includes(bilan.pile.decision)) {
    ligne('pile', { ...vue.lignes.pile, etat: 'de-cote' });
    return finir('a-mettre-de-cote', {
      raison: raisonFus(bilan.pile.lecture.fus),
      etape: 'pile',
      versionsApres: { ...versionsDuBilan(bilan) },
    });
  }

  // 3. The radio stack.
  const versionsApres = versionsDuBilan(bilan);
  // Anything but the pinned stack (newer ones included), or unknown: the
  // parcours reads it again and decides.
  const pileAFaire = deps.forcer === true || bilan.pile.decision !== 'a-jour';
  if (pileAFaire) {
    if (abandonne()) return perdue('pile');
    serie.noterEtape(numero, 'pile');
    ligne('pile', { ...vue.lignes.pile, etat: 'en-cours' });
    changer({ etape: 'pile', installation: true });
    // Without MicroPython, the stack is read by the parcours, before it
    // changes anything: the version before, as soon as it is known.
    const pileLue = (version) => {
      const carteSerie = serie.etat.cartes.find((l) => l.numeroSerie === numero);
      if (!version || !carteSerie || carteSerie.avant.pile) return;
      serie.noterBilan(numero, { ...carteSerie.avant, pile: version });
      if (vue.lignes.pile.etat === 'en-cours' && !vue.lignes.pile.version) {
        ligne('pile', { ...vue.lignes.pile, version });
      }
    };
    const issue = await installerPile(deps, pileLue);
    changer({ installation: false });
    if (issue.perdue) return perdue('pile');
    if (issue.installee) installees.push('pile');
    // Only what the parcours read; MicroPython is gone once the operator is
    // flashed.
    versionsApres.pile = issue.version;
    if (issue.operateur) versionsApres.micropython = null;
    if (issue.resultat) {
      ligne('pile', {
        etat: issue.resultat === 'echec' ? 'echec' : 'de-cote',
        version: issue.version,
      });
      return finir(issue.resultat, { raison: issue.raison, etape: 'pile', versionsApres });
    }
    ligne('pile', { etat: issue.installee ? 'fait' : 'a-jour', version: versionsApres.pile });
  }

  // 4. MicroPython: not the pinned one, or erased by the radio stack step.
  const attendue = epingles.micropython.version;
  if (pileAFaire || bilan.micropython.decision !== 'a-jour') {
    if (abandonne()) return perdue('micropython');
    serie.noterEtape(numero, 'micropython');
    // The flash erases the board first: unknown until read back.
    versionsApres.micropython = null;
    ligne('micropython', { ...vue.lignes.micropython, etat: 'en-cours' });
    changer({ etape: 'micropython', installation: true });
    let reussi = false;
    let erreur = null;
    try {
      const installer = deps.installerFirmware ?? ((id, url) => carte.flasherFirmware(id, url));
      reussi = await installer(ID_PREPARER, epingles.micropython.url);
    } catch (err) {
      erreur = err?.message ?? null;
    }
    if (!reussi) {
      changer({ installation: false });
      if (!carte.etat.connectee) return perdue('micropython');
      ligne('micropython', { ...vue.lignes.micropython, etat: 'echec' });
      return finir('echec', {
        raison: erreur ?? carte.etat.erreur ?? TEXTES.raisonMicroPython,
        etape: 'micropython',
        versionsApres,
      });
    }
    // Back on its banner: the first start of a new firmware formats /flash.
    let version = null;
    for (let essai = 0; essai < delais.essaisMicroPython; essai++) {
      if (!carte.etat.connectee) break;
      const lu = await lireMicroPython(deps.repl());
      if (lu.present) {
        version = lu.version;
        break;
      }
      await attendre(delais.pauseMicroPython);
    }
    changer({ installation: false });
    if (version !== attendue) {
      if (!carte.etat.connectee) return perdue('micropython');
      ligne('micropython', { ...vue.lignes.micropython, etat: 'echec' });
      return finir('echec', {
        raison: TEXTES.raisonMicroPythonMuet,
        etape: 'micropython',
        versionsApres,
      });
    }
    versionsApres.micropython = version;
    installees.push('micropython');
    ligne('micropython', { etat: 'fait', version });
  }

  // 5. The revision code, in the configuration zone of the DAPLink.
  if (abandonne()) return perdue('revision');
  serie.noterEtape(numero, 'revision');
  ligne('revision', { etat: 'lecture', version: null });
  changer({ etape: 'revision' });
  const carteSerie = serie.etat.cartes.find((l) => l.numeroSerie === numero);
  const revision = await configurerRevision(deps.repl(), {
    copies: deps.copiesZone(numero),
    abandonne,
    surPerte: (fn) =>
      carte.abonner(() => {
        if (!carte.etat.connectee) fn();
      }),
    delais: delais.revision,
    surEcriture() {
      ligne('revision', { etat: 'ecriture', version: null });
      changer({ installation: true });
    },
  });
  changer({ installation: false });
  if (revision.avant && !carteSerie?.avant.revision) {
    serie.noterBilan(numero, { ...carteSerie?.avant, revision: revision.avant });
  }
  if (!carte.etat.connectee || revision.abandon) return perdue('revision');
  if (revision.echec) {
    ligne('revision', { etat: 'echec', version: null });
    return finir('echec', { raison: TEXTES.raisonRevision, etape: 'revision', versionsApres });
  }
  versionsApres.revision = revision.apres;
  if (revision.ecrite) installees.push('revision');
  ligne('revision', {
    etat: revision.note ? 'signalee' : revision.ecrite ? 'ecrite' : 'a-jour',
    version: revision.apres,
  });

  // 6. The drivers of the V1a and V1b boards.
  const pilotes = await installerPilotes(deps, { numero, ligne, changer, abandonne });
  if (pilotes.perdue) return perdue('pilotes');
  const carteFinale = serie.etat.cartes.find((l) => l.numeroSerie === numero);
  if (pilotes.avant !== undefined && !carteFinale?.avant.pilotes) {
    serie.noterBilan(numero, { ...carteFinale?.avant, pilotes: pilotes.avant });
  }
  if (pilotes.echec) {
    return finir('echec', { raison: pilotes.echec, etape: 'pilotes', versionsApres });
  }
  versionsApres.pilotes = pilotes.apres;
  if (pilotes.installes) installees.push('pilotes');
  return finir('prete', { raison: revision.note, versionsApres });
}

// The step of the drivers: { avant, apres, installes } (the versions are the
// release of the firmware, or « sans objet »), { echec: raison } or { perdue }.
async function installerPilotes(deps, { numero, ligne, changer, abandonne }) {
  const { carte, serie, epingles } = deps;
  const sansObjet = () => {
    ligne('pilotes', { etat: 'sans-objet', version: null });
    return { avant: TEXTES.pilotesSansObjet, apres: TEXTES.pilotesSansObjet };
  };
  if (!deps.pilotes) return sansObjet();
  if (abandonne()) return { perdue: true };
  serie.noterEtape(numero, 'pilotes');
  ligne('pilotes', { etat: 'lecture', version: null });
  changer({ etape: 'pilotes' });
  const repl = deps.repl();
  let v1ab;
  try {
    v1ab = await repl.estV1ab();
  } catch (err) {
    if (!carte.etat.connectee) return { perdue: true };
    ligne('pilotes', { etat: 'echec', version: null });
    return { echec: TEXTES.raisonPilotes(err?.message ?? TEXTES.raisonInattendue) };
  }
  // A V1c, or a firmware without is_v1ab (it has the drivers).
  if (v1ab !== true) return sansObjet();
  const version = epingles.micropython.version;
  const continuer = () => carte.etat.connectee && !abandonne();
  let issue;
  try {
    const liste = await deps.pilotes();
    issue = await installerDependances(repl, liste, {
      continuer,
      surEtape() {
        ligne('pilotes', { etat: 'en-cours', version: null });
      },
      surEcriture() {
        changer({ installation: true });
      },
    });
  } catch (err) {
    changer({ installation: false });
    if (!carte.etat.connectee) return { perdue: true };
    ligne('pilotes', { etat: 'echec', version: null });
    return { echec: TEXTES.raisonPilotes(err?.message ?? TEXTES.raisonInattendue) };
  }
  changer({ installation: false });
  if (issue === 'arrete') return { perdue: true };
  const installes = issue === 'installees';
  ligne('pilotes', { etat: installes ? 'installes' : 'a-jour', version });
  return { avant: installes ? TEXTES.versionAbsente : version, apres: version, installes };
}

const versionsDuBilan = (bilan) => ({
  daplink: bilan.daplink.version,
  pile: bilan.pile.version,
  micropython: bilan.micropython.version,
  revision: null,
  pilotes: null,
});

// Reads the DAPLink, MicroPython and, through it, the radio; nothing is
// changed on the board. Each line of the view follows.
async function faireBilan(deps, delais, ligne) {
  const { carte, epingles } = deps;
  ligne('daplink', { etat: 'lecture', version: null });
  let versionDaplink = await carte.lireVersionDaplink();
  // Unreadable just after the connection, maybe: read once more before
  // sending the teacher through the MAINTENANCE steps.
  if (!versionDaplink && carte.etat.connectee) {
    await (deps.attendre ?? dormir)(delais.relectureDaplink);
    versionDaplink = await carte.lireVersionDaplink();
  }
  const daplink = {
    version: texteDaplink(versionDaplink),
    decision: epingles.daplink ? decisionMiseAJour(versionDaplink, epingles.daplink) : null,
  };
  ligne('daplink', {
    etat: daplink.decision === 'a-jour' ? 'a-jour' : 'a-mettre-a-jour',
    version: daplink.version,
  });

  ligne('micropython', { etat: 'lecture', version: null });
  const repl = deps.repl();
  const mp = await lireMicroPython(repl, {
    essais: delais.essaisBilan,
    pause: delais.pauseBilan,
    attendre: deps.attendre ?? dormir,
    carte: deps.carte,
  });
  const decisionMp = decisionFirmware(
    { micropython: mp.present, version: mp.version },
    epingles.micropython.version,
  );
  const micropython = { present: mp.present, version: mp.version, decision: decisionMp };
  ligne(
    'micropython',
    mp.present
      ? { etat: decisionMp === 'a-jour' ? 'a-jour' : 'a-mettre-a-jour', version: mp.version }
      : { etat: 'a-installer', version: TEXTES.versionAbsente },
  );

  // Without MicroPython, the radio is read by the parcours, at its step.
  const lecture = mp.present ? await lireRadioLimitee(repl, delais.radio) : null;
  const pile = {
    lecture,
    version: lecture?.pile.version ?? null,
    decision: decisionRadio(lecture, epingles.pile ?? null),
  };
  const etatsPile = {
    'a-jour': 'a-jour',
    'a-installer': 'a-mettre-a-jour',
    'fus-ancien': 'de-cote',
    'fus-inconnu': 'de-cote',
  };
  // Only the pinned stack is « à jour »; any other one read is to install.
  ligne('pile', {
    etat: lecture === null ? 'inconnu' : (etatsPile[pile.decision] ?? 'a-mettre-a-jour'),
    version: pile.version,
  });
  return { daplink, micropython, pile };
}

// The reasons of the parcours for a board that left before DELETE, the radio stack
// untouched. 'transfert': a command failed before the board was known to be gone.
const PERDUE_AVANT = new Set(['carte-perdue', 'connexion', 'transfert']);

// The texts of the package keep the straight apostrophes of the wiki; the
// editor shows its own (between two letters only).
const apostrophes = (texte) =>
  typeof texte === 'string' ? texte.replace(/(?<=\p{L})'(?=\p{L})/gu, '’') : texte;

// A message of the connection (package, written for the wiki's « Essayer sur
// la carte ») shown on this screen: with the button of this screen (action),
// and the apostrophes of the editor.
export function messageConnexion(texte, action) {
  if (typeof texte !== 'string') return texte;
  return apostrophes(texte.replaceAll('« Essayer sur la carte »', `« ${action} »`));
}

// Runs the radio stack parcours of the package. A DAPLink question cannot
// come (the DAPLink is the pinned one here): if it does, it is answered
// « annuler » rather than left waiting. Gives { installee, version,
// operateur } or { resultat, raison, version, operateur }: version, the stack
// read by the parcours (null when it is not known, after DELETE for
// instance); operateur, the board's program was replaced (anything but a
// refusal before the parcours started). { perdue: true }: the board left
// before DELETE, nothing erased: « inachevée » at the radio stack.
async function installerPile(deps, pileLue = () => {}) {
  const { parcoursPile, carte } = deps;
  const desabonner = parcoursPile.abonner((etat) => {
    pileLue(etat.versions?.pile?.version ?? null);
    if (etat.encart?.type === 'daplink') parcoursPile.confirmer('annuler');
  });
  let fin;
  let cause;
  try {
    ({ fin, raison: cause } = await parcoursPile.verifier(ID_PREPARER, {
      ...deps.depsPile,
      carte,
      automatique: true,
      forcer: deps.forcer === true,
      libelles: TEXTES.libellesPile,
    }));
  } finally {
    desabonner();
  }
  const etat = parcoursPile.etat;
  const operateur = fin !== 'occupe';
  const lue = etat.versions?.pile?.version ?? null;
  // Refused at once (« occupe »): the state is the one of the last run, maybe
  // of another board.
  if (operateur) pileLue(lue);
  if (fin === 'fini') return { installee: true, version: etat.versions?.relue ?? null, operateur };
  if (fin === 'a-jour') return { installee: false, version: lue, operateur };
  if (fin === 'fus') {
    // Read, and refused before anything was erased.
    return {
      resultat: 'a-mettre-de-cote',
      raison: raisonFus(etat.versions?.fus),
      version: lue,
      operateur,
    };
  }
  if (!carte.etat.connectee && PERDUE_AVANT.has(cause)) {
    return { perdue: true, version: null, operateur };
  }
  // 'occupe': refused before anything, its state is the one of the last run.
  const raison =
    fin === 'occupe'
      ? TEXTES.raisonPileOccupee
      : apostrophes(etat.erreur ?? etat.message ?? TEXTES.raisonPile);
  return { resultat: 'echec', raison, version: null, operateur };
}

// The pill of the header: during the radio stack step, the board is being
// flashed (operator, stack) or waits for the FUS, whatever its state says;
// otherwise the state of the board. statut: statutBandeau.
export function pastillePreparation(vue, statut) {
  if (vue?.etape === 'pile' && vue.installation) {
    return { classe: 'televersement', texte: TEXTES.installationPile };
  }
  return { classe: statut, texte: TEXTES.etatsCarte[statut] };
}

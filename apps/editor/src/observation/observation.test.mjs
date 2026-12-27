// The observation of a line, with the real sequence of the board connection package
// (essayerProjet, travaillerSurCarte) over a fake board and a fake REPL, which answers
// the three commands of an observation as the board does.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ETAT_INITIAL } from '@steamicc/board-connection/carte';
import { creerSession } from '@steamicc/board-connection/deroulement';
import lecture from '../bus/captures/lecture-v1c.json' with { type: 'json' };
import lumiere from '../bus/captures/jacdac-lecture-v1c.json' with { type: 'json' };
import milieu from '../bus/captures/jacdac-milieu-v1c.json' with { type: 'json' };
import { direObservation } from '../analyseur/direObservation.mjs';
import { trame } from '../simulateur/puces/ligneJacdac.mjs';
import { TEXTES_BUS } from '../textes/bus.fr.mjs';
import { decoderSpi } from '../bus/spi.mjs';
import spiDeux from '../bus/captures/spi-deux-v1c.json' with { type: 'json' };
import { arreterEssai, dependancesEssai, essayerProjet } from '../carte/essai.mjs';
import { SCRIPT_FIN, scriptInstallation } from './carte.mjs';
import { marquer } from './marques.mjs';
import { creerObservation } from './observation.mjs';

const CODE = `from steami import Temperature
from time import sleep
t = Temperature()

while True:
    v = t.read()
    print(v)
`;
const PROJET = { id: 'p1', nom: 'T', fichiers: [{ nom: 'main.py', contenu: CODE }] };
const MARQUEE = marquer(CODE, [6]);
const INSTALLATION = scriptInstallation({ steami: true, noms: 1 });
const INSTALLATION_SERIE = scriptInstallation({ steami: true, noms: 1, bus: 'serie' });

const message = (objet) => `\x1e${JSON.stringify(objet)}\r\n`;

// The messages of one capture, as the board prints them.
function capture(passage, { suites = lecture.suites, ligne = 6, ...entete } = {}) {
  const octets = [];
  let points = 0;
  for (const [niveau, duree] of suites) {
    points += duree;
    for (let reste = duree; reste > 0; reste -= 16383) {
      const mot = (niveau << 14) | Math.min(reste, 16383);
      octets.push(mot & 255, mot >> 8);
    }
  }
  const messages = [
    {
      ...{ type: 'capture', ligne, passage, f: lecture.frequence, n: points },
      ...{ us: Math.round((points * 1e6) / lecture.frequence), pleine: 0, defaut: 0 },
      ...entete,
    },
  ];
  for (let i = 0; i < octets.length; i += 240) {
    const d = Buffer.from(octets.slice(i, i + 240)).toString('base64');
    messages.push({ type: 'suites', d });
  }
  messages.push({ type: 'capture_fin', k: octets.length / 2 });
  return messages.map(message).join('');
}
const fin = (passages) => message({ type: 'fin', passages });
const PRET = message({ type: 'pret', n: 50000 });

// What the fake REPL does of each command. programme: { sortie: [texts], erreur, arret }:
// arret, it runs until arreter(). installation and apres: the text they print.
function preparer({
  installation = PRET,
  programme = {},
  apres = fin(3),
  surInstallation,
  surFin,
} = {}) {
  const recus = [];
  // How long the commands of the observation may be silent.
  const silences = [];
  let enCours = null;
  let arretes = false;
  const repl = {
    async interrompre() {
      return true;
    },
    async lireVersion() {
      return 'v0.74.0';
    },
    async arreter() {
      arretes = true;
      enCours?.({ erreur: null, arrete: true });
      return true;
    },
    async ecrireFichierRam() {},
    async executer(code, { surSortie, interne = false, silenceMax, attendreEncore } = {}) {
      recus.push(code);
      // The installation alone defines the mark.
      if (code.includes('builtins._steami_pt = ')) {
        silences.push(silenceMax);
        surSortie?.(installation);
        return (await surInstallation?.(attendreEncore)) ?? { erreur: null, arrete: false };
      }
      if (code === SCRIPT_FIN) {
        silences.push(silenceMax);
        surSortie?.(apres);
        return (await surFin?.(attendreEncore)) ?? { erreur: null, arrete: false };
      }
      assert.equal(interne, false, 'the program of the pupil');
      assert.equal(silenceMax, undefined, 'the program of the pupil may be silent');
      for (const texte of programme.sortie ?? []) surSortie(texte);
      if (programme.arret && !arretes) return new Promise((resoudre) => (enCours = resoudre));
      return { erreur: programme.erreur ?? null, arrete: false };
    },
  };
  const carte = {
    etat: { ...ETAT_INITIAL, connectee: true },
    async redemarrer() {},
    ecouterSerie: () => () => {},
  };
  const session = creerSession({ planifier: (fn) => fn() });
  const dependances = {
    ...dependancesEssai({
      carte,
      session,
      creerRepl: () => repl,
      version: 'v0.74.0',
      urls: { dapjs: '/dap.js', firmware: '/f.bin' },
    }),
    delais: { demarrage: 20, relance: 1, redemarrage: 20, programme: 0 },
  };
  const changements = [];
  const observation = creerObservation({ surChangement: () => changements.push(observation.etat) });
  const essayer = (projet = PROJET, ligne = 6) =>
    essayerProjet(projet, dependances, { observation, ligne });
  return { recus, silences, repl, session, dependances, observation, changements, essayer };
}

// Until the fake program runs.
const lance = async (recus, code = MARQUEE) => {
  while (!recus.includes(code)) await new Promise(setImmediate);
};

test('without an observation, the board gets main.py as it is, in one command', async () => {
  const b = preparer({ programme: { sortie: ['a\r\n'] } });
  await essayerProjet(PROJET, b.dependances);
  assert.deepEqual(b.recus, [CODE]);
  await essayerProjet(PROJET, b.dependances, { observation: b.observation });
  assert.deepEqual(b.recus, [CODE, CODE]);
  assert.equal(b.observation.etat, null);
});

test('with one: installation, marked source, end, and only the output of the pupil', async () => {
  const b = preparer({
    installation: `[STeaMi] Board\r\n${PRET}`,
    programme: { sortie: ['21.5\r\n', capture(1), '22\r\n'] },
  });
  const r = await b.essayer();
  assert.equal(r.fin, 'lance');
  assert.deepEqual(b.recus, [INSTALLATION, MARQUEE, SCRIPT_FIN]);
  assert.equal(b.session.etat.sortie, '[STeaMi] Board\r\n21.5\r\n22\r\n');
  const { etat } = b.observation;
  assert.equal(etat.phase, 'finie');
  assert.equal(etat.ligne, 6);
  assert.equal(etat.projet, 'p1');
  assert.equal(etat.passage, 1);
  assert.equal(etat.passages, 3);
  assert.equal(etat.probleme, null);
  assert.equal(etat.echanges.length, 9);
  assert.ok(etat.echanges.every((e) => e.pendant.ligne === 6 && e.pendant.passage === 1));
  assert.ok(b.changements.length > 2);
});

test('the line that was picked gives the next simple statement', async () => {
  const b = preparer({ programme: { sortie: [capture(1)] } });
  await b.essayer(PROJET, 5);
  assert.equal(b.recus[1], MARQUEE);
  assert.equal(b.observation.etat.ligne, 6);
});

test('a project that does not import steami does not begin the board', async () => {
  const b = preparer();
  await b.essayer({ ...PROJET, fichiers: [{ nom: 'main.py', contenu: 'a = 1\n' }] }, 1);
  assert.equal(b.recus[0], scriptInstallation({ steami: false, noms: 1 }));
});

test('a program in error: the end still leaves, the trace is that of the pupil', async () => {
  const trace =
    'Traceback (most recent call last):\r\n  File "<stdin>", line 6, in <module>\r\nOSError: [Errno 19] ENODEV\r\n';
  const b = preparer({ programme: { erreur: trace }, apres: capture(1) + fin(1) });
  const r = await b.essayer();
  assert.equal(r.fin, 'erreur-python');
  assert.equal(b.recus.at(-1), SCRIPT_FIN);
  assert.equal(b.session.etat.traceback, trace);
  assert.equal(b.observation.etat.echanges.length, 9);
  assert.equal(b.observation.etat.probleme, null);
});

test('the lines of the observer are taken out of the traces', async () => {
  const b = preparer({
    programme: {
      sortie: ['x\r\n  Fi', 'le "_obs", li', 'ne 40, in marque\r\n  Fin\r\n'],
      erreur:
        'Traceback (most recent call last):\r\n  File "<stdin>", line 6, in <module>\r\n  File "_obs", line 120, in marque\r\n  File "_obs", line 90, in envoyer\r\nKeyboardInterrupt: \r\n',
    },
  });
  await b.essayer();
  assert.equal(b.session.etat.sortie, 'x\r\n  Fin\r\n');
  assert.equal(
    b.session.etat.traceback,
    'Traceback (most recent call last):\r\n  File "<stdin>", line 6, in <module>\r\nKeyboardInterrupt: \r\n',
  );
});

test('passage 2 takes the place of passage 1', async () => {
  const b = preparer({ programme: { sortie: [capture(1), capture(2)] } });
  await b.essayer();
  assert.equal(b.observation.etat.passage, 2);
  assert.equal(b.observation.etat.echanges.length, 9);
});

test('a program without an end shows passage 1 while it runs', async () => {
  const b = preparer({ programme: { sortie: [capture(1)], arret: true } });
  const essai = b.essayer();
  await lance(b.recus);
  assert.equal(b.observation.etat.phase, 'recue');
  assert.equal(b.observation.etat.passage, 1);
  await arreterEssai(b.session);
  await essai;
});

test('Arrêter in a message: a clean console, « arretee » without a whole capture', async () => {
  const b = preparer({ programme: { sortie: ['a\r\n', capture(1).slice(0, 200)], arret: true } });
  const essai = b.essayer();
  await lance(b.recus);
  await arreterEssai(b.session);
  await essai;
  assert.equal(b.session.etat.sortie, 'a\r\n');
  assert.equal(b.observation.etat.probleme, 'arretee');
  assert.equal(b.observation.etat.phase, 'finie');
  assert.ok(!b.recus.includes(SCRIPT_FIN), 'nothing after the reset of the board');
});

test('Arrêter after a whole capture keeps it', async () => {
  const b = preparer({
    programme: { sortie: [capture(1), capture(2).slice(0, 100)], arret: true },
  });
  const essai = b.essayer();
  await lance(b.recus);
  await arreterEssai(b.session);
  await essai;
  assert.equal(b.observation.etat.probleme, null);
  assert.equal(b.observation.etat.passage, 1);
  assert.equal(b.observation.etat.echanges.length, 9);
  assert.equal(b.session.etat.sortie, '');
});

test('Arrêter during the installation: the program does not leave', async () => {
  let repondre;
  const b = preparer({
    surInstallation: () => new Promise((resoudre) => (repondre = resoudre)),
  });
  const essai = b.essayer();
  await lance(b.recus, INSTALLATION);
  const arret = arreterEssai(b.session);
  repondre({ erreur: null, arrete: true });
  await arret;
  await essai;
  assert.deepEqual(b.recus, [INSTALLATION]);
  assert.equal(b.observation.etat.probleme, 'sans-capture');
});

test('the board restarted: by the program, or by its Reset button', async () => {
  const doux = preparer({ apres: message({ type: 'absent' }) });
  await doux.essayer();
  assert.equal(doux.observation.etat.probleme, 'redemarree');

  // reset.mjs forgets the run it followed.
  const dur = preparer({ programme: { arret: true } });
  const essai = dur.essayer();
  await lance(dur.recus);
  dur.session.retenir({ lancement: null });
  assert.equal(dur.observation.etat.probleme, 'redemarree');
  assert.equal(dur.observation.etat.phase, 'finie');
  await arreterEssai(dur.session);
  await essai;
  assert.equal(dur.observation.etat.probleme, 'redemarree');
});

test('a line never reached, a capture without any exchange', async () => {
  const jamais = preparer({ apres: fin(0) });
  await jamais.essayer();
  assert.equal(jamais.observation.etat.probleme, 'jamais');
  assert.equal(jamais.observation.etat.passages, 0);

  const vide = preparer({ programme: { sortie: [capture(1, { suites: [[3, 5000]] })] } });
  await vide.essayer();
  assert.equal(vide.observation.etat.probleme, 'vide');
});

test('a capture that cannot be trusted gives no exchange', async () => {
  for (const [entete, probleme] of [
    [{ defaut: 1 }, 'dma'],
    [{ defaut: 2 }, 'reglage'],
    [{ us: 100000 }, 'points'],
    [{ suites: [[1, 5000]] }, 'SDA'],
    [{ suites: [[2, 5000]] }, 'SCL'],
  ]) {
    const b = preparer({ programme: { sortie: [capture(1, entete)] } });
    await b.essayer();
    assert.equal(b.observation.etat.probleme, probleme);
    assert.deepEqual(b.observation.etat.echanges, [], probleme);
  }
});

test('not enough memory: for the observer, then for the program', async () => {
  const b = preparer({ installation: message({ type: 'memoire' }) });
  await b.essayer();
  assert.deepEqual(b.recus, [INSTALLATION, CODE]);
  assert.equal(b.observation.etat.probleme, 'memoire');

  const c = preparer({
    programme: {
      erreur: 'Traceback (most recent call last):\r\nMemoryError: memory allocation failed\r\n',
    },
    apres: fin(1),
  });
  await c.essayer();
  assert.equal(c.observation.etat.probleme, 'memoire');
});

test('the sending given up: the line was reached, no capture came', async () => {
  const b = preparer({ apres: fin(2) });
  await b.essayer();
  assert.equal(b.observation.etat.probleme, 'memoire');
});

test('what prevents the observation is said while the program runs', async () => {
  const b = preparer({
    installation: message({ type: 'memoire' }),
    programme: { arret: true },
  });
  const essai = b.essayer();
  await lance(b.recus, CODE);
  assert.equal(b.observation.etat.probleme, 'memoire');
  assert.equal(b.observation.etat.phase, 'attente');
  await arreterEssai(b.session);
  await essai;
  assert.equal(b.observation.etat.probleme, 'memoire');
});

test('an installation that fails or says nothing: the program runs as it is', async () => {
  for (const surInstallation of [
    () => Promise.reject(new Error('timeout')),
    () => ({ erreur: 'Traceback…', arrete: false }),
  ]) {
    const b = preparer({ installation: '', surInstallation, programme: { sortie: ['a\r\n'] } });
    const r = await b.essayer();
    assert.equal(r.fin, 'lance');
    assert.deepEqual(b.recus, [INSTALLATION, CODE]);
    assert.equal(b.session.etat.sortie, 'a\r\n');
    assert.equal(b.observation.etat.probleme, 'preparation');
  }
});

test('a failure of the end command does not change the result of the program', async () => {
  const b = preparer({ apres: '', surFin: () => Promise.reject(new Error('timeout')) });
  const r = await b.essayer();
  assert.equal(r.fin, 'lance');
  assert.equal(b.session.etat.erreur, null);
  assert.equal(b.observation.etat.probleme, 'perdue');
});

test('the installation and the end have a time limit, the program none', async () => {
  const b = preparer({ programme: { sortie: [capture(1)] } });
  await b.essayer();
  assert.deepEqual(b.silences, [10000, 10000]);
  // The board said that it was ready, then its start took too long: the observer is whole.
  const c = preparer({
    surInstallation: () => Promise.reject(new Error('timeout')),
    programme: { sortie: [capture(1)] },
  });
  await c.essayer();
  assert.deepEqual(c.recus, [INSTALLATION, MARQUEE, SCRIPT_FIN]);
  assert.equal(c.observation.etat.probleme, null);
  assert.equal(c.observation.etat.echanges.length, 9);
});

test('after a Reset, the main.py of the board may be silent for longer', async () => {
  for (const commande of ['surInstallation', 'surFin']) {
    const vus = [];
    const b = preparer({
      programme: { sortie: [capture(1)] },
      [commande]: (attendreEncore) => {
        vus.push(attendreEncore());
        // What reset.mjs does once the core has restarted.
        b.session.retenir({ message: null, erreur: null, lancement: null });
        vus.push(attendreEncore());
        return { erreur: null, arrete: true };
      },
    });
    await b.essayer();
    assert.deepEqual(vus, [false, true], commande);
    assert.equal(b.observation.etat.phase, 'finie');
  }
});

test('Arrêter during the end command: the error of the program is still told', async () => {
  let repondre;
  const erreur = 'Traceback (most recent call last):\r\n  File "<stdin>", line 6\r\nOSError: 5\r\n';
  const b = preparer({
    programme: { erreur },
    surFin: () => new Promise((resoudre) => (repondre = resoudre)),
  });
  const essai = b.essayer();
  await lance(b.recus, SCRIPT_FIN);
  // As on the board: the command ends first, then the reset is over.
  b.repl.arreter = async () => {
    repondre({ erreur: null, arrete: true });
    await essai;
    return true;
  };
  assert.equal(await arreterEssai(b.session), true);
  assert.equal(b.session.etat.traceback, erreur);
  assert.match(b.session.etat.message, /arrêté sur une erreur/);
  assert.equal(b.session.etat.messageDit.code, 'programme-erreur');
});

test('another observation, then Essayer: nothing is left of the one before', async () => {
  const b = preparer({ programme: { sortie: [capture(1)] } });
  await b.essayer();
  b.changements.length = 0;
  await b.essayer(PROJET, 7);
  assert.equal(b.changements[0].phase, 'attente');
  assert.deepEqual(b.changements[0].echanges, []);
  assert.equal(b.changements[0].capture, null);
  assert.equal(b.changements[0].ligne, 7);
  // Its capture is of another line: the fake board tells line 6.
  assert.deepEqual(b.observation.etat.echanges, []);
  b.recus.length = 0;
  await essayerProjet(PROJET, b.dependances, { observation: b.observation });
  assert.equal(b.observation.etat, null);
  assert.deepEqual(b.recus, [CODE]);
});

test('the name of the mark taken: nothing leaves', async () => {
  const b = preparer();
  const projet = {
    ...PROJET,
    fichiers: [...PROJET.fichiers, { nom: 'outils.py', contenu: '_steami_pt = 1\n' }],
  };
  const r = await b.essayer(projet);
  assert.equal(r.fin, 'nom-pris');
  assert.deepEqual(b.recus, []);
  assert.equal(b.observation.etat.probleme, 'nom');
});

test('a syntax error: the program leaves as it is, and tells its error', async () => {
  const faux = 'x = 1\nif x\n    pass\n';
  const trace = 'Traceback (most recent call last):\r\nSyntaxError: invalid syntax\r\n';
  const b = preparer({ programme: { erreur: trace } });
  const r = await b.essayer({ ...PROJET, fichiers: [{ nom: 'main.py', contenu: faux }] }, 1);
  assert.equal(r.fin, 'erreur-python');
  assert.deepEqual(b.recus, [faux]);
  assert.equal(b.session.etat.traceback, trace);
  assert.equal(b.observation.etat.probleme, 'refus');
});

test('a run that never starts leaves no observation', async () => {
  const b = preparer();
  b.repl.lireVersion = async () => {
    throw new Error('lost');
  };
  await b.essayer();
  assert.equal(b.observation.etat, null);
});

// An endless program that prints these texts, then is stopped. Its state before and after.
async function arrete(sortie) {
  const b = preparer({ programme: { sortie, arret: true } });
  const essai = b.essayer();
  await lance(b.recus);
  const pendant = b.observation.etat;
  await arreterEssai(b.session);
  await essai;
  return { pendant, apres: b.observation.etat, sortie: b.session.etat.sortie };
}

test('Arrêter without any capture begun: the line was perhaps not reached', async () => {
  const { apres } = await arrete(['a\r\n']);
  assert.equal(apres.probleme, 'sans-capture');
  assert.equal(apres.phase, 'finie');
});

// A capture whose second message the DAPLink cut.
const perdue = (passage) => {
  const [entete, suites, ...reste] = capture(passage).split(/(?<=\n)/);
  return `${entete}${suites.slice(0, 20)}<DAPLink:Overflow>\n${suites.slice(40)}${reste.join('')}`;
};

test('the capture of the first pass lost: that of the second one is shown', async () => {
  const b = preparer({ programme: { sortie: [perdue(1), capture(2)] } });
  await b.essayer();
  assert.equal(b.observation.etat.passage, 2);
  assert.equal(b.observation.etat.echanges.length, 9);
  assert.equal(b.observation.etat.probleme, null);
  assert.equal(b.session.etat.sortie, '');
});

test('both captures lost in an endless program: said while it runs', async () => {
  const { pendant, apres, sortie } = await arrete([perdue(1), perdue(2)]);
  assert.equal(pendant.probleme, 'perdue');
  assert.deepEqual(pendant.echanges, []);
  assert.equal(apres.probleme, 'perdue');
  assert.equal(sortie, '');
});

test('the second capture lost: the first one stays', async () => {
  const { apres } = await arrete([capture(1), perdue(2)]);
  assert.equal(apres.passage, 1);
  assert.equal(apres.probleme, null);
  assert.equal(apres.echanges.length, 9);
});

test('a MemoryError after a capture: the exchanges stay, and the memory is said', async () => {
  const erreur = 'Traceback (most recent call last):\r\nMemoryError: memory allocation failed\r\n';
  const b = preparer({ programme: { sortie: [capture(1)], erreur }, apres: fin(1) });
  await b.essayer();
  assert.equal(b.observation.etat.probleme, null);
  assert.equal(b.observation.etat.memoireApres, true);
  assert.equal(b.observation.etat.phase, 'finie');
  assert.equal(b.observation.etat.echanges.length, 9);
});

// A full memory: the runs of the board, then the bus at rest for so many points (2 MHz).
const pleine = (repos, niveau = 3) =>
  capture(1, { suites: [...lecture.suites, [1, 2], [niveau, repos]], pleine: 1 });

test('a full capture of the end command with the bus at rest misses nothing', async () => {
  const incomplete = async (scenario) => {
    const b = preparer(scenario);
    await b.essayer();
    assert.ok(b.observation.etat.capture.pleine);
    return b.observation.etat.incomplete;
  };
  // The line raised: its exit mark did not run.
  assert.equal(await incomplete({ apres: pleine(10000) + fin(1) }), false);
  assert.equal(await incomplete({ apres: pleine(9999) + fin(1) }), true, 'less than 5 ms');
  assert.equal(await incomplete({ apres: pleine(10000, 2) + fin(1) }), true, 'a line low');
  assert.equal(await incomplete({ programme: { sortie: [pleine(10000)] } }), true, 'during');
});

test('a run that is refused leaves the mark of the one before', async () => {
  const b = preparer();
  const departs = [];
  const essayer = (projet, ligne) =>
    essayerProjet(projet, b.dependances, {
      observation: b.observation,
      ligne,
      surDepart: () => departs.push(ligne),
    });
  await essayer(PROJET, 6);
  const gros = { nom: 'd.csv', contenu: 'x'.repeat(200_000) };
  const r = await essayer({ ...PROJET, fichiers: [...PROJET.fichiers, gros] }, 7);
  assert.equal(r.fin, 'trop-gros');
  await essayer(PROJET, null);
  assert.deepEqual(departs, [6, null]);
});

// The screen of a line may be drawn for longer than the capture: nothing is known of the rest.
test('a capture without exchanges that stops before the end of the line', async () => {
  const voir = async (scenario) => {
    const b = preparer(scenario);
    await b.essayer();
    const { probleme, incomplete } = b.observation.etat;
    return [probleme, incomplete];
  };
  const seule = (entete) => capture(1, { suites: [[3, 50000]], ...entete });
  assert.deepEqual(await voir({ programme: { sortie: [seule({ pleine: 1 })] } }), [
    'vide-debut',
    false,
  ]);
  // The whole line, or a bus at rest after a line that raised: nothing is missing.
  assert.deepEqual(await voir({ programme: { sortie: [seule()] } }), ['vide', false]);
  assert.deepEqual(await voir({ apres: seule({ pleine: 1 }) + fin(1) }), ['vide', false]);
});

// What is shown after these two captures.
async function montre(premiere, seconde) {
  const b = preparer({ programme: { sortie: [premiere, seconde] } });
  await b.essayer();
  const { passage, probleme, incomplete } = b.observation.etat;
  return { passage, probleme, incomplete };
}

// A line of 35 ms: whole in the 50 ms of the first capture, not in the 25 ms of the second.
test('the second capture replaces the first one only if it tells as much', async () => {
  const entiere = (p) => capture(p);
  const partielle = (p) => capture(p, { pleine: 1 });
  const vide = (p) => capture(p, { suites: [[3, 5000]] });
  const fausse = (p) => capture(p, { defaut: 1 });
  const coupee = (p) => capture(p, { suites: lecture.suites.slice(0, 500) });
  for (const [cas, premiere, seconde, passage] of [
    ['both whole', entiere, entiere, 2],
    ['the second one full', entiere, partielle, 1],
    ['the second one cut', entiere, coupee, 1],
    ['the second one with a defect', entiere, fausse, 1],
    ['the second one empty', entiere, vide, 1],
    ['the first one partial, the second whole', partielle, entiere, 2],
    ['both partial: the window of the first one is wider', partielle, partielle, 1],
    ['nothing in either', vide, vide, 2],
    ['the first one empty', vide, partielle, 2],
  ]) {
    assert.equal((await montre(premiere(1), seconde(2))).passage, passage, cas);
  }
  assert.deepEqual(await montre(entiere(1), partielle(2)), {
    passage: 1,
    probleme: null,
    incomplete: false,
  });
});

test('a capture whose line was not seen to end says so', async () => {
  for (const [entete, sansFin] of [
    [{}, false],
    [{ s: 1 }, true],
  ]) {
    const b = preparer({ programme: { sortie: [capture(1, entete)] } });
    await b.essayer();
    assert.equal(b.observation.etat.sansFin, sansFin);
  }
});

// The traceback of an error that the program does not catch, raised on this line.
const trace = (ligne, type = 'OSError: [Errno 19] ENODEV') =>
  `Traceback (most recent call last):\r\n  File "<stdin>", line ${ligne}, in <module>\r\n${type}\r\n`;

test('an uncaught error on the observed line: nothing ran after it', async () => {
  const sansFin = async ({ erreur, passages = 1, source, ligne = 6, arret, autre } = {}) => {
    const b = preparer({
      programme: { erreur, ...(arret && { arret }) },
      apres: capture(1, { s: 1, ligne }) + fin(passages),
    });
    const depart = source ? { ...PROJET, fichiers: [{ nom: 'main.py', contenu: source }] } : PROJET;
    const projet = autre ? { ...depart, fichiers: [...depart.fichiers, autre] } : depart;
    b.dependances.delais.programme = 0;
    await b.essayer(projet, ligne);
    assert.ok(b.observation.etat.capture);
    return b.observation.etat.sansFin;
  };
  // The programs given here are only those that the page reads: the board is a fake one.
  assert.equal(await sansFin({ erreur: trace(6) }), false);
  assert.equal(await sansFin({}), true, 'no error: a caught one, or a return');
  assert.equal(await sansFin({ erreur: trace(7) }), true, 'another line');
  assert.equal(await sansFin({ erreur: trace(60) }), true, 'another line');
  assert.equal(await sansFin({ erreur: trace(6), passages: 2 }), true, 'not the last passage');
  for (const source of [
    'try:\n    a()\nfinally:\n    b()\n',
    'try:\n    a()\nexcept OSError:\n    b()\n    raise\n',
    'with a() as b:\n    c()\n',
  ]) {
    assert.equal(await sansFin({ erreur: trace(2), source, ligne: 2 }), true, source);
  }
  for (const contenu of [
    'try:\n    a()\nfinally:\n    b()\n',
    'import asyncio\n',
    'from machine import Timer\n',
    'broche.irq(handler=f)\n',
    'micropython.schedule(f, 0)\n',
    'bouton.callback(f)\n',
    'import _thread\n',
  ]) {
    const autre = { nom: 'outils.py', contenu };
    assert.equal(await sansFin({ erreur: trace(6), autre }), true, contenu);
  }
});

const valeur = (passage, texte, partie) =>
  message({ type: 'valeur', ligne: 6, passage, v: [texte], ...partie });
const de = (passage, texte) => ({ passage, textes: [texte] });

test('the installation is told how many variables the line sets', async () => {
  const b = preparer();
  const contenu = 'a, b = 1, 2\nprint(a)\n';
  const projet = { ...PROJET, fichiers: [{ nom: 'main.py', contenu }] };
  await b.essayer(projet, 1);
  assert.equal(b.recus[0], scriptInstallation({ steami: false, noms: 2 }));
  assert.deepEqual(b.observation.etat.noms, ['a', 'b']);
  assert.equal(b.observation.etat.affecte, true);
  await b.essayer(projet, 2);
  assert.equal(b.recus.at(-3), scriptInstallation({ steami: false, noms: 0 }));
  assert.deepEqual(b.observation.etat.noms, []);
  assert.equal(b.observation.etat.affecte, false);
});

test('a line that cannot be marked has no names', async () => {
  const b = preparer();
  const contenu = 'x = 1\nif x\n    pass\n';
  await b.essayer({ ...PROJET, fichiers: [{ nom: 'main.py', contenu }] }, 1);
  assert.equal(b.observation.etat.noms, null);
});

test('the value follows the capture shown, the last one is that of the latest passage', async () => {
  const b = preparer({
    programme: {
      sortie: [capture(1), valeur(1, '1'), capture(2), valeur(2, '2'), valeur(7, '7')],
    },
    apres: valeur(5, '5') + fin(7),
  });
  await b.essayer();
  const { etat } = b.observation;
  assert.deepEqual(etat.noms, ['v']);
  assert.deepEqual(etat.valeur, de(2, '2'));
  assert.deepEqual(etat.derniere, de(7, '7'), 'never goes back');
  assert.equal(etat.probleme, null);
  assert.equal(etat.phase, 'finie');
  assert.equal(b.session.etat.sortie, '');
});

test('the value of the first passage stays with its capture', async () => {
  const b = preparer({
    programme: {
      sortie: [capture(1), valeur(1, '1'), capture(2, { pleine: 1 }), valeur(2, '2')],
    },
  });
  await b.essayer();
  assert.equal(b.observation.etat.passage, 1);
  assert.deepEqual(b.observation.etat.valeur, de(1, '1'));
  assert.deepEqual(b.observation.etat.derniere, de(2, '2'));
});

test('a value that comes before its capture is shown with it', async () => {
  const b = preparer({ programme: { sortie: [valeur(1, '1')], arret: true } });
  const essai = b.essayer();
  await lance(b.recus);
  const { etat } = b.observation;
  assert.deepEqual(
    [etat.phase, etat.probleme, etat.valeur, etat.derniere],
    ['attente', null, null, de(1, '1')],
  );
  await arreterEssai(b.session);
  await essai;
  const c = preparer({ programme: { sortie: [valeur(1, '1'), capture(1)] } });
  await c.essayer();
  assert.deepEqual(c.observation.etat.valeur, de(1, '1'));
});

test('a value of another line, or with another number of texts, is ignored', async () => {
  const b = preparer({
    programme: {
      sortie: [
        capture(1),
        valeur(1, '1', { ligne: 7 }),
        valeur(1, '1', { v: [] }),
        valeur(1, '1', { v: ['1', '2'] }),
        valeur(1, '1', { v: undefined }),
      ],
    },
  });
  await b.essayer();
  assert.equal(b.observation.etat.valeur, null);
  assert.equal(b.observation.etat.derniere, null);
});

test('a new observation forgets the values', async () => {
  const b = preparer({ programme: { sortie: [capture(1), valeur(1, '1')] } });
  await b.essayer();
  b.changements.length = 0;
  await b.essayer(PROJET, 7);
  assert.equal(b.changements[0].valeur, null);
  assert.equal(b.changements[0].derniere, null);
});

test('the message of a value alone lost on the way: nothing is said of the capture', async () => {
  const coupe = (texte) => `${texte.slice(0, 30)}<DAPLink:Overflow>\n${texte.slice(45)}`;
  const b = await arrete([coupe(valeur(3, 'abcdefghij'))]);
  assert.equal(b.pendant.probleme, null);
  assert.equal(b.apres.probleme, 'sans-capture');
  assert.equal(b.sortie, '');
});

// The two lines while the board sends this text at 115200, sampled at 1 MHz; rx: the level of
// PB10 meanwhile. repos: the idle time after it, in points.
function envoi(texte, { rx = 1, repos = 100 } = {}) {
  const suites = [[rx | 2, 100]];
  let fin = 100;
  let points = 100;
  const poser = (tx, duree) => {
    const niveau = rx | (tx << 1);
    fin += duree;
    const n = Math.round(fin) - points;
    points += n;
    if (suites.at(-1)[0] === niveau) suites.at(-1)[1] += n;
    else suites.push([niveau, n]);
  };
  for (const octet of Buffer.from(texte)) {
    for (const bit of [0, ...Array.from({ length: 8 }, (_, k) => (octet >> k) & 1), 1]) {
      poser(bit, 1e6 / 115200);
    }
  }
  if (repos) poser(1, repos);
  return suites;
}
// The messages of a serial capture: its points are microseconds.
const captureSerie = (passage, suites, entete) => {
  const points = suites.reduce((somme, [, n]) => somme + n, 0);
  return capture(passage, { suites, f: 1e6, us: points, ...entete });
};
// An observation started on this bus, as essayerProjet() starts it.
const surBus = (observation, bus) =>
  Object.create(observation, {
    commencer: { value: (partie) => observation.commencer({ ...partie, bus }) },
  });
const surCeBus = (bus) => (b) =>
  essayerProjet(PROJET, b.dependances, { observation: surBus(b.observation, bus), ligne: 6 });
const enSerie = surCeBus('serie');
const octetsDe = (echanges) =>
  echanges.map((e) => Buffer.from(e.parties[0].octets).toString('utf8'));

test('in serial: its script leaves, and the state holds the messages of that bus', async () => {
  const b = preparer({
    programme: { sortie: [captureSerie(1, envoi('21.5\r\n'))] },
  });
  await enSerie(b);
  assert.equal(b.recus[0], INSTALLATION_SERIE);
  const { etat } = b.observation;
  assert.equal(etat.bus, 'serie');
  assert.equal(etat.probleme, null);
  assert.deepEqual(octetsDe(etat.echanges), ['21.5\r\n']);
  assert.deepEqual(etat.echanges[0].pendant, { ligne: 6, passage: 1 });
  assert.equal(etat.echanges[0].bus, 'SERIE');
});

test('the bus is that of I2C by default, and each observation has its own', async () => {
  const b = preparer({ programme: { sortie: [capture(1)] } });
  await b.essayer();
  assert.equal(b.recus[0], INSTALLATION);
  assert.equal(b.observation.etat.bus, 'i2c');
  b.observation.commencer({ ligne: 6, projet: PROJET, bus: 'serie' });
  assert.equal(b.observation.etat.bus, 'serie');
  assert.deepEqual(b.observation.etat.echanges, []);
});

test('in serial, an idle line has no message, and no line is stuck', async () => {
  // Both high, then PB10 low all along: the board only listens on it.
  for (const niveau of [3, 2]) {
    const b = preparer({ programme: { sortie: [captureSerie(1, [[niveau, 500]])] } });
    await enSerie(b);
    assert.equal(b.observation.etat.probleme, 'vide');
    assert.deepEqual(b.observation.etat.echanges, []);
  }
});

test('in serial, a capture that cannot be trusted gives no message', async () => {
  const b = preparer({
    programme: { sortie: [captureSerie(1, envoi('a\r\n'), { defaut: 1 })] },
  });
  await enSerie(b);
  assert.equal(b.observation.etat.probleme, 'dma');
  assert.deepEqual(b.observation.etat.echanges, []);
});

// The first points of these runs: what a memory of n points holds.
function garder(suites, n) {
  const gardees = [];
  let reste = n;
  for (const [niveau, duree] of suites) {
    if (reste <= 0) break;
    gardees.push([niveau, Math.min(duree, reste)]);
    reste -= duree;
  }
  return gardees;
}
// The state after a full capture of n points that the command of the end brings back.
async function memoirePleine(suites, n) {
  const plein = [...suites, [3, n]];
  const b = preparer({
    apres: captureSerie(1, garder(plein, n), { pleine: 1, s: 1 }) + fin(1),
  });
  await enSerie(b);
  const { echanges, probleme, incomplete } = b.observation.etat;
  return { messages: octetsDe(echanges), probleme, incomplete };
}

// The raw REPL writes 0x04 when the program ends: without it, a quiet line proves nothing.
test('in serial, a full capture misses nothing only if the program ended in it', async () => {
  // The traceback of an error, longer than what is left.
  const traceback = `\x04${trace(6).repeat(8)}`;
  for (const n of [50000, 10000]) {
    // print, sleep longer than the memory, print, raise.
    const dormie = [...envoi('avant\r\n', { repos: n }), ...envoi(`apres\r\n\x04`)];
    assert.deepEqual(
      await memoirePleine(dormie, n),
      { messages: ['avant\r\n'], probleme: null, incomplete: true },
      `${n}: a quiet end`,
    );
    const muette = [[3, n], ...envoi('apres\r\n\x04')];
    assert.deepEqual(
      await memoirePleine(muette, n),
      { messages: [], probleme: 'vide-debut', incomplete: false },
      `${n}: the line sleeps first`,
    );
    assert.deepEqual(
      await memoirePleine(envoi(`avant\r\n${traceback}`), n),
      { messages: ['avant\r\n'], probleme: null, incomplete: false },
      `${n}: a long traceback`,
    );
    assert.deepEqual(
      await memoirePleine(envoi(traceback), n),
      { messages: [], probleme: 'vide', incomplete: false },
      `${n}: an error before any message`,
    );
  }
});

test('in serial, only the command of the end can tell that the program ended', async () => {
  const suites = [...envoi('avant\r\n\x04'), [3, 3000]];
  const b = preparer({ programme: { sortie: [captureSerie(1, suites, { pleine: 1 })] } });
  await enSerie(b);
  assert.equal(b.observation.etat.incomplete, true);
});

test('in serial, a capture whose line was not seen to end says so', async () => {
  const b = preparer({
    programme: { sortie: [captureSerie(1, envoi('a\r\n'), { s: 1 })] },
  });
  await enSerie(b);
  assert.equal(b.observation.etat.sansFin, true);
});

test('in serial, a doubt leaves a part only: it does not take the place of the whole', async () => {
  // The second byte starts and never stops.
  const douteuse = [...envoi('a', { repos: 0 }), [1, 200], [3, 100]];
  const b = preparer({
    programme: {
      sortie: [captureSerie(1, envoi('a\r\n')), captureSerie(2, douteuse)],
    },
  });
  await enSerie(b);
  assert.equal(b.observation.etat.passage, 1);
  assert.deepEqual(octetsDe(b.observation.etat.echanges), ['a\r\n']);
});

// A passage left by an error, whose capture holds the text of another line.
test('in serial, at equal rank, the second capture does not replace one that saw its end', async () => {
  for (const [premiere, seconde, passage] of [
    [{}, {}, 2],
    [{}, { s: 1 }, 1],
    [{ s: 1 }, {}, 2],
    [{ s: 1 }, { s: 1 }, 2],
  ]) {
    const b = preparer({
      programme: {
        sortie: [
          captureSerie(1, envoi('1.0\r\n'), premiere),
          captureSerie(2, envoi('division par zero\r\n'), seconde),
        ],
      },
    });
    await enSerie(b);
    assert.equal(b.observation.etat.passage, passage, JSON.stringify([premiere, seconde]));
  }
});

test('an empty answer is not replaced by a lesser one', async () => {
  const vide = (p) => capture(p, { suites: [[3, 5000]] });
  const debut = (p) => capture(p, { suites: [[3, 5000]], pleine: 1 });
  const defaut = (p) => capture(p, { defaut: 1 });
  const reponses = { vide, 'vide-debut': debut, dma: defaut };
  for (const [premiere, seconde, probleme] of [
    ['vide', 'dma', 'vide'],
    ['vide', 'vide-debut', 'vide'],
    ['vide-debut', 'dma', 'vide-debut'],
    ['dma', 'vide-debut', 'vide-debut'],
    ['dma', 'vide', 'vide'],
    ['vide-debut', 'vide', 'vide'],
  ]) {
    const montree = await montre(reponses[premiere](1), reponses[seconde](2));
    assert.equal(montree.probleme, probleme, `${premiere}, ${seconde}`);
  }
});

test('of two partial captures, the one with more whole messages, then more bytes', async () => {
  // A byte that starts and never stops: what comes before is kept, as doubtful.
  const douteuse = (texte) => [...envoi(texte, { repos: 0 }), [1, 200], [3, 100]];
  const longue = envoi('b'.repeat(40));
  for (const [cas, premiere, seconde, passage] of [
    ['more bytes', douteuse('a'), douteuse('abc'), 2],
    ['fewer bytes', douteuse('abc'), douteuse('a'), 1],
    ['as many', douteuse('ab'), douteuse('cd'), 1],
    ['a whole message against more bytes', douteuse('a\n'), douteuse('b'.repeat(40)), 1],
    ['more whole messages', douteuse('abcdefgh'), douteuse('a\nb\n'), 2],
    ['nothing whole', douteuse('a'), [...longue, [1, 200], [3, 100]], 2],
  ]) {
    const b = preparer({
      programme: { sortie: [captureSerie(1, premiere), captureSerie(2, seconde)] },
    });
    await enSerie(b);
    assert.equal(b.observation.etat.passage, passage, cas);
  }
});

// A sensor that no longer answers: its exchange is what the pupil looks for.
test('in I2C, the second capture left by an error still takes the place of the first', async () => {
  const b = preparer({ programme: { sortie: [capture(1), capture(2, { s: 1 })] } });
  await b.essayer();
  assert.deepEqual([b.observation.etat.passage, b.observation.etat.sansFin], [2, true]);
});

// Those that a serial observation can give: no line of it is stuck.
const PROBLEMES_EN_SERIE = [
  ...['memoire', 'dma', 'reglage', 'points', 'vide', 'vide-debut', 'jamais', 'arretee'],
  ...['redemarree', 'nom', 'refus', 'preparation', 'perdue', 'sans-capture'],
];

test('in serial, no message speaks of the I2C bus, of its lines nor of a sensor', () => {
  const S = TEXTES_BUS.serie;
  const phrases = [
    ...PROBLEMES_EN_SERIE.map((cle) => S.problemes[cle](3, 25)),
    ...[S.observerAide, S.attente(3), S.mesure(3, 1, 2), S.coupee, S.incomplete],
    ...[S.finNonVue, S.memoireApres, S.apresDouteux],
  ];
  for (const phrase of phrases) {
    assert.doesNotMatch(phrase, /I²C|SCL|SDA|capteur|câblage|échange|\bbus\b/);
  }
  assert.equal(
    S.problemes.vide(3),
    'Aucun message de la carte vers l’ordinateur pendant la ligne 3.',
  );
});

// The Jacdac line. Its frames, at 1 Mbit/s and 4 points a bit, 200 µs apart.
const enJacdac = surCeBus('jacdac');
const LUMIERE = 'e031165675cb77ef';
const CLASSE = 0x17dc9a1c;
const [CMD, ACK] = [1, 2];
const deModule = (drapeaux, index, commande, charge = []) => [
  ...trame(Uint8Array.from(Buffer.from(LUMIERE, 'hex')), drapeaux, [{ index, commande, charge }]),
];
const QUESTION = deModule(CMD, 1, 0x1101);
const REPONSE = deModule(0, 1, 0x1101, [0x0e, 0xed]);
const REGLAGE = deModule(CMD | ACK, 1, 0x2001, [1]);
const COMMANDE = deModule(CMD, 1, 0x80);
const ANNONCE = deModule(0, 0, 0, [3, 3, 0, 0, 0x1c, 0x9a, 0xdc, 0x17]);
const EVENEMENT = deModule(0, 1, 0x8101);
const FAUSSE = REPONSE.map((octet, i) => (i === 0 ? octet ^ 1 : octet));
const ANNONCE_FAUSSE = deModule(0, 0, 0, Array(28).fill(3)).map((o, i) => (i === 5 ? o ^ 1 : o));
const MODULES = message({ type: 'modules', m: `${LUMIERE}:17dc9a1c` });

function ligne(trames, repos = 800) {
  const suites = [[1, 400]];
  const poser = (niveau, n) => {
    if (suites.at(-1)[0] === niveau) suites.at(-1)[1] += n;
    else suites.push([niveau, n]);
  };
  for (const octets of trames) {
    poser(0, 54);
    poser(1, 200);
    for (const octet of octets) {
      for (let k = 0; k < 10; k++) poser((((octet << 1) | 0x200) >> k) & 1, 4);
    }
    poser(1, 4);
    poser(0, 56);
    poser(1, 800);
  }
  if (repos) poser(1, repos);
  return suites;
}
const captureJacdac = (passage, trames, entete) =>
  capture(passage, { suites: ligne(trames), f: 4e6, ...entete }).replace(
    /"us":\d+/,
    (us) => `"us":${Math.round((Number(us.slice(5)) * lecture.frequence) / 4e6)}`,
  );
// The state once the program that prints this is over, or that this follows (apres).
async function etatJacdac({ sortie, apres }) {
  const b = preparer({ programme: { sortie }, ...(apres && { apres: apres + fin(1) }) });
  await enJacdac(b);
  return b.observation.etat;
}
const genres = ({ echanges }) => echanges.map((e) => `${e.genre} ${e.parties.length}`);

test('in Jacdac: its script leaves, the exchanges have the classes of the modules', async () => {
  const reelle = capture(1, { suites: lumiere.suites, f: 4e6, us: lumiere.duree });
  const b = preparer({ programme: { sortie: [MODULES + reelle] } });
  await enJacdac(b);
  assert.equal(b.recus[0], scriptInstallation({ steami: true, noms: 1, bus: 'jacdac' }));
  const { etat } = b.observation;
  assert.equal(etat.bus, 'jacdac');
  assert.deepEqual(etat.modules, { [LUMIERE]: [CLASSE] });
  assert.equal(etat.probleme, null);
  assert.deepEqual(genres(etat), ['lecture 2']);
  assert.equal(etat.echanges[0].classe, CLASSE);
  assert.deepEqual(etat.echanges[0].pendant, { ligne: 6, passage: 1 });
  assert.equal(b.session.etat.sortie, '');
});

test('the Jacdac bus is begun first only for a project that imports the library', async () => {
  for (const [contenu, autre, attendu] of [
    ['from jacdac import LightSensor\n', null, true],
    ['import time, jacdac\n', null, true],
    ['from jacdac_rgbring import RgbRing\n', null, true],
    ['if 1:\n    import jacdac_slider\n', null, true],
    ['import capteurs\n', { nom: 'capteurs.py', contenu: 'import jacdac\n' }, true],
    ['import time as t, jacdac as j\n', null, true],
    ['import time; import jacdac\n', null, true],
    ['try: from jacdac import Slider\nexcept ImportError: pass\n', null, true],
    ['import time, \\\n    jacdac\n', null, true],
    ['"""\nimport jacdac\n"""\n', null, false],
    ['import time as jacdac\n', null, false],
    ['from capteurs import jacdac\n', { nom: 'capteurs.py', contenu: '' }, false],
    ['import jacdac\n', { nom: 'jacdac.py', contenu: '' }, false],
    ['import jacdac_slider\n', { nom: 'jacdac.py', contenu: '' }, false],
    ['import jacdacs\n', null, false],
    ['a = "jacdac"\n', { nom: 'notes.py', contenu: '# import jacdac\n' }, false],
  ]) {
    for (const bus of ['jacdac', 'i2c']) {
      const b = preparer();
      const fichiers = [
        { nom: 'main.py', contenu: `x = 1\n${contenu}` },
        ...(autre ? [autre] : []),
      ];
      const observation = surBus(b.observation, bus);
      await essayerProjet({ ...PROJET, fichiers }, b.dependances, { observation, ligne: 1 });
      const script = scriptInstallation({ steami: false, noms: 1, bus, jacdac: attendu });
      assert.equal(b.recus[0], script, `${bus}: ${contenu}`);
      assert.equal(script.includes('get_bus'), attendu && bus === 'jacdac');
    }
  }
});

test('a lost message of the modules leaves the capture and its exchanges, without the names', async () => {
  const lecture1 = captureJacdac(1, [QUESTION, REPONSE]);
  for (const [a, c] of [
    [30, 40],
    [5, 20],
    [40, MODULES.length],
  ]) {
    const perdue = `${MODULES.slice(0, a)}<DAPLink:Overflow>\r\n${MODULES.slice(c)}`;
    const etat = await etatJacdac({ sortie: [perdue + lecture1] });
    assert.deepEqual(genres(etat), ['lecture 2'], `${a} to ${c}`);
    assert.deepEqual([etat.probleme, etat.echanges[0].classe, etat.modules], [null, null, {}]);
  }
});

// The loss may go from the message of the modules to the header of the capture after it.
test('a loss that starts in the message of the modules is told until a capture comes', async () => {
  const suite = captureJacdac(1, [QUESTION, REPONSE]);
  const perdue = `${MODULES.slice(0, 30)}<DAPLink:Overflow>\r\n${suite.slice(20)}`;
  assert.equal((await etatJacdac({ sortie: [perdue] })).probleme, 'perdue');
});

test('the modules of a passage add to those that are known', async () => {
  const b = preparer({
    programme: {
      sortie: [
        MODULES + captureJacdac(1, [QUESTION, REPONSE]),
        message({ type: 'modules', m: '5bed000000000001:1473a263' }),
        captureJacdac(2, [QUESTION, REPONSE]),
      ],
    },
  });
  await enJacdac(b);
  const { modules, echanges, passage } = b.observation.etat;
  assert.deepEqual(modules, { [LUMIERE]: [CLASSE], '5bed000000000001': [0x1473a263] });
  assert.deepEqual([passage, echanges[0].classe], [2, CLASSE]);
  b.observation.commencer({ ligne: 6, projet: PROJET, bus: 'jacdac' });
  assert.deepEqual(b.observation.etat.modules, {});
});

test('the modules told at the second passage name the exchanges of the first one', async () => {
  const lecture1 = captureJacdac(1, [QUESTION, REPONSE]);
  const perdue = `${MODULES.slice(0, 30)}<DAPLink:Overflow>\r\n${MODULES.slice(40)}`;
  const etat = await etatJacdac({
    sortie: [perdue + lecture1, MODULES + captureJacdac(2, [ANNONCE])],
  });
  assert.deepEqual([etat.passage, genres(etat)], [1, ['lecture 2']]);
  assert.equal(etat.echanges[0].classe, CLASSE);
  assert.deepEqual(etat.echanges[0].pendant, { ligne: 6, passage: 1 });
});

// The library sends a frame with the interrupts off: the clock of the board then misses one
// millisecond or two, and the capture none of its points.
test('in Jacdac, a clock that lost milliseconds does not make the capture wrong', async () => {
  const pixels = Array.from({ length: 225 }, (_, i) => i);
  const bande = deModule(CMD | ACK, 1, 0x81, [...pixels, 0]);
  const suites = ligne([bande]);
  const us = Math.round(suites.reduce((n, [, duree]) => n + duree, 0) / 4);
  assert.ok(us > 2000);
  for (const entete of [{}, { pleine: 1 }]) {
    for (const perdues of [0, 1000, 2000]) {
      const envoi = { suites, f: 4e6, us: us - perdues, ...entete };
      const etat = await etatJacdac({ sortie: [capture(1, envoi)] });
      assert.deepEqual([etat.probleme, genres(etat)], [null, ['commande 1']], `${perdues}`);
    }
  }
  // Points that are missing are still a hole.
  const troue = { suites, f: 4e6, us: us + 1000 };
  assert.equal((await etatJacdac({ sortie: [capture(1, troue)] })).probleme, 'points');
});

test('in serial, more points than the clock measured are still a defect', async () => {
  const b = preparer({
    programme: { sortie: [capture(1, { suites: [[3, 5000]], f: 1e6, us: 4000 })] },
  });
  await surCeBus('serie')(b);
  assert.equal(b.observation.etat.probleme, 'points');
});

test('in Jacdac, a line held low all along is not stuck', async () => {
  for (const niveau of [0, 1]) {
    const sortie = [capture(1, { suites: [[niveau, 5000]], f: 4e6, us: 1250 })];
    assert.equal((await etatJacdac({ sortie })).probleme, 'vide');
  }
});

test('in Jacdac, the background and the events are no exchange of the line, but stay', async () => {
  const trames = [ANNONCE, EVENEMENT, REPONSE];
  const attendu = ['fond 1', 'evenement 1', 'fond 1'];
  const finie = await etatJacdac({ sortie: [captureJacdac(1, trames)] });
  assert.deepEqual([finie.probleme, finie.incomplete, finie.rang], ['vide', false, 0]);
  assert.deepEqual(genres(finie), attendu);
  const pleine = await etatJacdac({ sortie: [captureJacdac(1, trames, { pleine: 1 })] });
  assert.deepEqual([pleine.probleme, pleine.incomplete, pleine.rang], ['vide-debut', false, 0]);
  assert.deepEqual(genres(pleine), attendu);
});

test('in Jacdac, each kind of request of the board is an exchange of the line', async () => {
  for (const trames of [[QUESTION], [REGLAGE], [COMMANDE], [ANNONCE, COMMANDE, EVENEMENT]]) {
    const etat = await etatJacdac({ sortie: [captureJacdac(1, trames)] });
    // Without its reply too: the line ended, the module did not answer.
    assert.deepEqual([etat.probleme, etat.incomplete, etat.rang], [null, false, 2]);
  }
});

test('in Jacdac, a doubtful frame is no exchange of the line, and makes it a part', async () => {
  for (const [entete, probleme] of [
    [{}, 'vide'],
    [{ pleine: 1 }, 'vide-debut'],
  ]) {
    const etat = await etatJacdac({ sortie: [captureJacdac(1, [FAUSSE], entete)] });
    assert.deepEqual([etat.probleme, etat.rang], [probleme, 0]);
    assert.equal(etat.echanges[0].douteux, true);
  }
  const avecLecture = await etatJacdac({ sortie: [captureJacdac(1, [QUESTION, FAUSSE])] });
  assert.deepEqual([avecLecture.probleme, avecLecture.rang], [null, 1]);
});

// The bytes of such a frame are not proven: they are not told as a request of the board.
test('in Jacdac, a frame that the end of the capture cuts', async () => {
  const coupee = (trames, entete) => {
    const suites = ligne(trames, 0);
    // Without the end of the last frame, nor the break after it.
    suites.length -= 12;
    const us = Math.round(suites.reduce((n, [, duree]) => n + duree, 0) / 4);
    return capture(1, { suites, f: 4e6, us, ...entete });
  };
  const seule = await etatJacdac({ sortie: [coupee([QUESTION], { pleine: 1 })] });
  assert.deepEqual([seule.probleme, seule.rang], ['vide-debut', 0]);
  assert.equal(seule.echanges[0].coupe, true);
  // The board sends its own whole before its line ends: this one is of a module.
  const apres = await etatJacdac({ sortie: [coupee([QUESTION, REPONSE, ANNONCE])] });
  assert.deepEqual(genres(apres), ['lecture 2', 'fond 1']);
  assert.deepEqual([apres.echanges[1].coupe, apres.probleme, apres.rang], [true, null, 2]);
});

// 1 capture in 25. The board waits for the end of such a frame before its own.
test('in Jacdac, a module frame already begun when the capture starts leaves it whole', async () => {
  const entete = { f: milieu.frequence, us: milieu.duree };
  const etat = await etatJacdac({ sortie: [capture(1, { suites: milieu.suites, ...entete })] });
  assert.deepEqual([etat.probleme, etat.incomplete, etat.rang], [null, false, 2]);
  assert.deepEqual(genres(etat), ['lecture 2']);
});

test('in Jacdac, a full capture is always a part, even quiet after a reply', async () => {
  // The library sleeps up to 200 ms between two requests of the same line.
  const suites = ligne([QUESTION, REPONSE], 30000);
  const points = suites.reduce((n, [, duree]) => n + duree, 0);
  const plein = { suites, f: 4e6, us: points / 4, pleine: 1, s: 1 };
  const etat = await etatJacdac({ apres: capture(1, plein) });
  assert.deepEqual([etat.probleme, etat.incomplete, etat.rang], [null, true, 1]);
  const vide = { ...plein, suites: [[1, 50000]], us: 12500 };
  assert.equal((await etatJacdac({ apres: capture(1, vide) })).probleme, 'vide-debut');
});

test('in Jacdac, which of two captures is shown', async () => {
  const pleine = { pleine: 1 };
  for (const [cas, premiere, seconde, passage] of [
    ['background against an exchange', [[ANNONCE]], [[QUESTION, REPONSE]], 2],
    ['an exchange against background', [[QUESTION, REPONSE]], [[ANNONCE, EVENEMENT]], 1],
    ['the end not reached, then background', [[], pleine], [[ANNONCE]], 2],
    ['the reply is missing', [[QUESTION, REPONSE], pleine], [[QUESTION], pleine], 1],
    [
      'a whole exchange against two without their reply',
      [[QUESTION, REPONSE], pleine],
      [[REGLAGE, REGLAGE, QUESTION], pleine],
      1,
    ],
    ['background is not counted', [[COMMANDE], pleine], [[COMMANDE, ANNONCE, ANNONCE], pleine], 1],
    ['a damaged announce, then the question', [[ANNONCE_FAUSSE], pleine], [[QUESTION], pleine], 2],
    ['a damaged announce, then a write', [[ANNONCE_FAUSSE], pleine], [[REGLAGE], pleine], 2],
    ['an exchange, then a damaged announce', [[COMMANDE], pleine], [[ANNONCE_FAUSSE], pleine], 1],
    ['a part, then the whole', [[QUESTION, FAUSSE]], [[QUESTION, REPONSE]], 2],
    ['the whole, then a part', [[QUESTION, REPONSE]], [[QUESTION, REPONSE, FAUSSE]], 1],
    ['more exchanges', [[QUESTION], pleine], [[QUESTION, REPONSE], pleine], 2],
    ['both whole', [[QUESTION, REPONSE]], [[QUESTION, REPONSE]], 2],
    ['left by an error', [[QUESTION, REPONSE]], [[QUESTION, REPONSE], { s: 1 }], 1],
  ]) {
    const sortie = [captureJacdac(1, ...premiere), captureJacdac(2, ...seconde)];
    assert.equal((await etatJacdac({ sortie })).passage, passage, cas);
  }
});

// The SPI bus of the connector: four lines, at 4 MHz, with the setting of the SPI.
const enSpi = surCeBus('spi');
// CR1 as MicroPython leaves it: mode 0, at 500 kHz, that of the capture of the board.
function captureSpi(passage, suites, { cr1 = 0x374, ...entete } = {}) {
  const octets = [];
  let points = 0;
  for (const [niveau, duree] of suites) {
    points += duree;
    for (let reste = duree; reste > 0; reste -= 4095) {
      const mot = (niveau << 12) | Math.min(reste, 4095);
      octets.push(mot & 255, mot >> 8);
    }
  }
  const debut = { type: 'capture', ligne: 6, passage, f: 4000000, n: points };
  return [
    { ...debut, us: Math.round(points / 4), pleine: 0, defaut: 0, cr1, ...entete },
    { type: 'suites', d: Buffer.from(octets).toString('base64') },
    { type: 'capture_fin', k: octets.length / 2 },
  ]
    .map(message)
    .join('');
}
const envoyesDe = (echanges) => echanges.map((e) => e.parties[0].envoyes);
const etatSpi = async (programme) => {
  const b = preparer({ programme });
  await enSpi(b);
  return b.observation.etat;
};
// One exchange of two bytes, and the line that only pulls the selection low.
const DEUX = spiDeux.suites;
const SELECTION = [
  [8, 100],
  [0, 300],
];

test('SPI: its script leaves, and the state holds the exchanges of that bus', async () => {
  const b = preparer({ programme: { sortie: [captureSpi(1, DEUX)] } });
  await enSpi(b);
  assert.equal(b.recus[0], scriptInstallation({ steami: true, noms: 1, bus: 'spi' }));
  const { etat } = b.observation;
  assert.equal(etat.bus, 'spi');
  assert.equal(etat.probleme, null);
  const { reglage } = spiDeux;
  assert.deepEqual(envoyesDe(etat.echanges), envoyesDe(decoderSpi(spiDeux, { reglage })));
  assert.deepEqual(etat.echanges[0].reglage, reglage);
  assert.ok(etat.echanges.every((e) => !e.douteux));
  assert.equal(etat.echanges[0].bus, 'SPIEXT');
  assert.deepEqual(etat.echanges[0].pendant, { ligne: 6, passage: 1 });
});

test('SPI: a selection alone is no exchange', async () => {
  const etat = await etatSpi({ sortie: [captureSpi(1, SELECTION)] });
  assert.equal(etat.probleme, 'vide');
  assert.deepEqual(etat.echanges, []);
});

test('SPI: with the SPI closed, the exchange is told doubtful', async () => {
  const etat = await etatSpi({ sortie: [captureSpi(1, DEUX, { cr1: 0 })] });
  assert.equal(etat.probleme, null);
  assert.ok(etat.echanges.every((e) => e.douteux && e.raison === 'reglage'));
});

test('SPI: closed by its line, a clock too fast is not said absent', async () => {
  const entete = { cr1: 0, cr1_debut: 0x35c };
  const etat = await etatSpi({ sortie: [captureSpi(1, SELECTION, entete)] });
  assert.equal(etat.probleme, 'vide');
  assert.deepEqual(direObservation(etat, TEXTES_BUS.spi).messages, [
    TEXTES_BUS.spi.problemes['vide-rapide'](6),
  ]);
});

test('SPI: a full memory misses the end of the line, even after the end command', async () => {
  const sortie = captureSpi(1, DEUX, { pleine: 1 });
  const b = preparer({ programme: {}, apres: sortie + fin(1) });
  await enSpi(b);
  assert.equal(b.observation.etat.incomplete, true);
});

test('SPI: the whole second passage replaces a first one that is cut', async () => {
  // The first capture stops in the middle of the exchange.
  const coupees = garder(DEUX, Math.floor(spiDeux.points / 2));
  const sortie = [captureSpi(1, coupees, { pleine: 1 }), captureSpi(2, DEUX)];
  assert.equal((await etatSpi({ sortie })).passage, 2);
  const inverse = [captureSpi(1, DEUX), captureSpi(2, coupees, { pleine: 1 })];
  assert.equal((await etatSpi({ sortie: inverse })).passage, 1);
});

test('SPI: an error of the line is told as for the other buses', async () => {
  const erreur = 'Traceback (most recent call last):\n  File "<stdin>", line 6, in <module>\n';
  const code = `from time import sleep\n\n\n\n\nspi.write(b'a')\n`;
  const projet = { id: 'p1', nom: 'T', fichiers: [{ nom: 'main.py', contenu: code }] };
  const b = preparer({
    programme: { erreur: `${erreur}OSError: 5\n` },
    apres: captureSpi(1, DEUX, { s: 1 }) + fin(1),
  });
  await essayerProjet(projet, b.dependances, {
    observation: surBus(b.observation, 'spi'),
    ligne: 6,
  });
  assert.equal(b.observation.etat.enErreur, true);
  assert.equal(b.observation.etat.sansFin, false);
});

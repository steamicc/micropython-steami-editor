import assert from 'node:assert/strict';
import test from 'node:test';
import { TEXTES } from '../textes/fr.mjs';
import { creerMiroir } from './miroir.mjs';

const PROJET = { id: 'p1', fichiers: [] };
const AUTRE = { id: 'p2', fichiers: [] };

// The simulator as the mirror sees it (simulateur.mjs); fait: what it was asked, in order.
function fauxSimulateur(champs) {
  const fait = [];
  const simulateur = {
    ...{ etat: 'pret', dejaCharge: true, echecChargement: false },
    ...{ arretPossible: false, lancement: null, fin: null, traceback: null },
    ...champs,
    executer({ id }) {
      fait.push(`executer ${id}`);
      Object.assign(simulateur, { lancement: { projet: id }, etat: 'execution', fin: null });
      simulateur.arretPossible = true;
    },
    arreter() {
      if (!simulateur.arretPossible) return;
      fait.push('arreter');
      Object.assign(simulateur, { arretPossible: false, etat: 'pret' });
    },
    preparer() {
      if (simulateur.etat === 'absent') fait.push('preparer');
    },
    repondre: (texte) => fait.push(`repondre ${texte}`),
  };
  return { simulateur, fait };
}

// The actions of the board (useCarte.js). accepter: what it says of each answer.
function fausseCarte(accepter = () => true) {
  const fait = [];
  const noter =
    (quoi) =>
    (...args) => {
      fait.push([quoi, ...args.map((a) => a.id ?? a)].join(' '));
    };
  return {
    fait,
    essayerProjet: noter('essayer'),
    envoyerProjet: noter('envoyer'),
    arreter: noter('arreter'),
    saisie: {
      texte: 'x',
      async onEnvoyer(texte) {
        fait.push(`ligne ${texte}`);
        return accepter(texte);
      },
      onCtrlC: noter('ctrl-c'),
      onCtrlD: noter('ctrl-d'),
    },
  };
}

const EN_MIROIR = {
  ...{ presentation: true, cible: 'carte', connectee: true },
  ...{ isolation: 'ok', ouverte: true },
};

// Presenting, aimed at a connected board, with what was asked until then forgotten.
function banc({ simulateur: champs, situation, accepter } = {}) {
  const faux = fauxSimulateur(champs);
  const carte = fausseCarte(accepter);
  const miroir = creerMiroir(faux.simulateur);
  const placer = (partie) => miroir.placer({ ...EN_MIROIR, ...situation, ...partie });
  placer();
  faux.fait.length = 0;
  return {
    ...{ miroir, placer, carte, simulateur: faux.simulateur, fait: faux.fait },
    suivie: (attendReponse = false) => miroir.suivre(carte, { attendReponse }),
  };
}
const HORS_DU_MIROIR = [{ presentation: false }, { cible: 'simulateur' }, { connectee: false }];

test('a run and a send on the board run the project in the simulator too', () => {
  for (const [action, dit] of [
    ['essayerProjet', 'essayer'],
    ['envoyerProjet', 'envoyer'],
  ]) {
    const b = banc();
    b.suivie()[action](PROJET);
    assert.deepEqual(b.carte.fait, [`${dit} p1`]);
    assert.deepEqual(b.fait, ['executer p1']);
  }
});

test('out of the mirror, the board alone', async () => {
  for (const situation of HORS_DU_MIROIR) {
    const b = banc({ situation });
    assert.equal(b.miroir.actif, false);
    assert.equal(b.miroir.vue({ carteTourne: true }), null);
    const carte = b.suivie(true);
    carte.essayerProjet(PROJET);
    await carte.saisie.onEnvoyer('Zoe');
    carte.saisie.onCtrlC();
    carte.saisie.onCtrlD();
    carte.arreter();
    assert.deepEqual(b.carte.fait, ['essayer p1', 'ligne Zoe', 'ctrl-c', 'ctrl-d', 'arreter']);
    assert.deepEqual(b.fait, []);
  }
});

test('what is not followed stays that of the board', () => {
  const b = banc();
  assert.equal(b.suivie().saisie.texte, 'x');
});

test('Arrêter stops both, also once the board is unplugged', () => {
  const b = banc();
  b.suivie().essayerProjet(PROJET);
  assert.equal(b.miroir.arretPossible, true);
  b.placer({ connectee: false });
  assert.equal(b.miroir.arretPossible, true);
  b.suivie().arreter();
  assert.deepEqual(b.carte.fait, ['essayer p1', 'arreter']);
  assert.deepEqual(b.fait, ['executer p1', 'arreter']);
  assert.equal(b.miroir.arretPossible, false);
});

test('an answer goes to the simulator once the board has taken it, and it only', async () => {
  const b = banc({ accepter: (texte) => texte !== 'Zoé' });
  b.suivie().essayerProjet(PROJET);
  assert.equal(await b.suivie(true).saisie.onEnvoyer('Zoé'), false);
  assert.deepEqual(b.fait, ['executer p1']);
  assert.equal(await b.suivie(true).saisie.onEnvoyer('Zoe'), true);
  assert.deepEqual(b.fait, ['executer p1', 'repondre Zoe']);
});

test('a command of the console is for the board alone', async () => {
  const b = banc();
  b.suivie().essayerProjet(PROJET);
  await b.suivie(false).saisie.onEnvoyer('led.on()');
  assert.deepEqual(b.fait, ['executer p1']);
});

test('an answer taken by the board after another run is not for that run', async () => {
  const b = banc();
  b.suivie().essayerProjet(PROJET);
  const envoi = b.suivie(true).saisie.onEnvoyer('Zoe');
  b.suivie().essayerProjet(AUTRE);
  await envoi;
  assert.deepEqual(b.fait, ['executer p1', 'executer p2']);
});

test('Ctrl-C stops both when the program reads the keyboard; at the prompt, the board', () => {
  const b = banc();
  b.suivie().essayerProjet(PROJET);
  b.suivie(false).saisie.onCtrlC();
  assert.deepEqual(b.fait, ['executer p1']);
  b.suivie(true).saisie.onCtrlC();
  assert.deepEqual(b.fait, ['executer p1', 'arreter']);
  assert.deepEqual(b.carte.fait, ['essayer p1', 'ctrl-c', 'ctrl-c']);
});

test('Ctrl-D: the board runs its main.py, the simulator waits for the next run', () => {
  const b = banc();
  b.suivie().essayerProjet(PROJET);
  assert.equal(b.miroir.vue({ carteTourne: true }), 'suit');
  b.suivie().saisie.onCtrlD();
  assert.deepEqual(b.carte.fait, ['essayer p1', 'ctrl-d']);
  assert.deepEqual(b.fait, ['executer p1', 'arreter']);
  assert.equal(b.miroir.vue({ carteTourne: true }), 'prochain');
  b.suivie().essayerProjet(PROJET);
  assert.equal(b.miroir.vue({ carteTourne: true }), 'suit');
});

test('a simulation that nobody looks at any more stops, and is no longer that of the board', () => {
  const b = banc();
  b.suivie().essayerProjet(PROJET);
  b.placer({ presentation: false });
  assert.deepEqual(b.fait, ['executer p1', 'arreter']);
  b.placer();
  assert.equal(b.miroir.vue({ carteTourne: true }), 'prochain');

  // Out of the presentation, the target Simulateur left for the board.
  const c = banc({ situation: { presentation: false, cible: 'simulateur' } });
  c.simulateur.executer(PROJET);
  c.placer({ presentation: false, cible: 'carte' });
  assert.deepEqual(c.fait, ['executer p1', 'arreter']);
});

test('aimed at the board, a run of the target Simulateur stops; one of the mirror goes on', () => {
  const b = banc({ situation: { cible: 'simulateur' } });
  b.simulateur.executer(PROJET);
  b.placer({ cible: 'carte' });
  assert.deepEqual(b.fait, ['executer p1', 'arreter']);

  const c = banc();
  c.suivie().essayerProjet(PROJET);
  c.placer({ cible: 'simulateur' });
  c.placer({ cible: 'carte' });
  assert.deepEqual(c.fait, ['executer p1']);
});

test('the page closes: the simulator stops', () => {
  const b = banc();
  b.suivie().essayerProjet(PROJET);
  b.miroir.quitter();
  assert.deepEqual(b.fait, ['executer p1', 'arreter']);
});

test('the engine is loaded as soon as the mirror is there, and the page open', () => {
  const { simulateur, fait } = fauxSimulateur({ etat: 'absent' });
  const miroir = creerMiroir(simulateur);
  miroir.placer({ ...EN_MIROIR, ouverte: false });
  miroir.placer({ ...EN_MIROIR, presentation: false });
  assert.deepEqual(fait, []);
  miroir.placer(EN_MIROIR);
  miroir.placer({ ...EN_MIROIR });
  assert.deepEqual(fait, ['preparer']);
});

test('what the simulator can do: vue, and what a run on the board does then', () => {
  const pasEncore = { dejaCharge: false };
  for (const [simulateur, situation, vue, fait] of [
    [{ ...pasEncore, etat: 'absent' }, {}, 'chargement', ['preparer']],
    [{ ...pasEncore, etat: 'chargement' }, {}, 'chargement', []],
    // The reload after a run: the run waits for the engine.
    [{ etat: 'chargement' }, {}, 'suit', ['executer p1']],
    [{ etat: 'execution' }, {}, 'suit', ['executer p1']],
    [{ etat: 'absent', echecChargement: true }, {}, 'echec', ['executer p1']],
    [{ ...pasEncore, etat: 'absent', echecChargement: true }, {}, 'echec', ['executer p1']],
    [{ etat: 'absent', echecChargement: true }, { isolation: 'cadre' }, 'indisponible', []],
    [{ ...pasEncore, etat: 'absent' }, { isolation: 'refusee' }, 'indisponible', []],
  ]) {
    const b = banc({ simulateur, situation });
    assert.equal(b.miroir.vue({ carteTourne: false }), vue);
    b.suivie().essayerProjet(PROJET);
    assert.deepEqual(b.fait, fait);
    assert.deepEqual(b.carte.fait, ['essayer p1']);
  }
});

test('a run that waits for the first loading gives way to the next one', () => {
  const b = banc({ simulateur: { dejaCharge: false, etat: 'absent', echecChargement: true } });
  b.suivie().essayerProjet(PROJET);
  // The engine loads again, the program waits for it.
  Object.assign(b.simulateur, { etat: 'chargement', echecChargement: false });
  b.suivie().essayerProjet(AUTRE);
  assert.deepEqual(b.fait, ['executer p1', 'executer p2']);
});

test('the board runs what the simulator did not get: it follows the next run', () => {
  assert.equal(banc().miroir.vue({ carteTourne: true }), 'prochain');
  assert.equal(banc().miroir.vue({ carteTourne: false }), 'suit');
});

test('when the simulated preview is ready while the board is still starting, vue reports avance', () => {
  const b = banc();
  b.suivie().essayerProjet(PROJET);
  // Simulator is already running while board startup has not entered programme yet.
  assert.equal(b.miroir.vue({ carteTourne: false, carteDemarre: true }), 'avance');
  // Simulator finished before board started: still clearly identified as simulated preview.
  Object.assign(b.simulateur, { etat: 'pret', fin: 'fin', arretPossible: false });
  assert.equal(b.miroir.vue({ carteTourne: false, carteDemarre: true }), 'avance');
  // Once the real board starts running, the normal mirror caption returns.
  assert.equal(b.miroir.vue({ carteTourne: true, carteDemarre: false }), 'suit');
});

test('an error of the simulator alone, in a line', () => {
  const traceback =
    'Traceback (most recent call last):\n  File "main.py", line 1, in <module>\nImportError: no module named \'xyz\'\n';
  const casse = TEXTES.simulateurArrete('worker error');
  for (const [trace, sortie, dit] of [
    [traceback, `avant\n${traceback}`, TEXTES.miroirArret("ImportError: no module named 'xyz'")],
    // An engine that broke has already said it stopped, in its output.
    [null, `avant\n${casse}\n`, casse],
    [null, 'avant\nperdu\n\n', TEXTES.miroirArret('perdu')],
  ]) {
    const b = banc();
    const lire = (carteEnErreur) => b.miroir.erreurSeule({ carteEnErreur, sortie });
    b.suivie().essayerProjet(PROJET);
    assert.equal(lire(false), null);
    Object.assign(b.simulateur, { fin: 'erreur', traceback: trace });
    assert.equal(lire(false), dit);
    assert.equal(lire(true), null);
    b.placer({ cible: 'simulateur' });
    assert.equal(lire(false), null);
  }
});

test('abonner tells what changes what it says', () => {
  const b = banc();
  let dits = 0;
  const quitter = b.miroir.abonner(() => {
    dits += 1;
  });
  const versions = new Set([b.miroir.version]);
  const change = (fn) => {
    fn();
    versions.add(b.miroir.version);
  };
  change(() => b.suivie().essayerProjet(PROJET));
  change(() => b.suivie().saisie.onCtrlD());
  change(() => b.placer({ presentation: false }));
  assert.equal(dits, 3);
  assert.equal(versions.size, 4);
  // The same situation: nothing to draw again.
  b.placer({ presentation: false });
  quitter();
  b.placer();
  assert.equal(dits, 3);
});

test('a line observed on the board: the mirror gets the project without any mark', () => {
  const b = banc();
  const recus = [];
  const { executer } = b.simulateur;
  b.simulateur.executer = (...args) => {
    recus.push(args);
    executer(args[0]);
  };
  const projet = { id: 'p1', fichiers: [{ nom: 'main.py', contenu: 'a()\n' }] };
  b.suivie().essayerProjet(projet, 1);
  assert.deepEqual(b.carte.fait, ['essayer p1 1']);
  assert.deepEqual(recus, [[projet]]);
  assert.equal(recus[0][0].fichiers[0].contenu, 'a()\n');
});

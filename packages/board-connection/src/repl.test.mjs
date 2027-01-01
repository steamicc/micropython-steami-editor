// Tests du protocole REPL brut (repl.mjs), avec une fausse carte MicroPython qui
// répond octet par octet comme la STeaMi (V1c, MicroPython 1.29) : invite
// normale, REPL brut, raw paste avec contrôle de flux, repli « R\x00 »,
// redémarrage logiciel. Le « programme » exécuté est simulé par chaque test.
// Lancer : npm run test:js
import test from 'node:test';
import assert from 'node:assert/strict';
import { dire, texteDe } from './dits.mjs';
import { createHash } from 'node:crypto';

import { creerFlash } from '../essais/flash-simulee.mjs';
import { ErreurLecteur } from './carte-logique.mjs';
import {
  ArretDemande,
  ErreurDelai,
  TEXTE_FLASH_PLEINE,
  DELAI_INVITE_MS,
  PAQUET,
  PAUSE_INTERRUPTION_MS,
  PAUSE_MS,
  creerRepl,
  estBanniereMicroPython,
} from './repl.mjs';

const BANNIERE =
  'MicroPython c0ed7d70da-dirty on 2026-11-26; STEAM32-WB55 with STM32WB55RGV6\r\n' +
  'Type "help()" for more information.\r\n';
const INVITE_BRUT = 'raw REPL; CTRL-B to exit\r\n>';
const TRACEBACK_ZERO =
  'Traceback (most recent call last):\r\n' +
  '  File "<stdin>", line 1, in <module>\r\n' +
  'ZeroDivisionError: divide by zero\r\n';
const TRACEBACK_INTERRUPTION =
  'Traceback (most recent call last):\r\n' +
  '  File "<stdin>", line 2, in <module>\r\n' +
  'KeyboardInterrupt: \r\n';
const TRACEBACK_SYNTAXE =
  'Traceback (most recent call last):\r\n' +
  '  File "<stdin>", line 3\r\n' +
  'SyntaxError: invalid syntax\r\n';
const LIGNE_ARDUINO = 'Voltage:            4168 mV\r\n';

const encodeur = new TextEncoder();
const decoder = (octets) => new TextDecoder().decode(Uint8Array.from(octets));

// Fausse carte. Options :
// - rawPaste : true (accepté), false (« R\x00 »), 'inconnu' (firmware sans raw paste) ;
// - fenetre : taille de la fenêtre de raw paste ;
// - arduino : la carte fait tourner un programme Arduino (ne répond pas au REPL) ;
// - decoupe : tailles successives des morceaux livrés à l'écouteur ;
// - octetApres : en raw paste, la carte envoie un octet inattendu après n octets ;
// - abandonApres : en raw paste, la carte abandonne après n octets (erreur de syntaxe) ;
// - programme(code) : ce que fait le code reçu, { sortie, erreur }, { infini: ligne }
//   (imprime sans fin jusqu'à Ctrl-C), { bloque: true } (ignore Ctrl-C),
//   { flux: [parties] } (tel quel, la fin comprise : ce qui reste après un débordement
//   du DAPLink) ou { flux, puis: [parties], apres: ms } (tourne encore ms de plus).
function fausseCarte({
  rawPaste = true,
  fenetre = 128,
  arduino = false,
  decoupe = [1, 7, 3, 64],
  abandonApres = null,
  octetApres = null,
  programme = () => ({}),
} = {}) {
  const ecouteurs = new Set();
  // mainPy : redémarrages qui auraient relancé le main.py de l'utilisateur.
  const journal = {
    ecritures: [],
    codes: [],
    modes: [],
    depassements: 0,
    redemarrages: 0,
    mainPy: 0,
    // Suite des codes lancés (« code ») et des redémarrages (« redemarrage »).
    ordre: [],
  };
  let mode = 'normal';
  let ligne = [];
  let entete = [];
  let recus = 0;
  let accorde = 0;
  let execution = null;
  let iDecoupe = 0;

  // Livraison asynchrone, dans l'ordre, en morceaux de tailles variées.
  function livrer(octets, avant) {
    setImmediate(() => {
      avant?.();
      for (const fn of ecouteurs) fn(octets);
    });
  }

  function emettre(...parties) {
    for (const partie of parties) {
      const octets = typeof partie === 'string' ? encodeur.encode(partie) : Uint8Array.from(partie);
      for (let i = 0; i < octets.length;) {
        const n = decoupe[iDecoupe++ % decoupe.length];
        livrer(octets.slice(i, i + n));
        i += n;
      }
    }
  }

  // La carte a lu une fenêtre entière : elle en accorde une autre (« \x01 »).
  function accorder() {
    livrer(Uint8Array.of(1), () => {
      accorde += fenetre;
    });
  }

  function finir(sortie, erreur) {
    emettre(sortie, [4], erreur, [4], '>');
    mode = 'brut';
  }

  function lancer(code, enPaste) {
    journal.codes.push(code);
    journal.ordre.push('code');
    journal.modes.push(enPaste ? 'paste' : 'brut');
    if (!enPaste) emettre('OK');
    const r = programme(code) ?? {};
    if (r.infini !== undefined) {
      mode = 'execution';
      execution = { bloque: false };
      const tic = () => {
        if (mode !== 'execution') return;
        emettre(r.infini);
        setTimeout(tic, 2);
      };
      tic();
    } else if (r.bloque) {
      mode = 'execution';
      execution = { bloque: true };
    } else if (r.flux) {
      emettre(...r.flux);
      mode = 'brut';
      if (!r.puis) return;
      mode = 'execution';
      execution = { bloque: false, recus: [] };
      setTimeout(() => {
        if (mode !== 'execution') return;
        emettre(...r.puis);
        mode = 'brut';
        // Ce que le programme n'a pas lu attend le REPL.
        for (const o of execution.recus) traiter(o);
      }, r.apres);
    } else {
      finir(r.sortie ?? '', r.erreur ?? '');
    }
  }

  function traiter(o) {
    switch (mode) {
      case 'normal':
        if (o === 3) emettre('\r\n>>> ');
        else if (o === 2) emettre('\r\n', BANNIERE, '>>> ');
        else if (o === 1) {
          mode = 'brut';
          ligne = [];
          emettre(INVITE_BRUT);
        } else if (o === 4) {
          // En REPL normal, le redémarrage logiciel relance boot.py et main.py.
          journal.redemarrages++;
          journal.ordre.push('redemarrage');
          journal.mainPy++;
          emettre('MPY: soft reboot\r\n', BANNIERE, '>>> ');
        } else emettre([o]);
        break;
      case 'brut':
        if (o === 1) {
          ligne = [];
          emettre(INVITE_BRUT);
        } else if (o === 2) {
          mode = 'normal';
          emettre('\r\n', BANNIERE, '>>> ');
        } else if (o === 3) ligne = [];
        else if (o === 4) {
          if (ligne.length === 0) {
            // En REPL brut : redémarrage sans main.py, retour au REPL brut.
            journal.redemarrages++;
            journal.ordre.push('redemarrage');
            emettre('OK\r\nMPY: soft reboot\r\n', INVITE_BRUT);
          } else lancer(decoder(ligne), false);
          ligne = [];
        } else if (o === 5 && rawPaste !== 'inconnu') {
          mode = 'entete';
          entete = [];
        } else ligne.push(o);
        break;
      case 'entete':
        entete.push(o);
        if (entete.length < 2) break;
        if (entete[0] !== 0x41 || entete[1] !== 1) mode = 'brut';
        else if (!rawPaste) {
          mode = 'brut';
          emettre('R', [0]);
        } else {
          mode = 'paste';
          ligne = [];
          recus = 0;
          accorde = fenetre;
          emettre('R', [1], [fenetre & 0xff, fenetre >> 8]);
        }
        break;
      case 'paste':
        if (o === 4) {
          emettre([4]);
          lancer(decoder(ligne), true);
        } else if (o === 3) {
          emettre([4]);
          finir('', TRACEBACK_INTERRUPTION);
        } else {
          recus++;
          if (recus > accorde) journal.depassements++;
          ligne.push(o);
          if (recus % fenetre === 0) accorder();
          if (recus === octetApres) emettre([7]);
          if (recus === abandonApres) {
            emettre([4]);
            mode = 'vidange';
          }
        }
        break;
      case 'vidange':
        if (o === 3 || o === 4) finir('', TRACEBACK_SYNTAXE);
        break;
      case 'execution':
        if (o === 3 && !execution.bloque) {
          execution = null;
          finir('', TRACEBACK_INTERRUPTION);
        } else execution.recus?.push(o);
        break;
    }
  }

  return {
    journal,
    get mode() {
      return mode;
    },
    get ecouteurs() {
      return ecouteurs.size;
    },
    ecouter(fn) {
      ecouteurs.add(fn);
      return () => ecouteurs.delete(fn);
    },
    async ecrire(octets) {
      journal.ecritures.push(Uint8Array.from(octets));
      if (arduino) {
        emettre(LIGNE_ARDUINO);
        return;
      }
      for (const o of octets) traiter(o);
    },
  };
}

const DELAIS_TESTS = {
  invite: 50,
  renvoi: 10,
  reponse: 500,
  commande: 2000,
  arret: 50,
  silence: 20,
};

function replSur(carte, options = {}) {
  const pauses = [];
  const repl = creerRepl({
    ecrire: carte.ecrire,
    ecouter: carte.ecouter,
    attendre: async (ms) => {
      pauses.push(ms);
    },
    delais: DELAIS_TESTS,
    ...options,
  });
  return { repl, pauses };
}

// Exécute du code et rassemble la sortie transmise au fil de l'eau.
async function lancer(repl, code, options = {}) {
  const morceaux = [];
  const r = await repl.executer(code, { surSortie: (t) => morceaux.push(t), ...options });
  return { ...r, sortie: morceaux.join(''), morceaux };
}

async function jusqua(condition, ms = 2000) {
  const debut = Date.now();
  while (!condition()) {
    if (Date.now() - debut > ms) throw new Error('condition jamais remplie');
    await new Promise((r) => setTimeout(r, 2));
  }
}

const tousLesOctets = (ecritures) => ecritures.flatMap((e) => [...e]);

test('constantes : valeurs retenues à la tâche 1', () => {
  assert.equal(DELAI_INVITE_MS, 2500);
  assert.equal(PAQUET, 62);
  assert.equal(PAUSE_MS, 5);
});

test('executer : renvoie la sortie et pas d’erreur pour print(1+1)', async () => {
  const carte = fausseCarte({
    programme: (code) => (code === 'print(1+1)' ? { sortie: '2\r\n' } : { erreur: 'inconnu' }),
  });
  const { repl } = replSur(carte);
  const r = await lancer(repl, 'print(1+1)');
  assert.equal(r.sortie, '2\r\n');
  assert.equal(r.erreur, null);
  assert.equal(r.arrete, false);
  assert.deepEqual(carte.journal.modes, ['paste']);
  assert.equal(carte.ecouteurs, 0, "l'écouteur est retiré après l'opération");
});

test('executer : traceback renvoyé dans erreur', async () => {
  const carte = fausseCarte({ programme: () => ({ erreur: TRACEBACK_ZERO }) });
  const { repl } = replSur(carte);
  const r = await lancer(repl, '1/0');
  assert.equal(r.sortie, '');
  assert.equal(r.erreur, TRACEBACK_ZERO);
});

test('executer : sortie UTF-8 reçue octet par octet', async () => {
  const carte = fausseCarte({ decoupe: [1], programme: () => ({ sortie: 'été à 20 °C\r\n' }) });
  const { repl } = replSur(carte);
  const r = await lancer(repl, 'print("été à 20 °C")');
  assert.equal(r.sortie, 'été à 20 °C\r\n');
  assert.ok(r.morceaux.every((m) => !m.includes('�')));
});

test("executer : code envoyé par paquets de 'paquet' octets (raw paste)", async () => {
  const code = Array.from({ length: 40 }, (_, i) => `print("ligne ${i} é")`).join('\n');
  const carte = fausseCarte();
  const { repl } = replSur(carte);
  await lancer(repl, code);
  assert.deepEqual(carte.journal.codes, [code], 'code reçu à l’identique (UTF-8)');
  assert.deepEqual(carte.journal.modes, ['paste']);
  assert.ok(carte.journal.ecritures.every((e) => e.length <= PAQUET));
  assert.equal(carte.journal.depassements, 0, 'jamais plus que la fenêtre accordée');
});

test("executer : code envoyé par paquets de 'paquet' octets (REPL brut, après R\\x00)", async () => {
  const code = 'x = 1\n'.repeat(50);
  const carte = fausseCarte({ rawPaste: false });
  const { repl, pauses } = replSur(carte, { paquet: 16, pause: 7 });
  await lancer(repl, code);
  assert.deepEqual(carte.journal.codes, [code]);
  assert.deepEqual(carte.journal.modes, ['brut']);
  const ecritures = carte.journal.ecritures;
  assert.ok(ecritures.every((e) => e.length <= 16));
  // Les octets du code partent en paquets de 16, séparés par la pause.
  const paquetsCode = ecritures.filter((e) => e.length === 16);
  assert.equal(paquetsCode.length, Math.floor(code.length / 16));
  assert.ok(pauses.filter((ms) => ms === 7).length >= Math.ceil(code.length / 16) - 1);

  // Le refus est retenu : l'exécution suivante ne redemande pas le raw paste.
  const avant = carte.journal.ecritures.length;
  await lancer(repl, 'y = 2');
  const nouvelles = tousLesOctets(carte.journal.ecritures.slice(avant));
  assert.ok(!nouvelles.includes(5));
  assert.deepEqual(carte.journal.modes, ['brut', 'brut']);
});

test('executer : firmware sans raw paste, repli en REPL brut', async () => {
  const carte = fausseCarte({ rawPaste: 'inconnu', programme: () => ({ sortie: 'ok\r\n' }) });
  const { repl } = replSur(carte);
  const r = await lancer(repl, 'print("ok")');
  assert.equal(r.sortie, 'ok\r\n');
  assert.deepEqual(carte.journal.modes, ['brut']);
});

test('executer : la carte abandonne le raw paste (erreur de syntaxe)', async () => {
  const code = 'a = (\n' + '# commentaire\n'.repeat(30);
  const carte = fausseCarte({ abandonApres: 70 });
  const { repl } = replSur(carte);
  const r = await lancer(repl, code);
  assert.equal(r.erreur, TRACEBACK_SYNTAXE);
  assert.ok(tousLesOctets(carte.journal.ecritures).length < code.length, 'envoi interrompu');
});

test('executer : sortie continue (1000 lignes) puis fin détectée', async () => {
  const attendu = Array.from({ length: 1000 }, (_, i) => `ligne ${i} : é\r\n`).join('');
  const carte = fausseCarte({ decoupe: [5, 61, 13, 200], programme: () => ({ sortie: attendu }) });
  const { repl } = replSur(carte);
  const r = await lancer(repl, 'for i in range(1000): print("ligne", i, ": é")');
  assert.equal(r.sortie, attendu);
  assert.equal(r.erreur, null);
  assert.ok(r.morceaux.length > 1, 'sortie transmise au fil de l’eau');
  // La carte est de nouveau prête : une autre exécution passe.
  assert.equal((await lancer(repl, 'print(1+1)')).erreur, null);
});

test('executer : délai dépassé si MicroPython ne répond pas', async () => {
  const carte = fausseCarte({ arduino: true });
  const { repl } = replSur(carte);
  await assert.rejects(repl.executer('print(1)'), (err) => {
    assert.ok(err instanceof ErreurLecteur);
    assert.match(err.message, /ne répond pas/);
    assert.equal(err.raison, 'sans-reponse');
    return true;
  });
  assert.equal(carte.ecouteurs, 0);
});

// Le DAPLink remplace par ce texte ce qu'il n'a pas pu garder (page figée) : la fin
// du programme peut être dedans.
const PERTE = '<DAPLink:Overflow>\n';
const sondes = (carte) => {
  // Après le Ctrl-D qui a lancé le programme.
  const octets = tousLesOctets(carte.journal.ecritures);
  return octets.slice(octets.lastIndexOf(4) + 1).filter((o) => o === 1).length;
};
const RETROUVER = { retrouverFin: true };

for (const [quoi, flux, attendu] of [
  ['tout', ['a\n', PERTE], { erreur: null, sortie: `a\n${PERTE}` }],
  ['les deux \\x04', ['a\n', PERTE, '>'], { erreur: null, sortie: `a\n${PERTE}>` }],
  ['le premier \\x04', ['a\n', PERTE, [4], '>'], { erreur: null, sortie: `a\n${PERTE}` }],
  // Le marqueur seul n'est pas un message d'erreur de Python.
  ['tout après le premier \\x04', ['a\n', [4], PERTE], { erreur: null, sortie: 'a\n' }],
  [
    'la fin du traceback',
    ['a\n', [4], 'Traceback (most recent', PERTE, '>'],
    { erreur: `Traceback (most recent${PERTE}`, sortie: 'a\n' },
  ],
]) {
  test(`executer : fin perdue dans un débordement (${quoi}), retrouvée`, async () => {
    const carte = fausseCarte({ programme: () => ({ flux }) });
    const { repl } = replSur(carte);
    const r = await lancer(repl, 'x', RETROUVER);
    assert.deepEqual(
      { erreur: r.erreur, sortie: r.sortie, arrete: r.arrete, finPerdue: r.finPerdue },
      { ...attendu, arrete: false, finPerdue: true },
    );
    assert.equal(sondes(carte), 1);
    // La carte sert encore.
    assert.equal(carte.mode, 'brut');
  });
}

test('executer : débordement au milieu, fin reçue : rien n’est demandé à la carte', async () => {
  const carte = fausseCarte({
    programme: () => ({ flux: ['a\n', PERTE, 'b\n', [4], [4], '>'] }),
  });
  const { repl } = replSur(carte);
  const r = await lancer(repl, 'x', RETROUVER);
  assert.deepEqual([r.sortie, r.erreur, r.finPerdue], [`a\n${PERTE}b\n`, null, undefined]);
  assert.equal(sondes(carte), 0);
});

test('executer : après un débordement, un programme silencieux qui tourne encore est suivi jusqu’au bout', async () => {
  const carte = fausseCarte({
    programme: (code) =>
      code === 'x'
        ? { flux: ['a\n', PERTE], puis: ['raw\n', [4], TRACEBACK_ZERO, [4], '>'], apres: 120 }
        : { sortie: 'suite\n' },
  });
  const { repl } = replSur(carte);
  const r = await lancer(repl, 'x', RETROUVER);
  assert.deepEqual([r.sortie, r.erreur], [`a\n${PERTE}raw\n`, TRACEBACK_ZERO]);
  assert.equal(r.finPerdue, undefined);
  assert.equal(sondes(carte), 1);
  // La réponse à la demande, arrivée après la fin, n'est pas prise pour la suite.
  assert.equal((await lancer(repl, 'y', RETROUVER)).sortie, 'suite\n');
});

test('executer : la réponse perdue à son tour est redemandée', async () => {
  const carte = fausseCarte({
    programme: () => ({ flux: ['a\n', PERTE], puis: ['b\n', PERTE], apres: 60 }),
  });
  const vraie = carte.ecrire;
  let premiere = true;
  carte.ecrire = async (octets) => {
    // La première demande n'atteint pas le REPL.
    if (carte.mode === 'execution' && octets.length === 1 && octets[0] === 1 && premiere) {
      premiere = false;
      return;
    }
    await vraie(octets);
  };
  const { repl } = replSur(carte);
  const r = await lancer(repl, 'x', RETROUVER);
  assert.equal(premiere, false);
  assert.equal(r.finPerdue, true);
  assert.equal(r.sortie, `a\n${PERTE}b\n${PERTE}`);
});

test('executer : fin perdue, un Timer du programme affiche encore : demandée quand même', async () => {
  const carte = fausseCarte({ programme: () => ({ flux: ['a\n', PERTE] }) });
  let livrer;
  const { repl } = replSur({ ...carte, ecouter: (fn) => carte.ecouter((livrer = fn)) });
  const fin = lancer(repl, 'x', RETROUVER);
  // Pas avant : le Timer écrirait dans les réponses du REPL brut.
  await jusqua(() => carte.journal.codes.length === 1);
  const timer = setInterval(() => livrer(encodeur.encode('t')), 5);
  try {
    assert.equal((await fin).finPerdue, true);
  } finally {
    clearInterval(timer);
  }
});

test('executer : des débordements sans fin ne remplissent pas l’entrée de la carte', async () => {
  const carte = fausseCarte({
    programme: () => ({ flux: ['a\n', PERTE], puis: [], apres: 5000 }),
  });
  let livrer;
  const { repl } = replSur(
    { ...carte, ecouter: (fn) => carte.ecouter((livrer = fn)) },
    { delais: { ...DELAIS_TESTS, silence: 1 } },
  );
  const fin = lancer(repl, 'x', RETROUVER);
  await jusqua(() => sondes(carte) === 1);
  for (let i = 0; i < 130; i++) {
    livrer(encodeur.encode(PERTE));
    await new Promise((r) => setTimeout(r, 4));
  }
  assert.equal(sondes(carte), 100);
  assert.equal(await repl.arreter(), true);
  assert.equal((await fin).arrete, true);
});

test('executer : sans retrouverFin, rien n’est envoyé à un programme qui lit le clavier', async () => {
  const carte = fausseCarte({
    programme: () => ({ flux: ['a\n', PERTE], puis: [[4], [4], '>'], apres: 80 }),
  });
  const { repl } = replSur(carte);
  const r = await lancer(repl, 'x');
  assert.equal(r.erreur, null);
  assert.equal(sondes(carte), 0);
});

test('executer : un programme silencieux sans débordement ne reçoit rien', async () => {
  const carte = fausseCarte({
    programme: () => ({ flux: ['a\n'], puis: [[4], [4], '>'], apres: 80 }),
  });
  const { repl } = replSur(carte);
  await lancer(repl, 'x', RETROUVER);
  assert.equal(sondes(carte), 0);
});

test('arreter : un programme arrêté pendant qu’on cherche sa fin', async () => {
  const carte = fausseCarte({
    programme: () => ({ flux: ['a\n', PERTE], puis: [], apres: 5000 }),
  });
  const { repl } = replSur(carte);
  const fin = lancer(repl, 'x', RETROUVER);
  await jusqua(() => sondes(carte) === 1);
  assert.equal(await repl.arreter(), true);
  assert.equal((await fin).arrete, true);
});

test('executer : silenceMax, levée après un silence, pas avant, et la suite reprend la main', async () => {
  const carte = fausseCarte({
    programme: (code) =>
      code === 'lent'
        ? { flux: ['a'], puis: ['b\r\n', [4], [4], '>'], apres: 5000 }
        : code === 'bavard'
          ? { infini: 'tic\r\n' }
          : { sortie: 'ok\r\n' },
  });
  const { repl } = replSur(carte);
  await assert.rejects(repl.executer('lent', { silenceMax: 40 }), ErreurDelai);
  assert.equal(carte.mode, 'execution', 'le code tourne encore');
  assert.equal((await lancer(repl, 'print("ok")')).sortie, 'ok\r\n', 'il est interrompu');
  // Une carte qui envoie n'est pas silencieuse.
  let finie = false;
  const bavard = repl.executer('bavard', { silenceMax: 200 }).finally(() => (finie = true));
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(finie, false);
  await repl.arreter();
  assert.equal((await bavard).arrete, true);
});

test('executer : attendreEncore, le silence dure tant qu’il le dit', async () => {
  const carte = fausseCarte({ programme: () => ({ bloque: true }) });
  const { repl } = replSur(carte);
  let encore = true;
  let finie = false;
  const muet = repl
    .executer('muet', { silenceMax: 40, attendreEncore: () => encore })
    .finally(() => (finie = true));
  muet.catch(() => {});
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(finie, false);
  assert.equal(carte.mode, 'execution');
  encore = false;
  await assert.rejects(muet, ErreurDelai);
});

test('arreter : interrompt un programme sans fin, la sortie arrive pendant qu’il tourne', async () => {
  const carte = fausseCarte({ programme: () => ({ infini: 'tic\r\n' }) });
  const { repl } = replSur(carte);
  const morceaux = [];
  const execution = repl.executer('while True: print("tic")', {
    surSortie: (t) => morceaux.push(t),
  });
  await jusqua(() => morceaux.join('').split('tic').length > 5);
  assert.equal(await repl.arreter(), true, 'remise à zéro confirmée');
  const r = await execution;
  assert.deepEqual(r, { erreur: null, arrete: true });
  assert.equal(carte.journal.redemarrages, 1, 'redémarrage logiciel (Ctrl-D)');
  assert.equal(carte.journal.mainPy, 0, 'main.py n’est pas relancé');
  assert.equal(carte.mode, 'normal', 'retour au REPL normal');
  assert.equal(carte.ecouteurs, 0);
});

test('arreter : un programme qui ignore Ctrl-C ne bloque pas executer', async () => {
  const carte = fausseCarte({ programme: () => ({ bloque: true }) });
  const { repl } = replSur(carte);
  const execution = repl.executer('while True: pass');
  await jusqua(() => carte.mode === 'execution');
  assert.equal(await repl.arreter(), false, 'la carte n’a pas répondu : appuyer sur Reset');
  assert.deepEqual(await execution, { erreur: null, arrete: true });
  assert.equal(carte.journal.mainPy, 0, 'pas de Ctrl-D hors du REPL brut');
  assert.equal(carte.journal.redemarrages, 0);
});

test('arreter : un Ctrl-C qui ne part pas ne bloque pas la commande suivante', async () => {
  const carte = fausseCarte({
    programme: (code) => (code.includes('while') ? { infini: 'tic\r\n' } : { sortie: 'ok\r\n' }),
  });
  const vraie = carte.ecrire;
  let panne = false;
  carte.ecrire = async (octets) => {
    if (panne) {
      panne = false;
      throw new Error('Bad status for 8 -> 0');
    }
    await vraie(octets);
  };
  const { repl } = replSur(carte);
  const execution = repl.executer('while True: print("tic")');
  await jusqua(() => carte.mode === 'execution');
  panne = true;
  await assert.rejects(repl.arreter(), /Bad status/);
  assert.deepEqual(await execution, { erreur: null, arrete: true });
  // La remise à zéro, déjà en file, a arrêté le programme : la suite passe.
  assert.deepEqual(await repl.executer('print("ok")'), { erreur: null, arrete: false });
  assert.equal(carte.ecouteurs, 0);
});

test('arreter : false si MicroPython ne répond pas (programme Arduino)', async () => {
  const carte = fausseCarte({ arduino: true });
  const { repl } = replSur(carte);
  assert.equal(await repl.arreter(), false);
  assert.equal(carte.ecouteurs, 0);
});

test('arreter : un executer demandé pendant l’arrêt passe après la remise à zéro', async () => {
  const carte = fausseCarte({
    programme: (code) => (code.includes('while') ? { infini: 'tic\r\n' } : { sortie: 'après\r\n' }),
  });
  const { repl } = replSur(carte);
  const morceaux = [];
  const premier = repl.executer('while True: print("tic")', {
    surSortie: (t) => morceaux.push(t),
  });
  await jusqua(() => morceaux.join('').includes('tic'));
  // « Lancer » juste après « Arrêter », sans attendre la fin de l'arrêt.
  const arret = repl.arreter();
  const second = lancer(repl, 'print("après")');
  assert.equal(await arret, true);
  assert.deepEqual(await premier, { erreur: null, arrete: true });
  const r = await second;
  assert.equal(r.sortie, 'après\r\n');
  assert.equal(r.arrete, false, 'le nouveau programme n’est pas arrêté');
  assert.deepEqual(carte.journal.ordre, ['code', 'redemarrage', 'code']);
  assert.equal(carte.journal.mainPy, 0);
});

// Une carte qui démarre : sourde, puis son main.py tourne et lit ce qui arrive, sauf Ctrl-C qui l'arrête.
function carteQuiDemarre() {
  const carte = fausseCarte();
  const lus = [];
  let etat = 'demarrage';
  return {
    ...carte,
    lus,
    demarrer() {
      if (etat === 'demarrage') etat = 'main';
    },
    async ecrire(octets) {
      if (etat === 'demarrage') return;
      if (etat === 'main') {
        const fin = octets.indexOf(3);
        lus.push(...(fin < 0 ? octets : octets.slice(0, fin)));
        if (fin < 0) return;
        etat = 'repl';
        octets = octets.slice(fin);
      }
      await carte.ecrire(octets);
    },
  };
}

for (const [nom, agir] of [
  ['interrompre', (repl) => repl.interrompre()],
  ['executer', async (repl) => (await lancer(repl, 'print(1)')).erreur === null],
  ['arreter', (repl) => repl.arreter()],
]) {
  test(`${nom} : un main.py qui démarre pendant la pause est arrêté, et ne lit rien`, async () => {
    const carte = carteQuiDemarre();
    const { repl } = replSur(carte, {
      attendre: async (ms) => {
        if (ms === PAUSE_INTERRUPTION_MS) carte.demarrer();
      },
    });
    assert.equal(await agir(repl), true);
    assert.deepEqual(carte.lus, []);
  });
}

test('arreter : depuis le REPL normal, redémarre en REPL brut puis revient à >>>', async () => {
  const carte = fausseCarte({ programme: () => ({ sortie: '2\r\n' }) });
  const { repl } = replSur(carte);
  assert.equal(await repl.interrompre(), true);
  assert.equal(await repl.arreter(), true);
  assert.equal(carte.journal.redemarrages, 1);
  assert.equal(carte.journal.mainPy, 0);
  assert.equal(carte.mode, 'normal');
  // La carte reste utilisable ensuite.
  assert.equal((await lancer(repl, 'print(1+1)')).sortie, '2\r\n');
});

test('arreter : sans programme en cours, remet la carte à zéro', async () => {
  const carte = fausseCarte();
  const { repl } = replSur(carte);
  assert.equal(await repl.arreter(), true);
  assert.equal(carte.journal.redemarrages, 1);
  assert.equal(carte.journal.mainPy, 0, 'main.py n’est pas relancé');
  assert.equal(carte.mode, 'normal');
});

test('interrompre : une carte encore sourde après la pause est reprise sans attendre la fin du délai', async () => {
  const carte = carteQuiDemarre();
  const { repl } = replSur(carte, { delais: { ...DELAIS_TESTS, invite: 400, renvoi: 40 } });
  setTimeout(() => carte.demarrer(), 15);
  const debut = performance.now();
  assert.equal(await repl.interrompre(), true);
  assert.ok(performance.now() - debut < 300, 'avant la fin du délai');
  assert.deepEqual(carte.lus, []);
});

test('interrompre : le programme dit qu’il s’arrête, rien n’est renvoyé avant l’invite', async () => {
  const ecrits = [];
  let ecouteur;
  const carte = {
    ecouter: (fn) => {
      ecouteur = fn;
      return () => {};
    },
    ecrire: async (octets) => {
      ecrits.push([...octets]);
      if (ecrits.length > 1) return;
      ecouteur(encodeur.encode(TRACEBACK_INTERRUPTION));
      // Les LED clignotent, puis l'invite.
      setTimeout(() => ecouteur(encodeur.encode(`${BANNIERE}>>> `)), 60);
    },
  };
  const { repl } = replSur(carte, { delais: { ...DELAIS_TESTS, invite: 400, renvoi: 10 } });
  assert.equal(await repl.interrompre(), true);
  assert.deepEqual(ecrits, [
    [13, 3, 3],
    [3, 2],
  ]);
});

// Programme simulé du disque en RAM : montage, écriture en base64.
function disqueRam() {
  const fichiers = new Map();
  const etat = { montages: 0, fichiers };
  etat.programme = (code) => {
    if (code.includes('vfs.mount(')) {
      etat.montages++;
      return {};
    }
    const m = /open\('\/ram\/([^']+)', '(wb|ab)'\)[\s\S]*a2b_base64\('([A-Za-z0-9+/=]*)'\)/.exec(
      code,
    );
    if (!m) return { erreur: 'Traceback (most recent call last):\r\nNameError: inconnu\r\n' };
    const morceau = Buffer.from(m[3], 'base64');
    const avant = m[2] === 'ab' ? fichiers.get(m[1]) : Buffer.alloc(0);
    fichiers.set(m[1], Buffer.concat([avant, morceau]));
    return {};
  };
  return etat;
}

test('ecrireFichierRam : contenu avec é, guillemets, \\ et \\x04 relu à l’identique', async () => {
  const disque = disqueRam();
  const carte = fausseCarte({ programme: disque.programme });
  const { repl } = replSur(carte);
  const contenu = "# é \"x\" 'y' \\ \x04 fin\nLED = 'ok-ram'\n";
  await repl.ecrireFichierRam('pins.py', contenu);
  assert.equal(disque.fichiers.get('pins.py').toString('utf8'), contenu);
  assert.ok(disque.montages >= 1);
  // Le contenu n'est jamais inséré tel quel dans le code Python.
  for (const code of carte.journal.codes) {
    assert.ok(!code.includes('\x04') && !code.includes('é') && !code.includes('ok-ram'));
  }
});

test('ecrireFichierRam : gros fichier envoyé en plusieurs morceaux, plusieurs fichiers', async () => {
  const disque = disqueRam();
  const carte = fausseCarte({ programme: disque.programme });
  const { repl } = replSur(carte);
  const gros = Array.from({ length: 600 }, (_, i) => `V${i} = "é${i}"\n`).join('');
  await repl.ecrireFichierRam('mesh.py', gros);
  await repl.ecrireFichierRam('vide.py', '');
  assert.equal(disque.fichiers.get('mesh.py').toString('utf8'), gros);
  assert.equal(disque.fichiers.get('vide.py').length, 0);
  assert.ok(carte.journal.codes.filter((c) => c.includes("'ab'")).length >= 2);
});

test('ecrireFichierRam : erreur de la carte et nom invalide', async () => {
  const carte = fausseCarte({
    programme: (code) =>
      code.includes('a2b_base64')
        ? { erreur: 'Traceback (most recent call last):\r\nOSError: 28\r\n' }
        : {},
  });
  const { repl } = replSur(carte);
  // Le lecteur ne peut rien y faire : le message dit à qui le signaler.
  await assert.rejects(repl.ecrireFichierRam('gros.py', 'x'), {
    message:
      /plein.*Signaler le problème sur https:\/\/github\.com\/steamicc\/micropython-steami-editor\/issues\./,
    raison: 'disque-plein',
  });
  await assert.rejects(repl.ecrireFichierRam('../main.py', 'x'), ErreurLecteur);
  await assert.rejects(repl.ecrireFichierRam("a'b.py", 'x'), ErreurLecteur);
});

test('ecrireFichierRam : autre erreur de la carte → message qui dit quoi faire', async () => {
  const carte = fausseCarte({
    programme: (code) =>
      code.includes('a2b_base64')
        ? { erreur: 'Traceback (most recent call last):\r\nMemoryError: \r\n' }
        : {},
  });
  const { repl } = replSur(carte);
  await assert.rejects(
    repl.ecrireFichierRam('pins.py', 'x'),
    /Impossible d'écrire pins\.py sur la carte \(MemoryError:\)\. Signaler le problème/,
  );
});

test('ecrireFichierRam : arrêtée pendant l’écriture (KeyboardInterrupt) → ArretDemande', async () => {
  // L'écriture tourne encore quand Ctrl-C arrive : la carte répond par un
  // traceback KeyboardInterrupt, qui n'est pas une erreur pour le lecteur.
  const carte = fausseCarte({
    programme: (code) => (code.includes('a2b_base64') ? { infini: '' } : {}),
  });
  const { repl } = replSur(carte);
  const ecriture = repl.ecrireFichierRam('pins.py', 'A = 1');
  ecriture.catch(() => {});
  await jusqua(() => carte.mode === 'execution');
  const arret = repl.arreter();
  await assert.rejects(ecriture, ArretDemande);
  assert.equal(await arret, true);
});

test('ecrireFichierRam : arrêt demandé pendant la dernière commande, finie normalement → ArretDemande', async () => {
  // Ctrl-C arrive au REPL brut après la fin de la commande : il n'y efface
  // que la ligne, la commande se termine sans erreur. L'arrêt doit quand même
  // être rendu à l'appelant, qui ne doit rien lancer ensuite.
  let arret = null;
  let repl;
  const carte = fausseCarte({
    programme: (code) => {
      if (code.includes('a2b_base64')) arret ??= repl.arreter();
      return {};
    },
  });
  ({ repl } = replSur(carte));
  await assert.rejects(repl.ecrireFichierRam('pins.py', 'A = 1'), ArretDemande);
  assert.equal(await arret, true);
});

test('lireVersion : "v0.29.0", "dev", puis null sans module', async () => {
  for (const version of ['v0.29.0', 'dev', null]) {
    const carte = fausseCarte({
      programme: (code) =>
        code.includes('steami.version') ? { sortie: `${JSON.stringify(version)}\r\n` } : {},
    });
    const { repl } = replSur(carte);
    assert.equal(await repl.lireVersion(), version);
  }
});

test('interrompre : true quand l’invite >>> arrive', async () => {
  const carte = fausseCarte();
  const { repl } = replSur(carte);
  assert.equal(await repl.interrompre(), true);
});

test('interrompre : true aussi si la carte était restée en REPL brut', async () => {
  const carte = fausseCarte();
  const { repl } = replSur(carte);
  await lancer(repl, 'print(1)');
  assert.equal(carte.mode, 'brut');
  assert.equal(await repl.interrompre(), true);
  assert.equal(carte.mode, 'normal');
});

test('interrompre : false sans invite dans le délai', async () => {
  const carte = fausseCarte({ arduino: true });
  const { repl } = replSur(carte);
  const debut = Date.now();
  assert.equal(await repl.interrompre(), false);
  assert.ok(Date.now() - debut >= DELAIS_TESTS.invite - 5);
  assert.equal(carte.ecouteurs, 0);
});

test('estBanniereMicroPython : vrai pour la bannière STeaMi, faux pour une sortie Arduino', () => {
  assert.equal(estBanniereMicroPython(BANNIERE), true);
  assert.equal(
    estBanniereMicroPython('MicroPython v1.29.0 on 2026-11-26; STEAM32-WB55 with STM32WB55RGV6'),
    true,
  );
  assert.equal(estBanniereMicroPython(LIGNE_ARDUINO), false);
  assert.equal(estBanniereMicroPython('MicroPython est super'), false);
  assert.equal(estBanniereMicroPython(''), false);
});

// Le /flash simulé, commun à toutes les suites. initial : chemins depuis /flash.
const disqueFlash = (fichiers = {}) =>
  creerFlash({
    fichiers,
    sha256: (octets) => createHash('sha256').update(octets).digest('hex'),
  });

// Morceaux de fichiers écrits sur le /flash de cette carte.
const ecritures = (carte) =>
  carte.journal.codes.filter((code) => code.startsWith('def _ecrire():')).length;

test('listerFichiers : liste JSON de la carte, triée par nom', async () => {
  const carte = fausseCarte({
    programme: () => ({
      sortie:
        JSON.stringify([
          { nom: 'main.py', taille: 412, dossier: false },
          { nom: 'lib', taille: 0, dossier: true },
        ]) + '\r\n',
    }),
  });
  const { repl } = replSur(carte);
  assert.deepEqual(await repl.listerFichiers(), [
    { nom: 'lib', taille: 0, dossier: true },
    { nom: 'main.py', taille: 412, dossier: false },
  ]);
  assert.match(carte.journal.codes[0], /ilistdir\('\/flash'\)/);
  await assert.rejects(repl.listerFichiers('/ram'), ErreurLecteur);
});

test('lireFichier : octets exacts du texte avec ° (UTF-8), transférés en deux morceaux', async () => {
  const texte = 'print("21,5 °C")\n';
  const disque = disqueFlash({ 'main.py': texte });
  const carte = fausseCarte({ programme: disque.commande });
  const { repl } = replSur(carte, { morceau: 12 });
  const octets = await repl.lireFichier('/flash/main.py');
  assert.ok(octets instanceof Uint8Array);
  assert.deepEqual([...octets], [...Buffer.from(texte, 'utf8')]);
  assert.equal(carte.journal.codes.filter((c) => c.includes('def _lire')).length, 2);
});

test('lireFichier : fichier vide, fichier multiple du morceau, fichier absent', async () => {
  const disque = disqueFlash({ 'vide.py': '', 'six.py': 'abcdef' });
  const carte = fausseCarte({ programme: disque.commande });
  const { repl } = replSur(carte, { morceau: 6 });
  assert.equal((await repl.lireFichier('/flash/vide.py')).length, 0);
  assert.equal(Buffer.from(await repl.lireFichier('/flash/six.py')).toString(), 'abcdef');
  await assert.rejects(repl.lireFichier('/flash/absent.py'), ErreurLecteur);
});

test('ecrireFichier : main.py.steami-tmp par morceaux, ancien en .steami-bak, puis renommage', async () => {
  const ancien = 'print("ancien")\n';
  const texte = 'print("21,5 °C")  # 🌡 é\n';
  const disque = disqueFlash({ 'main.py': ancien });
  const carte = fausseCarte({ programme: disque.commande });
  const { repl } = replSur(carte, { morceau: 12 });
  await repl.ecrireFichier('/flash/main.py', texte);
  const codes = carte.journal.codes;
  const defs = codes.map((c) => /def (_\w+)/.exec(c)[1]);
  const iSauvegarde = defs.indexOf('_sauvegarder');
  assert.deepEqual(defs.slice(0, 1), ['_preparer']);
  assert.ok(defs.slice(1, iSauvegarde).length >= 3);
  assert.ok(defs.slice(1, iSauvegarde).every((d) => d === '_ecrire'));
  assert.deepEqual(defs.slice(iSauvegarde), ['_sauvegarder', '_installer', '_purger']);
  for (const c of codes.filter((c) => c.includes('def _ecrire'))) {
    assert.match(c, /open\('\/flash\/main\.py\.steami-tmp', '(wb|ab)'\)/);
  }
  assert.match(
    codes[iSauvegarde],
    /os\.rename\('\/flash\/main\.py', '\/flash\/main\.py\.steami-bak'\)/,
  );
  assert.match(
    codes[iSauvegarde + 1],
    /os\.rename\('\/flash\/main\.py\.steami-tmp', '\/flash\/main\.py'\)/,
  );
  assert.equal(disque.texte('main.py'), texte);
  assert.deepEqual([...disque.fichiers.keys()], ['main.py']);
  // Le contenu n'est jamais inséré tel quel dans le code Python.
  for (const c of codes) assert.ok(!c.includes('°') && !c.includes('🌡'));
});

test('ecrireFichier : coupure après le .steami-bak, l’écriture suivante restaure puis aboutit', async () => {
  const disque = disqueFlash({ 'main.py': 'ancien' });
  let coupee = false;
  const carte = fausseCarte({
    programme: (code) => {
      const r = disque.commande(code);
      if (code.includes('def _sauvegarder')) coupee = true;
      return r;
    },
  });
  const { repl } = replSur(carte, {
    ecrire: async (octets) => {
      if (coupee) throw new Error('Carte débranchée');
      return carte.ecrire(octets);
    },
  });
  await assert.rejects(repl.ecrireFichier('/flash/main.py', 'nouveau'), /débranchée/);
  assert.ok(!disque.fichiers.has('main.py'));
  assert.equal(disque.texte('main.py.steami-bak'), 'ancien');
  assert.equal(disque.texte('main.py.steami-tmp'), 'nouveau');

  const carte2 = fausseCarte({ programme: disque.commande });
  await replSur(carte2).repl.ecrireFichier('/flash/main.py', 'encore plus récent');
  assert.deepEqual([...disque.fichiers.keys()], ['main.py']);
  assert.equal(disque.texte('main.py'), 'encore plus récent');
});

test('ecrireFichier : un .steami-bak périmé (coupure avant la purge) est retiré', async () => {
  const disque = disqueFlash({ 'main.py': 'récent', 'main.py.steami-bak': 'vieux' });
  const carte = fausseCarte({ programme: disque.commande });
  await replSur(carte).repl.ecrireFichier('/flash/main.py', 'suivant');
  assert.deepEqual([...disque.fichiers.keys()], ['main.py']);
  assert.equal(disque.texte('main.py'), 'suivant');
});

test('ecrireFichier : erreur de la carte pendant l’écriture, .steami-tmp supprimé, ancien intact', async () => {
  const disque = disqueFlash({ 'main.py': 'ancien' });
  let n = 0;
  const carte = fausseCarte({
    programme: (code) =>
      code.includes('def _ecrire') && ++n === 2
        ? { erreur: 'Traceback (most recent call last):\r\nMemoryError: \r\n' }
        : disque.commande(code),
  });
  const { repl } = replSur(carte, { morceau: 6 });
  await assert.rejects(repl.ecrireFichier('/flash/main.py', 'a'.repeat(30)), ErreurLecteur);
  assert.deepEqual([...disque.fichiers.keys()], ['main.py']);
  assert.equal(disque.texte('main.py'), 'ancien');
  assert.ok(!carte.journal.codes.some((c) => c.includes('def _sauvegarder')));
});

test('ecrireFichier : échec du dernier renommage, rien n’est supprimé ensuite', async () => {
  const disque = disqueFlash({ 'main.py': 'ancien' });
  const carte = fausseCarte({
    programme: (code) =>
      code.includes('def _installer')
        ? { erreur: 'Traceback (most recent call last):\r\nOSError: [Errno 5] EIO\r\n' }
        : disque.commande(code),
  });
  const { repl } = replSur(carte);
  await assert.rejects(repl.ecrireFichier('/flash/main.py', 'nouveau'), ErreurLecteur);
  assert.ok(carte.journal.codes.at(-1).includes('def _installer'), 'rien après l’échec');
  assert.equal(disque.texte('main.py.steami-bak'), 'ancien');
  assert.equal(disque.texte('main.py.steami-tmp'), 'nouveau');
});

test('ecrireFichier : ArrayBuffer écrit tel quel', async () => {
  const disque = disqueFlash();
  const carte = fausseCarte({ programme: disque.commande });
  await replSur(carte).repl.ecrireFichier('/flash/a.bin', Uint8Array.of(1, 2, 3).buffer);
  assert.deepEqual([...disque.fichiers.get('a.bin')], [1, 2, 3]);
});

test('ecrireFichier : octets, fichier vide, nouveau fichier', async () => {
  const disque = disqueFlash();
  const carte = fausseCarte({ programme: disque.commande });
  const { repl } = replSur(carte);
  await repl.ecrireFichier('/flash/lib/x.bin', Uint8Array.of(0, 4, 255));
  await repl.ecrireFichier('/flash/vide.py', '');
  assert.deepEqual([...disque.fichiers.get('lib/x.bin')], [0, 4, 255]);
  assert.equal(disque.fichiers.get('vide.py').length, 0);
});

test('ecrireFichier : carte débranchée au 2e morceau, aucun renommage', async () => {
  const disque = disqueFlash({ 'main.py': 'ancien' });
  let coupee = false;
  const carte = fausseCarte({
    programme: (code) => {
      const r = disque.commande(code);
      if (ecritures(carte) === 2) coupee = true;
      return r;
    },
  });
  const { repl } = replSur(carte, {
    morceau: 6,
    ecrire: async (octets) => {
      if (coupee) throw new Error('Carte débranchée');
      return carte.ecrire(octets);
    },
  });
  await assert.rejects(repl.ecrireFichier('/flash/main.py', 'a'.repeat(30)), /débranchée/);
  assert.ok(!carte.journal.codes.some((c) => c.includes('def _sauvegarder')));
  assert.equal(disque.texte('main.py'), 'ancien');
});

test('ecrireFichier : chemins refusés sans rien envoyer', async () => {
  const carte = fausseCarte();
  const { repl } = replSur(carte);
  for (const chemin of [
    '../x.py',
    '/ram/x.py',
    '/flash/a b.py',
    '/flash/../x.py',
    '/flash',
    '/flash/',
    '/flash//x.py',
    "/flash/a'b.py",
    'main.py',
  ]) {
    await assert.rejects(repl.ecrireFichier(chemin, 'a'), {
      name: 'ErreurLecteur',
      message: `Chemin refusé : « ${chemin} ».`,
    });
  }
  await assert.rejects(repl.lireFichier('/ram/x.py'), ErreurLecteur);
  await assert.rejects(repl.supprimerFichier('../x.py'), ErreurLecteur);
  assert.equal(carte.journal.ecritures.length, 0);
});

test('ecrireFichier : OSError 28 → mémoire de la carte pleine, fichier temporaire retiré', async () => {
  const disque = disqueFlash({ 'main.py': 'ancien' });
  const carte = fausseCarte({
    programme: (code) =>
      code.includes('def _ecrire')
        ? { erreur: 'Traceback (most recent call last):\r\nOSError: 28\r\n' }
        : disque.commande(code),
  });
  const { repl } = replSur(carte);
  await assert.rejects(repl.ecrireFichier('/flash/main.py', 'x'), (err) => {
    assert.ok(err instanceof ErreurLecteur);
    assert.match(err.message, /mémoire de la carte est pleine/);
    assert.equal(err.message, TEXTE_FLASH_PLEINE);
    assert.equal(err.raison, 'flash-pleine');
    return true;
  });
  assert.ok(carte.journal.codes.at(-1).includes("os.remove('/flash/main.py.steami-tmp')"));
  assert.ok(!carte.journal.codes.some((c) => c.includes('def _sauvegarder')));
  assert.equal(disque.texte('main.py'), 'ancien');
});

test('supprimerFichier : le fichier n’est plus listé', async () => {
  const disque = disqueFlash({ 'main.py': 'a', 'autre.py': 'bb' });
  const carte = fausseCarte({ programme: disque.commande });
  const { repl } = replSur(carte);
  await repl.supprimerFichier('/flash/main.py');
  assert.deepEqual(await repl.listerFichiers(), [{ nom: 'autre.py', taille: 2, dossier: false }]);
  await assert.rejects(repl.supprimerFichier('/flash/main.py'), ErreurLecteur);
});

test('redemarrerLogiciel : Ctrl-B puis Ctrl-D, true quand la bannière revient', async () => {
  const carte = fausseCarte();
  const { repl } = replSur(carte);
  assert.equal(await repl.redemarrerLogiciel(), true);
  const octets = tousLesOctets(carte.journal.ecritures);
  assert.deepEqual(octets, [2, 4]);
  assert.equal(carte.journal.redemarrages, 1);
  assert.equal(carte.journal.mainPy, 1, 'main.py est relancé');
});

test('redemarrerLogiciel : true avec « soft reboot » seul (main.py qui ne finit pas)', async () => {
  const auditeurs = new Set();
  const emettre = (texte) =>
    setImmediate(() => auditeurs.forEach((fn) => fn(encodeur.encode(texte))));
  const { repl } = replSur({
    ecouter: (fn) => {
      auditeurs.add(fn);
      return () => auditeurs.delete(fn);
    },
    ecrire: async (octets) => {
      for (const o of octets) {
        if (o === 2) emettre('\r\n' + BANNIERE + '>>> ');
        if (o === 4) emettre('MPY: soft reboot\r\n');
      }
    },
  });
  assert.equal(await repl.redemarrerLogiciel(), true);
});

test('redemarrerLogiciel : false sans rien dans le délai', async () => {
  // L'invite revient après Ctrl-B, puis la carte ne dit plus rien après Ctrl-D.
  const auditeurs = new Set();
  const { repl } = replSur({
    ecouter: (fn) => {
      auditeurs.add(fn);
      return () => auditeurs.delete(fn);
    },
    ecrire: async (octets) => {
      for (const o of octets) {
        if (o === 2) {
          setImmediate(() => auditeurs.forEach((fn) => fn(encodeur.encode('\r\n>>> '))));
        }
      }
    },
  });
  assert.equal(await repl.redemarrerLogiciel(), false);
});

test('redemarrerLogiciel : false si la carte ne répond pas au Ctrl-B', async () => {
  const carte = fausseCarte({ arduino: true });
  const { repl } = replSur(carte);
  assert.equal(await repl.redemarrerLogiciel(), false);
});

test('lister, lire, supprimer, lireVersion : un arrêt demandé donne ArretDemande', async () => {
  const appels = [
    ['def _lister', (repl) => repl.listerFichiers()],
    ['def _lire()', (repl) => repl.lireFichier('/flash/main.py')],
    ['def _supprimer', (repl) => repl.supprimerFichier('/flash/main.py')],
    ['def _version', (repl) => repl.lireVersion()],
  ];
  for (const [marqueur, appel] of appels) {
    const carte = fausseCarte({
      programme: (code) => (code.includes(marqueur) ? { infini: '' } : {}),
    });
    const { repl } = replSur(carte);
    const operation = appel(repl);
    operation.catch(() => {});
    await jusqua(() => carte.mode === 'execution');
    const arret = repl.arreter();
    await assert.rejects(operation, ArretDemande, marqueur);
    assert.equal(await arret, true);
  }
});

test('lireFichier : fichier absent → message sans renvoi vers les issues', async () => {
  // Le numéro seul, ou avec son nom : MicroPython écrit l'un ou l'autre.
  const nomme = () => erreurPython('OSError: [Errno 2] ENOENT');
  for (const programme of [disqueFlash().commande, nomme]) {
    const carte = fausseCarte({ programme });
    await assert.rejects(replSur(carte).repl.lireFichier('/flash/x.py'), (err) => {
      assert.match(err.message, /n'existe pas sur la carte\.$/);
      assert.doesNotMatch(err.message, /Signaler/);
      return true;
    });
  }
});

test('executer : un octet inattendu pendant l’envoi est nommé', async () => {
  const { repl } = replSur(fausseCarte({ octetApres: 5 }));
  await assert.rejects(repl.executer(`x = '${'a'.repeat(600)}'`), (err) => {
    assert.deepEqual(err.dit, dire('reponse-inattendue', { quoi: 'octet', octet: 7 }));
    assert.match(err.message, /\(octet 7 pendant l’envoi\)/);
    return true;
  });
});

test('chaque erreur de la carte porte ce qu’elle dit', async () => {
  const ram = { action: 'ecrire', nom: 'a.py' };
  const flash = { action: 'lire', nom: '/flash/a.py' };
  const cas = [
    ['OSError: 28', 'ecrireFichierRam', 'disque-plein', { ...ram, taille: 32 }],
    ['OSError: 28', 'ecrireFichier', 'flash-pleine', {}],
    ['OSError: 2', 'lireFichier', 'fichier-absent', flash],
    ['OSError: 21', 'lireFichier', 'est-un-dossier', flash],
    ['OSError: 5', 'lireFichier', 'commande-refusee', { ...flash, brut: 'OSError: 5' }],
  ];
  for (const [python, commande, code, donnees] of cas) {
    const carte = fausseCarte({
      programme: (c) => (/def _(preparer|monter)|VfsLfs/.test(c) ? {} : erreurPython(python)),
    });
    const { repl } = replSur(carte);
    const nom = commande === 'ecrireFichierRam' ? 'a.py' : '/flash/a.py';
    await assert.rejects(repl[commande](nom, 'x'), (err) => {
      assert.deepEqual(err.dit, dire(code, donnees));
      assert.equal(err.message, texteDe(err.dit));
      return true;
    });
  }
  const { repl } = replSur(fausseCarte({ programme: () => ({ sortie: 'pas du JSON' }) }));
  for (const [demander, dit] of [
    [() => repl.listerFichiers(), dire('reponse-inattendue', { quoi: 'liste' })],
    [() => repl.lireVersion(), dire('reponse-inattendue', { quoi: 'version' })],
    [() => repl.lireFichier('/ram/x'), dire('chemin-refuse', { nom: '/ram/x' })],
    [() => repl.empreintesLib(['../x']), dire('nom-refuse', { nom: '../x' })],
    [() => repl.ecrireFichierRam('../x', ''), dire('nom-refuse-ram', { nom: '../x' })],
  ]) {
    await assert.rejects(demander(), (err) => {
      assert.deepEqual(err.dit, dit);
      return true;
    });
  }
});

test('ecrireFichier : un main.py.bak de l’élève reste intact, avec ou sans main.py', async () => {
  for (const initial of [
    { 'main.py': 'a', 'main.py.bak': 'sauvegarde de l’élève' },
    { 'main.py.bak': 'sauvegarde de l’élève' },
  ]) {
    const disque = disqueFlash(initial);
    const carte = fausseCarte({ programme: disque.commande });
    await replSur(carte).repl.ecrireFichier('/flash/main.py', 'nouveau');
    assert.equal(disque.texte('main.py'), 'nouveau');
    assert.equal(disque.texte('main.py.bak'), 'sauvegarde de l’élève');
    assert.equal(disque.fichiers.size, 2);
    assert.ok(!carte.journal.codes.some((c) => c.includes("'/flash/main.py.bak'")));
  }
});

test('chemins finissant par un suffixe réservé : refusés', async () => {
  const carte = fausseCarte();
  const { repl } = replSur(carte);
  for (const chemin of [
    '/flash/x.py.steami-bak',
    '/flash/x.py.steami-tmp',
    '/flash/main.py.STEAMI-BAK',
    '/flash/main.py.Steami-Tmp',
  ]) {
    await assert.rejects(repl.ecrireFichier(chemin, 'a'), {
      message: `Chemin refusé : « ${chemin} ».`,
    });
    await assert.rejects(repl.lireFichier(chemin), ErreurLecteur);
    await assert.rejects(repl.supprimerFichier(chemin), ErreurLecteur);
  }
  assert.equal(carte.journal.ecritures.length, 0);
});

// --- Bibliothèques : /flash/lib ---------------------------------------------

const sha256 = (contenu) => createHash('sha256').update(contenu).digest('hex');
const erreurPython = (ligne) => ({ erreur: `Traceback (most recent call last):\r\n${ligne}\r\n` });

test('empreintesLib : une seule commande, null pour un fichier absent', async () => {
  const disque = disqueFlash({ 'lib/jacdac.mpy': 'abc', 'jacdac_slider.mpy': 'x' });
  const carte = fausseCarte({ programme: disque.commande });
  const { repl } = replSur(carte);
  assert.deepEqual(await repl.empreintesLib(['jacdac.mpy', 'jacdac_slider.mpy']), {
    'jacdac.mpy': sha256('abc'),
    'jacdac_slider.mpy': null,
  });
  assert.equal(carte.journal.codes.length, 1);
  // Rien ne reste dans les variables globales du programme lancé ensuite.
  assert.match(
    carte.journal.codes[0],
    /^def _empreintes\(\):\n( .*\n)+try:\n {4}_empreintes\(\)\nfinally:\n {4}del _empreintes\n$/,
  );
});

// Page figée : la réponse à une commande dépasse les 512 octets du DAPLink.
const EMPREINTE = 'a'.repeat(64);
const REPONSE_EMPREINTES = JSON.stringify({ 'a.mpy': EMPREINTE });
for (const [quoi, flux] of [
  ['la fin avec', [REPONSE_EMPREINTES.slice(0, 20), PERTE]],
  [
    'la fin reçue',
    [REPONSE_EMPREINTES.slice(0, 20), PERTE, REPONSE_EMPREINTES.slice(50), [4], [4], '>'],
  ],
]) {
  test(`une réponse perdue dans un débordement (${quoi}) est redemandée`, async () => {
    let appels = 0;
    const carte = fausseCarte({
      programme: () => (appels++ ? { sortie: REPONSE_EMPREINTES } : { flux }),
    });
    const { repl } = replSur(carte);
    assert.deepEqual(await repl.empreintesLib(['a.mpy']), { 'a.mpy': EMPREINTE });
    assert.equal(carte.journal.codes.length, 2);
    assert.equal(carte.journal.codes[0], carte.journal.codes[1]);
    assert.equal(carte.journal.redemarrages, 0);
  });
}

test('une réponse toujours perdue : trois essais, puis le message le dit, sans parler de Reset', async () => {
  const carte = fausseCarte({ programme: () => ({ flux: ['{', PERTE] }) });
  const { repl } = replSur(carte);
  await assert.rejects(repl.empreintesLib(['a.mpy']), (err) => {
    assert.deepEqual(err.dit, dire('reponse-perdue', { action: 'lire-bibliotheques' }));
    assert.equal(err.raison, 'autre');
    assert.doesNotMatch(err.message, /Reset/);
    return true;
  });
  assert.equal(carte.journal.codes.length, 3);
});

test('réponse perdue d’une commande qui change la carte : jamais envoyée deux fois', async () => {
  const carte = fausseCarte({ programme: () => ({ flux: [PERTE] }) });
  const { repl } = replSur(carte);
  await assert.rejects(repl.supprimerFichier('/flash/a.py'), (err) => {
    assert.deepEqual(err.dit, dire('reponse-perdue', { action: 'supprimer', nom: '/flash/a.py' }));
    return true;
  });
  assert.equal(carte.journal.codes.length, 1);
});

test('le message d’erreur de la carte perdu dans un débordement n’est pas montré', async () => {
  let appels = 0;
  const carte = fausseCarte({
    programme: () =>
      appels++ ? { sortie: '"v0.29.0"' } : { flux: [[4], 'Traceback (most', PERTE, [4], '>'] },
  });
  const { repl } = replSur(carte);
  assert.equal(await repl.lireVersion(), 'v0.29.0');
});

test('arrêt demandé après une réponse perdue : la commande n’est pas renvoyée', async () => {
  const carte = fausseCarte({
    programme: () => ({ flux: ['{', PERTE], puis: [[4], [4], '>'], apres: 5000 }),
  });
  const { repl } = replSur(carte);
  const lecture = assert.rejects(repl.empreintesLib(['a.mpy']), ArretDemande);
  await jusqua(() => carte.journal.codes.length === 1 && sondes(carte) === 1);
  assert.equal(await repl.arreter(), true);
  await lecture;
  assert.equal(carte.journal.codes.length, 1);
});

test('empreintesLib : noms refusés et liste vide sans rien envoyer', async () => {
  const carte = fausseCarte();
  const { repl } = replSur(carte);
  for (const nom of [
    '../main.py',
    'a/b/c.mpy',
    'a/../b.mpy',
    '/a.mpy',
    'a/',
    "a'.mpy",
    '..',
    '',
    'a.mpy.steami-tmp',
    null,
  ]) {
    await assert.rejects(repl.empreintesLib(['jacdac.mpy', nom]), ErreurLecteur, String(nom));
  }
  assert.deepEqual(await repl.empreintesLib([]), {});
  assert.equal(carte.journal.ecritures.length, 0);
});

test('empreintesLib : un niveau de dossier, celui d’un paquet', async () => {
  const disque = disqueFlash({ 'lib/wsen_pads/device.mpy': 'abc' });
  const carte = fausseCarte({ programme: disque.commande });
  const { repl } = replSur(carte);
  assert.deepEqual(await repl.empreintesLib(['wsen_pads/device.mpy', 'wsen_pads/const.mpy']), {
    'wsen_pads/device.mpy': sha256('abc'),
    'wsen_pads/const.mpy': null,
  });
});

test('empreintesLib : réponse illisible ou incomplète → erreur, arrêt → ArretDemande', async () => {
  for (const sortie of ['', '[]', 'null', '{}', '{"a.mpy": 3}']) {
    const { repl } = replSur(fausseCarte({ programme: () => ({ sortie }) }));
    await assert.rejects(repl.empreintesLib(['a.mpy']), /Réponse inattendue/, sortie);
  }
  const carte = fausseCarte({ programme: () => ({ infini: '' }) });
  const { repl } = replSur(carte);
  const lecture = assert.rejects(repl.empreintesLib(['a.mpy']), ArretDemande);
  await jusqua(() => carte.journal.codes.length === 1);
  await repl.arreter();
  await lecture;
});

test('ecrireFichier : le dossier d’un paquet de /flash/lib est créé s’il manque, avec /flash/lib', async () => {
  const disque = disqueFlash();
  const carte = fausseCarte({ programme: disque.commande });
  const { repl } = replSur(carte);
  await repl.ecrireFichier('/flash/lib/wsen_pads/device.mpy', 'a');
  await repl.ecrireFichier('/flash/lib/wsen_pads/const.mpy', 'b');
  assert.equal(disque.texte('lib/wsen_pads/device.mpy'), 'a');
  assert.equal(disque.texte('lib/wsen_pads/const.mpy'), 'b');
  assert.deepEqual([...disque.dossiers].sort(), ['lib', 'lib/wsen_pads']);
  // Deux niveaux sous /flash/lib : rien n'est créé par défaut, l'écriture échoue.
  await assert.rejects(repl.ecrireFichier('/flash/lib/a/b/c.mpy', 'x'), ErreurLecteur);
  assert.deepEqual([...disque.dossiers].sort(), ['lib', 'lib/wsen_pads']);
  // Avec creerDossiers: true (restauration), les dossiers imbriqués sous /flash sont créés.
  await repl.ecrireFichier('/flash/lib/a/b/c.mpy', 'x', { creerDossiers: true });
  await repl.ecrireFichier('/flash/donnees/2026/mesures.csv', '1;2', { creerDossiers: true });
  assert.equal(disque.texte('lib/a/b/c.mpy'), 'x');
  assert.equal(disque.texte('donnees/2026/mesures.csv'), '1;2');
  assert.deepEqual([...disque.dossiers].sort(), [
    'donnees',
    'donnees/2026',
    'lib',
    'lib/a',
    'lib/a/b',
    'lib/wsen_pads',
  ]);
});

test('estV1ab : réponse de Steami.is_v1ab(), journal coupé puis Steami.end()', async () => {
  for (const [sortie, attendu] of [
    ['true\r\n', true],
    ['false\r\n', false],
    ['null\r\n', null],
    ['[STeaMi] message\r\ntrue\r\n', true],
  ]) {
    const carte = fausseCarte({ programme: () => ({ sortie }) });
    const { repl } = replSur(carte);
    assert.equal(await repl.estV1ab(), attendu, sortie);
    const [code] = carte.journal.codes;
    assert.match(code, /Steami\.set_logger\(None\)/);
    assert.match(code, /Steami\.is_v1ab\(\)/);
    assert.match(code, /Steami\.end\(\)/);
    assert.match(code, /finally:\n {4}del _revision\n$/);
  }
  for (const sortie of ['', '1', '"oui"']) {
    const { repl } = replSur(fausseCarte({ programme: () => ({ sortie }) }));
    await assert.rejects(repl.estV1ab(), /Réponse inattendue/, sortie);
  }
});

test('ecrireFichier : /flash/lib est créé s’il manque, jamais pour un autre chemin', async () => {
  const disque = disqueFlash();
  const carte = fausseCarte({ programme: disque.commande });
  const { repl } = replSur(carte);
  await repl.ecrireFichier('/flash/main.py', 'x');
  assert.ok(!carte.journal.codes.some((c) => c.includes('mkdir')));
  await repl.ecrireFichier('/flash/lib/jacdac.mpy', Uint8Array.of(0x4d, 6, 0, 255));
  assert.deepEqual([...disque.fichiers.get('lib/jacdac.mpy')], [0x4d, 6, 0, 255]);
  assert.deepEqual([...disque.fichiers.keys()], ['main.py', 'lib/jacdac.mpy']);
});

test('ecrireFichier : reste d’une installation interrompue dans /flash/lib, écriture suivante complète', async () => {
  for (const reste of [
    { 'lib/a.mpy.steami-tmp': 'moit' },
    { 'lib/a.mpy.steami-bak': 'ancien', 'lib/a.mpy.steami-tmp': 'nouveau' },
    { 'lib/a.mpy': 'ancien', 'lib/a.mpy.steami-bak': 'plus ancien' },
  ]) {
    const disque = disqueFlash(reste);
    const { repl } = replSur(fausseCarte({ programme: disque.commande }));
    await repl.ecrireFichier('/flash/lib/a.mpy', 'nouveau');
    assert.deepEqual([...disque.fichiers.keys()], ['lib/a.mpy']);
    assert.equal(disque.texte('lib/a.mpy'), 'nouveau');
  }
});

test('ecrireFichier : arrêt au milieu d’un fichier de /flash/lib, le nom final n’existe pas', async () => {
  const disque = disqueFlash();
  const carte = fausseCarte({
    programme: (code) => {
      const r = disque.commande(code);
      return ecritures(carte) === 2 ? { infini: '' } : r;
    },
  });
  const { repl } = replSur(carte, { morceau: 6 });
  const ecriture = assert.rejects(
    repl.ecrireFichier('/flash/lib/a.mpy', 'a'.repeat(30)),
    ArretDemande,
  );
  await jusqua(() => ecritures(carte) === 2);
  assert.equal(await repl.arreter(), true);
  await ecriture;
  assert.ok(!disque.fichiers.has('lib/a.mpy'));
});

// Le FAT de la carte répond EACCES (13), pas ENOSPC, quand il n'a plus de place
// pour un dossier ou pour agrandir celui qui existe.
test('ecrireFichier : plus de place pour /flash/lib ou son contenu → mémoire pleine', async () => {
  for (const [etape, ligne] of [
    ['def _preparer', 'OSError: [Errno 13] EACCES'],
    ['def _ecrire', 'OSError: [Errno 13] EACCES'],
    ['def _ecrire', 'OSError: [Errno 28] ENOSPC'],
  ]) {
    const disque = disqueFlash();
    const programme = (code) =>
      code.includes(etape) ? erreurPython(ligne) : disque.commande(code);
    const { repl } = replSur(fausseCarte({ programme }));
    await assert.rejects(repl.ecrireFichier('/flash/lib/a.mpy', 'x'), {
      message: TEXTE_FLASH_PLEINE,
    });
  }
});

test('ecrireFichier : EACCES au renommage dans /flash/lib → mémoire pleine', async () => {
  for (const etape of ['def _sauvegarder', 'def _installer']) {
    const disque = disqueFlash({ 'lib/a.mpy': 'ancien' });
    const programme = (code) =>
      code.includes(etape) ? erreurPython('OSError: [Errno 13] EACCES') : disque.commande(code);
    const { repl } = replSur(fausseCarte({ programme }));
    await assert.rejects(repl.ecrireFichier('/flash/lib/a.mpy', 'x'), {
      message: TEXTE_FLASH_PLEINE,
    });
  }
});

test('ecrireFichier : carte prise par une autre action → plus aucune commande, même de nettoyage', async () => {
  for (const [etape, erreur] of [
    ['def _preparer', false],
    ['def _ecrire', false],
    ['def _ecrire', true],
    ['def _sauvegarder', false],
    ['def _installer', false],
  ]) {
    const disque = disqueFlash({ 'lib/a.mpy': 'ancien' });
    let libre = true;
    const carte = fausseCarte({
      programme: (code) => {
        if (!code.includes(etape)) return disque.commande(code);
        libre = false;
        return erreur ? erreurPython('OSError: 28') : disque.commande(code);
      },
    });
    const { repl } = replSur(carte);
    const ecriture = repl.ecrireFichier('/flash/lib/a.mpy', 'x', { libre: () => libre });
    if (etape === 'def _installer') await ecriture;
    else await assert.rejects(ecriture, erreur ? ErreurLecteur : ArretDemande);
    assert.ok(carte.journal.codes.at(-1).includes(etape), `${etape} ${erreur}`);
  }
});

test('ecrireFichier : carte déjà prise → rien n’est envoyé', async () => {
  const carte = fausseCarte();
  const { repl } = replSur(carte);
  await assert.rejects(
    repl.ecrireFichier('/flash/lib/a.mpy', 'x', { libre: () => false }),
    ArretDemande,
  );
  assert.equal(carte.journal.ecritures.length, 0);
});

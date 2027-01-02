// A simulated board for the tests: navigator.usb and DAP.js are replaced in
// the page before the application starts, and everything else is the real code
// (connection, raw REPL, run). No USB device is ever touched.
//
// options: version (steami.version, null without it; the pinned one by default),
// muette (no MicroPython), fichiers ({ name: text } at the root of /flash),
// dossiers (names), flashEchoue, dureeFlash (ms), dureeLecture (ms, to read one
// file), dureeEcriture (ms, to write one piece of a file), placeFlash (bytes
// that /flash can hold), autonome (main.py starts when the board is connected),
// dureeDemarrage (ms, during which a board that starts hears nothing).
// captures: [text] what the capture script (LA:DEBUT in its code) prints, one text
// per capture (the last one is repeated); dureeCapture (ms) how long it takes. renvois: [text]
// what each script that asks for lines again prints.
// /flash is the one of flash-simulee.mjs, as in the other suites.
// observation: [messages] of the observer of a line (src/observation/), printed as the board
// does: 'memoire' or else 'pret' at its installation, 'fin' or 'absent' at the end command,
// the others by the program that has marks. journal.codes holds that program, marked.
// The current directory is /flash after every reset, and the RAM disk is gone.
// A main.py with sys.exit() or raise SystemExit restarts for ever (boardctrl.c):
// Ctrl-C only acts while it runs, for dureeBoucle (ms, 0: never) at each turn of
// periodeBoucle; elsewhere it stays in the buffer of the port, which a soft
// restart does not empty and which stops listening once full (uart.c).
// A main.py with machine.reset() loops the same way, but prints nothing between
// two turns (main.c), raises the reset flag of the core, and empties the buffer.
// daplinkAncien: it has neither the reset nor the version command, and says
// nothing. daplink: { numero, date } of its version command (0x9F),
// the one of epinglage/daplink.json by default (DAPLINK_EPINGLE).
// numeroSerie: of the USB device ('simulee', not a STeaMi, by default).
// radio: { fus, pile } ([major, minor, sub] each) that stm.rfcore_fw_version
// gives; null: a MicroPython without it. journal.radios: its readings;
// dureeRadio (ms): the time each one takes.
// capteurs ('V1c', 'V1ab' or null) and zone (the text of the configuration zone, null
// without one): what « Préparer les cartes » reads of the revision; zoneEchoue: its
// writings fail once it is erased; zonePerdue: the board is unplugged once its zone is erased. journal.zones: the texts written; zone(): the text it holds.
// The normal REPL follows shared/readline/readline.c
// and shared/runtime/pyexec.c: only the characters from 32 to 126 are kept.
// window.__carte: { journal: { codes, flashs, connexions, lectures, ecritures, empreintes,
// demarrages, melanges, commandes, resets, captures, capturesFinies,
// renvois (the scripts that ask for lines again), liberations (of the samples),
// observateurs (the scripts that install the observer of a line) }, fichiers() (what /flash holds), dossier()
// (the current directory), debrancher(),
// rebrancher(), echouer() (the program that runs ends on a Python error),
// finir() (main.py ends), changer(options) (another board, or the same one
// changed: numeroSerie, daplink, radio...), imprimer(text) (printed now by the
// program that runs, or all together by the next one when it starts), tracer(text) (what the next programs or
// lines of the console end on: the text of a Python error, '' for none) }.
// journal.commandes: what the normal REPL ran. journal.melanges: bytes received where a board would take them for something
// else (a file command while a program runs).
import epinglageDaplink from '../epinglage/daplink.json' with { type: 'json' };
import epinglage from '../epinglage/firmware.json' with { type: 'json' };
import { firmwareDaplink } from '../scripts/telecharger-firmware.mjs';
import { creerFlash } from '../../../packages/board-connection/essais/flash-simulee.mjs';

const { numero, date } = firmwareDaplink(epinglageDaplink);
export const DAPLINK_EPINGLE = { numero, date };

export function installerFausseCarte(page, options = {}) {
  const reglages = {
    version: epinglage.version,
    epinglee: epinglage.version,
    dureeFlash: 300,
    dureeLecture: 0,
    dureeEcriture: 0,
    placeFlash: 200_000,
    dossiers: [],
    autonome: false,
    dureeDemarrage: 300,
    dureeBoucle: 10,
    daplinkAncien: false,
    daplink: DAPLINK_EPINGLE,
    numeroSerie: 'simulee',
    radio: null,
    dureeRadio: 0,
    capteurs: 'V1c',
    zone: '{"rev":131}',
    zoneEchoue: false,
    zonePerdue: false,
    periodeBoucle: 150,
    muette: false,
    fichiers: {},
    captures: [],
    renvois: [],
    dureeCapture: 0,
    observation: [],
    ...options,
  };
  // One script: Playwright does not promise the order of several.
  return page.addInitScript({
    content: `(${simuler})(${JSON.stringify(reglages)}, ${creerFlash});`,
  });
}

// /flash/lib: the files "lib/<name>" of fichiers(), whose content is a string of
// bytes (one character each), not text. A program that imports jacdac, or a module of
// this library, ends on an ImportError when neither the RAM disk, /flash, /flash/lib nor
// the firmware, which holds the base of the library, has it.

// Runs in the page: nothing from this module is visible here.
function simuler(options, creerFlash) {
  const BANNIERE =
    'MicroPython v1.29.0 on 2026-12-01; STEAM32-WB55 with STM32WB55RGV6\r\n' +
    'Type "help()" for more information.\r\n';
  const INVITE_BRUT = 'raw REPL; CTRL-B to exit\r\n>';
  const ERREUR_PYTHON =
    'Traceback (most recent call last):\r\n  File "<stdin>", line 1, in <module>\r\nZeroDivisionError: divide by zero\r\n';
  const ERREUR_INTERRUPTION = 'Traceback (most recent call last):\r\nKeyboardInterrupt: \r\n';
  const FENETRE = 128;
  const etat = { ...options };
  const journal = {
    codes: [],
    flashs: [],
    connexions: 0,
    lectures: [],
    ecritures: [],
    empreintes: 0,
    demarrages: 0,
    melanges: [],
    commandes: [],
    resets: 0,
    radios: 0,
    zones: [],
    captures: 0,
    capturesFinies: 0,
    renvois: [],
    liberations: 0,
    observateurs: [],
  };
  const encodeur = new TextEncoder();
  const appareil = {
    vendorId: 0x0d28,
    serialNumber: etat.numeroSerie,
    opened: false,
    close: async () => {},
  };
  const surDeconnexion = new Set();
  let branchee = true;
  let file = [];
  let mode = 'normal';
  let ligne = [];
  // The line of the normal REPL: the whole block, where its last line starts,
  // and whether its indentation was just added. collage: the paste mode.
  let bloc = '';
  let debutLigne = 0;
  let indentee = false;
  let collage = null;
  let reponse = null; // input(): what to do with the line
  let entreeBrute = false; // that of a program of Essayer
  let enAttente = []; // received while the board flashes its LEDs
  let entete = [];
  let recus = 0;
  let boucle = null;
  let ajout = '';
  let trace = null;
  let echec = false;
  let dossier = '/flash';
  // A board that restarts in a loop: the bytes on the wire, with the time when
  // each one arrives, and the ones left in the buffer of the port.
  const TAILLE_PORT = 259;
  const OCTET_MS = 10 / 115.2;
  let fil = [];
  let port = [];
  const ram = new Map();

  const emettre = (...parties) => {
    for (const p of parties) file.push(...(typeof p === 'string' ? encodeur.encode(p) : p));
  };
  const finir = (sortie, erreur = '') => {
    emettre(sortie, [4], erreur, [4], '>');
    mode = 'brut';
  };
  // /flash/lib holds bytes, the rest holds text.
  const deLib = (nom) => nom.startsWith('lib/');
  const enOctets = (texte) => Uint8Array.from(texte, (c) => c.charCodeAt(0));
  const enTexte = (octets) => Array.from(octets, (o) => String.fromCharCode(o)).join('');
  const flash = creerFlash({
    fichiers: Object.fromEntries(
      Object.entries(etat.fichiers).map(([nom, t]) => [nom, deLib(nom) ? enOctets(t) : t]),
    ),
    dossiers: etat.dossiers,
    place: () => etat.placeFlash,
    sha256: async (octets) =>
      Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', octets)), (o) =>
        o.toString(16).padStart(2, '0'),
      ).join(''),
  });
  const FIGES = ['', '_byteport', '_choose', '_devices', '_native', '_port_stm32wb', '_sensor'];
  // The first module of jacdac that is nowhere: the error of its import, or ''.
  const importRate = (code) => {
    for (const [, module] of code.matchAll(/^\s*(?:import|from) (jacdac\w*)/gm)) {
      const la =
        FIGES.includes(module.slice('jacdac'.length)) ||
        ram.has(`${module}.py`) ||
        flash.reel(`${module}.py`) ||
        flash.reel(`lib/${module}.mpy`);
      if (!la) return `ImportError: no module named '${module}'`;
    }
    return '';
  };
  // main.c: every reset mounts /flash again, and goes there.
  const remettreAZero = () => {
    dossier = '/flash';
    ram.clear();
  };
  // open(), for a name or a path: the text, or undefined.
  const contenuDe = (chemin) => {
    const [, ou, nom] = /^(\/(?:ram|flash))\/(.+)$/.exec(
      chemin.startsWith('/') ? chemin : `${dossier}/${chemin}`,
    );
    return ou === '/ram' ? ram.get(nom) : flash.texte(nom);
  };
  const depuisBase64 = (b) =>
    new TextDecoder().decode(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)));
  // Ctrl-C stops what takes time.
  const plusTard = (fn, duree) => {
    mode = 'execution';
    boucle = setTimeout(fn, duree);
  };

  // The scripts of /flash. false: not one of them.
  function commandeFlash(code) {
    const trouvee = flash.reconnaitre(code);
    if (!trouvee) return false;
    const { quoi, nom } = trouvee;
    if (quoi === 'empreintes') journal.empreintes += 1;
    if (quoi === 'lire') journal.lectures.push(nom);
    if (quoi === 'preparer') journal.ecritures.push(nom);
    const agir = async () => {
      const { sortie, erreur } = flash.commande(code);
      if (!(sortie instanceof Promise)) {
        finir(sortie, erreur);
        return;
      }
      mode = 'execution';
      const lue = await sortie;
      if (mode === 'execution') finir(lue, erreur);
    };
    if (quoi === 'lire') plusTard(agir, etat.dureeLecture);
    else if (quoi === 'ecrire') plusTard(agir, etat.dureeEcriture);
    else agir();
    return true;
  }

  const imprime = (code) =>
    [...code.matchAll(/print\('([^']*)'\)/g)].map((m) => `${m[1]}\r\n`).join('');

  // Back to the prompt of the normal REPL, after main.py.
  const invite = (erreur = '') => {
    clearInterval(boucle);
    const revenir = () => {
      mode = 'normal';
      bloc = '';
      emettre(BANNIERE, '>>> ');
      for (const o of enAttente.splice(0)) traiter(o);
    };
    if (!erreur) {
      revenir();
      return;
    }
    // boardctrl.c: three flashes of the LEDs between the error and the banner.
    emettre(erreur);
    mode = 'erreur';
    boucle = setTimeout(revenir, 1500);
  };
  // Runs the main.py of the board, as a start or a soft restart does.
  function demarrer() {
    journal.demarrages += 1;
    remettreAZero();
    mode = 'demarrage';
    clearInterval(boucle);
    boucle = setTimeout(lancerMain, etat.dureeDemarrage);
  }
  // One turn of a main.py that ends with SystemExit, or that resets the core
  // (materiel).
  function tourner(sortie, materiel = false) {
    mode = 'boucle';
    const debut = performance.now();
    emettre(sortie);
    boucle = setTimeout(() => {
      const fin = etat.dureeBoucle ? performance.now() : debut;
      while (fil.length && fil[0].quand <= performance.now()) {
        const { quand, o } = fil.shift();
        if (port.length >= TAILLE_PORT) continue;
        if (o === 3 && quand >= debut && quand < fin) {
          enAttente = [...port, ...fil.map((f) => f.o)];
          fil = [];
          port = [];
          invite(ERREUR_INTERRUPTION);
          return;
        }
        port.push(o);
      }
      if (materiel) {
        resetCoeur = true;
        port = [];
      } else emettre('MPY: sync filesystems\r\nMPY: soft reboot\r\n');
      remettreAZero();
      boucle = setTimeout(lancerMain, etat.periodeBoucle - etat.dureeBoucle);
    }, etat.dureeBoucle);
  }
  function lancerMain() {
    const code = flash.texte('main.py') ?? '';
    const manque = importRate(code);
    if (manque) {
      invite(ERREUR_PYTHON.replace('<stdin>', 'main.py').replace(/ZeroDiv.*/, manque));
      return;
    }
    const sortie = imprime(code);
    if (/sys\.exit\(|raise SystemExit/.test(code)) {
      tourner(sortie);
      return;
    }
    if (/machine\.reset\(\)/.test(code)) {
      tourner(sortie, true);
      return;
    }
    if (code.includes('while True')) {
      mode = 'main';
      emettre(sortie);
      boucle = setInterval(() => emettre(sortie), 20);
      return;
    }
    emettre(sortie);
    if (trace !== null) {
      invite(trace);
      return;
    }
    const erreur = /raise ValueError\('([^']*)'\)/.exec(code);
    if (erreur) {
      const message = erreur[1].replaceAll('\\n', '\r\n');
      invite(
        ERREUR_PYTHON.replace('<stdin>', 'main.py').replace(/ZeroDiv.*/, `ValueError: ${message}`),
      );
    } else invite(code.includes('1/0') ? ERREUR_PYTHON.replace('<stdin>', 'main.py') : '');
  }

  const ps1 = () => {
    bloc = '';
    debutLigne = 0;
    indentee = false;
    emettre('>>> ');
  };
  // What was typed (a line or a block) or pasted: only a line shows its value.
  function evaluer(texte, colle) {
    journal.commandes.push(texte);
    bloc = '';
    debutLigne = 0;
    mode = 'normal';
    const somme = /^(\d+) *\+ *(\d+)$/.exec(texte);
    const demande = /input\('([^']*)'\)/.exec(texte);
    const tours = Number(/^for \w+ in range\((\d+)\):/.exec(texte)?.[1] ?? 1);
    if (texte.startsWith('while True')) {
      mode = 'commande';
      return;
    }
    if (demande) {
      mode = 'input';
      emettre(demande[1]);
      reponse = (lue) => {
        mode = 'normal';
        if (texte.startsWith('print')) emettre(`${lue}\r\n`);
        ps1();
      };
      return;
    }
    if (somme && !colle) emettre(`${Number(somme[1]) + Number(somme[2])}\r\n`);
    else if (!/:\n\S/.test(texte)) emettre(imprime(texte).repeat(tours));
    if (trace !== null) emettre(trace);
    else if (/:\n\S/.test(texte))
      emettre(ERREUR_PYTHON.replace(/ZeroDiv.*/, 'SyntaxError: invalid syntax'));
    else if (texte.includes('1/0')) emettre(ERREUR_PYTHON);
    ps1();
  }

  // mp_repl_continue_with_input, for the brackets and the compound statements.
  const continuer = (texte) =>
    (/^(?:@|(?:if|while|for|try|with|def|class)\b)/.test(texte) && !texte.endsWith('\n')) ||
    (texte.match(/[([{]/g) ?? []).length > (texte.match(/[)\]}]/g) ?? []).length;

  // readline_auto_indent.
  function indenter() {
    const lignes = bloc.split('\n').slice(0, -1);
    const derniere = lignes.at(-1);
    const blanche = (l) => /^ *$/.test(l);
    if (lignes.length > 1 && blanche(derniere) && blanche(lignes.at(-2))) return;
    let n = Math.floor(/^ */.exec(derniere)[0].length / 4);
    if (derniere.endsWith(':')) n += 1;
    bloc += '    '.repeat(n);
    emettre('    '.repeat(n));
    indentee = n > 0;
  }

  // One byte for readline(), then pyexec_friendly_repl().
  function lireLigne(o) {
    const vide = bloc.length === debutLigne;
    const dejaIndentee = indentee;
    indentee = false;
    if (o === 3) {
      if (entreeBrute) {
        entreeBrute = false;
        bloc = '';
        finir('\r\n', ERREUR_INTERRUPTION);
        return;
      }
      emettre('\r\n');
      if (mode === 'input') emettre(ERREUR_INTERRUPTION);
      mode = 'normal';
      ps1();
    } else if (o === 13 || (vide && o >= 1 && o <= 5 && (debutLigne > 0 || mode === 'input'))) {
      if (o === 13) emettre('\r\n');
      if (mode === 'input') {
        const lue = bloc;
        bloc = '';
        reponse(lue);
      } else if (bloc === '') ps1();
      else if (o !== 4 && continuer(bloc)) {
        bloc += '\n';
        debutLigne = bloc.length;
        emettre('... ');
        indenter();
      } else evaluer(bloc);
    } else if (vide && o === 2) {
      emettre('\r\n', BANNIERE);
      ps1();
    } else if (vide && o === 1) {
      mode = 'brut';
      ligne = [];
      emettre('\r\n', INVITE_BRUT);
    } else if (vide && o === 4) {
      emettre('\r\nMPY: sync filesystems\r\nMPY: soft reboot\r\n');
      demarrer();
    } else if (vide && o === 5) {
      emettre('\r\npaste mode; Ctrl-C to cancel, Ctrl-D to finish\r\n=== ');
      collage = [];
    } else if (dejaIndentee && o === 32) {
      bloc = bloc.slice(0, -3);
      emettre('\b\b\b\x1b[K');
    } else if (o === 8 || o === 127) {
      // Four spaces at once, when there is nothing else on the line.
      const n = /^ {4,}$/.test(bloc.slice(debutLigne)) ? 4 : 1;
      if (vide) return;
      bloc = bloc.slice(0, -n);
      emettre('\b'.repeat(n), '\x1b[K');
    } else if (o >= 32 && o <= 126) {
      bloc += String.fromCharCode(o);
      emettre([o]); // echo
    }
    // Anything else is dropped, without a word: accents included.
  }

  function coller(o) {
    if (o === 3 || o === 4) {
      const texte = new TextDecoder().decode(Uint8Array.from(collage)).replaceAll('\r', '\n');
      collage = null;
      emettre('\r\n');
      if (o === 3) ps1();
      else evaluer(texte, true);
      return;
    }
    collage.push(o);
    if (o === 13) emettre('\r\n=== ');
    else emettre([o]);
  }

  // The reading and the writing of src/preparer/revision.mjs.
  function commandeZone(code) {
    const hexa = [...code.matchAll(/unhexlify\('([0-9a-f]*)'\)/g)].map((m) => m[1]);
    const enHexa = (texte) =>
      [...encodeur.encode(texte)].map((o) => o.toString(16).padStart(2, '0')).join('');
    if (hexa.length) {
      const erreur = ERREUR_PYTHON.replace(/ZeroDiv.*/, 'OSError: zone');
      if (enHexa(etat.zone) !== hexa[0]) return ['', erreur];
      if (etat.zoneEchoue) {
        etat.zone = '';
        return ['EFFACE\r\n', erreur];
      }
      if (etat.zonePerdue) {
        etat.zone = '';
        emettre('OKEFFACE\r\n');
        setTimeout(() => window.__carte.debrancher());
        return null;
      }
      const octets = (hexa[1].match(/../g) ?? []).map((h) => Number.parseInt(h, 16));
      etat.zone = new TextDecoder().decode(Uint8Array.from(octets));
      journal.zones.push(etat.zone);
    }
    const capteurs = etat.capteurs && !hexa.length ? `CAPTEURS ${etat.capteurs}\r\n` : '';
    const zone = etat.zone === null ? 'ZONE absente' : `ZONE <${enHexa(etat.zone)}>`;
    return [`${hexa.length ? 'EFFACE\r\n' : ''}${capteurs}${zone}\r\n`];
  }

  // What the board prints of these messages of the observer.
  const messages = (types, oui = true) =>
    etat.observation
      .filter((m) => types.includes(m.type) === oui)
      .map((m) => `\x1e${JSON.stringify(m)}\r\n`)
      .join('');

  function executer(code) {
    if (code.includes('builtins._steami_pt = ')) {
      journal.observateurs.push(code);
      const installation = messages(['memoire']);
      return finir(installation || '\x1e{"type":"pret","n":50000}\r\n');
    }
    if (code.startsWith('try:\n    _steami_pt(0)')) return finir(messages(['fin', 'absent']));
    if (code.includes('steami.version')) return finir(`${JSON.stringify(etat.version)}\r\n`);
    // Steami.is_v1ab() (repl.estV1ab()): its sensors tell the revision.
    if (code.includes('is_v1ab')) {
      const v1ab = etat.capteurs === null ? null : etat.capteurs === 'V1ab';
      return finir(`${JSON.stringify(v1ab)}\r\n`);
    }
    if (code.includes('stm.rfcore_fw_version')) {
      journal.radios += 1;
      if (!etat.radio) {
        return finir('', ERREUR_PYTHON.replace(/ZeroDiv.*/, 'AttributeError: rfcore_fw_version'));
      }
      const tuple = ([a, b, c]) => `(${a}, ${b}, ${c}, 0, 0)`;
      const sortie = `FUS ${tuple(etat.radio.fus)}\r\nPILE ${tuple(etat.radio.pile)}\r\n`;
      if (etat.dureeRadio) return plusTard(() => finir(sortie), etat.dureeRadio);
      return finir(sortie);
    }
    if (code.includes('read_config')) {
      const sortie = commandeZone(code);
      return sortie ? finir(...sortie) : undefined;
    }
    if (commandeFlash(code)) return undefined;
    if (code.includes('LA:DEBUT')) {
      journal.captures += 1;
      const sortie = etat.captures[Math.min(journal.captures, etat.captures.length) - 1] ?? '';
      const texte = sortie.replace(/\r?\n/g, '\r\n');
      // Ctrl-C ends the wait, as KeyboardInterrupt does in the script.
      if (etat.dureeCapture) {
        return plusTard(() => {
          journal.capturesFinies += 1;
          return finir(texte);
        }, etat.dureeCapture);
      }
      journal.capturesFinies += 1;
      return finir(texte);
    }
    if (code.startsWith('_la([')) {
      journal.renvois.push(code.trim());
      return finir((etat.renvois.shift() ?? '').replace(/\r?\n/g, '\r\n'));
    }
    if (code.includes('del _la\n')) {
      journal.liberations += 1;
      return finir('');
    }
    if (code.includes('_ecrire_ram()')) {
      const [, nom, ouverture] = /open\('\/ram\/([^']+)', '(\w+)'\)/.exec(code);
      const morceau = depuisBase64(/a2b_base64\('([^']*)'\)/.exec(code)[1]);
      ram.set(nom, (ouverture === 'ab' ? ram.get(nom) : '') + morceau);
      return finir('');
    }
    if (code.includes('_ram()')) return finir('');
    const cible = /^__import__\('os'\)\.chdir\('([^']+)'\)$/.exec(code.trim())?.[1];
    if (cible) {
      dossier = cible;
      return finir('');
    }
    journal.codes.push(code);
    const demande = /^nom = input\('([^']*)'\)\nprint\('([^']*)', nom\)/.exec(code);
    if (demande) {
      emettre(demande[1]);
      mode = 'input';
      bloc = '';
      debutLigne = 0;
      entreeBrute = true;
      reponse = (lue) => {
        entreeBrute = false;
        finir(`${demande[2]} ${lue}\r\n`);
      };
      return undefined;
    }
    const manque = importRate(code);
    if (manque) return finir('', ERREUR_PYTHON.replace(/ZeroDiv.*/, manque));
    const lu = /print\(open\('([^']+)'\)\.read\(\)\)/.exec(code)?.[1];
    if (lu && contenuDe(lu) === undefined)
      return finir('', ERREUR_PYTHON.replace(/ZeroDiv.*/, 'OSError: [Errno 2] ENOENT'));
    const imprimee = imprime(code) + (lu ? `${contenuDe(lu)}\r\n` : '');
    const releve = code.includes('_steami_pt(')
      ? messages(['pret', 'memoire', 'fin', 'absent'], false)
      : '';
    const avant = ajout + releve;
    ajout = '';
    const sortie = avant + imprimee;
    if (code.includes('while True')) {
      if (echec) {
        echec = false;
        return finir(sortie, ERREUR_PYTHON);
      }
      mode = 'execution';
      // Once, as if the program already ran: the page says so a little before.
      emettre(avant);
      const tour = () => emettre(imprimee);
      tour();
      boucle = setInterval(tour, 20);
      return undefined;
    }
    if (trace !== null) return finir(sortie, trace);
    if (code.includes('1/0')) {
      return finir(sortie, ERREUR_PYTHON);
    }
    return finir(sortie);
  }

  function traiter(o) {
    if (etat.muette) return;
    if (mode === 'demarrage') return;
    if (mode === 'erreur') enAttente.push(o);
    else if (collage) coller(o);
    else if (mode === 'normal' || mode === 'input') lireLigne(o);
    else if (mode === 'brut') {
      if (o === 1) {
        ligne = [];
        emettre(INVITE_BRUT);
      } else if (o === 2) {
        mode = 'normal';
        emettre('\r\n', BANNIERE);
        ps1();
      } else if (o === 3) ligne = [];
      else if (o === 4) {
        remettreAZero();
        emettre('OK\r\nMPY: soft reboot\r\n', INVITE_BRUT);
      } else if (o === 5) {
        mode = 'entete';
        entete = [];
      }
    } else if (mode === 'entete') {
      entete.push(o);
      if (entete.length < 2) return;
      mode = 'colle';
      ligne = [];
      recus = 0;
      emettre('R', [1], [FENETRE, 0]);
    } else if (mode === 'colle') {
      if (o === 4) {
        emettre([4]);
        executer(new TextDecoder().decode(Uint8Array.from(ligne)));
      } else if (o === 3) {
        // Like pyexec.c: Ctrl-C ends the paste, the code does not run.
        emettre([4]);
        finir('', ERREUR_INTERRUPTION);
      } else {
        ligne.push(o);
        recus += 1;
        if (recus % FENETRE === 0) emettre([1]);
      }
    } else if (o === 3) {
      clearInterval(boucle);
      if (mode === 'execution') finir('', ERREUR_INTERRUPTION);
      else if (mode === 'main') invite(ERREUR_INTERRUPTION);
      else {
        mode = 'normal';
        emettre('\r\nKeyboardInterrupt: \r\n');
        ps1();
      }
    } else if (o !== 13) journal.melanges.push([mode, o]);
  }

  class WebUSB {
    async open() {}
    async close() {}
    async write() {}
    async read() {
      return new DataView(new ArrayBuffer(64));
    }
  }
  class DAPLink {
    static EVENT_PROGRESS = 'progress';
    on(_nom, fn) {
      this.progres = fn;
    }
    async connect() {
      if (!branchee) throw new Error('disconnected');
      journal.connexions += 1;
      file = [];
      mode = 'normal';
      bloc = '';
      collage = null;
      enAttente = [];
      fil = [];
      port = [];
      clearInterval(boucle);
      remettreAZero();
      // The connection resets the core (DAPLink: SendBreak, nRESET): its flag.
      resetCoeur = true;
      if (etat.muette) return;
      if (etat.autonome) demarrer();
      else emettre(BANNIERE, '>>> ');
    }
    async setSerialBaudrate() {}
    async serialRead() {
      if (!branchee) throw new Error('transferIn: the device was disconnected');
      return file.length ? Uint8Array.from(file.splice(0, 62)).buffer : undefined;
    }
    async serialWrite(texte) {
      for (const c of texte) {
        if (mode === 'boucle') {
          const quand = Math.max(performance.now(), fil.at(-1)?.quand ?? 0) + OCTET_MS;
          fil.push({ quand, o: c.charCodeAt(0) });
        } else traiter(c.charCodeAt(0));
      }
    }
    async selectProtocol() {
      swdCoupe = false;
    }
    async send(code) {
      if (code === 2) return new DataView(Uint8Array.of(2, 1).buffer);
      if (etat.daplinkAncien) return new DataView(new ArrayBuffer(64));
      const reponse = new DataView(new ArrayBuffer(64));
      [0x9f, ...encodeur.encode('STM1')].forEach((o, i) => reponse.setUint8(i, o));
      reponse.setUint32(5, etat.daplink.numero, true);
      reponse.setUint32(9, etat.daplink.date, true);
      return reponse;
    }
    async reset() {
      if (etat.daplinkAncien) return;
      journal.resets += 1;
      if (etat.muette) return;
      fil = [];
      port = [];
      enAttente = [];
      bloc = '';
      collage = null;
      demarrer();
    }
    async flash(donnees) {
      for (const p of [0.25, 0.5, 1]) {
        if (!branchee) throw new Error('transferOut: the device was disconnected');
        if (etat.flashEchoue && p > 0.25) throw new Error('Flash error');
        this.progres(p);
        await new Promise((r) => setTimeout(r, etat.dureeFlash / 3));
      }
      journal.flashs.push(donnees.byteLength);
      swdCoupe = true;
      Object.assign(etat, { muette: false, version: etat.epinglee });
      flash.vider();
      clearInterval(boucle);
      fil = [];
      port = [];
      remettreAZero();
      mode = 'normal';
      emettre(BANNIERE, '>>> ');
    }
    async disconnect() {}
  }

  // The debug unit of the core, read by SWD (carte.lireResetCoeur): its reset
  // flag is sticky, and cleared by its read.
  let resetCoeur = false;
  // The DAPLink turns its SWD pins off at the end of a flash.
  let swdCoupe = false;
  const memoire = new Map(); // address -> word
  let surEcriture = null;
  class ADI {
    async readDP(registre) {
      if (!branchee) throw new Error('transferIn: the device was disconnected');
      if (swdCoupe) throw new Error('Transfer response NO_ACK');
      return registre === 4 ? 0xf0000000 : 0;
    }
    async writeDP() {}
    async readMem32() {
      const valeur = resetCoeur ? 1 << 25 : 0;
      resetCoeur = false;
      return valeur;
    }
    // The memory of the board (carte.accederMemoire): window.__carte.memoire.
    async readBlock(adresse, nombre) {
      return Uint32Array.from({ length: nombre }, (_, i) => memoire.get(adresse + 4 * i) ?? 0);
    }
    async writeBlock(adresse, mots) {
      mots.forEach((mot, i) => memoire.set(adresse + 4 * i, mot));
      surEcriture?.(adresse);
    }
  }

  window.DAPjs = { WebUSB, DAPLink, ADI };
  Object.defineProperty(navigator, 'usb', {
    configurable: true,
    value: {
      getDevices: async () => [],
      requestDevice: async () => appareil,
      addEventListener: (_nom, fn) => surDeconnexion.add(fn),
    },
  });
  window.__carte = {
    journal,
    memoire,
    // fn(address): after each write of the page in the memory.
    ecouterMemoire: (fn) => (surEcriture = fn),
    // Printed at once by a program that runs, otherwise added to what the next
    // program prints first.
    imprimer(texte) {
      if (mode === 'execution' || mode === 'main') emettre(`${texte}\r\n`);
      else ajout += `${texte}\r\n`;
    },
    tracer(texte) {
      trace = texte.replace(/\r?\n/g, '\r\n');
    },
    // The page says that the program runs a little before the board has it: then it ends as
    // soon as it starts.
    echouer() {
      if (mode !== 'execution' && mode !== 'main') {
        echec = true;
        return false;
      }
      clearInterval(boucle);
      file = [];
      finir('', ERREUR_PYTHON);
      return true;
    },
    fichiers: () =>
      Object.fromEntries(
        [...flash.fichiers].map(([nom, o]) => [nom, deLib(nom) ? enTexte(o) : flash.texte(nom)]),
      ),
    dossier: () => dossier,
    changer(partie) {
      Object.assign(etat, partie);
      appareil.serialNumber = etat.numeroSerie;
    },
    finir: () => invite(),
    // The Reset button: only its flag, the output goes on.
    appuyerReset() {
      resetCoeur = true;
    },
    rebrancher() {
      branchee = true;
    },
    debrancher() {
      clearInterval(boucle); // unplugged without a battery: it is off
      branchee = false;
      for (const fn of surDeconnexion) fn({ device: appareil });
    },
  };
}

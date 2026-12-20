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
// per capture (the last one is repeated); dureeCapture (ms) how long it takes.
// /flash is FAT: the case of the names does not count. Stricter than the
// board on purpose: its FAT lets a file be renamed over another one, which it
// replaces; here that is refused, for the editor must never count on it.
// The current directory is /flash after every reset, and the RAM disk is gone.
// A main.py with sys.exit() or raise SystemExit restarts for ever (boardctrl.c):
// Ctrl-C only acts while it runs, for dureeBoucle (ms, 0: never) at each turn of
// periodeBoucle; elsewhere it stays in the buffer of the port, which a soft
// restart does not empty and which stops listening once full (uart.c).
// daplinkAncien: it has neither the reset nor the version command, and says
// nothing. daplink: { numero, date } of its version command (0x9F).
// numeroSerie: of the USB device ('simulee', not a STeaMi, by default).
// radio: { fus, pile } ([major, minor, sub] each) that stm.rfcore_fw_version
// gives; null: a MicroPython without it. journal.radios: its readings;
// dureeRadio (ms): the time each one takes.
// The normal REPL follows shared/readline/readline.c
// and shared/runtime/pyexec.c: only the characters from 32 to 126 are kept.
// window.__carte: { journal: { codes, flashs, connexions, lectures, ecritures, empreintes,
// demarrages, melanges, commandes, resets, captures, capturesFinies }, fichiers() (what /flash holds), dossier()
// (the current directory), debrancher(),
// rebrancher(), echouer() (the program that runs ends on a Python error),
// finir() (main.py ends), changer(options) (another board, or the same one
// changed: numeroSerie, daplink, radio...), imprimer(text) (printed now by the
// program that runs, or all together by the next one when it starts), tracer(text) (what the next programs or
// lines of the console end on: the text of a Python error, '' for none) }.
// journal.commandes: what the normal REPL ran. journal.melanges: bytes received where a board would take them for something
// else (a file command while a program runs).
import epinglage from '../epinglage/firmware.json' with { type: 'json' };

export function installerFausseCarte(page, options = {}) {
  return page.addInitScript(simuler, {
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
    daplink: { numero: 5, date: 20261129 },
    numeroSerie: 'simulee',
    radio: null,
    dureeRadio: 0,
    periodeBoucle: 150,
    muette: false,
    fichiers: {},
    captures: [],
    dureeCapture: 0,
    ...options,
  });
}

// /flash/lib: the files "lib/<name>" of fichiers(), whose content is a string of
// bytes (one character each), not text. A program that imports jacdac, or a module of
// this library, ends on an ImportError when neither the RAM disk, /flash nor /flash/lib
// has it.

// Runs in the page: nothing from this module is visible here.
function simuler(options) {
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
    captures: 0,
    capturesFinies: 0,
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
  let enAttente = []; // received while the board flashes its LEDs
  let entete = [];
  let recus = 0;
  let boucle = null;
  let ajout = '';
  let trace = null;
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
  // /flash: name -> text. The case of a name does not count.
  let flash = new Map(Object.entries(etat.fichiers));
  const nomReel = (nom) => [...flash.keys()].find((n) => n.toLowerCase() === nom.toLowerCase());
  const taille = (texte) => encodeur.encode(texte).length;
  const deLib = (nom) => nom.startsWith('lib/');
  const occupe = () =>
    [...flash].reduce((n, [nom, t]) => n + (deLib(nom) ? t.length : taille(t)), 0);
  let libCree = false;
  const dossiers = () => [...etat.dossiers, ...(libCree ? ['lib'] : [])];
  // The first module of jacdac that is nowhere: the error of its import, or ''.
  const importRate = (code) => {
    for (const [, module] of code.matchAll(/^\s*(?:import|from) (jacdac\w*)/gm)) {
      const la = ram.has(`${module}.py`) || nomReel(`${module}.py`) || nomReel(`lib/${module}.mpy`);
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
    return ou === '/ram' ? ram.get(nom) : flash.get(nomReel(nom));
  };
  const depuisBase64 = (b) =>
    new TextDecoder().decode(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)));
  const erreurOS = (n) =>
    `Traceback (most recent call last):\r\n  File "<stdin>", line 1, in <module>\r\nOSError: ${n}\r\n`;
  // os.rename: the error, or ''.
  const renommer = (de, vers) => {
    if (!nomReel(de)) return erreurOS(2);
    if (nomReel(vers)) return erreurOS(17);
    const contenu = flash.get(nomReel(de));
    flash.delete(nomReel(de));
    flash.set(vers, contenu);
    return '';
  };
  // What the editor does before it reads the list (sauvegarde.mjs): the names put back.
  function reparer() {
    const remis = [];
    for (const suffixe of ['.steami-bak', '.steami-tmp']) {
      for (const nom of [...flash.keys()]) {
        if (deLib(nom) || !nom.toLowerCase().endsWith(suffixe)) continue;
        const cible = nom.slice(0, -suffixe.length);
        if (suffixe === '.steami-bak' && !nomReel(cible)) {
          renommer(nom, cible);
          remis.push(cible);
        } else flash.delete(nom);
      }
    }
    return remis;
  }
  // Ctrl-C stops what takes time.
  const plusTard = (fn, duree) => {
    mode = 'execution';
    boucle = setTimeout(fn, duree);
  };

  // The commands of repl.mjs on /flash. false: not one of them.
  function commandeFlash(code) {
    const nom = /\/flash\/([^']+)'/.exec(code)?.[1];
    if (code.includes('_empreintes()')) {
      journal.empreintes += 1;
      const noms = JSON.parse(/for nom in (\[.*\]):/.exec(code)[1]);
      const lues = noms.map(async (n) => {
        const contenu = flash.get(nomReel(`lib/${n}`));
        if (contenu === undefined) return [n, null];
        const octets = Uint8Array.from(contenu, (c) => c.charCodeAt(0));
        const condense = new Uint8Array(await crypto.subtle.digest('SHA-256', octets));
        return [n, [...condense].map((o) => o.toString(16).padStart(2, '0')).join('')];
      });
      mode = 'execution';
      Promise.all(lues).then((paires) => {
        if (mode === 'execution') finir(`${JSON.stringify(Object.fromEntries(paires))}\r\n`);
      });
    } else if (code.includes('_lister()')) {
      const liste = [
        ...dossiers().map((d) => ({ nom: d, taille: 0, dossier: true })),
        ...[...flash]
          .filter(([n]) => !deLib(n))
          .map(([n, t]) => ({ nom: n, taille: taille(t), dossier: false })),
      ];
      finir(`${JSON.stringify(liste)}\r\n`);
    } else if (code.includes('_lire()')) {
      journal.lectures.push(nom);
      const debut = Number(/f\.seek\((\d+)\)/.exec(code)[1]);
      const n = Number(/f\.read\((\d+)\)/.exec(code)[1]);
      if (!nomReel(nom)) {
        finir('', erreurOS(2));
        return true;
      }
      const octets = encodeur.encode(flash.get(nomReel(nom))).slice(debut, debut + n);
      const sortie = btoa(String.fromCharCode(...octets));
      plusTard(() => finir(`${sortie}\r\n`), etat.dureeLecture);
    } else if (code.includes('_preparer()')) {
      if (code.includes("os.mkdir('/flash/lib')")) libCree = true;
      const cible = /\/flash\/([^']+)\.steami-bak'/.exec(code)[1];
      journal.ecritures.push(cible);
      if (nomReel(`${cible}.steami-bak`)) {
        if (nomReel(cible)) flash.delete(nomReel(`${cible}.steami-bak`));
        else renommer(`${cible}.steami-bak`, cible);
      }
      flash.delete(nomReel(`${cible}.steami-tmp`));
      finir('');
    } else if (code.includes('_ecrire()')) {
      const base64 = /a2b_base64\('([^']*)'\)/.exec(code)[1];
      const ajoute = deLib(nom) ? atob(base64) : depuisBase64(base64);
      const avant = code.includes("'ab'") ? (flash.get(nom) ?? '') : '';
      plusTard(() => {
        const poids = deLib(nom) ? ajoute.length : taille(ajoute);
        if (occupe() + poids > etat.placeFlash) {
          finir('', erreurOS(28));
          return;
        }
        flash.set(nom, avant + ajoute);
        finir('');
      }, etat.dureeEcriture);
    } else if (code.includes('_sauvegarder()')) {
      finir('', nomReel(nom) ? renommer(nom, `${nom}.steami-bak`) : '');
    } else if (code.includes('_installer()')) {
      finir('', renommer(nom, nom.replace(/\.steami-tmp$/, '')));
    } else if (code.includes('_reparer()')) {
      finir(`${JSON.stringify(reparer())}\r\n`);
    } else if (code.includes('_purger()') || code.includes('_nettoyer()')) {
      flash.delete(nomReel(nom));
      finir('');
    } else if (code.includes('_supprimer()')) {
      if (!nomReel(nom)) finir('', erreurOS(2));
      else {
        flash.delete(nomReel(nom));
        finir('');
      }
    } else return false;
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
  // One turn of a main.py that ends with SystemExit.
  function tourner(sortie) {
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
      emettre('MPY: sync filesystems\r\nMPY: soft reboot\r\n');
      remettreAZero();
      boucle = setTimeout(lancerMain, etat.periodeBoucle - etat.dureeBoucle);
    }, etat.dureeBoucle);
  }
  function lancerMain() {
    const code = flash.get(nomReel('main.py') ?? '') ?? '';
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

  function executer(code) {
    if (code.includes('steami.version')) return finir(`${JSON.stringify(etat.version)}\r\n`);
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
    const manque = importRate(code);
    if (manque) return finir('', ERREUR_PYTHON.replace(/ZeroDiv.*/, manque));
    const lu = /print\(open\('([^']+)'\)\.read\(\)\)/.exec(code)?.[1];
    if (lu && contenuDe(lu) === undefined) return finir('', erreurOS('[Errno 2] ENOENT'));
    const imprimee = imprime(code) + (lu ? `${contenuDe(lu)}\r\n` : '');
    const avant = ajout;
    ajout = '';
    const sortie = avant + imprimee;
    if (code.includes('while True')) {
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
    async send() {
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
      Object.assign(etat, { muette: false, version: etat.epinglee });
      flash = new Map();
      libCree = false;
      clearInterval(boucle);
      fil = [];
      port = [];
      remettreAZero();
      mode = 'normal';
      emettre(BANNIERE, '>>> ');
    }
    async disconnect() {}
  }

  window.DAPjs = { WebUSB, DAPLink };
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
    // Printed at once by a program that runs, otherwise added to what the next
    // program prints first.
    imprimer(texte) {
      if (mode === 'execution' || mode === 'main') emettre(`${texte}\r\n`);
      else ajout += `${texte}\r\n`;
    },
    tracer(texte) {
      trace = texte.replace(/\r?\n/g, '\r\n');
    },
    echouer() {
      clearInterval(boucle);
      finir('', ERREUR_PYTHON);
    },
    fichiers: () => Object.fromEntries(flash),
    dossier: () => dossier,
    changer(partie) {
      Object.assign(etat, partie);
      appareil.serialNumber = etat.numeroSerie;
    },
    finir: () => invite(),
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

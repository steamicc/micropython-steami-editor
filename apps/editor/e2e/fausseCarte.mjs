// A simulated board for the tests: navigator.usb and DAP.js are replaced in
// the page before the application starts, and everything else is the real code
// (connection, raw REPL, run). No USB device is ever touched.
//
// options: version (steami.version, null without it; the pinned one by default),
// muette (no MicroPython), fichiers ({ name: text } at the root of /flash),
// dossiers (names), flashEchoue, dureeFlash (ms), dureeLecture (ms, to read one
// file), dureeEcriture (ms, to write one piece of a file), placeFlash (bytes
// that /flash can hold), autonome (main.py starts when the board is connected).
// /flash is FAT: the case of the names does not count.
// window.__carte: { journal: { codes, flashs, connexions, lectures, ecritures,
// demarrages, melanges }, fichiers() (what /flash holds), debrancher(),
// rebrancher(), echouer() (the program that runs ends on a Python error),
// finir() (main.py ends), imprimer(text) }.
// journal.melanges: bytes received where a board would take them for something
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
    muette: false,
    fichiers: {},
    ...options,
  });
}

// Runs in the page: nothing from this module is visible here.
function simuler(options) {
  const BANNIERE =
    'MicroPython v1.29.0 on 2026-12-01; STEAM32-WB55 with STM32WB55RGV6\r\n' +
    'Type "help()" for more information.\r\n';
  const INVITE_BRUT = 'raw REPL; CTRL-B to exit\r\n>';
  const ERREUR_PYTHON =
    'Traceback (most recent call last):\r\n  File "<stdin>", line 1, in <module>\r\nZeroDivisionError: divide by zero\r\n';
  const FENETRE = 128;
  const etat = { ...options };
  const journal = {
    codes: [],
    flashs: [],
    connexions: 0,
    lectures: [],
    ecritures: [],
    demarrages: 0,
    melanges: [],
  };
  const encodeur = new TextEncoder();
  const appareil = {
    vendorId: 0x0d28,
    serialNumber: 'simulee',
    opened: false,
    close: async () => {},
  };
  const surDeconnexion = new Set();
  let branchee = true;
  let file = [];
  let mode = 'normal';
  let ligne = [];
  let entete = [];
  let recus = 0;
  let boucle = null;
  let ajout = '';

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
  const occupe = () => [...flash.values()].reduce((n, t) => n + taille(t), 0);
  const depuisBase64 = (b) =>
    new TextDecoder().decode(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)));
  const erreurOS = (n) =>
    `Traceback (most recent call last):\r\n  File "<stdin>", line 1, in <module>\r\nOSError: ${n}\r\n`;
  const renommer = (de, vers) => {
    const contenu = flash.get(nomReel(de));
    flash.delete(nomReel(de));
    flash.set(vers, contenu);
  };
  // Ctrl-C stops what takes time.
  const plusTard = (fn, duree) => {
    mode = 'execution';
    boucle = setTimeout(fn, duree);
  };

  // The commands of repl.mjs on /flash. false: not one of them.
  function commandeFlash(code) {
    const nom = /\/flash\/([^']+)'/.exec(code)?.[1];
    if (code.includes('_lister()')) {
      const liste = [
        ...etat.dossiers.map((d) => ({ nom: d, taille: 0, dossier: true })),
        ...[...flash].map(([n, t]) => ({ nom: n, taille: taille(t), dossier: false })),
      ];
      finir(`${JSON.stringify(liste)}\r\n`);
    } else if (code.includes('_lire()')) {
      journal.lectures.push(nom);
      const debut = Number(/f\.seek\((\d+)\)/.exec(code)[1]);
      const n = Number(/f\.read\((\d+)\)/.exec(code)[1]);
      const octets = encodeur.encode(flash.get(nomReel(nom)) ?? '').slice(debut, debut + n);
      const sortie = btoa(String.fromCharCode(...octets));
      plusTard(() => finir(`${sortie}\r\n`), etat.dureeLecture);
    } else if (code.includes('_preparer()')) {
      const cible = nom.replace(/\.steami-(bak|tmp)$/, '');
      journal.ecritures.push(cible);
      if (nomReel(`${cible}.steami-bak`)) {
        if (nomReel(cible)) flash.delete(nomReel(`${cible}.steami-bak`));
        else renommer(`${cible}.steami-bak`, cible);
      }
      flash.delete(nomReel(`${cible}.steami-tmp`));
      finir('');
    } else if (code.includes('_ecrire()')) {
      const ajoute = depuisBase64(/a2b_base64\('([^']*)'\)/.exec(code)[1]);
      const avant = code.includes("'ab'") ? (flash.get(nom) ?? '') : '';
      plusTard(() => {
        if (occupe() + taille(ajoute) > etat.placeFlash) {
          finir('', erreurOS(28));
          return;
        }
        flash.set(nom, avant + ajoute);
        finir('');
      }, etat.dureeEcriture);
    } else if (code.includes('_sauvegarder()')) {
      if (nomReel(nom)) renommer(nom, `${nom}.steami-bak`);
      finir('');
    } else if (code.includes('_installer()')) {
      renommer(nom, nom.replace(/\.steami-tmp$/, ''));
      finir('');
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
    mode = 'normal';
    ligne = [];
    emettre(erreur, BANNIERE, '>>> ');
  };
  // Runs the main.py of the board, as a start or a soft restart does.
  function demarrer() {
    journal.demarrages += 1;
    const code = flash.get(nomReel('main.py') ?? '') ?? '';
    const sortie = imprime(code);
    if (code.includes('while True')) {
      mode = 'main';
      emettre(sortie);
      boucle = setInterval(() => emettre(sortie), 20);
      return;
    }
    emettre(sortie);
    invite(code.includes('1/0') ? ERREUR_PYTHON.replace('<stdin>', 'main.py') : '');
  }

  // One line typed in the normal REPL.
  function evaluer(texte) {
    const somme = /^(\d+) *\+ *(\d+)$/.exec(texte);
    if (texte.startsWith('while True')) {
      mode = 'commande';
      return;
    }
    if (somme) emettre(`${Number(somme[1]) + Number(somme[2])}\r\n`);
    else emettre(imprime(texte));
    emettre('>>> ');
  }

  function executer(code) {
    if (code.includes('steami.version')) return finir(`${JSON.stringify(etat.version)}\r\n`);
    if (commandeFlash(code)) return undefined;
    if (code.includes('_ram()')) return finir('');
    journal.codes.push(code);
    const sortie = ajout + imprime(code);
    if (code.includes('while True')) {
      mode = 'execution';
      const tour = () => emettre(sortie);
      tour();
      boucle = setInterval(tour, 20);
      return undefined;
    }
    if (code.includes('1/0')) {
      return finir(sortie, ERREUR_PYTHON);
    }
    return finir(sortie);
  }

  function traiter(o) {
    if (etat.muette) return;
    if (mode === 'normal') {
      if (o === 3) {
        ligne = [];
        emettre('\r\n>>> ');
      } else if (o === 2) emettre('\r\n', BANNIERE, '>>> ');
      else if (o === 1) {
        mode = 'brut';
        ligne = [];
        emettre(INVITE_BRUT);
      } else if (o === 4) {
        emettre('\r\nMPY: sync filesystems\r\nMPY: soft reboot\r\n');
        demarrer();
      } else if (o === 13) {
        const texte = new TextDecoder().decode(Uint8Array.from(ligne));
        ligne = [];
        emettre('\r\n');
        evaluer(texte);
      } else {
        ligne.push(o);
        emettre([o]); // echo
      }
    } else if (mode === 'brut') {
      if (o === 1) {
        ligne = [];
        emettre(INVITE_BRUT);
      } else if (o === 2) {
        mode = 'normal';
        emettre('\r\n', BANNIERE, '>>> ');
      } else if (o === 3) ligne = [];
      else if (o === 4) emettre('OK\r\nMPY: soft reboot\r\n', INVITE_BRUT);
      else if (o === 5) {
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
        finir('', 'Traceback (most recent call last):\r\nKeyboardInterrupt: \r\n');
      } else {
        ligne.push(o);
        recus += 1;
        if (recus % FENETRE === 0) emettre([1]);
      }
    } else if (o === 3) {
      clearInterval(boucle);
      const trace = 'Traceback (most recent call last):\r\nKeyboardInterrupt: \r\n';
      if (mode === 'execution') finir('', trace);
      else if (mode === 'main') invite(trace);
      else {
        mode = 'normal';
        emettre('\r\nKeyboardInterrupt: \r\n>>> ');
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
      clearInterval(boucle);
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
      for (const c of texte) traiter(c.charCodeAt(0));
    }
    async reset() {}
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
    // Added to the output of the next programs.
    imprimer(texte) {
      ajout = `${texte}\r\n`;
    },
    echouer() {
      clearInterval(boucle);
      finir('', ERREUR_PYTHON);
    },
    fichiers: () => Object.fromEntries(flash),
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

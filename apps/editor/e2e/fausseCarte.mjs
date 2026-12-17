// A simulated board for the tests: navigator.usb and DAP.js are replaced in
// the page before the application starts, and everything else is the real code
// (connection, raw REPL, run). No USB device is ever touched.
//
// options: version (steami.version, null without it; the pinned one by default),
// muette (no MicroPython), fichiers ({ name: text } at the root of /flash),
// flashEchoue, dureeFlash (ms), dureeLecture (ms, to read one file).
// window.__carte: { journal: { codes, flashs, connexions, lectures }, debrancher(),
// echouer() (the program that runs ends on a Python error), imprimer(text) }.
import epinglage from '../epinglage/firmware.json' with { type: 'json' };

export function installerFausseCarte(page, options = {}) {
  return page.addInitScript(simuler, {
    version: epinglage.version,
    epinglee: epinglage.version,
    dureeFlash: 300,
    dureeLecture: 0,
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
  const journal = { codes: [], flashs: [], connexions: 0, lectures: [] };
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
  const base64 = (texte) => btoa(String.fromCharCode(...encodeur.encode(texte)));

  function executer(code) {
    if (code.includes('steami.version')) return finir(`${JSON.stringify(etat.version)}\r\n`);
    if (code.includes('_lister()')) {
      const liste = Object.entries(etat.fichiers).map(([nom, contenu]) => ({
        nom,
        taille: contenu.length,
        dossier: false,
      }));
      return finir(`${JSON.stringify(liste)}\r\n`);
    }
    if (code.includes('_lire()')) {
      const nom = /\/flash\/([^']+)'/.exec(code)[1];
      journal.lectures.push(nom);
      mode = 'execution'; // Ctrl-C stops it
      boucle = setTimeout(() => finir(`${base64(etat.fichiers[nom])}\r\n`), etat.dureeLecture);
      return undefined;
    }
    if (code.includes('_ram()')) return finir('');
    journal.codes.push(code);
    const sortie =
      ajout + [...code.matchAll(/print\('([^']*)'\)/g)].map((m) => `${m[1]}\r\n`).join('');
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
      if (o === 3) emettre('\r\n>>> ');
      else if (o === 2) emettre('\r\n', BANNIERE, '>>> ');
      else if (o === 1) {
        mode = 'brut';
        ligne = [];
        emettre(INVITE_BRUT);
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
    } else if (mode === 'execution' && o === 3) {
      clearInterval(boucle);
      finir('', 'Traceback (most recent call last):\r\nKeyboardInterrupt: \r\n');
    }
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
      if (!etat.muette) emettre(BANNIERE, '>>> ');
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
      Object.assign(etat, { muette: false, version: etat.epinglee, fichiers: {} });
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
    debrancher() {
      branchee = false;
      for (const fn of surDeconnexion) fn({ device: appareil });
    },
  };
}

// The engine of the simulator: MicroPython with the drivers of the library, on a
// simulated board. Neither DOM nor worker here: moteur.worker.mjs runs it in the page.
// What differs from the board, on purpose:
// - nothing can interrupt a computation: a callback runs when the program waits, or reads
//   a pin, a bus or the time. So `while not appui: pass` never ends when a callback has to
//   set `appui`; the page stops it by ending the worker;
// - the callbacks of the pins and of the timers stop at the end of main.py;
// - the floats are in double precision: 0.1 + 0.2 is not shown as on the board;
// - the memory is larger: a program that runs here may lack some on the board.
import { FICHIER_PRINCIPAL } from '../projet/principal.mjs';
import { TEXTES_SIMULATEUR as TEXTES } from '../textes/simulateur.fr.mjs';
import { creerCarte } from './carte.mjs';
import { sansCodeMachine } from './codeMachine.mjs';
import { fermer, garderObjets } from './confinement.mjs';
import { creerJournalI2c } from './journalI2c.mjs';
import { creerJournalJacdac } from './journalJacdac.mjs';
import { creerJournalSerie } from './journalSerie.mjs';
import { creerJournalSpi } from './journalSpi.mjs';
import { LARGEUR, horlogeCommune } from './memoire.mjs';
import { creerPaquets } from './paquets.mjs';
import { creerTemoin } from './retenus.mjs';
import { creerChoix } from './variablesPas.mjs';

const PROJET = '/projet';

const TAS = 4 * 1024 * 1024; // bytes
const PILE = 4096;
const INTERRUPTION = -2; // of suivant(), for python/_carte.py

// How often a program that does not wait has its Jacdac line looked at, for the journal.
const PERIODE_JACDAC_MS = 20;

// Those that a stop of the step by step shows.
const VARIABLES_MAX = 30;

const SAUT = 10; // the end of a line
const MASQUE_TICKS = 0x3fffffff; // as on the board

// Thrown through MicroPython, which does not catch it: nothing of the program runs
// after machine.reset(), as on the board.
const REDEMARRAGE = new Error('reset');

function ecrireFichier(FS, chemin, texte) {
  const dossiers = chemin.split('/').slice(1, -1);
  dossiers.forEach((_, i) => {
    const dossier = `/${dossiers.slice(0, i + 1).join('/')}`;
    if (!FS.analyzePath(dossier).exists) FS.mkdir(dossier);
  });
  FS.writeFile(chemin, texte);
}

// An event of the radio (puces/ble.mjs) for ble_lire(): the numbers of its tuple, its bytes
// and their kind. Those of a scan result: the address (6), then the data.
function decrireEvenement({ donnees, nombres, octets, uuid }) {
  if (nombres) {
    const contenu = octets ?? uuid ?? new Uint8Array(0);
    return { nombres, contenu, genre: octets ? 1 : uuid ? 2 : 0 };
  }
  if (!donnees) return { nombres: [], contenu: new Uint8Array(0), genre: 0 };
  return {
    nombres: [donnees.typeAdresse, donnees.typeAnnonce, donnees.rssi],
    contenu: Uint8Array.of(...donnees.adresse, ...donnees.donnees),
    genre: 1,
  };
}

// fichiers: [{ nom, contenu }]. The errors of the file system have no message. Gives
// whether a file had code for native or viper.
function ecrireProjet(FS, fichiers) {
  let machine = false;
  for (const { nom, contenu } of [{ nom: FICHIER_PRINCIPAL, contenu: '' }, ...fichiers]) {
    let texte = contenu;
    if (nom.endsWith('.py')) {
      texte = sansCodeMachine(contenu);
      machine ||= texte !== contenu;
    }
    try {
      ecrireFichier(FS, `${PROJET}/${nom}`, texte);
    } catch {
      throw new Error(TEXTES.simulateurFichierRefuse(nom));
    }
  }
  FS.symlink(PROJET, '/flash');
  FS.chdir(PROJET);
  return machine;
}

// memoire: coteMoteur(tampon). charger(): { loadMicroPython, fichiers } of
// public/simulateur/. courrier: the messages to the page (courrier.mjs), which acknowledges those
// of the output.
// An engine runs one program only: its files, its modules and its messages said once
// do not reach the next one. Then it stays there for the lines typed in the console.
export async function creerMoteur({ memoire, stockage, charger, courrier }) {
  const { loadMicroPython, fichiers: bibliotheque } = await charger();
  const serie = creerJournalSerie({ envoyer: courrier.serie, horloge: horlogeCommune });
  const paquets = creerPaquets({
    horloge: horlogeCommune,
    // Nothing of the page ends it: the changes of the buttons wait, with their time.
    attendre: (ms) => memoire.attendre(ms, false),
    envoyer(texte) {
      // The serial list has what the console has.
      courrier.sortie(texte, serie.prendre());
      memoire.envoye(texte);
    },
    // A packet without any text left to send.
    apres: () => serie.expedier(),
  });
  const journal = creerJournalI2c({
    ...{ envoyer: courrier.echanges, horloge: horlogeCommune },
    temoin: creerTemoin(memoire.retenus),
  });
  const spi = creerJournalSpi({
    ...{ envoyer: courrier.echangesSpi, horloge: horlogeCommune },
    temoin: creerTemoin(memoire.retenusSpi),
  });
  const suivi = creerJournalJacdac({
    ...{ envoyer: courrier.echangesJacdac, horloge: horlogeCommune },
    modules: () => carte.jacdac.modules(),
  });
  let uartOuvert = false; // the program has opened the Jacdac line, once
  let jacdacVu = -Infinity; // when the line was last looked at for the journal
  // The library looks at the line every 50 ms, but a program may close it, or not read it.
  function suivreJacdac(periode = 0) {
    if (!uartOuvert || horlogeCommune() - jacdacVu < periode) return;
    carte.jacdac.avancer();
    suivi.relancer();
    jacdacVu = horlogeCommune();
  }
  // The messages are those of the program while it runs, not of the lines typed afterwards,
  // and not what the board says of itself: the echo of input(), a traceback (python/_carte.py).
  let serieEnMarche = false;
  let serieHors = false;
  // The journals follow the observed line, and send at the same moments.
  const journaux = {
    pendant(ou, avecFin) {
      journal.pendant(ou, avecFin);
      serie.pendant(ou);
      suivi.pendant(ou);
      spi.pendant(ou);
    },
    sortir() {
      journal.sortir();
      serie.sortir();
      suivi.sortir();
      spi.sortir();
    },
    // At a stop.
    expedier() {
      journal.expedier();
      serie.expedier();
      suivi.vider();
      spi.expedier();
    },
    vider() {
      journal.vider();
      serie.vider();
      suivi.vider();
      spi.vider();
    },
  };
  let finDeLigne = true;
  const ecrire = ([octet]) => {
    finDeLigne = octet === SAUT;
    paquets.ecrire(octet);
  };
  const ecrireTexte = (texte) => {
    for (const octet of new TextEncoder().encode(texte)) ecrire([octet]);
  };
  // Once: how to hear the program, which sounds while the page is muted.
  let muetDit = false;
  const sonMuet = () => {
    if (muetDit) return;
    muetDit = true;
    ecrireTexte(`${finDeLigne ? '' : '\n'}${TEXTES.simulateurSonCoupe}\n`);
  };
  const mp = await loadMicroPython({
    heapsize: TAS,
    pystack: PILE,
    linebuffer: false,
    // To the journal first: the byte may send a packet.
    stdout(recu) {
      if (serieEnMarche && !serieHors) serie.octet(recu[0]);
      ecrire(recu);
    },
    stderr: ecrire,
    stdin() {
      throw new Error('no keyboard');
    },
  });

  let carte = null; // made when the program starts
  let echec = false;
  let demarre = false; // the project is written, the board made
  let perdu = false; // the engine cannot run anything more
  let observee = null; // { ligne, sortie, lecture... } of the line of main.py that is marked
  // Of the step by step: the lines that are entered and not left, { portee, ou: { ligne, passage },
  // debut: how many exchanges had ended then }, one a function at most, the last one running; debut
  // of the line of the last mark, and how many had ended at that mark; the function of each line
  // (marquagePas()); the passages of the lines; and the variables of the stop that is being told, [[nom, texte]].
  let pile = [];
  let debutDuDernier = 0;
  let finisALaMarque = 0;
  let debutDuPrecedent = 0; // of the mark before that one
  let portees = {};
  let enPas = false;
  const passages = new Map();
  let variables = [];
  const choisirVariables = creerChoix(VARIABLES_MAX);

  // The memory of MicroPython, whose place changes when it grows.
  const octets = (adresse, n) => mp._module.HEAPU8.subarray(adresse, adresse + n);
  // Its bytes, to keep; null for a length of -1.
  const copie = (adresse, n) => (n < 0 ? null : octets(adresse, n).slice());
  let octetsEvenement = new Uint8Array(0); // those that ble_octets() gives

  // What was typed and not read yet.
  let frappes = new Uint8Array(0);
  function recevoirFrappes() {
    for (const venues of memoire.frappes()) {
      const suite = new Uint8Array(frappes.length + venues.length);
      suite.set(frappes);
      suite.set(venues, frappes.length);
      frappes = suite;
    }
    if (memoire.frappesAttendues()) courrier.place();
  }

  // Called by python/_carte.py, machine.py and time.py. Only whole numbers below 2^31,
  // other numbers, texts and booleans go through: no object to free.
  const pont = fermer({
    // -2: the page asks for a KeyboardInterrupt. Not in a callback, which would keep it for
    // itself (python/machine.py) while the program goes on: jacdac has one every 50 ms.
    suivant() {
      paquets.relancer();
      journal.relancer();
      spi.relancer();
      suivreJacdac(PERIODE_JACDAC_MS);
      return !carte.enRappel && memoire.interrompu() ? INTERRUPTION : carte.suivant();
    },
    fini: () => carte.fini(),
    // The keyboard, for sys.stdin: how many bytes are there, then the first n of them.
    clavier() {
      recevoirFrappes();
      return frappes.length;
    },
    clavier_lire(adresse, n) {
      octets(adresse, n).set(frappes.subarray(0, n));
      frappes = frappes.slice(n);
    },
    clavier_ecouter: (attend) => courrier.clavier(attend),
    dormir: (fin) =>
      carte.dormir(fin, () => {
        paquets.vider();
        suivreJacdac();
        return Math.min(journal.avantAttente(), spi.avantAttente(), suivi.avantAttente());
      }),
    maintenant: () => carte.reel(),
    evenements: () => carte.evenements(),
    ticks_ms: () => Math.floor(carte.temps()) & MASQUE_TICKS,
    ticks_us: () => Math.floor(carte.temps() * 1000) % (MASQUE_TICKS + 1),
    patienter_us(duree) {
      const fin = carte.reel() + duree / 1000;
      while (carte.reel() < fin);
    },
    decalage_heure_s: () => -60 * new Date().getTimezoneOffset(),
    masquer: (valeur) => carte.masquer(valeur),
    ecouter: (numero, fronts) => carte.ecouter(numero, fronts),
    armer: (numero, periode, unique, depuisEvenement) =>
      carte.armer(numero, periode, unique, depuisEvenement),
    desarmer(numero) {
      carte.desarmer(numero);
    },
    broche: (nom) => carte.broche(nom),
    nom_broche: (numero) => carte.nomBroche(numero),
    configurer: (numero, mode, tirage) => carte.configurer(numero, mode, tirage),
    ecrire_broche: (numero, valeur) => carte.ecrireBroche(numero, valeur),
    lire_broche: (numero) => carte.lireBroche(numero),
    mode_broche: (numero) => carte.modeBroche(numero),
    tirage_broche: (numero) => carte.tirageBroche(numero),
    adc_possible: (numero) => carte.adcPossible(numero),
    lire_analogique: (numero) => carte.lireAnalogique(numero),
    canal_pwm: (numero) => carte.canalPwm(numero),
    pwm(numero, frequence, rapport) {
      carte.pwm(numero, frequence, rapport);
    },
    // machine.I2C: each transfer goes to the journal too. stop: whether it ends the exchange.
    i2c_balayer(bus, ou) {
      const bits = new Uint8Array(16);
      const adresses = [];
      for (let a = 0x08; a < 0x78; a++) {
        if (!carte.bus[bus].repond(a)) continue;
        adresses.push(a);
        bits[a >> 3] |= 1 << (a & 7);
      }
      octets(ou, 16).set(bits);
      journal.balayer(bus, adresses);
    },
    // The marks of the observed line, from python/_carte.py. ligne 0: its end.
    pendant(ligne, passage) {
      if (ligne) journaux.pendant({ ligne, passage }, observee.sortie);
      else journaux.sortir();
    },
    valeur(ligne, passage, ...textes) {
      journal.valeur({ ligne, passage, textes });
    },
    // The marks of the step by step: n, the line that is entered, or left if negative. Gives -1
    // in a callback, which never stops, 2 when the page asks to stop, 1 when it asks for a
    // pause before this line, else 0.
    pas_marque(n) {
      if (carte.enRappel) return -1;
      if (memoire.interrompu()) return 2;
      // The line before is over.
      journaux.sortir();
      const avant = finisALaMarque;
      finisALaMarque = journal.total();
      if (n < 0) {
        // Not in pile: a generator that goes on, or a function that called itself.
        debutDuDernier = pile.findLast((c) => c.ou.ligne === -n)?.debut ?? avant;
        if (pile.at(-1)?.ou.ligne === -n) quitter();
        return 0;
      }
      const passage = (passages.get(n) ?? 0) + 1;
      passages.set(n, passage);
      const portee = portees[n] ?? 0;
      // What was entered after the last line of this function is over: an error left it.
      const rang = pile.findIndex((c) => c.portee === portee);
      if (rang >= 0) pile.length = rang;
      debutDuPrecedent = debutDuDernier;
      debutDuDernier = finisALaMarque;
      pile.push({ portee, ou: { ligne: n, passage }, debut: finisALaMarque });
      journaux.pendant(pile.at(-1).ou);
      return memoire.pauseDemandee() ? 1 : 0;
    },
    // A return of line n: its function is left, the line that called it goes on.
    pas_sortie(n) {
      const portee = portees[n] ?? 0;
      if (carte.enRappel || !portee || pile.at(-1)?.portee !== portee) return;
      journaux.sortir();
      quitter();
    },
    pas_variable(nom, texte) {
      variables.push([nom, texte]);
    },
    // Stops before the line of the last mark, after the line precedente (0: none), until the
    // page says how to go on: 0 'continuer', 1 'etape', 2 'arret'. All that the program did is
    // sent first.
    pas_arreter(precedente, total) {
      journaux.sortir();
      paquets.vider();
      if (uartOuvert) carte.jacdac.terminer();
      journaux.expedier();
      carte.rendreModules();
      carte.figer();
      const courante = pile.at(-1).ou;
      courrier.pause({
        ...{ ligne: courante.ligne, precedente: precedente || null, debut: debutDuPrecedent },
        ...{ variables: choisirVariables(variables), total },
      });
      variables = [];
      const ordre = memoire.attendreOrdre();
      carte.reprendre();
      // Again: the time of its exchanges counts from now.
      journaux.pendant(courante);
      return ['continuer', 'etape', 'arret'].indexOf(ordre);
    },
    // The program is over after the line precedente: what it has done, then its variables.
    pas_finir(precedente, total) {
      journaux.sortir();
      journaux.vider();
      courrier.bilan({
        ...{ precedente: precedente || null, debut: debutDuDernier },
        ...{ variables: choisirVariables(variables), total },
      });
    },
    i2c_ecrire(bus, adresse, ou, n, stop) {
      const ecrits = octets(ou, n).slice();
      const accuse = carte.bus[bus].ecrire(adresse, ecrits);
      journal.ecrire(bus, adresse, Array.from(ecrits), accuse, stop);
      return accuse;
    },
    i2c_lire(bus, adresse, ou, n, stop) {
      const lus = carte.bus[bus].lire(adresse, n);
      if (lus) octets(ou, n).set(lus);
      journal.lire(bus, adresse, lus && Array.from(lus), stop);
      return lus !== null;
    },
    // machine.SPI(2): the n bytes at ou leave, and those read take their place.
    spi_transferer(ou, n) {
      const tampon = octets(ou, n);
      const envoyes = Array.from(tampon);
      // Read once: the page may lay or take off the wire at any time.
      const relie = carte.spi.relie();
      const recus = carte.spi.transferer(envoyes, relie);
      tampon.set(recus);
      spi.transferer(envoyes, recus, carte.spi.selectionne(), !relie);
    },
    // machine.UART(1), the Jacdac line, for python/machine.py.
    uart_ouvrir(baud, taille) {
      uartOuvert = true;
      carte.jacdac.ouvrir(baud, taille);
    },
    uart_fermer() {
      carte.jacdac.fermer();
    },
    uart_disponibles: () => carte.jacdac.disponibles(),
    uart_lire(adresse, n) {
      const lus = carte.jacdac.lire(n);
      octets(adresse, lus.length).set(lus);
      return lus.length;
    },
    uart_ecrire(adresse, n) {
      carte.jacdac.ecrire(octets(adresse, n).slice());
    },
    // Rows of the screen, from show_rows() of the driver (scripts/simulateur.mjs).
    afficher(adresse, y, lignes, largeur) {
      if (largeur === LARGEUR) carte.afficher(octets(adresse, (lignes * largeur) / 2), y);
    },
    // tone() and no_tone() of the buzzer: hertz (0, silent) and ms (0, until the next).
    son(hz, duree) {
      carte.son(hz, duree);
    },
    // The microphone, for python/_im34dt05.py: times in ms of maintenant().
    micro_carre: (debut, fin, volume) => carte.micro.carre(debut, fin, volume),
    micro_crete: (debut, fin, volume) => carte.micro.crete(debut, fin, volume),
    micro_frequence: (debut, fin, volume) => carte.micro.frequence(debut, fin, volume),
    micro_echantillons(adresse, n, debut, volume) {
      const x = carte.micro.echantillons(debut, n, volume);
      octets(adresse, 2 * n).set(new Uint8Array(x.buffer));
    },
    // The radio, for python/bluetooth.py: errors as OSError numbers, 0 without one. A
    // length of -1: None.
    ble_activer: (oui) => carte.radio.activer(oui),
    ble_actif: () => carte.radio.actif,
    ble_adresse(adresse) {
      octets(adresse, 6).set(carte.radio.adresse);
    },
    ble_irq(oui) {
      carte.radio.irq(oui);
    },
    ble_annoncer: (intervalle, adv, nAdv, resp, nResp, connectable) =>
      carte.radio.annoncer(
        intervalle,
        intervalle > 0 ? copie(adv, nAdv) : null,
        copie(resp, nResp),
        connectable,
      ),
    ble_scanner: (duree, intervalle, fenetre, actif) =>
      carte.radio.scanner(duree, intervalle, fenetre, actif),
    ble_arreter_scan: () => carte.radio.arreterScan(),
    ble_scan_fini: () => carte.radio.scanFini,
    // The next event: its number, -1 without one. adresse: where the numbers of its tuple go,
    // 5 of 32 bits, then how many they are and the kind of its bytes (0: none, 1: bytes, 2: a
    // UUID) in a byte each, then their length in 16 bits. ble_octets() copies the bytes. Once
    // the handler has returned, ble_repondre().
    ble_lire(adresse) {
      const evenement = carte.radio.lire();
      if (!evenement) return -1;
      const { nombres, contenu, genre } = decrireEvenement(evenement);
      const entete = new DataView(new ArrayBuffer(24));
      nombres.forEach((nombre, i) => entete.setInt32(4 * i, nombre, true));
      entete.setUint8(20, nombres.length);
      entete.setUint8(21, genre);
      entete.setUint16(22, contenu.length, true);
      octets(adresse, 24).set(new Uint8Array(entete.buffer));
      octetsEvenement = contenu;
      return evenement.evenement;
    },
    ble_octets(adresse) {
      octets(adresse, octetsEvenement.length).set(octetsEvenement);
    },
    ble_repondre(resultat) {
      carte.radio.repondre(resultat);
    },
    // The connections (puces/ble.mjs), then the attributes (puces/gatt.mjs).
    ble_connecter: (type, adresse, duree) => carte.radio.connecter(type, copie(adresse, 6), duree),
    ble_annuler_connexion: () => carte.radio.annulerConnexion(),
    ble_deconnecter: (conn) => carte.radio.gatt.deconnecter(conn),
    ble_nommer(adresse, n) {
      carte.radio.gatt.nommer(octets(adresse, n));
    },
    ble_mtu: () => carte.radio.gatt.mtu,
    ble_regler_mtu: (mtu) => carte.radio.gatt.reglerMtu(mtu),
    ble_inscrire: () => carte.radio.inscrire(),
    ble_service: (uuid, n) => carte.radio.gatt.service(octets(uuid, n)),
    ble_caracteristique: (uuid, n, droits) =>
      carte.radio.gatt.caracteristique(octets(uuid, n), droits),
    ble_descripteur: (uuid, n, droits) => carte.radio.gatt.descripteur(octets(uuid, n), droits),
    // gatts_read(): the length of the value, that ble_octets() copies.
    ble_lire_valeur(handle) {
      octetsEvenement = carte.radio.gatt.lireValeur(handle);
      return octetsEvenement.length;
    },
    ble_ecrire_valeur: (handle, adresse, n) =>
      carte.radio.gatt.ecrireValeur(handle, copie(adresse, n)),
    ble_regler_tampon: (handle, n, ajout) => carte.radio.gatt.reglerTampon(handle, n, ajout),
    ble_demandee: (handle) => carte.radio.gatt.demandee(handle),
    ble_changer(handle) {
      carte.radio.gatt.changer(handle);
    },
    ble_a_prevenir: (handle) => carte.radio.gatt.aPrevenir(handle),
    ble_prevenir(handle, refuse) {
      carte.radio.gatt.prevenir(handle, refuse);
    },
    ble_notifier: (conn, handle, adresse, n, indiquer) =>
      carte.radio.gatt.notifier(conn, handle, copie(adresse, n), indiquer),
    ble_chercher_services: (conn, uuid, n) =>
      carte.radio.gatt.chercherServices(conn, copie(uuid, n)),
    ble_chercher_caracteristiques: (conn, debut, fin, uuid, n) =>
      carte.radio.gatt.chercherCaracteristiques(conn, debut, fin, copie(uuid, n)),
    ble_chercher_descripteurs: (conn, debut, fin) =>
      carte.radio.gatt.chercherDescripteurs(conn, debut, fin),
    ble_lire_distant: (conn, handle) => carte.radio.gatt.lireDistant(conn, handle),
    ble_ecrire_distant: (conn, handle, adresse, n, mode) =>
      carte.radio.gatt.ecrireDistant(conn, handle, copie(adresse, n), mode),
    ble_echanger_mtu: (conn) => carte.radio.gatt.echangerMtu(conn),
    // Around what the board says of itself on stdout, which is no message of the program.
    serie_hors(hors) {
      if (hors) serie.couper();
      serieHors = hors;
    },
    echouer() {
      echec = true;
    },
    redemarrer() {
      throw REDEMARRAGE;
    },
  });
  garderObjets(pont);
  mp.registerJsModule('steami_sim', pont);

  for (const [chemin, texte] of Object.entries(bibliotheque)) ecrireFichier(mp.FS, chemin, texte);
  mp.runPython('import sys\nsys.path[:] = ["/lib", ".frozen"]\nimport _carte\n_carte.preparer()');

  function demarrer(fichiers, jacdac, externes) {
    demarre = true;
    carte = creerCarte({
      ...{ memoire, stockage, horloge: horlogeCommune, jacdac, externes },
      ...{ courrier, sonMuet },
      surDeselection: spi.liberer,
      suiviJacdac: {
        surDepart: suivi.depart,
        // A module may talk while the board is being made: nothing listens yet.
        surTrame: (...recu) => carte && suivi.trame(...recu),
      },
    });
    if (ecrireProjet(mp.FS, fichiers)) ecrireTexte(`${TEXTES.simulateurCodeMachine}\n`);
    mp.runPython('import _carte\n_carte.ouvrir()');
  }

  // Whatever happens, an end for the page, and the reason in the output.
  function tenter(travail) {
    if (perdu) throw new Error('simulator: this engine is broken');
    echec = false;
    try {
      travail();
    } catch (err) {
      perdu = true;
      if (err !== REDEMARRAGE) {
        echec = true;
        ecrireTexte(`${TEXTES.simulateurArrete(err?.message ?? err)}\n`);
      }
    }
  }

  // The running line is over: the exchanges that follow are of the one that called it.
  function quitter() {
    pile.pop();
    if (pile.length > 0) journaux.pendant(pile.at(-1).ou);
  }

  const finir = () => {
    serieEnMarche = false;
    // Step by step, a line without an end mark misses none.
    if (enPas) journaux.sortir();
    journaux.pendant(null); // the line left by an error
    if (uartOuvert) carte.jacdac.terminer();
    carte?.rendreModules();
    paquets.terminer();
    journaux.vider();
    return { fin: echec ? 'erreur' : 'normale', perdu };
  };

  return {
    // fichiers: those of a project, [{ nom, contenu }]; jacdac: the modules to plug, that
    // the page read in them (modulesJacdac.mjs); externes: its own ones, etat() of
    // modulesExternes.mjs; pas: { noms, portees, ordre, lecture } when main.py is marked on every line
    // for a step by step (marquagePas()); observer: { ligne, sortie, suite, noms, lecture } of the line that main.py
    // has marks around (marquage() of observation/marques.mjs). Runs main.py to its end, then gives { fin:
    // 'normale' | 'erreur',
    // perdu }; the error is in the output. perdu: the engine takes no line after it (it broke,
    // or the program restarted the board).
    executer(fichiers, { jacdac = [], externes = [], observer = null, pas = null } = {}) {
      if (demarre) throw new Error('simulator: an engine runs one program only');
      tenter(() => {
        demarrer(fichiers, jacdac, externes);
        observee = observer;
        if (observee) {
          // The line that an uncaught error ends for good (python/_carte.py), or 0.
          const finale = observee.suite ? 0 : observee.ligne;
          // A literal of JSON is one of Python.
          const lecture = JSON.stringify(observee.lecture);
          mp.runPython(`import _carte\n_carte.observer(${finale}, ${lecture})`);
        }
        if (pas) {
          enPas = true;
          portees = pas.portees;
          // Literals of JSON are some of Python.
          const textes = [pas.noms, pas.ordre, pas.lecture].map((v) => JSON.stringify(v));
          mp.runPython(`import _carte\n_carte.pas_a_pas(${textes})`);
        }
        serieEnMarche = true;
        mp.runPython('import _carte\n_carte.lancer()');
      });
      carte?.finir(!echec && !perdu);
      return finir();
    },
    // Runs what was typed in the console, with the variables of the program, and gives the
    // same as executer(). mode: 'single' (a line or a block, whose value is shown) or 'exec'
    // (several lines). fichiers, jacdac: those of the board when nothing has run in it yet;
    // externes: the modules of the page as they are now.
    commander(texte, { mode = 'single', fichiers = [], jacdac = [], externes = [] } = {}) {
      memoire.interrompu(); // one that came after the end of the program
      recevoirFrappes();
      frappes = new Uint8Array(0); // for the program before
      tenter(() => {
        if (demarre) carte.accorderModules(externes);
        else demarrer(fichiers, jacdac, externes);
        mp.globals.set('_commande', texte);
        mp.runPython(`import _carte\n_carte.commander(_commande, '${mode}')`);
      });
      if (perdu) carte?.finir(false);
      return finir();
    },
  };
}

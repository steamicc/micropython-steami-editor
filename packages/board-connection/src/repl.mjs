// Protocole du REPL brut de MicroPython : lance du code sur la carte, dépose des
// fichiers dans un disque en RAM, lit la version du firmware.
//
// Sans dépendance au navigateur : le module parle à la carte par deux fonctions
// injectées, ce qui permet de le tester avec une fausse carte (repl.test.mjs) :
// - ecrire(octets: Uint8Array) : envoie au plus `paquet` octets (62 : le DAPLink
//   refuse les écritures série plus longues, « Bad status for 8 -> 255 ») ;
// - ecouter(fn) : fn(octets: Uint8Array) reçoit les octets de la carte ; renvoie
//   la fonction qui retire l'écouteur. Le module n'écoute que pendant ses
//   opérations.
//
// Les octets, pas du texte : en raw paste, la carte envoie des octets binaires
// (taille de la fenêtre) qu'un décodage UTF-8 abîmerait. Le module encode le
// code en UTF-8 et décode lui-même la sortie (TextDecoder en continu).
//
// Protocole mesuré sur la V1c (MicroPython 1.29, firmware v0.28.2) :
// - REPL brut : « \r\x03\x03 », pause, « \x03\x01 » ; la carte répond
//   « raw REPL; CTRL-B to exit\r\n> » ;
// - raw paste (mode principal, avec contrôle de flux, 9,4 ko/s sans perte) :
//   « \x05A\x01 » → « R\x01 » + fenêtre sur 2 octets (petit-boutiste) ; chaque
//   « \x01 » de la carte accorde une fenêtre de plus ; « \x04 » finit l'envoi,
//   la carte l'acquitte par « \x04 » ; un « \x04 » pendant l'envoi est un
//   abandon (erreur de syntaxe, Ctrl-C) ;
// - repli si la carte répond « R\x00 » : REPL brut simple, paquets de 62 octets
//   séparés par une pause de 5 ms (sans contrôle de flux, des octets se
//   perdent sans pause), puis « \x04 » et « OK » ;
// - ensuite : sortie, « \x04 », erreurs (traceback), « \x04 », « > ».
// Même protocole que mpremote (pyboard.py, raw_paste_write).
import { ErreurLecteur, erreurPour } from './carte-logique.mjs';
import { dire, texteDe } from './dits.mjs';

// Délai d'attente de l'invite « >>> » après Ctrl-C (interrompre). Un main.py
// arrêté fait clignoter les LED pendant 1,5 s avant l'invite : mesuré sur une
// V1c, elle arrive 1,52 s après, et jusqu'à 2 s pendant le démarrage.
export const DELAI_INVITE_MS = 2500;
// Taille maximale d'une écriture série par le DAPLink.
export const PAQUET = 62;
// Pause entre deux paquets en REPL brut simple (sans contrôle de flux).
export const PAUSE_MS = 5;
// Pause après Ctrl-C, le temps que le programme en cours s'arrête.
export const PAUSE_INTERRUPTION_MS = 100;
// Disque en RAM : 64 blocs de 512 octets (32 ko au plus), essayé sur la V1c.
// Assez pour les fichiers annexes des samples (pins.py, mesh.py : quelques ko).
// Un bloc n'est pris au tas de MicroPython qu'une fois écrit, et lui est rendu
// quand LittleFS l'efface : pas de grand bloc d'un seul tenant, que l'écran
// (28,8 ko) ne trouverait plus. Un gc.collect() avant chaque nouveau bloc le
// tasse au bas du tas, loin des restes de l'écriture : la place libre reste
// d'un seul tenant. Le code envoyé à la carte reste en ASCII.
export const BLOCS_RAM = 64;
// Contenu des fichiers envoyé par morceaux (multiple de 3 : base64 sans
// remplissage au milieu), pour que la carte ne compile pas une chaîne géante.
export const MORCEAU_FICHIER = 3072;

// Délais (ms). invite : interrompre ; renvoi : le même, avant de renvoyer
// Ctrl-C à une carte qui n'a rien entendu ; reponse : chaque réponse attendue du
// protocole ; commande : exécution complète d'une commande interne (montage,
// écriture, version) ; arret : temps laissé au programme pour s'arrêter
// après Ctrl-C avant d'abandonner l'attente ; silence : après un débordement
// du DAPLink, attente sans rien recevoir avant de chercher la fin du programme.
export const DELAIS = Object.freeze({
  invite: DELAI_INVITE_MS,
  renvoi: 500,
  reponse: 5000,
  commande: 10000,
  arret: 1000,
  silence: 2000,
});

// Message quand la flash de la carte (/flash) n'a plus de place.
export const TEXTE_FLASH_PLEINE = texteDe(dire('flash-pleine'));

const CTRL_A = 0x01;
const CTRL_B = 0x02;
const CTRL_C = 0x03;
const CTRL_D = 0x04;
const CTRL_E = 0x05;
const INVITE = '>>> ';
const INVITE_BRUT = 'raw REPL; CTRL-B to exit\r\n>';
const REDEMARRAGE = 'soft reboot';
// Écrit par le DAPLink à la place des octets qu'il n'a pas pu garder (512 octets,
// 44 ms à 115 200 bauds) quand la page ne les lit pas à temps.
const PERTE = '<DAPLink:Overflow>';
// Demandes d'invite au plus par programme : elles restent dans l'entrée de la carte
// (260 octets) tant qu'il tourne et, une fois celle-ci pleine, Ctrl-C n'agirait plus.
const DEMANDES_MAX = 100;
// Commandes qui ne font que lire (clés d'ACTIONS, dits.mjs) : une réponse perdue dans un
// débordement se redemande sans risque. Les autres ont peut-être déjà changé la carte.
const LECTURES = new Set(['lire', 'lister', 'lire-bibliotheques', 'lire-version', 'lire-revision']);
const ESSAIS_LECTURE = 3;

// Noms acceptés dans /ram : simples, sans dossier, sans guillemet.
const NOM_FICHIER = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

// Chemins acceptés pour les fichiers de la carte : absolus, sous /flash,
// segments simples (pas de « .. », pas de guillemet ni d'espace).
const CHEMIN_FLASH = /^\/flash(?:\/[A-Za-z0-9_.-]+)*$/;
// Dossier des bibliothèques, dans le sys.path par défaut de la carte.
const DOSSIER_LIB = '/flash/lib';
// Fichier d'une bibliothèque, relatif à /flash/lib : un module, ou un module d'un
// paquet (« wsen_pads/device.mpy »). Jamais plus d'un niveau de dossier.
const NOM_LIB = /^(?:[A-Za-z_][A-Za-z0-9_]*\/)?[A-Za-z0-9_][A-Za-z0-9_.-]*$/;
const DOSSIERS_RELATIFS = new Set(['.', '..']);

// Tri par point de code (pas par unité UTF-16).
function comparerNoms(a, b) {
  const x = Array.from(a, (c) => c.codePointAt(0));
  const y = Array.from(b, (c) => c.codePointAt(0));
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] !== y[i]) return x[i] - y[i];
  }
  return x.length - y.length;
}

// Suffixes des fichiers de travail d'ecrireFichier : réservés, pour ne jamais
// toucher un « main.py.bak » ou un « main.py.tmp » de l'élève. Comparés sans
// tenir compte de la casse : le FAT de la carte l'ignore.
const SUFFIXE_TEMPORAIRE = '.steami-tmp';
const SUFFIXE_SAUVEGARDE = '.steami-bak';
const SUFFIXES_RESERVES = [SUFFIXE_TEMPORAIRE, SUFFIXE_SAUVEGARDE];

function verifierChemin(chemin, { fichier }) {
  const valide =
    typeof chemin === 'string' &&
    CHEMIN_FLASH.test(chemin) &&
    !chemin.split('/').some((segment) => DOSSIERS_RELATIFS.has(segment)) &&
    (!fichier || chemin !== '/flash') &&
    !SUFFIXES_RESERVES.some((suffixe) => chemin.toLowerCase().endsWith(suffixe));
  if (!valide) throw erreurPour(dire('chemin-refuse', { nom: chemin }));
  return chemin;
}

// Au-delà, les octets les plus anciens du tampon de réception sont oubliés
// (une carte qui inonde la liaison pendant une attente).
const LIMITE_TAMPON = 256 * 1024;
const GARDE_TAMPON = 64 * 1024;

const encodeur = new TextEncoder();
const octetsDe = (texte) => encodeur.encode(texte);
// Texte (UTF-8), ArrayBuffer, vue ou suite d'octets.
const octetsDeContenu = (contenu) =>
  typeof contenu === 'string'
    ? octetsDe(contenu)
    : contenu instanceof ArrayBuffer
      ? new Uint8Array(contenu)
      : Uint8Array.from(contenu);

// La bannière de démarrage de MicroPython : « MicroPython v1.29.0 on … » ou,
// pour un firmware compilé hors release, « MicroPython c0ed7d70da-dirty on … ».
const BANNIERE = /MicroPython (?:v\d+\.\d+\S*|[0-9a-f]{7,40}(?:-[\w.]+)?) on /;

export function estBanniereMicroPython(texte) {
  return BANNIERE.test(texte);
}

// Délai dépassé en attendant la carte.
export class ErreurDelai extends ErreurLecteur {
  constructor(message, dit = null) {
    super(message, 'sans-reponse', dit);
  }
}

// L'opération a été arrêtée par arreter().
export class ArretDemande extends Error {
  constructor() {
    super('Programme arrêté.');
    this.name = 'ArretDemande';
  }
}

function verifierArret(op) {
  if (op.arretDemande) throw new ArretDemande();
}

// attente : une clé d'ATTENTES (dits.mjs).
function erreurDelai(attente) {
  const dit = dire('sans-reponse', { attente });
  return new ErreurDelai(texteDe(dit), dit);
}

// quoi : une clé de REPONSES (dits.mjs).
function erreurProtocole(quoi, donnees) {
  return erreurPour(dire('reponse-inattendue', { quoi, ...donnees }));
}

const dormir = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));

// true si la promesse se termine (bien ou mal) dans le délai.
function dansLeDelai(promesse, ms) {
  return new Promise((resoudre) => {
    const minuterie = setTimeout(() => resoudre(false), ms);
    const fin = () => {
      clearTimeout(minuterie);
      resoudre(true);
    };
    promesse.then(fin, fin);
  });
}

function base64(octets) {
  let binaire = '';
  for (let i = 0; i < octets.length; i += 0x8000) {
    binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  }
  return btoa(binaire);
}

// Octets reçus de la carte, pas encore lus par le protocole.
class Tampon {
  constructor() {
    this.octets = new Uint8Array(0);
  }

  get length() {
    return this.octets.length;
  }

  ajouter(octets) {
    let tout = new Uint8Array(this.octets.length + octets.length);
    tout.set(this.octets);
    tout.set(octets, this.octets.length);
    if (tout.length > LIMITE_TAMPON) tout = tout.slice(tout.length - GARDE_TAMPON);
    this.octets = tout;
  }

  chercher(motif) {
    const o = this.octets;
    for (let i = 0; i + motif.length <= o.length; i++) {
      let j = 0;
      while (j < motif.length && o[i + j] === motif[j]) j++;
      if (j === motif.length) return i;
    }
    return -1;
  }

  prendre(n) {
    const pris = this.octets.slice(0, n);
    this.octets = this.octets.slice(n);
    return pris;
  }

  vider() {
    this.octets = new Uint8Array(0);
  }
}

// Monte le disque en RAM s'il ne l'est pas déjà (un redémarrage logiciel le
// fait disparaître) et le place en tête de sys.path. Tout est rangé dans une
// fonction, supprimée ensuite, pour ne pas laisser de noms au programme lancé.
const CODE_MONTAGE = `def _monter_ram():
    import gc, os, sys, vfs
    if 'ram' not in os.listdir('/'):
        class RAMBlock:
            def __init__(self, n, bs=512):
                self.n = n; self.bs = bs; self.blocs = {}
            def readblocks(self, num, buf, off=0):
                b = self.blocs.get(num)
                if b is None:
                    for i in range(len(buf)): buf[i] = 0xff
                else:
                    buf[:] = memoryview(b)[off:off + len(buf)]
            def writeblocks(self, num, buf, off=None):
                b = self.blocs.get(num)
                if b is None:
                    gc.collect()
                    b = self.blocs[num] = bytearray(b'\\xff' * self.bs)
                off = off or 0; b[off:off + len(buf)] = buf
            def ioctl(self, op, arg):
                if op == 4: return self.n
                if op == 5: return self.bs
                if op == 6:
                    self.blocs.pop(arg, None); return 0
        try:
            vfs.umount('/ram')
        except OSError:
            pass
        bd = RAMBlock(${BLOCS_RAM})
        vfs.VfsLfs2.mkfs(bd)
        vfs.mount(vfs.VfsLfs2(bd), '/ram')
    if '/ram' not in sys.path:
        sys.path.insert(0, '/ram')
try:
    _monter_ram()
finally:
    del _monter_ram
`;

// Le contenu arrive en base64, jamais inséré tel quel dans le code Python.
function codeEcriture(nom, morceau, mode) {
  return `def _ecrire_ram():
    import binascii
    with open('/ram/${nom}', '${mode}') as f:
        f.write(binascii.a2b_base64('${base64(morceau)}'))
try:
    _ecrire_ram()
finally:
    del _ecrire_ram
`;
}

// Fichiers de la carte : le chemin a été vérifié (verifierChemin), il ne
// contient ni guillemet ni antislash ; le contenu passe toujours en base64.
const codeListe = (dossier) => `def _lister():
    import os, json
    d = '${dossier}'
    r = []
    for e in os.ilistdir('${dossier}'):
        est_dossier = e[1] == 0x4000
        taille = 0 if est_dossier else os.stat(d + '/' + e[0])[6]
        r.append({'nom': e[0], 'taille': taille, 'dossier': est_dossier})
    print(json.dumps(r))
try:
    _lister()
finally:
    del _lister
`;

const codeLecture = (chemin, debut, taille) => `def _lire():
    import binascii
    with open('${chemin}', 'rb') as f:
        f.seek(${debut})
        print(binascii.b2a_base64(f.read(${taille})).decode().strip())
try:
    _lire()
finally:
    del _lire
`;

const codeEcritureFlash = (chemin, morceau, mode) => `def _ecrire():
    import binascii
    with open('${chemin}', '${mode}') as f:
        f.write(binascii.a2b_base64('${base64(morceau)}'))
try:
    _ecrire()
finally:
    del _ecrire
`;

// Dans codePreparation : par défaut, seuls /flash/lib et le dossier d'un paquet
// (un seul niveau) sont créés automatiquement ; avec creerDossiers: true (restauration
// d'une sauvegarde), tous les dossiers parents sous /flash sont créés.
function dossiersACreer(cible, { creerDossiers = false } = {}) {
  if (creerDossiers) {
    const parties = cible.slice('/flash/'.length).split('/').slice(0, -1);
    return parties.map((_, i) => `/flash/${parties.slice(0, i + 1).join('/')}`);
  }
  if (!cible.startsWith(`${DOSSIER_LIB}/`)) return [];
  const parties = cible.slice(DOSSIER_LIB.length + 1).split('/');
  return parties.length === 2 ? [DOSSIER_LIB, `${DOSSIER_LIB}/${parties[0]}`] : [DOSSIER_LIB];
}
const codeCreation = (cible, options) =>
  dossiersACreer(cible, options)
    .map((d) => `    if not existe('${d}'):\n        os.mkdir('${d}')\n`)
    .join('');

// Remplacement d'un fichier en quatre commandes, qui laissent toujours une
// copie complète sur la carte (renommer vers un fichier existant supprime
// d'abord celui-ci, sans copie en cas de coupure) : « chemin » -> « chemin.steami-bak », « chemin.steami-tmp » ->
// « chemin », puis « chemin.steami-bak » est supprimé.
// Avant l'écriture : reprend une coupure survenue entre les deux renommages
// (« chemin.steami-bak » sans « chemin » : on le remet), retire un « chemin.steami-bak »
// périmé (« chemin » est alors complet) et un « chemin.steami-tmp » interrompu.
// Un dossier qui porte ce nom n'est jamais renommé : OSError 21 (EISDIR), rien ne change.
// Pour un fichier de /flash/lib (ou avec creerDossiers), crée d'abord les dossiers parents.
const codePreparation = (cible, options) => `def _preparer():
    import os
    def existe(p):
        try:
            os.stat(p)
            return True
        except OSError:
            return False
    if existe('${cible}') and os.stat('${cible}')[0] & 0x4000:
        raise OSError(21)
${codeCreation(cible, options)}    if existe('${cible}.steami-bak'):
        if existe('${cible}'):
            os.remove('${cible}.steami-bak')
        else:
            os.rename('${cible}.steami-bak', '${cible}')
    if existe('${cible}.steami-tmp'):
        os.remove('${cible}.steami-tmp')
try:
    _preparer()
finally:
    del _preparer
`;

const codeSauvegarde = (cible) => `def _sauvegarder():
    import os
    try:
        os.stat('${cible}')
    except OSError:
        return
    os.rename('${cible}', '${cible}.steami-bak')
try:
    _sauvegarder()
finally:
    del _sauvegarder
`;

const codeInstallation = (cible) => `def _installer():
    import os
    os.rename('${cible}.steami-tmp', '${cible}')
try:
    _installer()
finally:
    del _installer
`;

const codePurge = (cible) => `def _purger():
    import os
    try:
        os.remove('${cible}.steami-bak')
    except OSError:
        pass
try:
    _purger()
finally:
    del _purger
`;

const codeSuppression = (chemin) => `def _supprimer():
    import os
    os.remove('${chemin}')
try:
    _supprimer()
finally:
    del _supprimer
`;

// Empreintes sha256 de fichiers de /flash/lib (noms vérifiés), null pour un
// fichier absent. Lecture par petits blocs dans un tampon réutilisé : la carte
// a peu de mémoire.
const codeEmpreintes = (noms) => `def _empreintes():
    import hashlib, binascii, json
    tampon = bytearray(512)
    vue = memoryview(tampon)
    r = {}
    for nom in ${JSON.stringify(noms)}:
        try:
            with open('${DOSSIER_LIB}/' + nom, 'rb') as f:
                h = hashlib.sha256()
                while True:
                    n = f.readinto(tampon)
                    if not n:
                        break
                    h.update(vue[:n])
            r[nom] = binascii.hexlify(h.digest()).decode()
        except OSError:
            r[nom] = None
    print(json.dumps(r))
try:
    _empreintes()
finally:
    del _empreintes
`;

// Nettoyage après un échec d'écriture : le fichier temporaire peut ne pas exister.
const codeNettoyage = (chemin) => `def _nettoyer():
    import os
    try:
        os.remove('${chemin}')
    except OSError:
        pass
try:
    _nettoyer()
finally:
    del _nettoyer
`;

// La version de la release, gravée dans le firmware par micropython-steami-lib
// (steami/version.py) ; null pour un firmware qui ne l'a pas.
// La carte est-elle une V1a ou une V1b (Steami.is_v1ab()) ? true, false, ou null
// pour un firmware qui ne sait pas le dire. Les messages de steami sont coupés le
// temps de la question, et la carte est rendue (Steami.end()).
const CODE_V1AB = `def _revision():
    import json
    r = None
    try:
        from steami import Steami
        if hasattr(Steami, 'is_v1ab'):
            journal = getattr(Steami, '_logger', print)
            if hasattr(Steami, 'set_logger'):
                Steami.set_logger(None)
            try:
                r = bool(Steami.is_v1ab())
            finally:
                if hasattr(Steami, 'end'):
                    Steami.end()
                if hasattr(Steami, 'set_logger'):
                    Steami.set_logger(journal)
    except Exception:
        r = None
    print(json.dumps(r))
try:
    _revision()
finally:
    del _revision
`;

const CODE_VERSION = `def _version():
    import json
    try:
        from steami.version import VERSION
    except ImportError:
        VERSION = None
    print(json.dumps(VERSION))
try:
    _version()
finally:
    del _version
`;

function derniereLigne(texte) {
  const lignes = texte.trim().split(/\r?\n/);
  return lignes[lignes.length - 1];
}

export function creerRepl({
  ecrire,
  ecouter,
  attendre = dormir,
  paquet = PAQUET,
  pause = PAUSE_MS,
  delais = {},
  morceau = MORCEAU_FICHIER,
}) {
  const d = { ...DELAIS, ...delais };
  const tampon = new Tampon();
  // Attente en cours (une seule : les opérations passent l'une après l'autre).
  let attente = null;
  // Recherche d'une fin de programme perdue (guetterFin).
  let guet = null;
  // Opération en cours, et toutes celles en file (pour arreter()).
  let operation = null;
  const operations = new Set();
  let file = Promise.resolve();
  let fileEcriture = Promise.resolve();
  // null : pas encore essayé ; false : la carte a refusé le raw paste.
  let rawPaste = null;

  function recevoir(octets) {
    guet?.recevoir(octets);
    tampon.ajouter(octets instanceof Uint8Array ? octets : Uint8Array.from(octets));
    attente?.verifier();
  }

  // Attend que verifier() renvoie autre chose que undefined ; verifier est
  // rappelée à chaque arrivée d'octets. Délai infini : seul arreter() y met fin.
  // Un délai { silence: ms, encore } repart à chaque arrivée d'octets, et à son terme tant que
  // encore() est vrai.
  function attendreQue(verifier, delai, quoi) {
    return new Promise((resoudre, rejeter) => {
      if (operation?.annulee) {
        rejeter(new ArretDemande());
        return;
      }
      const ms = delai.silence ?? delai;
      let minuterie = null;
      const finir = (fn, valeur) => {
        if (attente !== cette) return;
        attente = null;
        clearTimeout(minuterie);
        fn(valeur);
      };
      const armer = () => {
        clearTimeout(minuterie);
        if (Number.isFinite(ms)) {
          minuterie = setTimeout(() => {
            if (delai.encore?.()) armer();
            else finir(rejeter, erreurDelai(quoi));
          }, ms);
        }
      };
      const cette = {
        verifier() {
          if (ms !== delai) armer();
          let r;
          try {
            r = verifier();
          } catch (err) {
            finir(rejeter, err);
            return;
          }
          if (r !== undefined) finir(resoudre, r);
        },
        annuler(err) {
          finir(rejeter, err);
        },
      };
      attente = cette;
      armer();
      cette.verifier();
    });
  }

  // Attend l'annonce d'un redémarrage logiciel : « soft reboot » (écrit avant
  // de lancer main.py) ou la bannière de MicroPython.
  function attendreRedemarrage() {
    const decodeur = new TextDecoder();
    return attendreQue(
      () => {
        if (tampon.chercher(octetsDe(REDEMARRAGE)) >= 0) return true;
        return BANNIERE.test(decodeur.decode(tampon.octets)) ? true : undefined;
      },
      d.reponse,
      'redemarrage',
    );
  }

  function attendreOctets(n, quoi) {
    return attendreQue(() => (tampon.length >= n ? tampon.prendre(n) : undefined), d.reponse, quoi);
  }

  // Attend un motif ; ce qui le précède est oublié.
  function attendreMotif(texte, delai, quoi) {
    const motif = octetsDe(texte);
    return attendreQue(
      () => {
        const i = tampon.chercher(motif);
        if (i >= 0) {
          tampon.prendre(i + motif.length);
          return true;
        }
        if (tampon.length >= motif.length) tampon.prendre(tampon.length - motif.length + 1);
        return undefined;
      },
      delai,
      quoi,
    );
  }

  // Écritures découpées en paquets, jamais entremêlées.
  function envoyer(donnees, taille = paquet) {
    const octets = typeof donnees === 'string' ? octetsDe(donnees) : Uint8Array.from(donnees);
    const suite = fileEcriture.then(async () => {
      for (let i = 0; i < octets.length; i += taille) {
        await ecrire(octets.slice(i, i + taille));
      }
    });
    fileEcriture = suite.catch(() => {});
    return suite;
  }

  // Les opérations passent l'une après l'autre ; chacune écoute la carte
  // pendant qu'elle tourne, avec un tampon vide au départ.
  function enFile(travail) {
    const op = { arretDemande: false, annulee: false };
    operations.add(op);
    const promesse = file.then(async () => {
      operation = op;
      tampon.vider();
      let desabonner;
      try {
        desabonner = ecouter(recevoir);
        return await travail(op);
      } finally {
        desabonner?.();
        attente = null;
        operation = null;
        tampon.vider();
        operations.delete(op);
      }
    });
    op.promesse = promesse;
    file = promesse.catch(() => {});
    return promesse;
  }

  // Comme enFile, mais un arrêt demandé (KeyboardInterrupt pendant une
  // commande interne) n'est pas une erreur de la carte : ArretDemande.
  function enFileArretable(travail) {
    return enFile(async (op) => {
      try {
        return await travail(op);
      } catch (err) {
        if (op.arretDemande && err instanceof ErreurLecteur) throw new ArretDemande();
        throw err;
      }
    });
  }

  // Une carte qui démarre n'entend pas le premier Ctrl-C, et son main.py peut
  // commencer pendant la pause : il lirait l'octet qui suit. Ctrl-C le précède
  // donc encore, dans la même écriture (de même dans interrompre et
  // remettreAZero).
  async function entrerBrut(op) {
    verifierArret(op);
    await envoyer('\r\x03\x03');
    await attendre(PAUSE_INTERRUPTION_MS);
    tampon.vider();
    await envoyer([CTRL_C, CTRL_A]);
    await attendreMotif(INVITE_BRUT, d.reponse, 'invite-brut');
  }

  // Envoi en raw paste. Renvoie false si la carte ne le connaît pas.
  async function envoyerRawPaste(op, donnees) {
    await envoyer([CTRL_E, 0x41, CTRL_A]);
    const entete = await attendreOctets(2, 'raw-paste');
    if (entete[0] === 0x52 && entete[1] === 0) return false; // « R\x00 »
    if (entete[0] === 0x72 && entete[1] === 0x61) {
      // « ra » : firmware sans raw paste, qui a repris le REPL brut.
      await attendreMotif('w REPL; CTRL-B to exit\r\n>', d.reponse, 'invite-brut');
      return false;
    }
    if (entete[0] !== 0x52 || entete[1] !== 1) throw erreurProtocole('raw-paste');
    const f = await attendreOctets(2, 'fenetre');
    const fenetre = f[0] | (f[1] << 8);
    if (fenetre === 0) throw erreurProtocole('fenetre-vide');

    let credit = fenetre;
    let abandon = false;
    // Octets de contrôle de la carte pendant l'envoi.
    const controler = () => {
      while (tampon.length > 0 && !abandon) {
        const o = tampon.prendre(1)[0];
        if (o === CTRL_A) credit += fenetre;
        else if (o === CTRL_D) abandon = true;
        else throw erreurProtocole('octet', { octet: o });
      }
    };
    let i = 0;
    while (i < donnees.length) {
      verifierArret(op);
      controler();
      if (abandon) break;
      if (credit === 0) {
        await attendreQue(
          () => {
            controler();
            return credit > 0 || abandon ? true : undefined;
          },
          d.reponse,
          'place',
        );
        continue;
      }
      const n = Math.min(credit, paquet, donnees.length - i);
      await envoyer(donnees.subarray(i, i + n));
      i += n;
      credit -= n;
    }
    verifierArret(op);
    await envoyer([CTRL_D]);
    if (!abandon) {
      // Accusé de fin d'envoi ; des « \x01 » peuvent arriver avant.
      await attendreQue(
        () => {
          const k = tampon.chercher([CTRL_D]);
          if (k < 0) {
            tampon.vider();
            return undefined;
          }
          tampon.prendre(k + 1);
          return true;
        },
        d.reponse,
        'fin-envoi',
      );
    }
    return true;
  }

  async function envoyerBrut(op, donnees) {
    for (let i = 0; i < donnees.length; i += paquet) {
      verifierArret(op);
      if (i > 0) await attendre(pause);
      await envoyer(donnees.subarray(i, i + paquet));
    }
    verifierArret(op);
    await attendre(pause);
    await envoyer([CTRL_D]);
    const ok = await attendreOctets(2, 'ok');
    if (ok[0] !== 0x4f || ok[1] !== 0x4b) throw erreurProtocole('ok');
  }

  // Un débordement du DAPLink peut emporter les « \x04 » qui finissent un
  // programme : son attente n'aurait pas de fin. Après un débordement suivi d'un
  // silence, la carte reçoit un Ctrl-A. De retour au REPL brut, elle répond par son
  // invite ; sinon l'octet l'attend, sans gêner un programme qui ne lit pas le
  // clavier, et elle y répondra dès la fin de celui-ci. Une seule demande par
  // débordement suffit donc. Un Timer peut encore afficher après la fin du programme :
  // sans silence, la demande part quand même au bout de cinq fois ce délai.
  function guetterFin() {
    const motif = octetsDe(PERTE);
    const vus = new Tampon();
    let aDemander = false;
    let limite = 0;
    let minuterie = null;
    const cet = {
      demandes: 0,
      recevoir(octets) {
        vus.ajouter(octets);
        const i = vus.chercher(motif);
        if (i >= 0 && !aDemander) {
          aDemander = true;
          limite = Date.now() + 5 * d.silence;
        }
        vus.prendre(Math.max(i + 1, vus.length - motif.length + 1));
        clearTimeout(minuterie);
        if (aDemander && cet.demandes < DEMANDES_MAX) {
          const reste = Math.max(0, limite - Date.now());
          minuterie = setTimeout(demander, Math.min(d.silence, reste));
        }
      },
      fermer() {
        clearTimeout(minuterie);
        if (guet === cet) guet = null;
      },
    };
    function demander() {
      aDemander = false;
      cet.demandes++;
      // Une carte partie est signalée par la lecture de la console.
      envoyer([CTRL_A]).catch(() => {});
    }
    guet = cet;
    // Déjà arrivé avec l'accusé de fin d'envoi.
    if (tampon.length) cet.recevoir(tampon.octets);
    return cet;
  }

  // lireResultat, sans rester bloqué par une fin perdue : { erreur, finPerdue: true }
  // quand la carte est revenue à son invite sans que cette fin ait été reçue
  // entière. erreur : ce qui a été reçu du traceback, ou null s'il s'est perdu ou
  // s'il est passé dans la sortie.
  async function lireResultatRetrouve(op, surSortie, delaiSortie) {
    const invite = octetsDe(INVITE_BRUT);
    const cherche = guetterFin();
    try {
      const resultat = await lireResultat(
        surSortie,
        delaiSortie,
        () => cherche.demandes > 0 && invite,
      );
      // La réponse à chaque demande (l'invite) n'est pas à laisser à la suite, qui la
      // prendrait pour la sienne : elle arrive après la fin, ou la remplace.
      if (!op.arretDemande) {
        try {
          for (let i = 0; i < cherche.demandes; i++) {
            await attendreMotif(INVITE_BRUT, d.arret, 'invite-brut');
          }
        } catch (err) {
          if (!(err instanceof ErreurDelai)) throw err;
        }
      }
      return resultat;
    } finally {
      cherche.fermer();
    }
  }

  // Sortie au fil de l'eau jusqu'au premier « \x04 », puis erreurs jusqu'au
  // second, puis l'invite « > ». inviteDemandee() : les octets de l'invite brute si
  // elle a été demandée (guetterFin). Reçue avant l'un des « \x04 », elle dit que le
  // programme est fini et que cette fin s'est perdue.
  async function lireResultat(surSortie, delaiSortie, inviteDemandee = () => false) {
    // Position de l'invite demandée si elle précède le « \x04 » en k (-1 : aucun).
    const chercherInvite = (k) => {
      const invite = inviteDemandee();
      const i = invite ? tampon.chercher(invite) : -1;
      return i >= 0 && (k < 0 || i < k) ? i : -1;
    };
    // Octets de la fin du tampon qui peuvent commencer cette invite.
    const debutInvite = () => {
      const invite = inviteDemandee();
      if (!invite) return 0;
      let n = Math.min(invite.length - 1, tampon.length);
      const o = tampon.octets;
      while (n > 0 && !invite.subarray(0, n).every((x, j) => o[o.length - n + j] === x)) n--;
      return n;
    };
    const decodeur = new TextDecoder('utf-8');
    const transmettre = (octets) => {
      const texte = decodeur.decode(octets, { stream: true });
      if (texte && surSortie) surSortie(texte);
    };
    const recu = await attendreQue(
      () => {
        const k = tampon.chercher([CTRL_D]);
        const i = chercherInvite(k);
        if (i >= 0) {
          transmettre(tampon.prendre(i));
          return 'invite';
        }
        if (k < 0) {
          const n = tampon.length - debutInvite();
          if (n > 0) transmettre(tampon.prendre(n));
          return undefined;
        }
        transmettre(tampon.prendre(k));
        tampon.prendre(1);
        return 'fin';
      },
      delaiSortie,
      'fin-programme',
    );
    const reste = decodeur.decode();
    if (reste && surSortie) surSortie(reste);
    if (recu === 'invite') return { erreur: null, finPerdue: true };
    let finPerdue = false;
    const octetsErreur = await attendreQue(
      () => {
        const k = tampon.chercher([CTRL_D]);
        const i = chercherInvite(k);
        if (i >= 0) {
          finPerdue = true;
          // Le « > » de la fin du programme, s'il est arrivé.
          const e = tampon.prendre(i);
          return e.at(-1) === 0x3e ? e.subarray(0, -1) : e;
        }
        if (k < 0) return undefined;
        const e = tampon.prendre(k);
        tampon.prendre(1);
        return e;
      },
      d.reponse,
      'message-erreur',
    );
    const texte = new TextDecoder('utf-8').decode(octetsErreur);
    if (finPerdue) {
      return { erreur: texte.replaceAll(PERTE, '').trim() ? texte : null, finPerdue };
    }
    const erreur = texte === '' ? null : texte;
    await attendreMotif('>', d.reponse, 'invite-brut');
    return { erreur };
  }

  // Exécute du code, la carte étant déjà en REPL brut.
  async function executerBrut(op, code, surSortie, delaiSortie, retrouverFin = false) {
    const donnees = octetsDe(code);
    let envoye = false;
    if (rawPaste !== false) {
      envoye = await envoyerRawPaste(op, donnees);
      rawPaste = envoye;
    }
    if (!envoye) await envoyerBrut(op, donnees);
    if (retrouverFin) return lireResultatRetrouve(op, surSortie, delaiSortie);
    return lireResultat(surSortie, delaiSortie);
  }

  // Commande interne : sortie renvoyée, erreur de la carte levée en français.
  // quoi : { action, nom }, une clé d'ACTIONS (dits.mjs) et le fichier.
  // plein : dit levé si la carte répond « OSError 28 » (par défaut, celui du
  // disque en RAM). refusPlein : « OSError 13 » veut dire la même chose, car le
  // FAT de la carte répond EACCES quand il n'a plus de place pour créer un
  // dossier ou agrandir celui qui reçoit le fichier.
  // Une réponse perdue dans un débordement du DAPLink (page figée) est redemandée si la
  // commande ne fait que lire ; sinon, ou après trois essais, l'erreur dit qu'elle s'est
  // perdue : la carte, elle, répond.
  async function commande(op, code, quoi, { plein, refusPlein = false } = {}) {
    const lecture = LECTURES.has(quoi.action);
    let sortie;
    let erreur;
    for (let essai = 1; ; essai++) {
      sortie = '';
      const fin = await executerBrut(
        op,
        code,
        (t) => {
          sortie += t;
        },
        d.commande,
        true,
      );
      erreur = fin.erreur;
      const perdue =
        fin.finPerdue || erreur?.includes(PERTE) || (lecture && sortie.includes(PERTE));
      if (!perdue) break;
      verifierArret(op);
      if (!lecture || essai === ESSAIS_LECTURE) throw erreurPour(dire('reponse-perdue', quoi));
    }
    if (erreur) {
      const ligne = derniereLigne(erreur);
      if (refusPlein && /OSError: (13|\[Errno 13\])(?!\d)/.test(ligne)) {
        throw erreurPour(plein, 'flash-pleine');
      }
      if (/OSError: (28|\[Errno 28\])/.test(ligne)) {
        if (plein) throw erreurPour(plein, 'flash-pleine');
        throw erreurPour(dire('disque-plein', { ...quoi, taille: BLOCS_RAM / 2 }), 'disque-plein');
      }
      if (/OSError: (2|\[Errno 2\])(?!\d)/.test(ligne)) {
        throw erreurPour(dire('fichier-absent', quoi));
      }
      if (/OSError: (21|\[Errno 21\])(?!\d)/.test(ligne)) {
        throw erreurPour(dire('est-un-dossier', quoi));
      }
      throw erreurPour(dire('commande-refusee', { ...quoi, brut: ligne }));
    }
    return sortie;
  }

  // L'invite est là, ou le programme dit qu'il s'arrête (l'invite suit, après le
  // clignotement des LED). Une carte qui démarre n'entend rien pendant près
  // d'une demi-seconde : false.
  async function repond() {
    const signes = [INVITE, 'KeyboardInterrupt'].map(octetsDe);
    try {
      return await attendreQue(
        () => signes.some((signe) => tampon.chercher(signe) >= 0) || undefined,
        d.renvoi,
        'invite',
      );
    } catch (err) {
      if (err instanceof ErreurDelai) return false;
      throw err;
    }
  }

  // Ctrl-C deux fois, puis Ctrl-B (quitte le REPL brut si la carte y était
  // restée) : true si l'invite « >>> » arrive dans le délai.
  function interrompre() {
    return enFile(async () => {
      rawPaste = null; // le firmware a pu changer (installation)
      await envoyer('\r\x03\x03');
      await attendre(PAUSE_INTERRUPTION_MS);
      await envoyer([CTRL_C, CTRL_B]);
      if (!(await repond())) await envoyer([CTRL_C, CTRL_B]);
      try {
        await attendreMotif(INVITE, d.invite, 'invite');
        return true;
      } catch (err) {
        if (err instanceof ErreurDelai) return false;
        throw err;
      }
    });
  }

  // Lance du code en REPL brut. La sortie est transmise au fil de l'eau ;
  // erreur : la partie stderr (traceback), ou null. Sans délai pendant que le
  // programme tourne : arreter() y met fin ({ erreur: null, arrete: true }).
  // retrouverFin : si la fin du programme se perd dans un débordement du DAPLink,
  // la demander à la carte (guetterFin) ; le résultat porte alors finPerdue: true.
  // À ne pas demander pour un programme qui lit le clavier (input(), sys.stdin) :
  // il pourrait recevoir l'octet envoyé.
  // silenceMax (ms) : lève une ErreurDelai si la carte n'envoie rien pendant ce temps ; le
  // code peut alors encore tourner, l'opération suivante l'interrompt. Pour un code dont on
  // connaît la durée, pas pour le programme du lecteur.
  // attendreEncore() : demandée au bout de ce silence ; vrai, l'attente continue (la carte a
  // redémarré, par exemple, et c'est son propre programme qui tourne).
  function executer(
    code,
    { surSortie, retrouverFin = false, silenceMax = Infinity, attendreEncore } = {},
  ) {
    const delaiSortie = { silence: silenceMax, encore: attendreEncore };
    return enFile(async (op) => {
      try {
        await entrerBrut(op);
        const fin = await executerBrut(op, code, surSortie, delaiSortie, retrouverFin);
        if (op.arretDemande) return { erreur: null, arrete: true };
        return { ...fin, arrete: false };
      } catch (err) {
        if (err instanceof ArretDemande || (op.arretDemande && err instanceof ErreurLecteur)) {
          return { erreur: null, arrete: true };
        }
        throw err;
      }
    });
  }

  // Écrit un fichier dans le disque en RAM (/ram, en tête de sys.path), monté
  // si besoin. contenu : texte (encodé en UTF-8) ou octets.
  function ecrireFichierRam(nom, contenu) {
    if (!NOM_FICHIER.test(nom)) {
      return Promise.reject(erreurPour(dire('nom-refuse-ram', { nom })));
    }
    const donnees = octetsDeContenu(contenu);
    return enFile(async (op) => {
      try {
        await entrerBrut(op);
        await commande(op, CODE_MONTAGE, { action: 'monter-ram' });
        let i = 0;
        do {
          verifierArret(op);
          const morceau = donnees.subarray(i, i + MORCEAU_FICHIER);
          await commande(op, codeEcriture(nom, morceau, i === 0 ? 'wb' : 'ab'), {
            action: 'ecrire',
            nom,
          });
          i += MORCEAU_FICHIER;
        } while (i < donnees.length);
        // Ctrl-C arrivé après la fin de la dernière commande : elle s'est
        // terminée sans erreur, l'arrêt doit quand même être rendu.
        verifierArret(op);
      } catch (err) {
        // KeyboardInterrupt pendant une commande : c'est l'arrêt demandé, pas
        // une erreur de la carte (même règle qu'executer).
        if (op.arretDemande && err instanceof ErreurLecteur) throw new ArretDemande();
        throw err;
      }
    });
  }

  // Contenu d'un fichier de la carte, lu par morceaux en base64.
  function lireFichier(chemin) {
    try {
      verifierChemin(chemin, { fichier: true });
    } catch (err) {
      return Promise.reject(err);
    }
    return enFileArretable(async (op) => {
      await entrerBrut(op);
      const parties = [];
      let total = 0;
      for (;;) {
        verifierArret(op);
        const sortie = await commande(op, codeLecture(chemin, total, morceau), {
          action: 'lire',
          nom: chemin,
        });
        let octets;
        try {
          octets = Uint8Array.from(atob(sortie.trim()), (c) => c.charCodeAt(0));
        } catch {
          throw erreurProtocole('contenu');
        }
        parties.push(octets);
        total += octets.length;
        if (octets.length < morceau) break;
      }
      const tout = new Uint8Array(total);
      let i = 0;
      for (const partie of parties) {
        tout.set(partie, i);
        i += partie.length;
      }
      return tout;
    });
  }

  // Remplace un fichier de la carte sans jamais le laisser à moitié écrit ni
  // sans copie complète : le contenu va dans « <chemin>.steami-tmp » par morceaux,
  // l'ancien fichier passe en « <chemin>.steami-bak », le .steami-tmp prend sa place, puis
  // le .steami-bak est supprimé. Une coupure entre les deux renommages est réparée
  // par l'écriture suivante (voir codePreparation). Le dossier doit exister,
  // sauf /flash/lib, créé au besoin.
  // contenu : texte (encodé en UTF-8) ou octets.
  // libre() : false si une autre action a pris la carte (vérification de la pile
  // radio, flash). Vérifié avant chaque commande : plus rien n'est envoyé, pas
  // même le nettoyage, et l'écriture lève ArretDemande.
  function ecrireFichier(chemin, contenu, { libre = () => true, creerDossiers = false } = {}) {
    try {
      verifierChemin(chemin, { fichier: true });
    } catch (err) {
      return Promise.reject(err);
    }
    const temporaire = `${chemin}.steami-tmp`;
    const donnees = octetsDeContenu(contenu);
    const options = {
      plein: dire('flash-pleine'),
      refusPlein: chemin.startsWith(`${DOSSIER_LIB}/`) || creerDossiers,
    };
    return enFile(async (op) => {
      const etape = (code) => {
        if (!libre()) throw new ArretDemande();
        return commande(op, code, { action: 'ecrire', nom: chemin }, options);
      };
      // Une fois l'ancien fichier renommé, on ne supprime plus rien en cas
      // d'erreur : le .steami-bak et le .steami-tmp sont tout ce qui reste.
      let sauvegardeEnvoyee = false;
      try {
        if (!libre()) throw new ArretDemande();
        await entrerBrut(op);
        await etape(codePreparation(chemin, { creerDossiers }));
        let i = 0;
        do {
          verifierArret(op);
          const tranche = donnees.subarray(i, i + morceau);
          await etape(codeEcritureFlash(temporaire, tranche, i === 0 ? 'wb' : 'ab'));
          i += morceau;
        } while (i < donnees.length);
        verifierArret(op);
        sauvegardeEnvoyee = true;
        await etape(codeSauvegarde(chemin));
        await etape(codeInstallation(chemin));
      } catch (err) {
        if (op.arretDemande && err instanceof ErreurLecteur) throw new ArretDemande();
        // Refus de la carte (disque plein…) pendant l'écriture : libère la
        // place du fichier temporaire, sans masquer l'erreur d'origine.
        const refus = err instanceof ErreurLecteur && !(err instanceof ErreurDelai);
        if (refus && !sauvegardeEnvoyee && libre()) {
          try {
            await commande(op, codeNettoyage(temporaire), { action: 'supprimer', nom: temporaire });
          } catch {
            // sans effet : l'erreur d'origine est la seule utile
          }
        }
        throw err;
      }
      // Le fichier est en place ; un .steami-bak qui reste sera retiré à la prochaine écriture.
      if (!libre()) return;
      try {
        await commande(op, codePurge(chemin), { action: 'supprimer', nom: `${chemin}.steami-bak` });
      } catch (err) {
        // Le fichier est installé : une purge sans réponse ne change pas le résultat.
        if (!(err instanceof ErreurLecteur)) throw err;
      }
    });
  }

  // Empreintes sha256 (hexadécimal minuscule) de fichiers de /flash/lib, en une
  // seule commande : { [nom]: empreinte, ou null si le fichier est absent }.
  function empreintesLib(noms) {
    try {
      for (const nom of noms) {
        if (typeof nom !== 'string' || !NOM_LIB.test(nom)) {
          throw erreurPour(dire('nom-refuse', { nom }));
        }
        verifierChemin(`${DOSSIER_LIB}/${nom}`, { fichier: true });
      }
    } catch (err) {
      return Promise.reject(err);
    }
    if (!noms.length) return Promise.resolve({});
    return enFileArretable(async (op) => {
      await entrerBrut(op);
      const sortie = await commande(op, codeEmpreintes(noms), { action: 'lire-bibliotheques' });
      let empreintes;
      try {
        empreintes = JSON.parse(sortie.trim());
      } catch {
        throw erreurProtocole('empreintes');
      }
      const valide = noms.every(
        (nom) => empreintes?.[nom] === null || typeof empreintes?.[nom] === 'string',
      );
      if (!valide) throw erreurProtocole('empreintes');
      return Object.fromEntries(noms.map((nom) => [nom, empreintes[nom]]));
    });
  }

  // Liste un dossier de la carte, triée par nom.
  function listerFichiers(dossier = '/flash') {
    try {
      verifierChemin(dossier, { fichier: false });
    } catch (err) {
      return Promise.reject(err);
    }
    return enFileArretable(async (op) => {
      await entrerBrut(op);
      const sortie = await commande(op, codeListe(dossier), { action: 'lister', nom: dossier });
      let liste;
      try {
        liste = JSON.parse(sortie.trim());
      } catch {
        throw erreurProtocole('liste');
      }
      const valide =
        Array.isArray(liste) &&
        liste.every(
          (f) =>
            f &&
            typeof f.nom === 'string' &&
            Number.isFinite(f.taille) &&
            typeof f.dossier === 'boolean',
        );
      if (!valide) throw erreurProtocole('liste');
      return liste
        .map(({ nom, taille, dossier: estDossier }) => ({ nom, taille, dossier: estDossier }))
        .sort((a, b) => comparerNoms(a.nom, b.nom));
    });
  }

  function supprimerFichier(chemin) {
    try {
      verifierChemin(chemin, { fichier: true });
    } catch (err) {
      return Promise.reject(err);
    }
    return enFileArretable(async (op) => {
      await entrerBrut(op);
      await commande(op, codeSuppression(chemin), { action: 'supprimer', nom: chemin });
    });
  }

  // Redémarrage logiciel en REPL normal (Ctrl-B puis Ctrl-D) : contrairement à
  // remettreAZero, il relance boot.py puis main.py. La carte doit être au
  // repos (REPL brut ou normal, sans programme en cours : arreter() d'abord).
  // true dès que la carte annonce le redémarrage (« soft reboot », écrit avant
  // de lancer main.py) ou que la bannière revient : un main.py qui ne finit
  // pas retarde la bannière, pas l'annonce. false si rien n'arrive à temps.
  function redemarrerLogiciel() {
    return enFile(async () => {
      rawPaste = null; // un redémarrage peut suivre une mise à jour du firmware
      try {
        await envoyer([CTRL_B]);
        await attendreMotif(INVITE, d.reponse, 'invite');
        await envoyer([CTRL_D]);
        await attendreRedemarrage();
        return true;
      } catch (err) {
        if (err instanceof ErreurDelai) return false;
        throw err;
      }
    });
  }

  // Version de la release gravée dans le firmware (« v0.29.0 », « dev »), ou
  // null si le firmware ne la donne pas (antérieur à steami.version).
  function lireVersion() {
    return enFileArretable(async (op) => {
      await entrerBrut(op);
      const sortie = await commande(op, CODE_VERSION, { action: 'lire-version' });
      let version;
      try {
        version = JSON.parse(sortie.trim());
      } catch {
        throw erreurProtocole('version');
      }
      return typeof version === 'string' ? version : null;
    });
  }

  // La carte est-elle une V1a ou une V1b ? true, false, ou null (firmware qui ne
  // le dit pas). Seule la dernière ligne compte : steami peut écrire avant.
  function estV1ab() {
    return enFileArretable(async (op) => {
      await entrerBrut(op);
      const sortie = await commande(op, CODE_V1AB, { action: 'lire-revision' });
      let reponse;
      try {
        reponse = JSON.parse(sortie.trim().split('\n').pop());
      } catch {
        throw erreurProtocole('revision');
      }
      if (![true, false, null].includes(reponse)) throw erreurProtocole('revision');
      return reponse;
    });
  }

  // Remise à zéro par un redémarrage logiciel (Ctrl-D) fait en REPL brut : il
  // oublie les variables et le disque en RAM, et ne relance pas le main.py de
  // l'utilisateur (en REPL normal, Ctrl-D le relancerait). La carte revient
  // ensuite au REPL normal (Ctrl-B), au repos sur l'invite « >>> ». true si
  // l'invite est revenue ; false si la carte n'a pas répondu (délais
  // dépassés), sans Ctrl-D si elle n'a pas pu entrer en REPL brut.
  async function remettreAZero() {
    try {
      await envoyer('\r\x03\x03');
      await attendre(PAUSE_INTERRUPTION_MS);
      tampon.vider();
      await envoyer([CTRL_C, CTRL_A]);
      await attendreMotif(INVITE_BRUT, d.reponse, 'invite-brut');
    } catch (err) {
      if (err instanceof ErreurDelai) return false;
      throw err;
    }
    try {
      await envoyer([CTRL_D]);
      await attendreMotif(REDEMARRAGE, d.reponse, 'redemarrage');
      await attendreMotif(INVITE_BRUT, d.reponse, 'invite-brut');
    } catch (err) {
      if (!(err instanceof ErreurDelai)) throw err;
    }
    try {
      await envoyer([CTRL_B]);
      await attendreMotif(INVITE, d.reponse, 'invite');
      return true;
    } catch (err) {
      if (err instanceof ErreurDelai) return false;
      throw err;
    }
  }

  // Cesse d'attendre la fin d'une opération, sauf si une autre a déjà pris sa place.
  function abandonner(op) {
    if (operation !== op) return;
    op.annulee = true;
    attente?.annuler(new ArretDemande());
  }

  // Arrête le programme en cours (Ctrl-C) et les opérations en file, puis
  // remet MicroPython à zéro (remettreAZero). Renvoie true si la carte est
  // revenue au repos sur « >>> », false si elle n'a pas répondu (programme
  // qui ignore Ctrl-C, pas d'invite) : il faut alors appuyer sur Reset.
  async function arreter() {
    for (const op of operations) op.arretDemande = true;
    const courante = operation;
    // La remise à zéro prend sa place dans la file avant toute attente : une
    // opération demandée pendant l'arrêt (« Lancer » juste après « Arrêter »)
    // passe après elle.
    const remise = enFile(remettreAZero);
    try {
      await envoyer('\x03\x03');
      if (courante && !(await dansLeDelai(courante.promesse, d.arret))) {
        // Le programme ignore Ctrl-C : on cesse de l'attendre.
        abandonner(courante);
        await dansLeDelai(courante.promesse, d.arret);
      }
    } catch (err) {
      remise.catch(() => {});
      // Ctrl-C n'est pas parti : le programme peut tourner sans fin, et la file attendrait avec lui.
      if (courante) abandonner(courante);
      throw err;
    }
    return remise;
  }

  return {
    interrompre,
    executer,
    ecrireFichierRam,
    listerFichiers,
    lireFichier,
    ecrireFichier,
    empreintesLib,
    supprimerFichier,
    redemarrerLogiciel,
    lireVersion,
    estV1ab,
    arreter,
  };
}

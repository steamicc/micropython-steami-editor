// What the DAPLink chip of the board keeps, for the whole session of the page: its config
// zone (1 KB of its internal flash) and the file of the USB drive, in its external flash
// (W25Q64JV), with its 8.3 name. One SharedArrayBuffer, kept from one program to the next:
// the page holds creerStockage(), the chip (puces/daplink.mjs) coteCarte() of its buffer.
//
// Flash reads 0xFF where it is erased. The bytes of the file are kept inverted, so that a
// new buffer, all zeros, is an erased flash, without writing its 8 MB.

export const TAILLE_CONFIG = 1024;
export const TAILLE_NOM = 11;
// STEAMI_FLASH_FILE_SIZE of the DAPLink firmware: the flash but the sector of the name.
export const TAILLE_FICHIER = 8384512;
export const TAILLE_SECTEUR = 256;
const EFFACE = 0xff;
// The zone of a prepared V1c (revision 131), as the boards that the students get.
export const CONFIG_DE_DEPART = '{"rev":131}';

// Int32: a number that grows at each change, for the page; the size of the file.
const VERSION = 0;
const TAILLE = 1;
const ENTETE = 16;
const DEBUT_CONFIG = ENTETE;
const DEBUT_NOM = DEBUT_CONFIG + TAILLE_CONFIG;
const DEBUT_FICHIER = DEBUT_NOM + 16;
const TAILLE_TAMPON = DEBUT_FICHIER + TAILLE_FICHIER;

const vuesDe = (tampon) => ({
  entiers: new Int32Array(tampon, 0, ENTETE / 4),
  config: new Uint8Array(tampon, DEBUT_CONFIG, TAILLE_CONFIG),
  nom: new Uint8Array(tampon, DEBUT_NOM, TAILLE_NOM),
  fichier: new Uint8Array(tampon, DEBUT_FICHIER, TAILLE_FICHIER),
});

const changer = (entiers) => Atomics.add(entiers, VERSION, 1);

function effacer({ entiers, fichier }) {
  fichier.fill(0, 0, Atomics.load(entiers, TAILLE));
  Atomics.store(entiers, TAILLE, 0);
  changer(entiers);
}

// The bytes of the file, as the flash holds them.
const enClair = (fichier, debut, fin) => fichier.slice(debut, fin).map((octet) => octet ^ EFFACE);

// The text up to the first erased byte, as read_config() of the driver reads it.
function texteDe(octets) {
  const fin = octets.indexOf(EFFACE);
  return new TextDecoder().decode(octets.slice(0, fin < 0 ? octets.length : fin));
}

// The side of the page.
export function creerStockage() {
  const tampon = new SharedArrayBuffer(TAILLE_TAMPON);
  const vues = vuesDe(tampon);
  vues.config.fill(EFFACE);
  vues.config.set(new TextEncoder().encode(CONFIG_DE_DEPART));
  vues.nom.fill(EFFACE);
  return {
    tampon,
    // Grows at each change: the page reads the rest only when it has.
    get version() {
      return Atomics.load(vues.entiers, VERSION);
    },
    // { nom: 'TEMP.CSV', or null before a name is set, taille, config: its text }.
    lire() {
      const nom = vues.nom.slice();
      const taille = Atomics.load(vues.entiers, TAILLE);
      return {
        nom: nom.every((octet) => octet === EFFACE) ? null : nomDe(nom),
        taille,
        config: texteDe(vues.config.slice()),
      };
    },
    // The bytes of the file, from debut (default: all of them).
    contenu(debut = 0) {
      const taille = Atomics.load(vues.entiers, TAILLE);
      return enClair(vues.fichier, Math.min(debut, taille), taille);
    },
    // As deleting the file from the USB drive: the chip erases its content.
    effacerFichier: () => effacer(vues),
  };
}

// 'TEMP    CSV' -> 'TEMP.CSV'.
export function nomDe(octets) {
  const texte = String.fromCharCode(...octets);
  const nom = texte.slice(0, 8).trimEnd();
  const extension = texte.slice(8).trimEnd();
  return extension ? `${nom}.${extension}` : nom;
}

// The side of the chip, in the thread of the program.
export function coteCarte(tampon) {
  const vues = vuesDe(tampon);
  const { entiers, config, nom, fichier } = vues;
  const taille = () => Atomics.load(entiers, TAILLE);
  return {
    taille,
    lireConfig: (debut, n) => config.slice(debut, debut + n),
    ecrireConfig(debut, octets) {
      config.set(octets, debut);
      changer(entiers);
    },
    effacerConfig() {
      config.fill(EFFACE);
      changer(entiers);
    },
    lireNom: () => nom.slice(),
    ecrireNom(octets) {
      nom.set(octets);
      changer(entiers);
    },
    // Appends what fits; a byte 0xFF ends the file there, as on the flash, and the next
    // one goes over it. Gives the number of bytes taken.
    ajouter(octets) {
      let fin = taille();
      const n = Math.min(octets.length, TAILLE_FICHIER - fin);
      for (let i = 0; i < n; i += 1) fichier[fin + i] = octets[i] ^ EFFACE;
      while (fin < TAILLE_FICHIER && fichier[fin] !== 0) fin += 1;
      Atomics.store(entiers, TAILLE, fin);
      changer(entiers);
      return n;
    },
    lireSecteur: (numero) =>
      enClair(fichier, numero * TAILLE_SECTEUR, (numero + 1) * TAILLE_SECTEUR),
    effacerFichier: () => effacer(vues),
  };
}

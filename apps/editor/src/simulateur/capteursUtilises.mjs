// What a program uses of the simulated board: the sensors, whose settings come first, the
// radio, the Jacdac modules to plug, the file. From what lecture.mjs reads; loaded with it,
// apart from the page.
import { CAPTEURS, CLASSES_DU_PILOTE } from './capteurs.mjs';
import { lireProjet } from './lecture.mjs';
import { modulesDuProgramme, nombreDObjets } from './modulesJacdac.mjs';

const MODULES_RADIO = ['aioble', 'bluetooth', 'ubluetooth'];

// fichiers: those of a project, [{ nom, contenu }]. Gives { capteurs: ids of capteurs.mjs, in
// its order, read by steami or by their own driver; radio: the program uses the radio, by
// steami.Radio or by Bluetooth; jacdac: it imports the Jacdac modules; modulesJacdac: those to
// plug (modulesJacdac.mjs); fichierUsb: the file of the USB drive; noms: { classes (of steami),
// fonctions (called), modules, jacdac (what it takes from jacdac) } that it names, for the devices
// (extensions/catalogue.mjs) }.
// autres: see modulesDuProgramme().
export function lireProgramme(fichiers, { autres } = {}) {
  const lus = lireProjet(fichiers);
  const tous = (lire) => [...new Set(lus.flatMap(lire))];
  const classes = tous((lu) => lu.classes);
  const modules = tous((lu) => lu.modules);
  const lues = [...classes, ...modules.flatMap((m) => CLASSES_DU_PILOTE[m] ?? [])];
  const fonctions = tous((lu) => lu.appels.map((a) => a.nom));
  return {
    capteurs: CAPTEURS.filter((c) => c.classes.some((n) => lues.includes(n))).map((c) => c.id),
    radio: classes.includes('Radio') || MODULES_RADIO.some((m) => modules.includes(m)),
    jacdac: modules.some((m) => m.startsWith('jacdac')),
    modulesJacdac: modulesDuProgramme(lus, { autres }),
    fichierUsb:
      classes.includes('UsbFile') ||
      fonctions.includes('daplink_flash') ||
      modules.includes('daplink_flash'),
    noms: { classes, fonctions, modules, jacdac: tous((lu) => lu.jacdac) },
  };
}

// fichiers: as lireProgramme(). Gives, for each name that it takes from jacdac, how many modules its
// objects need when each one has its own: { Haptic: 2 }, 2 at most (extensions/duSite.mjs).
export function compterObjets(fichiers) {
  const lus = lireProjet(fichiers);
  const appels = lus.flatMap((lu) => lu.appels);
  const noms = new Set(lus.flatMap((lu) => lu.jacdac));
  return Object.fromEntries([...noms].map((nom) => [nom, nombreDObjets(appels, nom)]));
}

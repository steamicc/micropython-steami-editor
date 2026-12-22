// What a program uses of the simulated board: the sensors, whose settings come first, and the
// radio. Loaded apart from the page, with the reading of Python that the help on the code uses.
import { noeuds } from '../reference/programme.mjs';
import { analyserTexte, resultatDe } from '../reference/portee.mjs';
import { estPython } from '../projet/projet.mjs';
import { CAPTEURS } from './capteurs.mjs';

const classe = { init: [], methodes: {}, proprietes: [], constantes: [] };
// What portee.mjs has to know of the library: these classes.
const API = {
  modules: {
    steami: {
      classes: Object.fromEntries(
        [...CAPTEURS.flatMap((c) => c.classes), 'Radio', 'UsbFile'].map((n) => [n, classe]),
      ),
      instances: {},
      fonctions: {},
      constantes: [],
    },
  },
};

const estNom = (n) => n.name === 'VariableName' || n.name === 'MemberExpression';

// The last name of what a call calls: register_services for aioble.register_services().
const nomAppele = ({ firstChild: appelee }) =>
  appelee.name === 'MemberExpression' ? appelee.lastChild : appelee;

const toutes = (portee) => [portee, ...portee.dedans.flatMap(toutes)];

function lire(contenu) {
  const analyse = analyserTexte(contenu);
  const valeurs = [
    ...toutes(analyse.portees).flatMap((p) =>
      [...p.liaisons.values()].flat().map((liaison) => liaison.valeur(API, {})),
    ),
    ...noeuds(analyse.arbre.topNode, estNom).map((n) => resultatDe(analyse, API, n)),
  ];
  const classes = valeurs
    .filter((v) => v?.module === 'steami' && ['classe', 'objet'].includes(v.genre))
    .map((v) => v.classe);
  const fonctions = noeuds(analyse.arbre.topNode, (n) => n.name === 'CallExpression').map((n) =>
    analyse.lire(nomAppele(n)),
  );
  return { classes, fonctions, modules: [...analyse.modules] };
}

// The last texts read: only the file being typed changes.
let lus = new Map();

const MODULES_RADIO = ['aioble', 'bluetooth', 'ubluetooth'];

// fichiers: those of a project, [{ nom, contenu }]. Gives { capteurs: ids of capteurs.mjs, in
// its order; radio: the program uses the radio, by steami.Radio or by Bluetooth; jacdac: the
// Jacdac modules; fichierUsb: the file of the USB drive; noms: { classes (of
// steami), fonctions (called), modules } that it names, for the devices (extensions/catalogue.mjs) }.
export function lireProgramme(fichiers) {
  const avant = lus;
  lus = new Map();
  for (const { nom, contenu } of fichiers) {
    if (estPython(nom)) lus.set(contenu, avant.get(contenu) ?? lire(contenu));
  }
  const tous = (cle) => [...new Set([...lus.values()].flatMap((lu) => lu[cle]))];
  const classes = tous('classes');
  const modules = tous('modules');
  const fonctions = tous('fonctions');
  return {
    capteurs: CAPTEURS.filter((c) => c.classes.some((n) => classes.includes(n))).map((c) => c.id),
    radio: classes.includes('Radio') || MODULES_RADIO.some((m) => modules.includes(m)),
    jacdac: modules.some((m) => m.startsWith('jacdac')),
    fichierUsb:
      classes.includes('UsbFile') ||
      fonctions.includes('daplink_flash') ||
      modules.includes('daplink_flash'),
    noms: { classes, fonctions, modules },
  };
}

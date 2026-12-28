// The Jacdac modules that frames tell of (jacdac-lien.mjs): who is there, and the last value of
// each of their services. A module announces itself; its values are those that the program reads or
// writes: the others are not known.
import { serviceDe, texteDeLaCommande, valeurDe, valeurDeLEvenement } from './jacdac-services.mjs';
import { estJuste, moduleDe, paquets } from './jacdac-trames.mjs';

const CMD = 0x01;
const DIFFUSION = 0x04;
const CONTROLE = 0;
const INDEX_ACK = 0x3f;
const GET = 0x1000;
const SET = 0x2000;
const EVENEMENT = 0x8000;
const CHANGEMENT_D_ETAT = 0x04;
const SERVICES_MAX = 32;

// What says best how a service is, by its class: the registers to show. The others: 0x101.
const MESURE = [0x101];
const LED = 0x1609d4f0;
const COULEURS = 0x002;
const REGISTRES = {
  0x183fe656: [0x001], // relay
  [LED]: [COULEURS],
  0x12fc9103: [0x002, 0x001], // servo: its angle, then its motor
  0x1fa4c95a: [0x181], // power
};
// These two hold nothing to read: what the program asks for.
const COMMANDES = { 0x183fc4a2: 0x80, 0x126f00e0: 0x81 };

// A module that is silent for this long is gone: it announces itself every 500 ms.
export const ABSENCE_MODULE_MS = 2000;
// No frame at all tells nothing of the modules: a program that waits reads none.
const TROU_MAX_MS = 500;
const CADENCE_MS = 100;

const majuscule = (texte) => texte.charAt(0).toUpperCase() + texte.slice(1);
const hexa = (classe) => `0x${classe.toString(16).padStart(8, '0')}`;

function couleursDe(octets) {
  const liste = [];
  for (let i = 0; i + 2 < octets.length; i += 3) {
    liste.push(`rgb(${octets[i]}, ${octets[i + 1]}, ${octets[i + 2]})`);
  }
  return liste;
}

// trame(octets): the next frame. vider(): another program, another board.
// modules: [{ id, court, services: [{ index, classe, nom, valeur, evenement }] }], in the order
// they came, another array at each change; court: the first four digits of the identifier, as the
// analyser gives them. valeur: { texte, couleurs? } or null, couleurs those of LEDs, for CSS.
// evenement: { texte, numero } or null, numero another one at each event.
export function creerModulesJacdac({
  maintenant = () => performance.now(),
  planifier = (fn) => setTimeout(fn, CADENCE_MS),
} = {}) {
  let connus = new Map();
  let modules = [];
  let horloge = 0; // the time during which frames came
  let derniere = null;
  let numero = 0;
  let planifie = false;
  const abonnes = new Set();

  const vueDuService = (classe, i, { lus, commande, evenement }) => {
    const service = serviceDe(classe);
    const registres = REGISTRES[classe] ?? MESURE;
    const textes = registres
      .filter((registre) => lus.has(registre))
      .map((registre) => valeurDe(classe, registre, lus.get(registre))?.texte)
      .filter(Boolean);
    let valeur = null;
    if (textes.length) valeur = { texte: textes.join(', ') };
    else if (commande) valeur = { texte: commande };
    if (valeur && classe === LED) valeur.couleurs = couleursDe(lus.get(COULEURS));
    const nom = service ? majuscule(service.nom) : `Service ${hexa(classe)}`;
    return { index: i + 1, classe, nom, valeur, evenement };
  };

  function publier() {
    planifie = false;
    modules = [...connus.values()]
      .filter(({ classes }) => classes.length)
      .map(({ id, classes, etats }) => ({
        id,
        court: id.slice(0, 4),
        services: classes.map((classe, i) => vueDuService(classe, i, etatDe(etats, i + 1))),
      }));
    for (const fn of [...abonnes]) fn();
  }

  function demander() {
    if (planifie) return;
    planifie = true;
    planifier(publier);
  }

  function etatDe(etats, index) {
    if (!etats.has(index)) {
      etats.set(index, { lus: new Map(), commande: null, evenement: null, vu: null });
    }
    return etats.get(index);
  }

  function annonce(module, charge) {
    // The number of announces since the start goes down when a module restarts: it then counts its
    // events from the start again.
    const nombre = charge[0] & 0x0f;
    if (nombre < module.annonces) for (const etat of module.etats.values()) etat.vu = null;
    module.annonces = nombre;
    const classes = [];
    for (let i = 4; i + 3 < charge.length && classes.length < SERVICES_MAX; i += 4) {
      const [a, b, c, d] = charge.slice(i, i + 4);
      classes.push((a | (b << 8) | (c << 16) | (d << 24)) >>> 0);
    }
    if (classes.join() === module.classes.join()) return;
    module.classes = classes;
    module.etats = new Map();
    demander();
  }

  function garder(etat, registre, charge) {
    const avant = etat.lus.get(registre);
    if (avant && avant.join() === charge.join()) return;
    etat.lus.set(registre, Array.from(charge));
    demander();
  }

  function paquet(module, deLaCarte, { index, commande, charge }) {
    if (index === CONTROLE) {
      if (!deLaCarte && commande === 0) annonce(module, charge);
      return;
    }
    const classe = module.classes[index - 1];
    // Before its announce, nothing says what the module is.
    if (index === INDEX_ACK || classe === undefined) return;
    const etat = etatDe(module.etats, index);
    const registre = commande & 0x0fff;
    if (!deLaCarte && commande & EVENEMENT) {
      // Sent several times, with the same counter.
      if (commande === etat.vu) return;
      etat.vu = commande;
      const code = commande & 0xff;
      const connu = serviceDe(classe)?.evenements[code];
      if (!connu || code === CHANGEMENT_D_ETAT) return;
      const plus = valeurDeLEvenement(classe, code, charge)?.texte;
      etat.evenement = {
        texte: plus ? `${connu.texte} (${plus})` : connu.texte,
        numero: ++numero,
      };
      demander();
    } else if ((commande & 0xf000) === (deLaCarte ? SET : GET)) {
      if ((REGISTRES[classe] ?? MESURE).includes(registre)) garder(etat, registre, charge);
    } else if (deLaCarte && commande === COMMANDES[classe]) {
      const texte = texteDeLaCommande(classe, commande, Array.from(charge));
      if (texte && texte !== etat.commande) {
        etat.commande = texte;
        demander();
      }
    }
  }

  return {
    trame(octets) {
      if (!estJuste(octets)) return;
      const t = maintenant();
      if (derniere !== null) horloge += Math.min(t - derniere, TROU_MAX_MS);
      derniere = t;
      const drapeaux = octets[3];
      // To a class of modules: it names none.
      if (!(drapeaux & DIFFUSION)) {
        const id = moduleDe(octets);
        const deLaCarte = Boolean(drapeaux & CMD);
        if (!connus.has(id))
          connus.set(id, { id, classes: [], etats: new Map(), annonces: 0, vu: horloge });
        const module = connus.get(id);
        if (!deLaCarte) module.vu = horloge;
        for (const p of paquets(octets)) paquet(module, deLaCarte, p);
      }
      for (const [id, { vu, classes }] of connus) {
        if (horloge - vu <= ABSENCE_MODULE_MS) continue;
        connus.delete(id);
        if (classes.length) demander();
      }
    },
    vider() {
      connus = new Map();
      derniere = null;
      if (modules.length) demander();
    },
    abonner(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
    get modules() {
      return modules;
    },
  };
}

// Plays the scenario of an example on a running program (banc.mjs, lancerDansWorker): what
// to do on the board and what must be seen. The scenarios are in apps/editor/scenarios/.
//
// A scenario is a list of steps, each an object with one of these keys:
//   { texte: 'abc' }           the console shows abc after what the previous step found
//   { appuyer: 'A' }           presses then releases a button (BOUTONS of memoire.mjs), or
//                              that of a Jacdac module: 'KeycapButton1', 'RotaryButton1'
//   { tenir: 'A' }, { relacher: 'A' }
//   { regler: { temperature: 30 } }   a sensor of the panel (capteurs.mjs), or a pin:
//                              { tensionP2: 3.3 }, { masseP1: 1 } (memoire.mjs); a Jacdac
//                              module: { Slider1: 40 } (%), { RotaryButton1: 5 } (clicks)
//   { debrancher: 'Slider1' }, { brancher: 'Slider1' }
//                              unplugs, plugs again a Jacdac module
//   { anneau: 'rouge' }        the 8 LEDs of the RGB Ring are of this colour (couleurLed of
//                              peinture.mjs); { anneau: 'allumee' }: one of them at least is
//                              lit; { anneau: ['verte', 'eteinte'] }: these colours, each on
//                              one LED at least, and no other
//   { declencher: 'secousse' } an action of the panel: secousse, chute
//   { attendre: 500 }          waits, in ms
//   { led: 'rouge' }           the LED shows this colour (couleurLed of peinture.mjs)
//   { signal: 'P10 : PWM 1 kHz, 50 %' }
//                              the panel shows a line for a pin that begins with this
//                              (signaux.mjs)
//   { fichier: '0;21.50' }     the file of the USB drive holds this text (stockage.mjs)
//   { ecran: 'change' }        the screen shows an image other than at the previous
//                              { ecran } step (or than the black screen of the start)
//   { ecran: 'fige' }          the screen stays the same for 1 s: a game is over
//                              With lignes: [0, 186], only these rows of the 240 count: a
//                              clock at the bottom of the screen changes all the time
//   { repeter: '  (\\w+)', jusqua: 'À répéter' }
//                              waits for the text jusqua, then presses in turn the buttons
//                              that the group of the pattern names in the console, from the
//                              previous text found to jusqua. With reponse: 'Appui :', it
//                              waits for that text after each press, as a pupil waits for
//                              the program before the next press. With remplacer:
//                              { UP: 'DOWN' }, it presses the button that it gives instead,
//                              and stops after it: a wrong answer
//   { fin: true }              the program ends by itself, without error
//   { distance: { serveur: 2 } }
//                              the distance in meters, from 0.1 to 10, between the board of
//                              the step and the board serveur, in the air of both. A device
//                              (below) has a distance too
//   { ajouter: 'thermometre-xiaomi', appareil: 'thermo' }
//                              adds this extension (public/extensions/) beside the board of
//                              the example, as the pupil from « + Ajouter »; thermo is its
//                              name for the next steps. An extension that brings a Jacdac
//                              module that the program names is there already: this names it
//   { regler: { temperature: 25 }, appareil: 'thermo' }
//                              the controls of its panel, by their id: a cursor, a number, a
//                              text, an option by its valeur; a text with a button is sent;
//                              true unfolds a group. What the pupil could not do fails: a
//                              value between two steps, a control in a folded group
//   { appuyer: 'alerte', appareil: 'thermo' }
//                              a button of its panel. Both wait until the control is shown
//   { montre: { temperature: '21,5 °C' }, appareil: 'thermo' }
//                              waits until its panel shows these texts, each in the control of
//                              this id: a value with its unit, a line, one message at least of a
//                              list, the option chosen. A number: the value of a cursor, of a
//                              dial, exactly ('0°' is also in '90°')
// A step that waits fails after `delai` ms (5000 by default), or its own: { texte, delai }.
//
// Several boards talk by radio: the scenario is then { cartes, etapes }. cartes names the
// other boards and the example that each one runs ({ serveur: 'kit-cyber/ch04-serveur' };
// the same example as the one tried is allowed); they start with it, and share its air.
// The board of the example is moi. A step acts on moi, or on the board of its option carte:
// { texte: 'Prêt', carte: 'serveur' }. retards: { moi: 2000 } starts a board so many ms
// after the others, as a pupil starts the server first: a step on it waits for its start. A step
// on a device waits for no board: retards also lets the pupil set a device before the program.
// A list of steps alone is a scenario of one board.
//
// { sans: ['EnvSensor'], etapes } does without this Jacdac module, named by the program and not
// simulated: it checks what is left to see. It fails the day the module is simulated.
import { hexDe } from '../src/simulateur/air.mjs';
import { COULEURS_LED, couleurLed, couleurPixel } from '../src/simulateur/peinture.mjs';
import { trouver } from '../src/simulateur/extensions/panneau.mjs';
import { estDuKit } from '../src/simulateur/kitA/gestes.banc.mjs';
import { HAUTEUR } from '../src/simulateur/memoire.mjs';
import { decrireSignal } from '../src/simulateur/signaux.mjs';

const CLES = [
  'texte',
  'appuyer',
  'tenir',
  'relacher',
  'regler',
  'declencher',
  'attendre',
  'led',
  'signal',
  'fichier',
  'debrancher',
  'brancher',
  'anneau',
  'ecran',
  'repeter',
  'fin',
  'distance',
  'ajouter',
  'montre',
];
export const MOI = 'moi';
const DISTANCE_MIN = 0.1;
const DISTANCE_MAX = 10;
// The options of a step, besides delai and carte.
const OPTIONS = {
  repeter: ['jusqua', 'remplacer', 'reponse'],
  ecran: ['lignes'],
  ajouter: ['appareil'],
  regler: ['appareil'],
  appuyer: ['appareil'],
  montre: ['appareil'],
};
const ECRANS = ['change', 'fige'];
const ANNEAUX = [...COULEURS_LED, 'allumee'];
const DELAI_MS = 5000;
const APPUI_MS = 100;
// A press or a hold waits so long after the text found last, as a pupil reads it then
// presses: a program often waits for the buttons to be released after it prints, and takes a
// press made just as it prints for one still held.
const REACTION_MS = 300;
const FIGE_MS = 1000;
const PAS_MS = 20;

const dormir = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));

// The key of a step, or an Error that says what is wrong with it.
export function cleDe(etape) {
  const cle = Object.keys(etape).find((c) => CLES.includes(c));
  const options = ['delai', 'carte', ...(OPTIONS[cle] ?? [])];
  const autres = Object.keys(etape).filter((c) => c !== cle && !options.includes(c));
  if (!cle || autres.length > 0) {
    throw new Error(`a step has one of ${CLES.join(', ')} (and delai): ${JSON.stringify(etape)}`);
  }
  if (cle === 'ecran' && !ECRANS.includes(etape.ecran)) {
    throw new Error(`ecran: ${ECRANS.join(' or ')}: ${JSON.stringify(etape)}`);
  }
  const [haut, bas] = etape.lignes ?? [0, HAUTEUR];
  if (![haut, bas].every(Number.isInteger) || !(haut >= 0 && haut < bas && bas <= HAUTEUR)) {
    throw new Error(`lignes: [first, after the last] of ${HAUTEUR}: ${JSON.stringify(etape)}`);
  }
  if (cle === 'ajouter' && typeof etape.appareil !== 'string') {
    throw new Error(`ajouter needs appareil, the name of the device: ${JSON.stringify(etape)}`);
  }
  if (cle === 'montre' && typeof etape.appareil !== 'string') {
    throw new Error(`montre needs appareil, the name of the device: ${JSON.stringify(etape)}`);
  }
  if (etape.appareil !== undefined && etape.carte !== undefined) {
    throw new Error(`a step is on a board or on a device: ${JSON.stringify(etape)}`);
  }
  const couleurs = [etape.anneau].flat();
  const liste = Array.isArray(etape.anneau);
  if (cle === 'anneau' && !couleurs.every((c) => (liste ? COULEURS_LED : ANNEAUX).includes(c))) {
    throw new Error(`anneau: ${ANNEAUX.join(', ')}: ${JSON.stringify(etape)}`);
  }
  if (cle === 'repeter' && typeof etape.jusqua !== 'string') {
    throw new Error(`repeter needs jusqua, the text after the buttons: ${JSON.stringify(etape)}`);
  }
  return cle;
}

// { cartes, retards, sans, etapes } of a scenario (a list of steps, or that object), or an
// Error that says what is wrong with it.
export function normaliser(scenario) {
  const {
    cartes = {},
    retards = {},
    sans = [],
    etapes,
  } = Array.isArray(scenario) ? { etapes: scenario } : scenario;
  if (!Array.isArray(etapes) || etapes.length === 0) throw new Error('a scenario with no step');
  for (const [nom, id] of Object.entries(cartes)) {
    if (nom === MOI) throw new Error(`cartes: ${MOI} is the board of the example itself`);
    if (typeof id !== 'string') throw new Error(`cartes: ${nom} needs an example id`);
  }
  const carteConnue = (nom) => nom === MOI || Object.hasOwn(cartes, nom);
  const connue = (nom, etape) => {
    if (!carteConnue(nom)) throw new Error(`no board ${nom} in cartes: ${JSON.stringify(etape)}`);
  };
  const appareils = new Set(); // those that the steps before have added
  for (const [nom, ms] of Object.entries(retards)) {
    connue(nom, { retards });
    if (!(ms >= 0)) throw new Error(`retards: ${nom} needs a time in ms`);
  }
  for (const etape of etapes) {
    const cle = cleDe(etape);
    const { appareil } = etape;
    if (etape.carte !== undefined) connue(etape.carte, etape);
    if (cle === 'ajouter') {
      if (carteConnue(appareil) || appareils.has(appareil)) {
        throw new Error(`${appareil} is already there: ${JSON.stringify(etape)}`);
      }
      appareils.add(appareil);
    } else if (appareil !== undefined && !appareils.has(appareil)) {
      throw new Error(`no device ${appareil} added before: ${JSON.stringify(etape)}`);
    }
    if (cle !== 'distance') continue;
    for (const [nom, metres] of Object.entries(etape.distance)) {
      if (!appareils.has(nom)) connue(nom, etape);
      if (!(metres >= DISTANCE_MIN && metres <= DISTANCE_MAX)) {
        throw new Error(`distance: ${DISTANCE_MIN} to ${DISTANCE_MAX} m: ${JSON.stringify(etape)}`);
      }
    }
  }
  return { cartes, retards, sans, etapes };
}

// The scenarios of a group of boards, one for each example tried: roles gives the example of
// each board ({ client: 'kit-cyber/ch04-client', ... }), and each step names its board by its
// role (carte: 'client'), even that of the example tried, which becomes moi; a wait names
// none. retards: by role.
// groupe(roles, etapes, retards)('client', 'serveur') gives { [id]: scenario } for these roles.
export function groupe(roles, etapes, retards = {}) {
  return (...essayes) => {
    const scenarios = {};
    for (const role of essayes) {
      if (!Object.hasOwn(roles, role)) throw new Error(`no role ${role} in the group`);
      const nom = (r) => (r === role ? MOI : r);
      const renommer = (objet) =>
        Object.fromEntries(Object.entries(objet).map(([r, v]) => [nom(r), v]));
      scenarios[roles[role]] = {
        cartes: Object.fromEntries(Object.entries(roles).filter(([r]) => r !== role)),
        retards: renommer(retards),
        etapes: etapes.map(({ carte, ...etape }) => {
          // A wait acts on no board.
          if (carte === undefined && !Object.hasOwn(etape, 'attendre')) {
            throw new Error(`a step names no board: ${JSON.stringify(etape)}`);
          }
          if (etape.distance) etape.distance = renommer(etape.distance);
          return carte === role || carte === undefined ? etape : { ...etape, carte };
        }),
      };
    }
    return scenarios;
  };
}

// Who has this button, or this setting: a module of kit A, or the board.
const pourQui = ({ page, kit }, nom) => (estDuKit(nom) ? kit : page);

async function appuyer(banc, bouton) {
  const cible = pourQui(banc, bouton);
  cible.appuyer(bouton);
  await dormir(APPUI_MS);
  cible.relacher(bouton);
}

const memeImage = (a, b) => a.length === b.length && a.every((octet, i) => octet === b[i]);
// The rows [first, after the last] of an image.
const extraire = (image, [haut, bas] = [0, HAUTEUR]) =>
  image.subarray((image.length * haut) / HAUTEUR, (image.length * bas) / HAUTEUR);

// Waits for condition(), at most delai ms; its value, or null after that.
async function attendre(condition, delai) {
  const limite = Date.now() + delai;
  for (;;) {
    const resultat = condition();
    if (resultat) return resultat;
    if (Date.now() >= limite) return null;
    await dormir(PAS_MS);
  }
}

// Why the panel refuses (refusDe() of panneau.mjs), for whoever writes the scenario.
const RAISONS = {
  inconnu: () => 'is not in its panel',
  cache: (c, delai) => `is not shown after ${delai} ms`,
  arret: () => 'cannot be used: the device is stopped',
  valeur: (c) => `is a ${c.type}, that does not take this`,
  entier: (c) => `takes whole numbers from ${c.min} to ${c.max}`,
  bornes: (c) => `goes from ${c.min} to ${c.max}`,
  pas: (c) => `goes by steps of ${c.pas} from ${c.min}`,
  liste: (c) => `has only ${JSON.stringify(c.liste.map((o) => o.valeur))}`,
};

// The pupil on the panel of a device, or what he sees there: null, or what fails.
async function agirSurAppareil(appareil, { appuyer: idBouton, regler = {}, montre = {} }, delai) {
  for (const [id, texte] of Object.entries(montre)) {
    const lue = () => appareil.textes(id).length > 0 && trouver(appareil.controles, id).valeur;
    const vu = () =>
      typeof texte === 'number'
        ? lue() === texte
        : appareil.textes(id).some((t) => t.includes(texte));
    if (!(await attendre(vu, delai))) {
      return `${id} shows ${JSON.stringify(appareil.textes(id))} after ${delai} ms`;
    }
  }
  const reglages = idBouton === undefined ? Object.entries(regler) : [[idBouton, null]];
  for (const [id, valeur] of reglages) {
    await attendre(() => appareil.refus(id, valeur) !== 'cache', delai);
    const raison = appareil.agir(id, valeur);
    if (raison) return `${id} ${RAISONS[raison](trouver(appareil.controles, id), delai)}`;
  }
  return null;
}

// What a scenario knows of a board: where its console is read from (lu), when its last text
// was found (vu), the image of its previous { ecran } step and its last image read.
const suivi = (banc) => ({ banc, lu: 0, vu: -Infinity, reference: null, image: null });

// bancs: { moi, serveur... }, each { page, kit, texte, messages, air } of lancerDansWorker, or the
// promise of one that starts later (retards): a step on it waits for it. pages: the memory of
// each board (creerMemoire()), for the address of one that has not started yet. One banc alone
// is moi. ajouter(id, name): adds a device, as poserAppareil() of piece.banc.mjs. Gives null when
// the scenario passed, or what failed: 'step 3 { texte: "abc" }: not seen in 5000 ms'.
export async function jouer(
  bancs,
  etapes,
  { delai: delaiParDefaut = DELAI_MS, pages = {}, ajouter } = {},
) {
  const parNom = bancs.page ? { [MOI]: bancs } : bancs;
  const autres = Object.keys(parNom).filter((nom) => nom !== MOI);
  if (etapes.length) normaliser({ cartes: Object.fromEntries(autres.map((n) => [n, n])), etapes });
  const suivis = Object.fromEntries(Object.entries(parNom).map(([nom, b]) => [nom, suivi(b)]));
  const appareils = {}; // name -> what ajouter() gave

  for (const [rang, etape] of etapes.entries()) {
    const cle = cleDe(etape);
    const decrire = (raison) => `step ${rang + 1} ${JSON.stringify(etape)}: ${raison}`;
    if (cle === 'ajouter') {
      appareils[etape.appareil] = await ajouter(etape.ajouter, etape.appareil);
      continue;
    }
    if (etape.appareil !== undefined) {
      const { appareil } = appareils[etape.appareil];
      const raison = await agirSurAppareil(appareil, etape, etape.delai ?? delaiParDefaut);
      if (raison) return decrire(raison);
      continue;
    }
    const carte = suivis[etape.carte ?? MOI];
    carte.banc = await carte.banc;
    const { banc } = carte;
    const { page, kit } = banc;
    const regarderImage = () => {
      const nouvelle = page.lireImage();
      if (nouvelle) carte.image = nouvelle;
      return carte.image;
    };
    const fini = () => banc.messages.find((m) => m.type === 'fin');
    const valeur = etape[cle];
    const delai = etape.delai ?? delaiParDefaut;
    const partie = (image) => extraire(image, etape.lignes);

    const attendreQue = (condition) => attendre(condition, delai);

    // Waits for a text after lu, then reads after it; false after the delay.
    const lire = async (texte) => {
      const trouve = await attendreQue(() => {
        const position = banc.texte.indexOf(texte, carte.lu);
        return position >= 0 ? { position } : null;
      });
      if (trouve) {
        carte.lu = trouve.position + texte.length;
        carte.vu = Date.now();
      }
      return Boolean(trouve);
    };

    const reagir = () => dormir(Math.max(0, carte.vu + REACTION_MS - Date.now()));

    if (cle === 'texte') {
      if (!(await lire(valeur))) return decrire(`not seen in ${delai} ms`);
    } else if (cle === 'appuyer') {
      await reagir();
      await appuyer(banc, valeur);
    } else if (cle === 'repeter') {
      const { jusqua, remplacer = {}, reponse } = etape;
      const debut = carte.lu;
      if (!(await lire(jusqua))) return decrire(`${jusqua} not seen in ${delai} ms`);
      const zone = banc.texte.slice(debut, carte.lu - jusqua.length);
      const boutons = [...zone.matchAll(new RegExp(valeur, 'g'))].map(([, bouton]) => bouton);
      if (boutons.length === 0) return decrire('no button in the console');
      for (const [rangBouton, bouton] of boutons.entries()) {
        const faux = Object.hasOwn(remplacer, bouton);
        await reagir();
        await appuyer(banc, faux ? remplacer[bouton] : bouton);
        if (reponse && !(await lire(reponse))) {
          return decrire(`${reponse} not seen ${delai} ms after press ${rangBouton + 1}`);
        }
        if (faux) break;
      }
    } else if (cle === 'tenir') {
      await reagir();
      pourQui(banc, valeur).appuyer(valeur);
    } else if (cle === 'relacher') {
      pourQui(banc, valeur).relacher(valeur);
    } else if (cle === 'regler') {
      for (const [nom, mesure] of Object.entries(valeur)) {
        pourQui(banc, nom).regler(nom, mesure);
      }
    } else if (cle === 'declencher') {
      page.declencher(valeur);
    } else if (cle === 'attendre') {
      await dormir(valeur);
    } else if (cle === 'led') {
      if (!(await attendreQue(() => couleurLed(page.lireLed()) === valeur))) {
        return decrire(`the LED is ${couleurLed(page.lireLed())} after ${delai} ms`);
      }
    } else if (cle === 'signal') {
      const lignes = () => page.lireBroches().signaux.map(decrireSignal);
      if (!(await attendreQue(() => lignes().some((ligne) => ligne.startsWith(valeur))))) {
        return decrire(`the panel shows ${JSON.stringify(lignes())} after ${delai} ms`);
      }
    } else if (cle === 'fichier') {
      const texte = () => new TextDecoder().decode(page.stockage.contenu());
      if (!(await attendreQue(() => texte().includes(valeur)))) {
        return decrire(`the file holds ${JSON.stringify(texte().slice(-200))} after ${delai} ms`);
      }
    } else if (cle === 'debrancher' || cle === 'brancher') {
      kit.brancher(valeur, cle === 'brancher');
    } else if (cle === 'anneau') {
      const couleurs = () => {
        const anneau = kit.modules().find((m) => m.anneau)?.anneau;
        if (!anneau) return [];
        return Array.from({ length: anneau.pixels.length / 3 }, (_, i) =>
          couleurPixel(anneau.pixels.slice(3 * i, 3 * i + 3)),
        );
      };
      const vue = (liste) => {
        if (liste.length === 0) return false;
        if (valeur === 'allumee') return liste.some((c) => c !== 'eteinte');
        if (!Array.isArray(valeur)) return liste.every((c) => c === valeur);
        return liste.every((c) => valeur.includes(c)) && valeur.every((c) => liste.includes(c));
      };
      if (!(await attendreQue(() => vue(couleurs())))) {
        return decrire(`the ring shows ${couleurs().join()} after ${delai} ms`);
      }
    } else if (cle === 'ecran' && valeur === 'fige') {
      let derniere = regarderImage()?.slice() ?? null;
      let depuis = Date.now();
      const vue = await attendreQue(() => {
        const actuelle = regarderImage();
        if (actuelle && (!derniere || !memeImage(partie(actuelle), partie(derniere)))) {
          derniere = actuelle.slice();
          depuis = Date.now();
        }
        // derniere stays null while the screen is the black one of the start.
        return Date.now() - depuis >= FIGE_MS ? { derniere } : null;
      });
      if (!vue) return decrire(`the screen still changes after ${delai} ms`);
      carte.reference = vue.derniere;
    } else if (cle === 'ecran') {
      const avant = carte.reference;
      const vue = await attendreQue(() => {
        const actuelle = regarderImage();
        if (!actuelle) return null;
        const vues = partie(actuelle);
        const changee = avant ? !memeImage(vues, partie(avant)) : vues.some(Boolean);
        return changee ? actuelle : null;
      });
      if (!vue) return decrire(`the screen did not change in ${delai} ms`);
      carte.reference = vue.slice();
    } else if (cle === 'distance') {
      for (const [nom, metres] of Object.entries(valeur)) {
        const adresse =
          appareils[nom]?.adresse ?? hexDe((pages[nom] ?? suivis[nom].banc.page).adresse);
        banc.air.regler(adresse, metres);
      }
    } else if (cle === 'fin') {
      const fin = await attendreQue(fini);
      if (!fin) return decrire(`the program still runs after ${delai} ms`);
      if (fin.raison !== 'normale') return decrire(`the program ended: ${fin.raison}`);
    }
  }
  return null;
}

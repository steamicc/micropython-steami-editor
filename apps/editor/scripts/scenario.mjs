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
//   { repeter: '  (\\w+)', jusqua: 'À répéter' }
//                              waits for the text jusqua, then presses in turn the buttons
//                              that the group of the pattern names in the console, from the
//                              previous text found to jusqua. With reponse: 'Appui :', it
//                              waits for that text after each press, as a pupil waits for
//                              the program before the next press. With remplacer:
//                              { UP: 'DOWN' }, it presses the button that it gives instead,
//                              and stops after it: a wrong answer
//   { fin: true }              the program ends by itself, without error
// A step that waits fails after `delai` ms (5000 by default), or its own: { texte, delai }.
import { COULEURS_LED, couleurLed, couleurPixel } from '../src/simulateur/peinture.mjs';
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
];
// The options of a step, besides delai.
const OPTIONS = { repeter: ['jusqua', 'remplacer', 'reponse'] };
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
  const options = ['delai', ...(OPTIONS[cle] ?? [])];
  const autres = Object.keys(etape).filter((c) => c !== cle && !options.includes(c));
  if (!cle || autres.length > 0) {
    throw new Error(`a step has one of ${CLES.join(', ')} (and delai): ${JSON.stringify(etape)}`);
  }
  if (cle === 'ecran' && !ECRANS.includes(etape.ecran)) {
    throw new Error(`ecran: ${ECRANS.join(' or ')}: ${JSON.stringify(etape)}`);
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

async function appuyer(page, bouton) {
  page.appuyer(bouton);
  await dormir(APPUI_MS);
  page.relacher(bouton);
}

const memeImage = (a, b) => a.length === b.length && a.every((octet, i) => octet === b[i]);

// banc: { page, texte, messages } of lancerDansWorker. Gives null when the scenario
// passed, or what failed: 'step 3 { texte: "abc" }: not seen in 5000 ms'.
export async function jouer(banc, etapes, { delai: delaiParDefaut = DELAI_MS } = {}) {
  etapes.forEach(cleDe);
  const { page } = banc;
  let lu = 0; // where the console is read from
  let vu = -Infinity; // when the last text was found
  let reference = null; // the image of the previous { ecran } step
  let image = null; // the last image read

  const regarderImage = () => {
    const nouvelle = page.lireImage();
    if (nouvelle) image = nouvelle;
    return image;
  };
  const fini = () => banc.messages.find((m) => m.type === 'fin');

  for (const [rang, etape] of etapes.entries()) {
    const cle = cleDe(etape);
    const valeur = etape[cle];
    const delai = etape.delai ?? delaiParDefaut;
    const decrire = (raison) => `step ${rang + 1} ${JSON.stringify(etape)}: ${raison}`;

    // Waits for condition(); its value, or null after the delay.
    const attendreQue = async (condition) => {
      const limite = Date.now() + delai;
      for (;;) {
        const resultat = condition();
        if (resultat) return resultat;
        if (Date.now() >= limite) return null;
        await dormir(PAS_MS);
      }
    };

    // Waits for a text after lu, then reads after it; false after the delay.
    const lire = async (texte) => {
      const trouve = await attendreQue(() => {
        const position = banc.texte.indexOf(texte, lu);
        return position >= 0 ? { position } : null;
      });
      if (trouve) {
        lu = trouve.position + texte.length;
        vu = Date.now();
      }
      return Boolean(trouve);
    };

    const reagir = () => dormir(Math.max(0, vu + REACTION_MS - Date.now()));

    if (cle === 'texte') {
      if (!(await lire(valeur))) return decrire(`not seen in ${delai} ms`);
    } else if (cle === 'appuyer') {
      await reagir();
      await appuyer(page, valeur);
    } else if (cle === 'repeter') {
      const { jusqua, remplacer = {}, reponse } = etape;
      const debut = lu;
      if (!(await lire(jusqua))) return decrire(`${jusqua} not seen in ${delai} ms`);
      const zone = banc.texte.slice(debut, lu - jusqua.length);
      const boutons = [...zone.matchAll(new RegExp(valeur, 'g'))].map(([, bouton]) => bouton);
      if (boutons.length === 0) return decrire('no button in the console');
      for (const [rangBouton, bouton] of boutons.entries()) {
        const faux = Object.hasOwn(remplacer, bouton);
        await reagir();
        await appuyer(page, faux ? remplacer[bouton] : bouton);
        if (reponse && !(await lire(reponse))) {
          return decrire(`${reponse} not seen ${delai} ms after press ${rangBouton + 1}`);
        }
        if (faux) break;
      }
    } else if (cle === 'tenir') {
      await reagir();
      page.appuyer(valeur);
    } else if (cle === 'relacher') {
      page.relacher(valeur);
    } else if (cle === 'regler') {
      for (const [capteur, mesure] of Object.entries(valeur)) page.regler(capteur, mesure);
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
      page.brancherJacdac(valeur, cle === 'brancher');
    } else if (cle === 'anneau') {
      const couleurs = () => {
        const anneau = page.lireJacdac().modules.find((m) => m.genre === 'RgbRing')?.anneau;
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
        if (actuelle && (!derniere || !memeImage(actuelle, derniere))) {
          derniere = actuelle.slice();
          depuis = Date.now();
        }
        // derniere stays null while the screen is the black one of the start.
        return Date.now() - depuis >= FIGE_MS ? { derniere } : null;
      });
      if (!vue) return decrire(`the screen still changes after ${delai} ms`);
      reference = vue.derniere;
    } else if (cle === 'ecran') {
      const avant = reference;
      const vue = await attendreQue(() => {
        const actuelle = regarderImage();
        if (!actuelle) return null;
        const changee = avant ? !memeImage(actuelle, avant) : actuelle.some(Boolean);
        return changee ? actuelle : null;
      });
      if (!vue) return decrire(`the screen did not change in ${delai} ms`);
      reference = vue.slice();
    } else if (cle === 'fin') {
      const fin = await attendreQue(fini);
      if (!fin) return decrire(`the program still runs after ${delai} ms`);
      if (fin.raison !== 'normale') return decrire(`the program ended: ${fin.raison}`);
    }
  }
  return null;
}

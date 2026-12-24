// MENU pressed too early. The instruction says at once to press it, but a game forgets the presses
// made before its start screen (wait_for_press()): during the loading, and for half a second after.
// Such a press is kept, then given to the board once the program has drawn something.
const BOUTON = 'MENU';
const REGARD_MS = 50;
// From the first image to the program that reads the buttons.
const APRES_IMAGE_MS = 200;
// A program that draws nothing for so long reads the buttons already.
const SANS_IMAGE_MS = 2000;
// As a short press of a finger.
const APPUI_MS = 100;

// simulateur: the controller (src/simulateur/simulateur.mjs). Gives appuyer(nom) and relacher(nom),
// in place of its own, and attendre(): a program has just been given to it.
export function creerPremierAppui(simulateur) {
  let attente = null; // until the program is there: { depart, debut }, of its start
  let garde = null; // the press kept: { tenu }
  let regard = null;
  let relachement = null;

  const finirAppui = () => {
    if (relachement === null) return;
    clearTimeout(relachement);
    relachement = null;
    simulateur.relacher(BOUTON);
  };
  const oublier = () => {
    clearTimeout(regard);
    attente = null;
    garde = null;
  };
  const rendre = () => {
    const appui = garde;
    oublier();
    if (!appui) return;
    simulateur.appuyer(BOUTON);
    if (!appui.tenu) relachement = setTimeout(finirAppui, APPUI_MS);
  };
  const regarder = () => {
    const { image } = simulateur;
    const dessine = image !== attente.depart && image.some(Boolean);
    if (dessine) regard = setTimeout(rendre, APRES_IMAGE_MS);
    else if (Date.now() - attente.debut >= SANS_IMAGE_MS) rendre();
    else regard = setTimeout(regarder, REGARD_MS);
  };
  const suivre = () => {
    if (!attente) return;
    if (!simulateur.arretPossible) oublier();
    else if (simulateur.etat === 'execution' && attente.debut === null) {
      // The image is still that of the program before.
      attente = { depart: simulateur.image, debut: Date.now() };
      regarder();
    }
  };
  simulateur.abonner(suivre);

  return {
    attendre() {
      oublier();
      attente = { depart: null, debut: null };
      suivre();
    },
    appuyer(nom) {
      if (nom === BOUTON && attente) {
        garde = { tenu: true };
        return;
      }
      if (nom === BOUTON) finirAppui();
      simulateur.appuyer(nom);
    },
    relacher(nom) {
      if (nom === BOUTON && garde) garde.tenu = false;
      else simulateur.relacher(nom);
    },
  };
}

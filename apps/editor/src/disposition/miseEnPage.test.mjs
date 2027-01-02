import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as regles from './miseEnPage.mjs';

const LARGE = { gauche: true, droite: true };
// The left panel has its room, not the simulator.
const MOYEN = { gauche: true, droite: false };
const ETROIT = { gauche: false, droite: false };
const PREFS = {
  gauche: true,
  droite: true,
  bas: true,
  ongletGauche: 'fichiers',
  ongletBas: 'console',
  tailles: { gauche: 20, bas: 30 },
};
const creer = (libres, prefs = {}) =>
  regles.creerMiseEnPage({ prefs: { ...PREFS, ...prefs }, libres });

test('the tab of the address shows its panel only where it has its room', () => {
  const prefs = { ...PREFS, gauche: false };
  const large = regles.creerMiseEnPage({ prefs, libres: LARGE, ongletGauche: 'exemples' });
  assert.equal(large.prefs.gauche, true);
  assert.equal(large.prefs.ongletGauche, 'exemples');
  const etroit = regles.creerMiseEnPage({ prefs, libres: ETROIT, ongletGauche: 'exemples' });
  assert.equal(etroit.prefs.gauche, false);
  assert.equal(etroit.prefs.ongletGauche, 'exemples');
  assert.equal(etroit.dessus, null);
});

test('without a tab in the address the preferences are those read', () => {
  assert.equal(regles.creerMiseEnPage({ prefs: PREFS, libres: LARGE }).prefs, PREFS);
});

test('a panel that has its room follows its preference, without moving the focus', () => {
  const cache = regles.basculer(creer(LARGE), 'gauche');
  assert.equal(cache.prefs.gauche, false);
  assert.equal(regles.vueDe(cache).visibles.gauche, false);
  assert.equal(cache.focus, null);
  assert.equal(regles.basculer(cache, 'gauche').prefs.gauche, true);
});

test('a panel without its room opens over the code and keeps its preference', () => {
  const depart = creer(ETROIT, { gauche: false });
  const ouvert = regles.basculer(depart, 'gauche');
  assert.equal(ouvert.prefs, depart.prefs);
  assert.equal(ouvert.dessus, 'gauche');
  assert.equal(regles.vueDe(ouvert).visibles.gauche, true);
  assert.deepEqual(ouvert.focus, { cible: 'dessus' });
  const ferme = regles.basculer(ouvert, 'gauche');
  assert.equal(ferme.dessus, null);
  assert.deepEqual(ferme.focus, { cible: 'bascule', panneau: 'gauche' });
  assert.equal(ferme.prefs, depart.prefs);
});

test('the simulator is on the right of the code, and its button hides it', () => {
  const depart = creer(LARGE);
  assert.equal(regles.vueDe(depart).places.droite, 'cote');
  assert.equal(regles.vueDe(depart).visibles.droite, true);
  assert.deepEqual(regles.vueDe(depart).ongletsBas, ['console', 'courbes', 'modules', 'analyseur']);
  const cache = regles.basculer(depart, 'droite');
  assert.equal(cache.prefs.droite, false);
  assert.equal(regles.vueDe(cache).places.droite, 'masque');
  assert.equal(regles.vueDe(cache).visibles.droite, false);
  assert.equal(regles.vueDe(regles.montrer(cache, 'droite')).visibles.droite, true);
});

test('without its room the simulator is the first tab at the bottom, never over the code', () => {
  for (const libres of [ETROIT, MOYEN]) {
    const depart = creer(libres, { bas: false });
    assert.equal(regles.vueDe(depart).ongletsBas[0], 'simulateur');
    assert.equal(regles.vueDe(depart).ongletBas, 'console');
    const montre = regles.montrer(depart, 'droite');
    assert.equal(montre.dessus, null);
    assert.equal(regles.vueDe(montre).places.droite, 'masque');
    assert.equal(regles.vueDe(montre).visibles.bas, true);
    assert.equal(regles.vueDe(montre).ongletBas, 'simulateur');
    assert.equal(montre.prefs.droite, depart.prefs.droite);
  }
});

test('the tab of the simulator comes back with the narrow window', () => {
  const etroit = regles.choisirBas(creer(MOYEN), 'simulateur');
  const large = regles.changerLibres(etroit, LARGE);
  assert.equal(regles.vueDe(large).ongletBas, 'console');
  // The tab that shows, clicked again: nothing new.
  assert.equal(regles.choisirBas(large, 'console'), large);
  assert.equal(regles.vueDe(regles.changerLibres(large, MOYEN)).ongletBas, 'simulateur');
});

test('a run in the simulator shows its panel, unless another bottom tab was chosen', () => {
  const depart = creer(MOYEN);
  assert.equal(regles.vueDe(regles.lancer(depart, 'simulateur')).ongletBas, 'simulateur');
  const choisi = regles.choisirBas(depart, 'courbes');
  assert.equal(regles.vueDe(regles.lancer(choisi, 'simulateur')).ongletBas, 'courbes');
  // Hidden at the bottom on a narrow window: reopens without overriding a chosen tab.
  const basCache = creer(MOYEN, { bas: false });
  const rouvert = regles.lancer(basCache, 'simulateur');
  assert.equal(regles.vueDe(rouvert).visibles.bas, true);
  assert.equal(regles.vueDe(rouvert).ongletBas, 'simulateur');
  assert.equal(rouvert.focus, null);
  const courbesCache = regles.basculer(choisi, 'bas');
  const courbesRouvert = regles.lancer(courbesCache, 'simulateur');
  assert.equal(regles.vueDe(courbesRouvert).visibles.bas, true);
  assert.equal(regles.vueDe(courbesRouvert).ongletBas, 'courbes');
  // Beside the code, a hidden or covered simulator panel reopens without stealing focus.
  const large = creer(LARGE, { droite: false });
  const montre = regles.lancer(large, 'simulateur');
  assert.equal(regles.vueDe(montre).visibles.droite, true);
  assert.equal(montre.prefs.droite, true);
  assert.equal(montre.focus, null);
  const agrandi = regles.agrandir(creer(LARGE), true);
  const reduit = regles.lancer(agrandi, 'simulateur');
  assert.equal(regles.vueDe(reduit).agrandi, false);
  assert.equal(regles.vueDe(reduit).visibles.droite, true);
  // Already visible: unchanged.
  const deja = creer(LARGE);
  assert.equal(regles.lancer(deja, 'simulateur'), deja);
});

test('an error reveals the console even if the bottom panel was hidden', () => {
  const depart = regles.choisirBas(creer(MOYEN), 'simulateur');
  const erreur = regles.montrerConsole(depart);
  assert.equal(regles.vueDe(erreur).ongletBas, 'console');
  assert.equal(regles.vueDe(regles.lancer(erreur, 'simulateur')).ongletBas, 'simulateur');
  const courbes = regles.montrerConsole(creer(LARGE, { ongletBas: 'courbes' }));
  assert.equal(regles.vueDe(courbes).ongletBas, 'console');
  const cache = regles.montrerConsole(creer(LARGE, { bas: false, ongletBas: 'courbes' }));
  assert.equal(regles.vueDe(cache).visibles.bas, true);
  assert.equal(regles.vueDe(cache).ongletBas, 'console');
  assert.equal(cache.focus, null);
});

test('input() opens a hidden bottom panel on the console without tearing away an open tab', () => {
  const cache = creer(LARGE, { bas: false, ongletBas: 'courbes' });
  const ouvert = regles.montrerEntree(cache);
  assert.equal(regles.vueDe(ouvert).visibles.bas, true);
  assert.equal(regles.vueDe(ouvert).ongletBas, 'console');
  assert.equal(ouvert.focus, null);
  const simuOuvert = regles.choisirBas(creer(MOYEN), 'simulateur');
  assert.equal(regles.montrerEntree(simuOuvert), simuOuvert);
});

test('a run on the board shows the console in place of the simulated board and reopens if hidden', () => {
  const depart = regles.choisirBas(creer(MOYEN), 'simulateur');
  const lance = regles.lancer(depart, 'carte');
  assert.equal(regles.vueDe(lance).ongletBas, 'console');
  assert.equal(regles.vueDe(regles.lancer(lance, 'simulateur')).ongletBas, 'simulateur');
  const courbes = creer(MOYEN, { ongletBas: 'courbes' });
  assert.equal(regles.lancer(courbes, 'carte'), courbes);
  const cache = creer(LARGE, { bas: false, droite: true });
  const rouvert = regles.lancer(cache, 'carte');
  assert.equal(regles.vueDe(rouvert).visibles.bas, true);
  assert.equal(regles.vueDe(rouvert).visibles.droite, true);
  assert.equal(rouvert.focus, null);
});

test('choosing a target reveals the simulator when asked, and keeps the right panel on board', () => {
  const largeCache = creer(LARGE, { droite: false });
  const versSimu = regles.choisirCible(largeCache, 'simulateur');
  assert.equal(regles.vueDe(versSimu).visibles.droite, true);
  assert.equal(versSimu.focus, null);
  // Picking the board on a wide window keeps the right simulator panel open.
  const largeOuvert = creer(LARGE, { droite: true });
  assert.equal(regles.choisirCible(largeOuvert, 'carte'), largeOuvert);
  // Narrow window: picking simulator reveals bottom panel on simulator; picking board switches
  // away from simulator to console without overriding Curves or Analyser.
  const moyenCache = creer(MOYEN, { bas: false, ongletBas: 'console' });
  const moyenSimu = regles.choisirCible(moyenCache, 'simulateur');
  assert.equal(regles.vueDe(moyenSimu).visibles.bas, true);
  assert.equal(regles.vueDe(moyenSimu).ongletBas, 'simulateur');
  const moyenCarte = regles.choisirCible(moyenSimu, 'carte');
  assert.equal(regles.vueDe(moyenCarte).ongletBas, 'console');
  const moyenCourbes = regles.choisirBas(creer(MOYEN), 'courbes');
  assert.equal(regles.choisirCible(moyenCourbes, 'carte'), moyenCourbes);
  assert.equal(regles.choisirCible(moyenCourbes, 'simulateur'), moyenCourbes);
});

test('a panel over the code is forgotten for good once it has its room', () => {
  const ouvert = regles.basculer(creer(ETROIT, { gauche: false }), 'gauche');
  const large = regles.changerLibres(ouvert, LARGE);
  assert.equal(large.dessus, null);
  assert.equal(regles.vueDe(large).visibles.gauche, false);
  assert.equal(regles.changerLibres(large, ETROIT).dessus, null);
});

test('the enlarged panel hides the right one, which shows when asked for', () => {
  const grand = regles.agrandir(creer(LARGE), true);
  assert.equal(regles.vueDe(grand).visibles.droite, false);
  const montre = regles.vueDe(regles.basculer(grand, 'droite'));
  assert.equal(montre.agrandi, false);
  assert.equal(montre.visibles.droite, true);
});

test('the enlarged panel hides the left one, which shows when asked for', () => {
  const grand = regles.agrandir(creer(LARGE), true);
  assert.equal(regles.vueDe(grand).agrandi, true);
  assert.equal(regles.vueDe(grand).visibles.gauche, false);
  const montre = regles.basculer(grand, 'gauche');
  assert.equal(montre.prefs.gauche, true);
  assert.equal(regles.vueDe(montre).agrandi, false);
  assert.equal(regles.vueDe(montre).visibles.gauche, true);
});

test('the bottom panel hidden while enlarged comes back at its size', () => {
  const cache = regles.basculer(regles.agrandir(creer(LARGE), true), 'bas');
  assert.equal(regles.vueDe(cache).visibles.bas, false);
  const montre = regles.vueDe(regles.basculer(cache, 'bas'));
  assert.equal(montre.visibles.bas, true);
  assert.equal(montre.agrandi, false);
});

test('montrer shows the panel with its tab', () => {
  const large = regles.montrer(creer(LARGE, { gauche: false }), 'gauche', { onglet: 'exemples' });
  assert.equal(large.prefs.gauche, true);
  assert.equal(large.prefs.ongletGauche, 'exemples');
  const etroit = regles.montrer(creer(ETROIT, { gauche: false }), 'gauche', {
    onglet: 'exemples',
  });
  assert.equal(etroit.prefs.gauche, false);
  assert.equal(etroit.prefs.ongletGauche, 'exemples');
  assert.equal(etroit.dessus, 'gauche');
  assert.deepEqual(etroit.focus, { cible: 'dessus' });
});

test('montrer leaves the focus to a panel that places it itself', () => {
  const options = { onglet: 'reference', focus: false };
  const etat = regles.montrer(creer(ETROIT), 'gauche', options);
  assert.equal(etat.dessus, 'gauche');
  assert.equal(etat.focus, null);
});

test('closing moves the focus only when a panel is over the code', () => {
  const depart = creer(LARGE);
  assert.equal(regles.fermerDessus(depart, 'editeur'), depart);
  const ferme = regles.fermerDessus(regles.basculer(creer(ETROIT), 'gauche'), 'apercu');
  assert.equal(ferme.dessus, null);
  assert.equal(ferme.focus.cible, 'apercu');
});

test('Escape closes the panel over the code, or the enlarged one, or nothing', () => {
  const depart = creer(ETROIT);
  assert.equal(regles.echapper(depart), depart);
  const ferme = regles.echapper(regles.basculer(depart, 'gauche'));
  assert.equal(ferme.dessus, null);
  assert.deepEqual(ferme.focus, { cible: 'bascule', panneau: 'gauche' });
  const reduit = regles.echapper(regles.agrandir(depart, true));
  assert.equal(reduit.agrandi, false);
  assert.equal(reduit.focus, null);
});

test('rendreFocus clears the way to the code', () => {
  const ouvert = regles.basculer(creer(ETROIT), 'gauche');
  const rendu = regles.rendreFocus(ouvert, 'editeur');
  assert.equal(rendu.dessus, null);
  assert.deepEqual(rendu.focus, { cible: 'editeur' });
  const grand = regles.rendreFocus(regles.agrandir(creer(LARGE), true), 'editeur');
  assert.equal(grand.agrandi, false);
});

test('a file deleted from the panel over the code leaves it open', () => {
  const rendu = regles.rendreFocus(regles.basculer(creer(ETROIT), 'gauche'), 'onglet');
  assert.equal(rendu.dessus, 'gauche');
  assert.deepEqual(rendu.focus, { cible: 'dessus' });
  assert.deepEqual(regles.rendreFocus(creer(LARGE), 'onglet').focus, { cible: 'onglet' });
});

test('degagerCode ends what hides the code, and leaves the focus otherwise', () => {
  assert.equal(regles.degagerCode(regles.agrandir(creer(LARGE), true)).agrandi, false);
  const ferme = regles.degagerCode(regles.basculer(creer(ETROIT), 'gauche'));
  assert.equal(ferme.dessus, null);
  assert.equal(ferme.focus.cible, 'editeur');
  const depart = creer(LARGE);
  assert.equal(regles.degagerCode(depart), depart);
});

test('a tab chosen keeps the panels as they are', () => {
  const depart = creer(LARGE, { gauche: false, bas: false });
  const gauche = regles.choisirGauche(depart, 'reference');
  assert.equal(gauche.prefs.ongletGauche, 'reference');
  assert.equal(gauche.prefs.gauche, false);
  assert.equal(regles.choisirGauche(gauche, 'reference'), gauche);
  assert.equal(regles.choisirBas(depart, 'console'), depart);
});

test('the same focus asked for twice is another request', () => {
  const un = regles.donnerFocus(creer(LARGE), 'perdu');
  assert.notEqual(regles.donnerFocus(un, 'perdu').focus, un.focus);
});

test('the sizes are kept with the preferences', () => {
  const tailles = { gauche: 25, bas: 40 };
  const etat = regles.changerTailles(creer(LARGE), tailles);
  assert.deepEqual(etat.prefs, { ...PREFS, tailles });
});

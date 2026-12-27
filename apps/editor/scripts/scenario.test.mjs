import assert from 'node:assert/strict';
import test from 'node:test';
import { hexDe } from '../src/simulateur/air.mjs';
import { lirePanneau } from '../src/simulateur/extensions/controle.mjs';
import { refusDe, textesMontres } from '../src/simulateur/extensions/panneau.mjs';
import { cleDe, groupe, jouer, normaliser } from './scenario.mjs';

// A banc whose program is played by the test: ecrire() prints, finir() ends it.
let adresses = 0;
function fauxBanc() {
  const adresse = Uint8Array.of(0xc0, 0, 0, 0, 0, ++adresses);
  const distances = {};
  const appuis = [];
  const reglages = {};
  const modules = {};
  let led = { rouge: false, vert: false, bleu: false };
  let image = new Uint8Array(4);
  let nouvelle = null;
  let fichier = '';
  let pixels = new Array(24).fill(0);
  const branches = [];
  const banc = {
    texte: '',
    messages: [],
    appuis,
    reglages,
    distances,
    air: { regler: (hex, metres) => (distances[hex] = metres) },
    page: {
      adresse,
      appuyer: (nom) => appuis.push(`+${nom}`),
      relacher: (nom) => appuis.push(`-${nom}`),
      regler: (capteur, valeur) => (reglages[capteur] = valeur),
      declencher: (action) => appuis.push(`!${action}`),
      lireLed: () => led,
      stockage: { contenu: () => new TextEncoder().encode(fichier) },
      lireImage() {
        const lue = nouvelle;
        nouvelle = null;
        return lue;
      },
    },
    kit: {
      regler: (cle, valeur) => (modules[cle] = valeur),
      appuyer: (cle) => appuis.push(`kit +${cle}`),
      relacher: (cle) => appuis.push(`kit -${cle}`),
      brancher: (cle, oui) => branches.push(`${oui ? '+' : '-'}${cle}`),
      modules: () => [
        { cle: 'Slider1', anneau: null },
        { cle: 'RgbRing1', anneau: { pixels, luminosite: 26 } },
      ],
    },
    modules,
    ecrire: (texte) => (banc.texte += texte),
    ajouterAuFichier: (texte) => (fichier += texte),
    branches,
    colorer: (liste) => (pixels = liste),
    allumer: (couleurs) => (led = { rouge: false, vert: false, bleu: false, ...couleurs }),
    peindre(octet) {
      image = image.map(() => octet);
      nouvelle = image.slice();
    },
    finir: (raison = 'normale') => banc.messages.push({ type: 'fin', raison }),
  };
  return banc;
}

const plusTard = (ms, faire) => setTimeout(faire, ms);

test('a step has one known key, and may have a delay', () => {
  assert.equal(cleDe({ texte: 'a', delai: 10 }), 'texte');
  assert.throws(() => cleDe({ texte: 'a', led: 'rouge' }), /one of/);
  assert.throws(() => cleDe({ voir: 'a' }), /one of/);
  assert.throws(() => cleDe({}), /one of/);
  assert.throws(() => cleDe({ texte: 'a', jusqua: 'b' }), /one of/);
  assert.throws(() => cleDe({ ecran: 'noir' }), /change or fige/);
  assert.throws(() => cleDe({ repeter: '(UP)' }), /needs jusqua/);
  assert.equal(cleDe({ repeter: '(UP)', jusqua: 'b', remplacer: {} }), 'repeter');
});

test('texts are found in order, each after the previous one', async () => {
  const banc = fauxBanc();
  banc.ecrire('pret\n');
  plusTard(30, () => banc.ecrire('valeur 1\nvaleur 2\n'));
  assert.equal(
    await jouer(banc, [{ texte: 'pret' }, { texte: 'valeur 1' }, { texte: 'valeur 2' }]),
    null,
  );
  assert.match(
    await jouer(banc, [{ texte: 'valeur 2' }, { texte: 'valeur 1', delai: 60 }]),
    /^step 2 \{"texte":"valeur 1","delai":60\}: not seen in 60 ms$/,
  );
});

test('buttons are pressed, held and released; sensors are set; actions start', async () => {
  const banc = fauxBanc();
  const etapes = [
    { appuyer: 'A' },
    { tenir: 'B' },
    { regler: { temperature: 30, humidite: 80 } },
    { relacher: 'B' },
    { declencher: 'secousse' },
  ];
  assert.equal(await jouer(banc, etapes), null);
  assert.deepEqual(banc.appuis, ['+A', '-A', '+B', '-B', '!secousse']);
  assert.deepEqual(banc.reglages, { temperature: 30, humidite: 80 });
});

test('a module of kit A is set and pressed where the kit is, the sensors and the buttons on the page', async () => {
  const banc = fauxBanc();
  const etapes = [
    { regler: { Slider1: 40, temperature: 30, RotaryButton2: -5 } },
    { appuyer: 'KeycapButton1' },
    { appuyer: 'A' },
    { tenir: 'RotaryButton1' },
    { relacher: 'RotaryButton1' },
  ];
  assert.equal(await jouer(banc, etapes), null);
  assert.deepEqual(banc.modules, { Slider1: 40, RotaryButton2: -5 });
  assert.deepEqual(banc.reglages, { temperature: 30 });
  assert.deepEqual(banc.appuis, [
    ...['kit +KeycapButton1', 'kit -KeycapButton1', '+A', '-A'],
    ...['kit +RotaryButton1', 'kit -RotaryButton1'],
  ]);
});

test('the LED and the screen are waited for', async () => {
  const banc = fauxBanc();
  plusTard(30, () => banc.allumer({ rouge: true }));
  plusTard(30, () => banc.peindre(3));
  assert.equal(await jouer(banc, [{ led: 'rouge' }, { ecran: 'change' }]), null);
  assert.match(await jouer(banc, [{ led: 'verte', delai: 40 }]), /the LED is rouge after 40 ms/);

  // A second { ecran } step needs another image than the first one.
  const autre = fauxBanc();
  autre.peindre(3);
  plusTard(30, () => autre.peindre(3));
  assert.match(
    await jouer(autre, [{ ecran: 'change' }, { ecran: 'change', delai: 80 }]),
    /^step 2 .*did not change in 80 ms/,
  );
  plusTard(30, () => autre.peindre(5));
  assert.equal(await jouer(autre, [{ ecran: 'change' }]), null);
});

test('the file of the USB drive is waited for', async () => {
  const banc = fauxBanc();
  plusTard(20, () => banc.ajouterAuFichier('t;v\n0;21.50\n'));
  assert.equal(await jouer(banc, [{ fichier: '0;21.50' }]), null);
  assert.match(
    await jouer(banc, [{ fichier: '1;', delai: 40 }]),
    /the file holds "t;v\\n0;21.50\\n"/,
  );
});

test('Jacdac modules are unplugged and plugged; the colour of the ring is waited for', async () => {
  const banc = fauxBanc();
  assert.equal(await jouer(banc, [{ debrancher: 'Slider1' }, { brancher: 'Slider1' }]), null);
  assert.deepEqual(banc.branches, ['-Slider1', '+Slider1']);
  plusTard(20, () => banc.colorer(new Array(8).fill([200, 0, 0]).flat()));
  assert.equal(await jouer(banc, [{ anneau: 'rouge' }]), null);
  banc.colorer([0, 0, 0, 0, 255, 0, ...new Array(18).fill(0)]);
  assert.equal(await jouer(banc, [{ anneau: 'allumee' }]), null);
  assert.equal(await jouer(banc, [{ anneau: ['eteinte', 'verte'] }]), null);
  assert.match(await jouer(banc, [{ anneau: ['verte'], delai: 40 }]), /^step 1 /);
  assert.match(
    await jouer(banc, [{ anneau: ['verte', 'rouge', 'eteinte'], delai: 40 }]),
    /^step 1 /,
  );
  assert.throws(() => cleDe({ anneau: ['allumee'] }), /anneau: /);
  assert.match(
    await jouer(banc, [{ anneau: 'verte', delai: 40 }]),
    /^step 1 .*the ring shows eteinte,verte,eteinte,eteinte,eteinte,eteinte,eteinte,eteinte after 40 ms$/,
  );
  assert.throws(() => cleDe({ anneau: 'rose' }), /anneau: /);
});

test('a screen that stops changing is waited for', async () => {
  const banc = fauxBanc();
  let octet = 0;
  const animation = setInterval(() => banc.peindre(++octet), 50);
  setTimeout(() => clearInterval(animation), 300);
  const debut = Date.now();
  assert.equal(await jouer(banc, [{ ecran: 'fige' }]), null);
  assert.ok(Date.now() - debut >= 1200, 'one second after the last image (at 250 ms)');
  // { ecran: 'change' } after it needs another image than the frozen one.
  assert.match(await jouer(banc, [{ ecran: 'fige' }, { ecran: 'change', delai: 60 }]), /step 2/);

  const anime = fauxBanc();
  const toujours = setInterval(() => anime.peindre(++octet % 250), 50);
  try {
    assert.match(
      await jouer(anime, [{ ecran: 'fige', delai: 1500 }]),
      /the screen still changes after 1500 ms/,
    );
  } finally {
    clearInterval(toujours);
  }
});

test('buttons read in the console are pressed again, or others instead', async () => {
  const banc = fauxBanc();
  banc.ecrire('Séquence :\n  UP\n  LEFT\n');
  plusTard(30, () => banc.ecrire('À répéter :\n'));
  const etape = { repeter: '  (\\w+)\n', jusqua: 'À répéter' };
  assert.equal(await jouer(banc, [{ texte: 'Séquence' }, etape]), null);
  assert.deepEqual(banc.appuis, ['+UP', '-UP', '+LEFT', '-LEFT']);

  // A wrong answer stops at the first button replaced.
  const faux = fauxBanc();
  faux.ecrire('Séquence :\n  LEFT\n  UP\n  UP\nÀ répéter :\n');
  assert.equal(await jouer(faux, [{ ...etape, remplacer: { UP: 'DOWN' } }]), null);
  assert.deepEqual(faux.appuis, ['+LEFT', '-LEFT', '+DOWN', '-DOWN']);

  // With reponse, each press waits for the reaction of the program.
  const lent = fauxBanc();
  lent.ecrire('  UP\n  UP\nÀ répéter :\n');
  lent.page.relacher = (nom) => {
    lent.appuis.push(`-${nom}`);
    plusTard(150, () => lent.ecrire(`Appui : ${nom}\n`));
  };
  const avecReponse = { ...etape, reponse: 'Appui :' };
  const presses = [];
  lent.page.appuyer = () => presses.push(lent.texte.match(/Appui/g)?.length ?? 0);
  assert.equal(await jouer(lent, [avecReponse]), null);
  assert.deepEqual(presses, [0, 1], 'the second press after the reaction to the first');
  assert.equal(lent.texte.match(/Appui/g).length, 2);
  const muet = fauxBanc();
  muet.ecrire('  UP\nÀ répéter :\n');
  assert.match(
    await jouer(muet, [{ ...avecReponse, delai: 50 }]),
    /Appui : not seen 50 ms after press 1/,
  );

  // The text is read after the previous step only.
  const deja = fauxBanc();
  deja.ecrire('  UP\nÀ répéter :\n');
  assert.match(
    await jouer(deja, [{ texte: 'À répéter' }, { ...etape, delai: 40 }]),
    /À répéter not seen in 40 ms/,
  );
  const vide = fauxBanc();
  vide.ecrire('À répéter\n');
  assert.match(await jouer(vide, [etape]), /no button in the console/);
});

test('a press waits a reaction time after the text that it answers, not after others', async () => {
  const banc = fauxBanc();
  const quand = [];
  banc.page.appuyer = () => quand.push(Date.now());
  banc.ecrire('pret\n');
  const debut = Date.now();
  assert.equal(await jouer(banc, [{ texte: 'pret' }, { appuyer: 'A' }, { tenir: 'B' }]), null);
  assert.ok(quand[0] - debut >= 290, `the first press, after ${quand[0] - debut} ms`);
  assert.ok(quand[1] - quand[0] < 250, 'the hold, not one more reaction time');
  const sans = fauxBanc();
  sans.page.appuyer = () => quand.push(Date.now());
  const avant = Date.now();
  assert.equal(await jouer(sans, [{ appuyer: 'A' }]), null);
  assert.ok(quand[2] - avant < 50, 'no text: at once');
});

test('the end of the program: by itself, without error', async () => {
  const banc = fauxBanc();
  plusTard(30, () => banc.finir());
  assert.equal(await jouer(banc, [{ fin: true }]), null);
  const erreur = fauxBanc();
  erreur.finir('erreur');
  assert.match(await jouer(erreur, [{ fin: true }]), /ended: erreur/);
  assert.match(await jouer(fauxBanc(), [{ fin: true, delai: 30 }]), /still runs after 30 ms/);
});

test('a wrong step is refused before anything is done', async () => {
  const banc = fauxBanc();
  await assert.rejects(jouer(banc, [{ appuyer: 'A' }, { voir: 'x' }]), /one of/);
});

test('a scenario of several boards: the others by name, each step on one of them', () => {
  assert.deepEqual(normaliser([{ fin: true }]), {
    cartes: {},
    retards: {},
    sans: [],
    etapes: [{ fin: true }],
  });
  const scenario = {
    cartes: { serveur: 'kit-cyber/ch04-serveur' },
    retards: { moi: 2000 },
    sans: ['Relay'],
    etapes: [{ texte: 'a', carte: 'serveur' }, { distance: { serveur: 2 } }],
  };
  assert.deepEqual(normaliser(scenario), scenario);
  assert.throws(() => normaliser({ etapes: [] }), /no step/);
  assert.throws(() => normaliser([]), /no step/);
  assert.throws(() => normaliser({ cartes: { moi: 'a/b' }, etapes: [{ fin: true }] }), /moi/);
  assert.throws(() => normaliser({ cartes: { b: 3 }, etapes: [{ fin: true }] }), /example id/);
  assert.throws(
    () => normaliser({ cartes: {}, etapes: [{ texte: 'a', carte: 'autre' }] }),
    /no board autre/,
  );
  assert.throws(
    () => normaliser({ cartes: { b: 'a/b' }, etapes: [{ distance: { c: 1 } }] }),
    /no board c/,
  );
  assert.throws(
    () => normaliser({ cartes: { b: 'a/b' }, etapes: [{ distance: { b: 20 } }] }),
    /0\.1 to 10/,
  );
  assert.throws(
    () => normaliser({ cartes: {}, retards: { b: 10 }, etapes: [{ fin: true }] }),
    /no board b/,
  );
  assert.throws(() => normaliser({ retards: { moi: 'x' }, etapes: [{ fin: true }] }), /in ms/);
  assert.equal(cleDe({ appuyer: 'A', carte: 'b' }), 'appuyer');
});

test('each board has its own console, and the distance of a pair is set', async () => {
  const moi = fauxBanc();
  const serveur = fauxBanc();
  moi.ecrire('client pret\n');
  plusTard(30, () => serveur.ecrire('serveur pret\nrecu\n'));
  plusTard(30, () => moi.ecrire('envoye\n'));
  assert.equal(
    await jouer({ moi, serveur }, [
      { texte: 'serveur pret', carte: 'serveur' },
      { texte: 'client pret' },
      { appuyer: 'A', carte: 'serveur' },
      { distance: { serveur: 0.5 } },
      { distance: { moi: 3 }, carte: 'serveur' },
      { texte: 'envoye' },
      { texte: 'recu', carte: 'serveur' },
    ]),
    null,
  );
  assert.deepEqual(serveur.appuis, ['+A', '-A']);
  assert.deepEqual(moi.appuis, []);
  assert.deepEqual(moi.distances, { [hexDe(serveur.page.adresse)]: 0.5 });
  assert.deepEqual(serveur.distances, { [hexDe(moi.page.adresse)]: 3 });
  assert.match(
    await jouer({ moi, serveur }, [{ texte: 'client pret', carte: 'serveur', delai: 30 }]),
    /^step 1 .*: not seen in 30 ms$/,
  );
});

test('a group of boards gives the scenario of each one that is tried, the others by role', () => {
  const scenarios = groupe(
    { client: 'k/client', serveur: 'k/serveur', espion: 'k/espion' },
    [
      { texte: 'pret', carte: 'serveur' },
      { appuyer: 'A', carte: 'client' },
      { distance: { serveur: 2 }, carte: 'client' },
    ],
    { client: 1000 },
  )('client', 'serveur');
  assert.deepEqual(Object.keys(scenarios), ['k/client', 'k/serveur']);
  assert.deepEqual(scenarios['k/client'], {
    cartes: { serveur: 'k/serveur', espion: 'k/espion' },
    retards: { moi: 1000 },
    etapes: [{ texte: 'pret', carte: 'serveur' }, { appuyer: 'A' }, { distance: { serveur: 2 } }],
  });
  assert.deepEqual(scenarios['k/serveur'], {
    cartes: { client: 'k/client', espion: 'k/espion' },
    retards: { client: 1000 },
    etapes: [
      { texte: 'pret' },
      { appuyer: 'A', carte: 'client' },
      { distance: { moi: 2 }, carte: 'client' },
    ],
  });
  assert.throws(() => groupe({ a: 'k/a' }, [{ fin: true }])('a'), /names no board/);
  assert.throws(() => groupe({ a: 'k/a' }, [{ fin: true, carte: 'a' }])('b'), /no role b/);
});

test('a board that starts later: a step on it waits for it, its distance is set before', async () => {
  const moi = fauxBanc();
  const tard = fauxBanc();
  let lance = false;
  const promesse = new Promise((resoudre) =>
    plusTard(40, () => {
      lance = true;
      tard.ecrire('pret\n');
      resoudre(tard);
    }),
  );
  assert.equal(
    await jouer(
      { moi, tard: promesse },
      [{ distance: { tard: 4 } }, { texte: 'pret', carte: 'tard', delai: 1000 }],
      { pages: { tard: tard.page } },
    ),
    null,
  );
  assert.ok(lance);
  assert.deepEqual(moi.distances, { [hexDe(tard.page.adresse)]: 4 });
});

// A device as poserAppareil() gives it, that remembers what the pupil does.
function fauxAppareil(adresse) {
  const actions = [];
  const controles = [
    { type: 'curseur', id: 'temperature', nom: 'T', min: -10, max: 50, pas: 0.5 },
    { type: 'bouton', id: 'alerte', nom: 'A' },
    {
      ...{ type: 'groupe', id: 'plus', nom: 'P', ouvert: true },
      contenu: [{ type: 'champ', id: 'message', nom: 'M', bouton: 'Envoyer' }],
    },
    {
      ...{ type: 'groupe', id: 'replie', nom: 'R' },
      contenu: [{ type: 'nombre', id: 'groupe', nom: 'G', min: 0, max: 255 }],
    },
  ];
  return { adresse, actions, appareil: fauxPanneau(controles, (...a) => actions.push(a)) };
}

// The panel of a device, with the real rules (panneau.mjs) but no extension behind it.
function fauxPanneau(description, surAction, messages = () => []) {
  const appareil = {
    controles: lirePanneau(description),
    textes: (id) => textesMontres(appareil.controles, id, messages()),
    refus: (id, valeur) => refusDe(appareil.controles, id, valeur),
    agir(id, valeur) {
      const refus = appareil.refus(id, valeur);
      if (!refus) surAction(id, valeur);
      return refus;
    },
  };
  return appareil;
}

test('a device added beside the board: its panel, its distance', async () => {
  const banc = fauxBanc();
  const pose = fauxAppareil('c0:00:00:00:01:00');
  const demandes = [];
  const ajouter = async (...args) => {
    demandes.push(args);
    return pose;
  };
  const debut = { ajouter: 'thermometre', appareil: 'thermo' };
  const thermo = (etape) => ({ ...etape, appareil: 'thermo' });
  assert.equal(
    await jouer(
      banc,
      [
        debut,
        thermo({ regler: { temperature: 25, message: 'Salut' } }),
        thermo({ appuyer: 'alerte' }),
        { distance: { thermo: 2 } },
      ],
      { ajouter },
    ),
    null,
  );
  assert.deepEqual(demandes, [['thermometre', 'thermo']]);
  assert.deepEqual(pose.actions, [
    ['temperature', 25],
    ['message', 'Salut'],
    ['alerte', null],
  ]);
  assert.deepEqual(banc.distances, { [pose.adresse]: 2 });
  assert.deepEqual([banc.appuis, banc.reglages], [[], {}], 'not the board');

  const refus = (etape) => jouer(banc, [debut, thermo(etape)], { ajouter });
  assert.match(
    await refus({ regler: { pression: 1 } }),
    /^step 2 .*: pression is not in its panel/,
  );
  assert.match(await refus({ regler: { alerte: 1 } }), /alerte is a bouton, that/);
  assert.match(await refus({ appuyer: 'temperature' }), /temperature is a curseur, that/);
  assert.match(await refus({ regler: { temperature: 60 } }), /temperature goes from -10 to 50/);
  assert.match(await refus({ regler: { temperature: 20.2 } }), /temperature goes by steps of 0.5/);
  assert.match(await refus({ regler: { groupe: 5 }, delai: 60 }), /groupe is not shown after 60/);
});

test('what a device shows is waited for, and a control that is not shown yet', async () => {
  const appuis = [];
  let messages = [];
  const appareil = fauxPanneau(
    [
      { type: 'ligne', id: 'etat', texte: 'Recherche' },
      { type: 'bouton', id: 'connecter', nom: 'Se connecter', visible: false },
      { type: 'valeur', id: 't', nom: 'T', valeur: '21,5', unite: '°C', visible: false },
      { type: 'journal', id: 'messages', nom: 'Messages' },
      {
        ...{ type: 'choix', id: 'appareils', nom: 'Appareils', valeur: 'b' },
        liste: [
          { valeur: 'a', nom: 'Un' },
          { valeur: 'b', nom: 'Deux' },
        ],
      },
      {
        ...{ type: 'groupe', id: 'plus', nom: 'Plus' },
        contenu: [{ type: 'ligne', id: 'dedans', texte: 'ici' }],
      },
    ],
    (id) => appuis.push(id),
    () => messages,
  );
  const montrer = (id, champs) => {
    appareil.controles = appareil.controles.map((c) => (c.id === id ? { ...c, ...champs } : c));
  };
  const jouerAvec = (...etapes) =>
    jouer(
      fauxBanc(),
      [
        { ajouter: 'telephone', appareil: 'tel' },
        ...etapes.map((etape) => ({ delai: 60, ...etape, appareil: 'tel' })),
      ],
      { ajouter: async () => ({ adresse: 'c0:00:00:00:01:02', appareil }) },
    );
  assert.equal(await jouerAvec({ montre: { etat: 'Rech', appareils: 'Deux' } }), null);
  assert.match(
    await jouerAvec({ montre: { appareils: 'Un' } }),
    /appareils shows \["Deux"\] after/,
  );
  assert.match(await jouerAvec({ montre: { t: '21,5' } }), /t shows \[\] after 60 ms/);
  assert.match(await jouerAvec({ montre: { dedans: 'ici' } }), /dedans shows \[\]/);
  assert.match(await jouerAvec({ appuyer: 'connecter' }), /connecter is not shown after 60 ms/);
  assert.deepEqual(appuis, []);

  plusTard(30, () => montrer('connecter', { visible: true }));
  plusTard(60, () => montrer('t', { visible: true }));
  plusTard(90, () => (messages = [{ texte: 'un' }, { texte: 'deux' }]));
  assert.equal(
    await jouerAvec(
      { appuyer: 'connecter', delai: 1000 },
      { montre: { t: '21,5 °C', messages: 'deux' }, delai: 1000 },
    ),
    null,
  );
  assert.deepEqual(appuis, ['connecter']);
  assert.throws(() => normaliser([{ montre: { t: '1' } }]), /montre needs appareil/);
});

test('a number in montre is the value itself, not a part of the text', async () => {
  const cadran = { type: 'cadran', id: 'bras', nom: 'Bras', min: 0, max: 180, unite: '°' };
  const appareil = fauxPanneau([{ ...cadran, valeur: 90 }], () => {});
  const montrer = (bras) =>
    jouer(
      fauxBanc(),
      [
        { ajouter: 'servo', appareil: 'servo' },
        { montre: { bras }, appareil: 'servo', delai: 60 },
      ],
      { ajouter: async () => ({ appareil }) },
    );
  assert.equal(await montrer('0°'), null);
  assert.match(await montrer(0), /bras shows \["90°"\] after 60 ms/);
  assert.equal(await montrer(90), null);
});

test('a device is set before a board that starts later', async () => {
  const pose = fauxAppareil('c0:00:00:00:01:01');
  const moi = fauxBanc();
  const promesse = new Promise((resoudre) =>
    plusTard(60, () => {
      moi.ecrire(`${pose.actions.length} action\n`);
      resoudre(moi);
    }),
  );
  const etapes = [
    { ajouter: 'thermometre', appareil: 'thermo' },
    { regler: { temperature: 5 }, appareil: 'thermo' },
    { texte: '1 action' },
  ];
  assert.equal(await jouer({ moi: promesse }, etapes, { ajouter: async () => pose }), null);
});

test('a step on a device: added before, under its own name, and no board', () => {
  const ajouter = { ajouter: 'thermometre', appareil: 'thermo' };
  const regler = { regler: { t: 1 }, appareil: 'thermo' };
  assert.deepEqual(normaliser([ajouter, regler]).etapes, [ajouter, regler]);
  assert.throws(() => normaliser([regler, ajouter]), /no device thermo added before/);
  assert.throws(() => normaliser([{ distance: { thermo: 1 } }, ajouter]), /no board thermo/);
  assert.throws(() => normaliser([ajouter, ajouter]), /thermo is already there/);
  assert.throws(
    () => normaliser({ cartes: { thermo: 'a/b' }, etapes: [ajouter] }),
    /thermo is already there/,
  );
  assert.throws(() => normaliser([{ ajouter: 'thermometre' }]), /needs appareil/);
  assert.throws(() => normaliser([ajouter, { ...regler, carte: 'moi' }]), /on a board or on a/);
  assert.throws(() => normaliser([ajouter, { texte: 'a', appareil: 'thermo' }]), /one of/);
});

test('only some rows of the screen count', async () => {
  // Two bytes a row: the clock is on the last rows.
  const banc = fauxBanc();
  const image = new Uint8Array(480);
  let nouvelle = null;
  banc.page.lireImage = () => {
    const lue = nouvelle;
    nouvelle = null;
    return lue;
  };
  const peindre = (rang, octet) => {
    image[2 * rang] = octet;
    nouvelle = image.slice();
  };
  let secondes = 0;
  const horloge = setInterval(() => peindre(200, ++secondes), 50);
  try {
    const lignes = [0, 186];
    peindre(10, 1);
    assert.equal(await jouer(banc, [{ ecran: 'change', lignes }]), null);
    assert.equal(await jouer(banc, [{ ecran: 'fige', lignes }]), null);
    assert.match(await jouer(banc, [{ ecran: 'fige', delai: 1200 }]), /still changes/);
    const etapes = [{ ecran: 'change' }, { ecran: 'change', lignes, delai: 200 }];
    assert.match(await jouer(banc, etapes), /^step 2 .*did not change/);
    plusTard(100, () => peindre(185, 1));
    assert.equal(await jouer(banc, [etapes[0], { ecran: 'change', lignes }]), null);
  } finally {
    clearInterval(horloge);
  }
  assert.throws(() => cleDe({ ecran: 'change', lignes: [0, 300] }), /of 240/);
  assert.throws(() => cleDe({ ecran: 'change', lignes: [20, 20] }), /of 240/);
  assert.throws(() => cleDe({ ecran: 'change', lignes: [20] }), /of 240/);
});

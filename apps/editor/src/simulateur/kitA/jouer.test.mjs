// A description of kit A played in the page, on its modules (modulesExternes.mjs), with the shared
// memory for real. The test plays the engine.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { creerAppareil } from '../extensions/appareil.mjs';
import { creerBranchementJacdac, fermerPieces, ouvrirPiece } from '../extensions/piece.banc.mjs';
import { creerMemoire } from '../memoire.mjs';
import { creerModulesExternes } from '../modulesExternes.mjs';
import { jouer } from './jouer.mjs';
import { SERVICES_KIT_A } from './servicesKitA.mjs';
import { creerTour } from './tour.mjs';

after(fermerPieces);

const POSITION = 0x101;
const SEUIL = 0x80;
const SONNER = 0x81;

const service = {
  classe: 0x1abcdef0,
  registres: {
    position: { numero: POSITION, format: 'u8', valeur: 7 },
    seuil: { numero: SEUIL, format: 'u8', ecriture: true },
  },
  commandes: { sonner: { numero: SONNER } },
  evenements: { fini: { numero: 3 } },
};

// demarrer: that of the description. appels: what the modules of the page were asked for.
function banc(demarrer, options = {}) {
  const externes = creerModulesExternes({ memoire: creerMemoire() });
  const appels = [];
  for (const nom of ['changer', 'evenement']) {
    const { [nom]: vrai } = externes;
    externes[nom] = (cle, ...reste) => {
      appels.push([nom, ...reste.map((v) => (typeof v === 'number' ? v : [...v]))]);
      vrai(cle, ...reste);
    };
  }
  let changements = 0;
  const description = { interface: 3, nom: 'Essai', branchements: ['jacdac'], demarrer };
  const joue = jouer(description, {
    externes,
    surChangement: () => (changements += 1),
    ...options,
  });
  return {
    ...{ externes, joue, appels },
    get changements() {
      return changements;
    },
    position: () => externes.lire(externes.liste[0].cle, 0, POSITION)?.[0],
    // What the engine says that the program did.
    dire: (genre, code, octets = []) =>
      externes.recevoir({
        ...{ type: 'jacdac', genre, cle: externes.liste[0].cle, service: 0, code },
        ...{ octets: Uint8Array.from(octets), duProgramme: true },
      }),
  };
}

test('the module is in etat() when the call returns', () => {
  const b = banc(({ jacdac }) => {
    const { services } = jacdac.brancher({ produit: 12, services: [service, service] });
    services[1].changer('position', 60);
  });
  const [module] = b.externes.etat();
  assert.equal(module.produit, 12);
  assert.equal(module.branche, true);
  assert.deepEqual(
    module.services.map(({ registres }) => registres.map(([n, octets]) => [n, ...octets])),
    [
      [
        [POSITION, 7],
        [SEUIL, 0],
      ],
      [
        [POSITION, 60],
        [SEUIL, 0],
      ],
    ],
  );
  assert.deepEqual(b.joue.modules, b.externes.liste);
  b.joue.fermer();
  assert.deepEqual([b.joue.modules, b.externes.etat()], [[], []]);
});

test('an error in a description: caught, the module keeps its last values', (t) => {
  const dites = t.mock.method(console, 'error', () => {});
  let s;
  const b = banc(({ jacdac, panneau }) => {
    [s] = jacdac.brancher({ services: [service] }).services;
    panneau.decrire([
      {
        type: 'curseur',
        id: 'c',
        nom: 'c',
        min: 0,
        max: 100,
        action: (v) => s.changer('position', v),
      },
      {
        ...{ type: 'bouton', id: 'b', nom: 'b' },
        action() {
          s.changer('position', 50);
          s.changer('nimporte', 1);
        },
      },
    ]);
    s.surEcriture('seuil', () => s.changer('position', 99));
  });
  b.joue.agir('c', 40);
  assert.equal(b.position(), 40);
  assert.equal(b.joue.arret, null);
  const avant = b.changements;
  assert.equal(b.joue.agir('b', null), null);
  assert.equal(b.position(), 50, 'what came before the error');
  assert.equal(b.changements, avant + 2, 'the panel, then its end');
  assert.match(b.joue.arret.detail, /^Error: registre inconnu, « nimporte »/);
  assert.equal(b.joue.arret.cause, 'erreur');
  assert.equal(dites.mock.callCount(), 1);
  // Neither the pupil, nor the program, nor a timer of its own moves it any more.
  assert.deepEqual([b.joue.refus('c', 30), b.joue.agir('c', 30)], ['arret', 'arret']);
  b.dire('registre', SEUIL, [1]);
  s.changer('position', 31);
  s.envoyer('fini');
  assert.equal(b.position(), 50);
  assert.deepEqual(b.appels, [
    ['changer', 0, POSITION, [40]],
    ['changer', 0, POSITION, [50]],
  ]);
  assert.equal(dites.mock.callCount(), 1);

  // Anything may be thrown.
  for (const [rien, detail] of [
    [null, 'null'],
    ['oh', 'oh'],
  ]) {
    const { joue } = banc(() => {
      throw rien;
    });
    assert.equal(joue.arret.detail, detail);
  }

  // At its start, without a module; and what the page refuses, as for an extension.
  const vide = banc(() => {
    throw new TypeError('oh');
  });
  assert.equal(vide.joue.arret.detail, 'TypeError: oh');
  assert.deepEqual([vide.joue.modules, vide.externes.liste], [[], []]);
  const deux = banc(({ jacdac }) => [1, 2].map(() => jacdac.brancher({ services: [service] })), {
    emplacement: 'Slider1',
  });
  assert.match(deux.joue.arret.detail, /Slider1 is taken/);
  assert.equal(deux.externes.liste.length, 1);
});

test('the changes of a function leave at its end', () => {
  let agir;
  let s;
  const vus = [];
  const b = banc(({ jacdac, panneau }) => {
    [s] = jacdac.brancher({ services: [service] }).services;
    panneau.decrire([
      { type: 'valeur', id: 'v', nom: 'v' },
      { type: 'bouton', id: 'b', nom: 'b', action: () => agir(panneau) },
    ]);
    s.surEcriture('seuil', (v) => {
      s.changer('position', v);
      panneau.changer('v', { valeur: v });
    });
    s.surCommande('sonner', () => vus.push(s.lire('seuil')));
  });
  const faire = (fn) => {
    agir = fn;
    b.appels.length = 0;
    const avant = b.changements;
    b.joue.agir('b', null);
    return b.changements - avant;
  };
  assert.equal(
    faire((panneau) => {
      s.changer('position', 1);
      s.changer('seuil', 5);
      s.changer('position', 2);
      panneau.changer('v', { valeur: 1 });
      panneau.changer('v', { valeur: 2 });
      assert.deepEqual(b.appels, []);
      assert.equal(s.lire('position'), 2);
    }),
    1,
    'the page is told once',
  );
  // The last one at the end, as from the room of an extension.
  assert.deepEqual(b.appels, [
    ['changer', 0, SEUIL, [5]],
    ['changer', 0, POSITION, [2]],
  ]);
  faire(() => {
    s.changer('position', 3);
    s.envoyer('fini');
    s.changer('position', 4);
  });
  assert.deepEqual(b.appels, [
    ['changer', 0, POSITION, [3]],
    ['evenement', 0, 3, []],
    ['changer', 0, POSITION, [4]],
  ]);
  // The program writes: heard in the call, without the groups of an extension.
  for (const v of [8, 9]) {
    b.dire('registre', SEUIL, [v]);
    assert.deepEqual([b.position(), b.joue.controles[0].valeur], [v, String(v)]);
  }
  b.dire('commande', SONNER);
  assert.deepEqual(vus, [9]);
  // Out of a function: a timer.
  s.changer('position', 11);
  assert.equal(b.position(), 11);
});

test('the panel: what the pupil may do, a button held, a sentence under a control', () => {
  const recus = [];
  const b = banc(({ panneau }) => {
    panneau.decrire([
      { type: 'touche', id: 't', nom: 't', action: (appuye) => recus.push(appuye) },
      {
        ...{ type: 'groupe', id: 'g', nom: 'g', ouvert: true },
        contenu: [
          {
            ...{ type: 'nombre', id: 'n', nom: 'n', min: 0, max: 9 },
            action: (v) => (v > 5 ? 'trop' : undefined),
          },
        ],
      },
    ]);
  });
  const { joue } = b;
  const { controles } = joue;
  assert.equal(joue.agir('n', 12), 'entier');
  assert.equal(joue.agir('nulle-part', 1), 'inconnu');
  assert.equal(joue.agir('t', false), null);
  assert.equal(joue.controles, controles, 'nothing changed');
  for (const oui of [true, true, false, false]) assert.equal(joue.agir('t', oui), null);
  assert.deepEqual(recus, [true, false]);
  joue.agir('n', 6);
  assert.equal(joue.erreur('n'), 'trop');
  joue.agir('n', 5);
  assert.equal(joue.erreur('n'), null);
  assert.equal(joue.controles[1].contenu[0].valeur, 5);
});

test('described again while a button is held: as in the room of an extension', () => {
  const recus = [];
  let decrire;
  const touche = (id, nom = id) => ({
    ...{ type: 'touche', id, nom, action: (appuye) => recus.push([nom, appuye]) },
  });
  const b = banc(({ panneau }) => {
    decrire = panneau.decrire;
    decrire([touche('t'), touche('u')]);
  });
  const { joue } = b;
  joue.agir('t', true);
  joue.agir('u', true);
  recus.length = 0;
  // One is still there, the other one is another control now.
  decrire([touche('t', 'suite'), { type: 'bouton', id: 'u', nom: 'u' }]);
  assert.deepEqual(recus.splice(0), [['u', false]]);
  assert.equal(joue.controles[0].valeur, true);
  assert.equal(joue.agir('t', false), null);
  assert.deepEqual(recus.splice(0), [['suite', false]]);
  assert.equal(joue.arret, null);
});

test('a turn: what a change brings leaves with it; an error in what leaves is said once', () => {
  const dits = [];
  const erreurs = [];
  const tour = creerTour((e) => erreurs.push(e.message));
  tour.jouer(() => {
    tour.noter('un', () => {
      dits.push('un');
      tour.noter('deux', () => dits.push('deux'));
    });
    tour.noter('un', () => dits.push('jamais'));
  });
  assert.deepEqual(dits, ['un', 'deux']);
  assert.equal(
    tour.jouer((a, b) => a + b, 1, 2),
    3,
  );
  tour.jouer(() =>
    tour.noter('trois', () => {
      throw new Error('oh');
    }),
  );
  tour.jouer(() => dits.push('jamais'));
  tour.noter('quatre', () => dits.push('jamais'));
  assert.deepEqual([dits, erreurs], [['un', 'deux'], ['oh']]);
});

// The names of an object of the api, as an author sees them.
const NOMS = `({ jacdac, panneau }) => {
  const module = jacdac.brancher({ services: ['potentiometer'] });
  const noms = (objet) => Object.keys(objet).sort();
  return { jacdac: noms(jacdac), module: noms(module), service: noms(module.services[0]), panneau: noms(panneau) };
}`;

test('what a description may use is what an extension has', async () => {
  let direct;
  banc((api) => (direct = (0, eval)(NOMS)(api)));
  const appareil = creerAppareil({
    ouvrirPiece,
    branchements: {
      jacdac: creerBranchementJacdac({
        externes: creerModulesExternes({ memoire: creerMemoire() }),
      }),
    },
    code: `export default { interface: 3, nom: 'Noms', branchements: ['jacdac'], demarrer(api) {
      const noms = JSON.stringify((${NOMS})(api));
      api.panneau.decrire([{ type: 'ligne', id: 'l', texte: noms }]);
    } };`,
  });
  await appareil.demarree;
  assert.equal(appareil.arret, null);
  const piece = JSON.parse(appareil.controles[0].texte);
  appareil.fermer();
  // The lists of messages: no module of the kit has one.
  assert.deepEqual(
    piece.panneau.filter((nom) => nom !== 'ajouter'),
    direct.panneau,
  );
  assert.deepEqual({ ...piece, panneau: null }, { ...direct, panneau: null });
  assert.ok(Object.values(direct).every((noms) => noms.length > 0));
});

test('the services of kit A are those of the table, line for line', async () => {
  const { default: table } = await import('../extensions/servicesJacdac.json', {
    with: { type: 'json' },
  });
  for (const [nom, [classe, lignes]] of Object.entries(SERVICES_KIT_A)) {
    const [laClasse, lesLignes] = table.services[nom];
    assert.equal(classe, laClasse, nom);
    for (const ligne of lignes) {
      assert.deepEqual(
        ligne,
        lesLignes.find(([, sien]) => sien === ligne[1]),
      );
    }
  }
});

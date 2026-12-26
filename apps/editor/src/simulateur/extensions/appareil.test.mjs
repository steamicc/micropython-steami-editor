// The device of an extension, with the real harness (harnais.js) in a worker of Node.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { setEnvironmentData } from 'node:worker_threads';
import { creerPair } from '../pair.mjs';
import { creerAppareil, MESSAGES_MAX } from './appareil.mjs';
import { ErreurConnexion } from './connexions.mjs';
import { trouver } from './panneau.mjs';
import { brancherRadio, fermerPieces, ouvrirPiece, poserAppareil } from './piece.banc.mjs';

after(fermerPieces);

// An extension waits for the first one: Atomics.wait(). It may say with the second one that it does.
const feu = new Int32Array(new SharedArrayBuffer(8));
setEnvironmentData('feu', feu);

let numero = 0;
async function attendre(condition, message = 'not seen') {
  for (let i = 0; i < 800; i++) {
    if (condition()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail(message);
}

const enExtension = (corps, champs = '') =>
  `export default { interface: 1, nom: 'Essai', ${champs}\n  demarrer({ radio, panneau, programme }) {\n${corps}\n} };`;

function banc(code, options = {}) {
  const nom = `extension-test-${numero++}`;
  const { radio, branchements } = brancherRadio({
    ...{ canal: new BroadcastChannel(nom), adresseCarte: 'c0:00:00:00:00:01' },
  });
  const autre = creerPair({ canal: new BroadcastChannel(nom) });
  const pret = [];
  const appareil = creerAppareil({
    ...{ branchements, code, ouvrirPiece },
    surPret: (dit) => pret.push(dit),
    ...options,
  });
  return {
    ...{ appareil, radio, autre, pret },
    controle: (id) => trouver(appareil.controles, id),
    fermer() {
      appareil.fermer();
      radio.fermer();
      autre.fermer();
    },
  };
}

const arret = async (code, options) => {
  const b = banc(code, options);
  try {
    await attendre(() => b.appareil.etat === 'arret');
    return b.appareil.arret;
  } finally {
    b.fermer();
  }
};

test('a cursor, a field with its error, a list, a line: described, then changed', async () => {
  const b = banc(
    enExtension(
      `panneau.decrire([
        { type: 'curseur', id: 't', nom: 'Température', min: 0, max: 40, valeur: 20,
          action: (v) => panneau.changer('l', { texte: 'reçu ' + v + ' ' + panneau.lire('t') }) },
        { type: 'champ', id: 'm', nom: 'Message', bouton: 'Envoyer',
          action: async (texte) => {
            if (texte === '') return 'Rien';
            panneau.ajouter('j', { envoye: true, texte: texte + panneau.lire('g') + panneau.lire('n') });
          },
          options: [{ type: 'groupe', id: 'g', nom: 'Plus', contenu: [{ type: 'champ', id: 'n', nom: 'Nom' }] }] },
        { type: 'journal', id: 'j', nom: 'Liste' },
        { type: 'ligne', id: 'l' },
      ]);`,
      "utile: { modules: ['x'] },",
    ),
  );
  const { appareil } = b;
  try {
    await attendre(() => appareil.controles.length === 4);
    assert.equal(appareil.etat, 'marche');
    assert.deepEqual(b.pret, [
      {
        ...{ nom: 'Essai', utile: { classes: [], fonctions: [], modules: ['x'] } },
        branchements: ['radio'],
      },
    ]);
    appareil.agir('t', 25);
    assert.equal(b.controle('t').valeur, 25, 'at once');
    await attendre(() => b.controle('l').texte === 'reçu 25 25');

    appareil.agir('m', '');
    await attendre(() => appareil.erreur('m') === 'Rien');
    appareil.agir('g', true);
    appareil.agir('n', 'é');
    appareil.ecrire('m', 'ok');
    assert.equal(appareil.erreur('m'), null, 'forgotten while it is written');
    appareil.agir('m', 'ok');
    await attendre(() => appareil.messages('j').length === 1);
    assert.equal(appareil.messages('j')[0].texte, 'oktrueé');
    await attendre(() => b.controle('m').valeur === '');
    // What is written meanwhile stays.
    appareil.agir('m', 'a');
    appareil.ecrire('m', 'ab');
    await attendre(() => appareil.messages('j').length === 2);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(b.controle('m').valeur, 'ab');
  } finally {
    b.fermer();
  }
});

test('a list to choose in, and a control hidden: the extension reads what the page shows', async () => {
  const b = banc(
    enExtension(`const liste = ['a', 'b'].map((valeur) => ({ valeur, nom: valeur }));
      const montrer = () => panneau.changer('l', { texte: '<' + panneau.lire('c') + '>' });
      panneau.decrire([
        { type: 'choix', id: 'c', nom: 'C', liste, valeur: 'z', action: montrer },
        { type: 'bouton', id: 'plus', nom: 'P', action() {
          panneau.changer('c', { liste: [{ valeur: 'n', nom: 'N' }, ...liste] }); montrer(); } },
        { type: 'bouton', id: 'moins', nom: 'M', action() {
          panneau.changer('c', { liste: [liste[0]] }); montrer();
          panneau.changer('moins', { visible: false }); } },
        { type: 'ligne', id: 'l' },
      ]);
      montrer();`),
  );
  const { appareil } = b;
  const vu = (valeur) => attendre(() => b.controle('l')?.texte === `<${valeur}>`, valeur);
  try {
    await vu('');
    assert.equal(b.controle('c').valeur, '');
    appareil.agir('c', 'b');
    await vu('b');
    appareil.agir('plus', null);
    await attendre(() => b.controle('c').liste.length === 3);
    await vu('b');
    assert.equal(b.controle('c').valeur, 'b');
    appareil.agir('moins', null);
    await vu('');
    assert.equal(b.controle('c').valeur, '');
    await attendre(() => !b.controle('moins').visible);
  } finally {
    b.fermer();
  }
});

test('its settings: the cursors, the numbers and the choices, given back to another one', async () => {
  const code = enExtension(`const action = (id) => (v) => panneau.ajouter('j', { texte: id + v });
    panneau.decrire([
      { type: 'journal', id: 'j', nom: 'J' },
      { type: 'curseur', id: 't', nom: 'T', min: 0, max: 100, action: action('t') },
      { type: 'champ', id: 'nom', nom: 'Nom', bouton: 'Envoyer', options: [
        { type: 'nombre', id: 'n', nom: 'N', min: 0, max: 9, action: action('n') }] },
      { type: 'groupe', id: 'g', nom: 'G', contenu: [
        { type: 'choix', id: 'c', nom: 'C', liste: [{ valeur: 'a', nom: 'A' }, { valeur: 'b', nom: 'B' }],
          valeur: 'a', action: action('c') },
        { type: 'curseur', id: 'u', nom: 'U', min: 0, max: 5, action: action('u') }] },
      { type: 'cadran', id: 'd', nom: 'D', min: 0, max: 5, valeur: 3 },
    ]);`);
  const un = banc(code);
  const autre = banc(code);
  try {
    assert.equal(un.appareil.rendre([['t', 5]]), null, 'not started');
    await Promise.all([un.appareil.demarree, autre.appareil.demarree]);
    assert.deepEqual(un.appareil.reglages(), [
      ['t', 0],
      ['n', 0],
      ['c', 'a'],
      ['u', 0],
    ]);
    un.appareil.agir('t', 60);
    un.appareil.agir('nom', 'Lina');
    un.appareil.agir('g', true);
    un.appareil.agir('c', 'b');
    const reglages = un.appareil.reglages();
    // Those of the group too, folded there; those that have not changed are not told.
    await autre.appareil.rendre(reglages);
    assert.equal(autre.controle('t').valeur, 60);
    assert.deepEqual([autre.controle('c').valeur, autre.controle('nom').valeur], ['b', '']);
    assert.deepEqual(
      autre.appareil.messages('j').map((m) => m.texte),
      ['t60', 'cb'],
    );
    assert.equal(autre.appareil.rendre(reglages), null, 'nothing to change');
    // What is not possible any more.
    const faux = [
      ['absent', 5],
      ['t', 101],
      ['n', 1.5],
      ['c', 'z'],
      ['nom', 'Zoe'],
      ['d', 1],
    ];
    assert.equal(autre.appareil.rendre(faux), null);
    assert.equal(autre.controle('t').valeur, 60);
    assert.equal(autre.appareil.arret, null);
  } finally {
    un.fermer();
    autre.fermer();
  }
});

test('the list keeps the last messages', async () => {
  const b = banc(
    enExtension(`panneau.decrire([{ type: 'journal', id: 'j', nom: 'J' }]);
      for (let i = 0; i < 60; i++) panneau.ajouter('j', { texte: String(i) });`),
  );
  try {
    await attendre(() => b.appareil.messages('j').at(-1)?.texte === '59');
    const liste = b.appareil.messages('j');
    assert.equal(liste.length, MESSAGES_MAX);
    assert.equal(new Set(liste.map((m) => m.cle)).size, MESSAGES_MAX);
  } finally {
    b.fermer();
  }
});

test('the radio: it advertises, hears, and is told when it may not', async () => {
  const b = banc(
    enExtension(`panneau.decrire([{ type: 'journal', id: 'j', nom: 'J' }]);
      const dire = (texte) => panneau.ajouter('j', { texte });
      (async () => {
        await radio.scanner(({ adresse, donnees, rssi, reponse }) =>
          dire([adresse, donnees, rssi, reponse].join(' ')), { reponses: true });
        await radio.annoncer(Uint8Array.of(2, 1, 6)).catch((e) => dire(e.message));
      })();
      setTimeout(async () => {
        await radio.arreterScan();
        await radio.annoncer(Uint8Array.of(2, 1, 6), { intervalle: 20 });
        dire('fini ' + radio.adresse + ' ' + radio.nom + ' ' + radio.adresseCarte);
      }, 800);`),
  );
  const textes = () => b.appareil.messages('j').map((m) => m.texte);
  try {
    b.autre.agir((ble) => ble.annoncer(100_000, Uint8Array.of(1, 9), Uint8Array.of(1, 8), false));
    await attendre(() => textes().some((t) => t.startsWith('La radio écoute')));
    await attendre(() => textes().includes(`${b.autre.adresse} 1,9 -64 false`));
    await attendre(() => textes().includes(`${b.autre.adresse} 1,8 -64 true`));
    const entendus = [];
    b.autre.agir((ble) => ble.annoncer(0, null));
    b.autre.ecouter(({ donnees }) => void entendus.push(donnees?.donnees.join()));
    b.autre.agir((ble) => ble.scanner(0, 30_000, 30_000, false));
    await attendre(() => entendus.includes('2,1,6'));
    assert.ok(textes().includes(`fini ${b.radio.adresse} ${b.radio.nom} c0:00:00:00:00:01`));
    // Stopped, it is silent, and still there.
    b.appareil.fermer();
    await new Promise((r) => setTimeout(r, 100));
    const avant = entendus.length;
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(entendus.length, avant);
  } finally {
    b.fermer();
  }
});

test('the program: what it gives to a function, told again when it changes', async () => {
  const b = banc(
    enExtension(`panneau.decrire([{ type: 'journal', id: 'j', nom: 'J' }]);
      programme.suivreAppel('set_group', (n) => panneau.ajouter('j', { texte: String(n) }));`),
  );
  const donner = (contenu) => b.appareil.programme([{ nom: 'main.py', contenu }]);
  const textes = () => b.appareil.messages('j').map((m) => m.texte);
  try {
    donner('r.set_group(4)');
    await attendre(() => textes().length === 1);
    donner('r.set_group(4)  # le meme');
    donner('r.set_group(x)');
    donner('');
    await attendre(() => textes().length === 3);
    assert.deepEqual(textes(), ['4', 'null', 'undefined']);
  } finally {
    b.fermer();
  }
});

test('an error stops it, with its line: at the start, in a timer, in a promise, in an action', async () => {
  const lire = async (corps) => {
    const { cause, detail, ligne } = await arret(enExtension(corps));
    return [cause, detail, ligne];
  };
  // enExtension() puts the body at the line 3.
  assert.deepEqual(await lire("\nthrow new Error('oh');"), ['erreur', 'Error: oh', 4]);
  assert.deepEqual(await lire("setTimeout(() => {\nthrow new TypeError('plus tard');\n}, 5);"), [
    ...['erreur', 'TypeError: plus tard', 4],
  ]);
  assert.deepEqual(await lire("Promise.reject(new Error('non'));"), ['erreur', 'Error: non', 3]);
  assert.deepEqual(await lire("throw 'texte';"), ['erreur', 'texte', null]);
  assert.deepEqual(await lire("\npanneau.changer('x', {});"), [
    ...['erreur', 'Error: aucun contrôle « x » dans le panneau', 4],
  ]);
  // The answer of the radio comes later: the line is that of the call.
  assert.deepEqual(await lire('radio.scanner(() => {});\nradio.annoncer(new Uint8Array(1));'), [
    ...['erreur', 'Error: La radio écoute : appeler arreterScan() avant annoncer().', 4],
  ]);
});

test('not an extension: no export, another interface, not JavaScript', async () => {
  assert.match((await arret('const a = 1;')).detail, /export default/);
  assert.match(
    (await arret('export default { nom: "A", demarrer() {} }')).detail,
    /interface undefined/,
  );
  assert.match(
    (await arret('export default { interface: 1, demarrer() {} }')).detail,
    /nom manque/,
  );
  const lignes = [];
  const texte = await arret('bonjour tout le monde', {
    ligneDeSyntaxe: async (code) => lignes.push(code),
  });
  assert.match(texte.detail, /SyntaxError/);
  assert.deepEqual(lignes, ['bonjour tout le monde']);
});

test('interface 4 is refused', async () => {
  const { cause, detail } = await arret('export default { interface: 4, nom: "A", demarrer() {} }');
  assert.equal(cause, 'erreur');
  assert.match(
    detail,
    /interface 4 demandée par l’extension, l’éditeur lit les interfaces 1, 2 et 3$/,
  );
});

// An extension of the interface 2 that lists the parts of its api.
const enVersion2 = (champs) =>
  `export default { interface: 2, nom: 'Essai', ${champs} demarrer(api) {
    api.panneau.decrire([{ type: 'ligne', id: 'l', texte: Object.keys(api).sort().join() }]);
  } };`;

test('an extension of interface 1 has the radio, without asking for it', async () => {
  // What it would say of its connections means nothing there.
  for (const champs of ['', "branchements: ['x'],"]) {
    const b = banc(
      enExtension("panneau.decrire([{ type: 'ligne', id: 'l', texte: radio.adresse }]);", champs),
    );
    try {
      await attendre(() => b.appareil.arret || b.controle('l'));
      assert.equal(b.controle('l')?.texte, b.radio.adresse);
      assert.equal(b.appareil.adresse, b.radio.adresse);
      assert.deepEqual(b.pret[0].branchements, ['radio']);
    } finally {
      b.fermer();
    }
  }
});

test('an extension of interface 2 must say its branchements', async () => {
  const { cause, detail } = await arret(enVersion2(''));
  assert.deepEqual(
    [cause, detail],
    ['refus', "branchements manque : ['jacdac'], ['radio'] ou les deux"],
  );
  assert.match((await arret(enVersion2("branchements: 'radio',"))).detail, /une liste/);
  for (const [champs, parties] of [
    ["branchements: ['radio', 'radio'],", 'panneau,programme,radio'],
    ['branchements: [],', 'panneau,programme'],
  ]) {
    const b = banc(enVersion2(champs));
    try {
      await attendre(() => b.appareil.arret || b.controle('l'));
      assert.equal(b.controle('l')?.texte, parties);
    } finally {
      b.fermer();
    }
  }
});

test('a connection that does not exist', async () => {
  for (const nom of ['x', 'toString']) {
    assert.deepEqual(await arret(enVersion2(`branchements: ['radio', '${nom}'],`)), {
      ...{ cause: 'refus', detail: `branchement inconnu, « ${nom} » : radio est possible` },
      ligne: null,
    });
  }
});

// An extension of the interface 3. Its list « j » says what the actions received: dire(text).
const enVersion3 = (corps) => `export default { interface: 3, nom: 'Essai', branchements: [],
  demarrer({ panneau }) {
    const dits = [];
    const dire = (texte) => { dits.push(texte); panneau.changer('l', { texte: dits.join() }); };
    const ligne = { type: 'ligne', id: 'l' };
    ${corps}
} };`;
// Its answers are all there: a round trip, by the button « tour » of these panels.
async function dits(b) {
  const avant = b.controle('l').texte;
  b.appareil.agir('tour', null);
  await attendre(() => b.controle('l').texte !== avant, 'no answer');
  return b
    .controle('l')
    .texte.split(',')
    .filter((texte) => texte !== 'tour');
}
const TOUR = "{ type: 'bouton', id: 'tour', nom: 'Tour', action: () => dire('tour') }";

test('a held button: told once down, once up', async () => {
  const b = banc(
    enVersion3(`panneau.decrire([ligne, ${TOUR}, { type: 'touche', id: 't', nom: 'T', valeur: true,
      action: (appuye) => dire(appuye + '/' + panneau.lire('t')) }]);
      dire('depart ' + panneau.lire('t'));`),
  );
  const { appareil } = b;
  try {
    await attendre(() => b.controle('l')?.texte);
    for (const valeur of [true, true, false, false]) {
      assert.equal(appareil.agir('t', valeur), null);
      assert.equal(b.controle('t').valeur, valeur, 'at once');
    }
    assert.deepEqual(await dits(b), ['depart false', 'true/true', 'false/false']);
  } finally {
    b.fermer();
  }
});

test('described again while held', async () => {
  // suite: the second panel, without its line and its button.
  const essayer = async (suite, gestes) => {
    const b = banc(
      enVersion3(`const action = (appuye) => dire('ancienne ' + appuye);
      const nouvelle = (appuye) => dire('nouvelle ' + appuye);
      const touche = { type: 'touche', id: 't', nom: 'T', action };
      const deux = { type: 'bouton', id: 'deux', nom: 'D', action() {
        panneau.decrire([ligne, ${TOUR}, ${suite}]);
        dire('decrit');
      } };
      panneau.decrire([ligne, ${TOUR}, deux, touche]);`),
    );
    try {
      await attendre(() => b.controle('t'));
      b.appareil.agir('t', true);
      b.appareil.agir('deux', null);
      await attendre(() => !b.controle('deux'));
      await gestes(b);
    } finally {
      b.fermer();
    }
  };
  // The same one, wherever it is now: still held, until it is released.
  const meme = "{ type: 'touche', id: 't', nom: 'Autre', action: nouvelle }";
  for (const suite of [meme, `{ type: 'groupe', id: 'g', nom: 'G', contenu: [${meme}] }`]) {
    await essayer(suite, async (b) => {
      assert.equal(b.controle('t').valeur, true);
      assert.equal(b.appareil.agir('t', false), null);
      assert.deepEqual(await dits(b), ['ancienne true', 'decrit', 'nouvelle false']);
      assert.equal(b.controle('t').valeur, false);
    });
  }
  // Gone, or another control: the former one is told, once.
  await essayer("{ type: 'ligne' }", async (b) => {
    assert.equal(b.appareil.agir('t', false), 'inconnu');
    assert.deepEqual(await dits(b), ['ancienne true', 'ancienne false', 'decrit']);
  });
  await essayer("{ type: 'bouton', id: 't', nom: 'B', action: nouvelle }", async (b) => {
    assert.equal(b.appareil.agir('t', false), 'valeur');
    assert.deepEqual(await dits(b), ['ancienne true', 'ancienne false', 'decrit']);
  });
});

test('held while the panel goes, and comes back: never left pressed', async () => {
  // The press crosses the two panels on its way.
  const b = banc(
    enVersion3(`const feu = process.getBuiltinModule('node:worker_threads').getEnvironmentData('feu');
      const touche = { type: 'touche', id: 't', nom: 'T',
        action: (appuye) => dire(appuye + '/' + panneau.lire('t')) };
      const suite = { type: 'bouton', id: 'suite', nom: 'S', action() {
        Atomics.store(feu, 1, 1);
        Atomics.wait(feu, 0, 0);
        panneau.decrire([ligne, ${TOUR}]);
        panneau.decrire([ligne, ${TOUR}, touche]);
        dire('decrit');
      } };
      panneau.decrire([ligne, ${TOUR}, suite, touche]);`),
  );
  try {
    await attendre(() => b.controle('t'));
    b.appareil.agir('suite', null);
    await attendre(() => Atomics.load(feu, 1) === 1);
    b.appareil.agir('t', true);
    Atomics.store(feu, 0, 1);
    Atomics.notify(feu, 0);
    await attendre(() => b.controle('l').texte.startsWith('decrit'));
    const vus = await dits(b);
    assert.deepEqual(vus, ['decrit', 'true/true', 'false/false']);
    assert.equal(b.controle('t').valeur, false);
  } finally {
    Atomics.store(feu, 0, 1);
    Atomics.notify(feu, 0);
    b.fermer();
    feu.fill(0); // for the next test
  }
});

test('a control of the interface 3 in an extension of the interface 2', async () => {
  for (const [type, champs] of [
    ['leds', "id: 'a', nom: 'A', nombre: 8"],
    ['touche', "id: 'a', nom: 'A'"],
  ]) {
    const { cause, detail, ligne } = await arret(`export default {
  interface: 2, nom: 'Essai', branchements: [],
  demarrer({ panneau }) {
    panneau.decrire([{ type: 'groupe', id: 'g', nom: 'G', contenu: [{ type: '${type}', ${champs} }] }]);
  },
};`);
    assert.equal(cause, 'erreur');
    assert.equal(
      detail,
      `Error: le contrôle « ${type} » demande l’interface 3 : écrire interface: 3`,
    );
    assert.equal(ligne, 4);
  }
});

test('leds: read whole in the extension, and drawn by the page', async () => {
  const b = banc(
    enVersion3(`panneau.decrire([ligne, { type: 'leds', id: 'a', nom: 'A', nombre: 2 }]);
      dire(panneau.lire('a').length);
      panneau.changer('a', { valeur: Uint8Array.of(1, 2, 3, 4, 5, 6) });
      panneau.changer('a', { nombre: 1 });
      dire(panneau.lire('a').length);`),
  );
  try {
    await attendre(() => b.controle('l')?.texte === '0,6');
    assert.deepEqual([...b.controle('a').valeur], [1, 2, 3, 4, 5, 6]);
    assert.equal(b.controle('a').nombre, 1);
  } finally {
    b.fermer();
  }
});

test('demarree comes after demarrer(), even when it is async', async () => {
  const b = banc(`export default { interface: 1, nom: 'Essai', async demarrer({ panneau }) {
    panneau.decrire([{ type: 'ligne', id: 'l' }]);
    await new Promise((r) => setTimeout(r, 200));
    panneau.changer('l', { texte: 'fini' });
  } };`);
  try {
    let demarree = false;
    b.appareil.demarree.then(() => (demarree = true));
    await attendre(() => b.controle('l'));
    assert.ok(!demarree);
    assert.equal(b.appareil.enDemarrage, true);
    await b.appareil.demarree;
    assert.equal(b.appareil.enDemarrage, false);
    assert.equal(b.controle('l').texte, 'fini');
    // Started again, it is another wait.
    b.appareil.relancer();
    assert.equal(b.appareil.enDemarrage, true);
    demarree = false;
    b.appareil.demarree.then(() => (demarree = true));
    await attendre(() => b.controle('l'));
    assert.ok(!demarree);
    await b.appareil.demarree;
  } finally {
    b.fermer();
  }
});

test('the bench gives a device that knows what it follows of the program', async () => {
  // It asks for the call late, its panel being there: the action would come before the answer.
  const code = `export default { interface: 1, nom: 'S', async demarrer({ panneau, programme }) {
    let groupe = 'aucun';
    panneau.decrire([
      { type: 'champ', id: 'texte', nom: 'Texte', action: () => {
        panneau.ajouter('envois', { envoye: true, texte: String(groupe) });
      } },
      { type: 'journal', id: 'envois', nom: 'Envois', vide: 'Rien.' },
    ]);
    await new Promise((resolve) => setTimeout(resolve, 300));
    programme.suivreAppel('set_group', (n) => (groupe = n));
  } };`;
  const { appareil, fermer } = await poserAppareil('essai', {
    ...{ air: 'appareil-pose', adresseCarte: 'x', code },
    fichiers: [{ nom: 'main.py', contenu: 'radio.set_group(4)\n' }],
  });
  try {
    appareil.agir('texte', 'bonjour');
    await attendre(() => appareil.messages('envois').length > 0);
    assert.equal(appareil.messages('envois')[0].texte, '4');
  } finally {
    fermer();
  }
});

test('demarree does not wait for an extension that stops, or that is removed', async () => {
  const stoppee = banc(enExtension("throw new Error('oh');"));
  const retiree = banc(enExtension('return new Promise(() => {});'));
  try {
    await stoppee.appareil.demarree;
    assert.equal(stoppee.appareil.enDemarrage, false);
    assert.equal(stoppee.appareil.etat, 'arret');
    await attendre(() => retiree.appareil.etat === 'marche');
    const { demarree } = retiree.appareil;
    assert.ok(demarree instanceof Promise);
    retiree.appareil.fermer();
    await demarree;
  } finally {
    stoppee.fermer();
    retiree.fermer();
  }
});

test('what the page refuses stops it, with the line of the call', async () => {
  const { cause, detail, ligne } = await arret(
    enExtension("\npanneau.decrire([{ type: 'curseur', id: 'a', nom: 'A' }]);"),
  );
  assert.equal(cause, 'refus');
  assert.match(detail, /« a », min : un nombre est attendu/);
  assert.equal(ligne, 4);
  const trop = await arret(
    enExtension(
      "panneau.decrire([{ type: 'ligne', id: 'l' }]);\nfor (let i = 0; i < 1000; i++) panneau.changer('l', { texte: 'a' });",
    ),
  );
  assert.deepEqual([trop.cause, trop.ligne], ['refus', 4]);
  assert.match(trop.detail, /trop de messages/);
});

test('every request to the radio keeps the line of the author, the longest ways too', async () => {
  // Those where the radio goes from one of its turns to the other come from deeper in the harness.
  // A turn of the loop sends three messages: with those before it, each one is the one too many.
  for (let avant = 0; avant < 3; avant++) {
    const { detail, ligne } = await arret(
      enExtension(`${'panneau.decrire([]); '.repeat(avant)}for (;;) {
        radio.annoncerValeur('a', 1); radio.arreterAnnonce();
      }`),
    );
    assert.match(detail, /trop de messages/);
    assert.equal(ligne, 4, `${avant} messages before`);
  }
  const b = banc(`const envoyer = MessagePort.prototype.postMessage;
    const vus = [];
    MessagePort.prototype.postMessage = function (m) {
      if (m.type === 'radio') vus.push([m.action, m.ligne]);
      envoyer.call(this, m);
    };
    ${enExtension(`panneau.decrire([{ type: 'ligne', id: 'l' }]);
      const taire = () => {};
      radio.ecouterValeurs(taire); radio.annoncerValeur('a', 1); radio.arreterScan().catch(taire);
      radio.ecouterValeurs(taire); radio.arreterAnnonce().catch(taire); radio.annoncerValeur('a', 1);
      radio.arreterScan().catch(taire); radio.ecouterValeurs(taire); radio.arreterAnnonce().catch(taire);
      radio.annoncerValeur('a', 2); radio.connecter('c0:00:00:00:00:09').catch(taire);
      panneau.changer('l', { texte: JSON.stringify(vus) });`)}`);
  try {
    await attendre(() => b.appareil.arret || b.controle('l')?.texte);
    const vus = JSON.parse(b.controle('l').texte);
    assert.ok(vus.some(([action]) => action === 'connecter'));
    assert.deepEqual(
      vus.filter(([, ligne]) => ligne === null),
      [],
    );
  } finally {
    b.fermer();
  }
});

// What the page gets from the room, in order.
function ecouterPiece(recus) {
  return (depart) => {
    const piece = ouvrirPiece(depart);
    piece.port.addEventListener('message', ({ data }) => recus.push(data));
    return piece;
  };
}

// What the page gets after the panel: the changes of a message, or its kind.
const suiteDe = (recus) =>
  recus
    .slice(recus.findIndex((m) => m.type === 'panneau') + 1)
    .filter((m) => !['demarree', 'vivant'].includes(m.type))
    .map(({ type, changements }) =>
      changements ? changements.map((c) => c.id + c.champs.texte).join() : type,
    );
const enExtension2 = (corps) =>
  `export default { interface: 2, nom: 'Essai', branchements: ['radio'],\n  demarrer({ radio, panneau, programme }) {\n${corps}\n} };`;
const LIGNES = `panneau.decrire([...'abc'].map((id) => ({ type: 'ligne', id })).concat({ type: 'journal', id: 'j', nom: 'J' }));`;

test('the changes of a turn leave in one message, before any other one', async () => {
  const recus = [];
  const b = banc(
    enExtension2(`${LIGNES}
      const champs = { texte: '1' };
      panneau.changer('a', champs);
      champs.texte = '2';
      panneau.changer('b', champs);
      panneau.changer('c', { texte: '3' });
      panneau.ajouter('j', { texte: 'x' });
      panneau.changer('a', { texte: '4' });
      panneau.changer('b', { visible: false });
      panneau.changer('a', { visible: false });
      panneau.changer('b', { texte: '5' });
      panneau.changer('a', { texte: '6' });
      setTimeout(() => { panneau.changer('c', { texte: '7' }); radio.arreterScan(); }, 20);`),
    { ouvrirPiece: ecouterPiece(recus) },
  );
  try {
    await attendre(() => recus.some((m) => m.type === 'radio'));
    // A control that changes again keeps its last fields, and the line of the last call.
    assert.deepEqual(suiteDe(recus), ['a1,b2,c3', 'ajouter', 'a6,b5', 'c7', 'radio']);
    const [a] = recus.filter((m) => m.type === 'changer')[1].changements;
    assert.deepEqual([a.champs, a.ligne], [{ texte: '6', visible: false }, 14]);
    assert.deepEqual(
      [...'abc'].map((id) => [b.controle(id).texte, b.controle(id).visible]),
      [
        ['6', false],
        ['5', false],
        ['7', true],
      ],
    );
  } finally {
    b.fermer();
  }
});

test('a dial: read before any change, and changed twice in a turn', async () => {
  const recus = [];
  const b = banc(
    enExtension2(`panneau.decrire([{ type: 'cadran', id: 'a', nom: 'A', min: 10, max: 180 },
        { type: 'ligne', id: 'l' }]);
      const avant = panneau.lire('a');
      panneau.changer('a', { valeur: 90 });
      panneau.changer('a', { repos: true });
      panneau.changer('l', { texte: avant + ' ' + panneau.lire('a') });`),
    { ouvrirPiece: ecouterPiece(recus) },
  );
  try {
    await attendre(() => recus.some((m) => m.type === 'changer'));
    const [{ changements }] = recus.filter((m) => m.type === 'changer');
    assert.deepEqual(changements.find((c) => c.id === 'a').champs, { valeur: 90, repos: true });
    await attendre(() => b.controle('a').repos);
    assert.equal(b.controle('a').valeur, 90);
    assert.equal(b.controle('l').texte, '10 90');
  } finally {
    b.fermer();
  }
});

test('a control that changes more than 64 times in a turn: each one is sent, a loop is stopped', async () => {
  const recus = [];
  const b = banc(
    enExtension2(`${LIGNES}
      for (let i = 0; i <= 66; i++) panneau.changer('a', { texte: String(i) });
      setTimeout(() => {
        for (let i = 100; i < 160; i++) panneau.changer('a', { texte: String(i) });
        panneau.ajouter('j', { texte: 'x' });
      }, 5);`),
    { ouvrirPiece: ecouterPiece(recus) },
  );
  try {
    await attendre(() => recus.some((m) => m.type === 'ajouter'));
    assert.deepEqual(suiteDe(recus), ['a64', 'a65', 'a66', 'a159', 'ajouter']);
  } finally {
    b.fermer();
  }
  for (const boucle of [
    "for (;;) panneau.changer('a', { texte: 'x' });",
    "for (;;) for (const id of 'abc') panneau.changer(id, { texte: 'x' });",
  ]) {
    const { cause, detail, ligne } = await arret(enExtension2(`${LIGNES}\n${boucle}`));
    assert.deepEqual([cause, ligne], ['refus', 4]);
    assert.match(detail, /trop de messages/);
  }
});

test('changes put together show the same as one after the other', async () => {
  // The value chosen leaves with the first list; what is no field is refused.
  const b = banc(
    enExtension2(`const liste = (...noms) => ({ liste: noms.map((valeur) => ({ valeur, nom: valeur })) });
      panneau.decrire([{ type: 'choix', id: 'c', nom: 'C', ...liste('x', 'y'), valeur: 'x' }, { type: 'ligne', id: 'l' }]);
      panneau.changer('c', liste('y'));
      panneau.changer('c', liste('x', 'y'));
      panneau.changer('l', { texte: '<' + panneau.lire('c') + '>' });`),
  );
  try {
    await attendre(() => b.controle('l')?.texte);
    assert.deepEqual([b.controle('l').texte, b.controle('c').valeur], ['<>', '']);
  } finally {
    b.fermer();
  }
  const { cause, detail, ligne } = await arret(
    enExtension2(`${LIGNES}\npanneau.changer('a', { texte: 'A' });\npanneau.changer('a');`),
  );
  assert.deepEqual([cause, ligne], ['refus', 5]);
  assert.match(detail, /un objet est attendu/);
});

test('an extension of the interface 1 shows its changes at once', async () => {
  const recus = [];
  const b = banc(
    enExtension(`${LIGNES}
      panneau.changer('a', { texte: 'Calcul' });
      const feu = process.getBuiltinModule('node:worker_threads').getEnvironmentData('feu');
      Atomics.wait(feu, 0, 0);
      panneau.changer('b', { texte: 'fini' });
      panneau.changer('b', { texte: 'fini2' });`),
    { ouvrirPiece: ecouterPiece(recus) },
  );
  try {
    await attendre(() => b.controle('a')?.texte === 'Calcul', 'shown during the loop');
    assert.equal(b.controle('b').texte, '');
    Atomics.store(feu, 0, 1);
    Atomics.notify(feu, 0);
    await attendre(() => b.controle('b').texte === 'fini2');
    assert.deepEqual(suiteDe(recus), ['aCalcul', 'bfini', 'bfini2']);
  } finally {
    Atomics.store(feu, 0, 1);
    Atomics.notify(feu, 0);
    b.fermer();
  }
});

test('a change refused among others is said with its own line', async () => {
  assert.deepEqual(
    await arret(
      enExtension2(`panneau.decrire([{ type: 'ligne', id: 'a' }, { type: 'ligne', id: 'b' }]);
        panneau.changer('a', { texte: 'A' });
        panneau.changer('b', { texte: 5 });`),
    ),
    {
      ...{ cause: 'refus', detail: '« b », texte : un texte est attendu, pas 5', ligne: 5 },
    },
  );
  const { cause, detail, ligne } = await arret(
    enExtension2(`panneau.decrire([{ type: 'ligne', id: 'a' }, { type: 'ligne', id: 'b' }]);
      panneau.changer('a', { texte: 'A' });
      panneau.changer('b');`),
  );
  assert.deepEqual([cause, ligne], ['refus', 5]);
  assert.match(detail, /panneau.changer : un objet est attendu/);
});

// A connection that does what its messages say, and its part of the harness, made by the extension.
const faux = {
  nom: 'faux',
  verifier: ({ effet }) => ({ effet }),
  ouvrir: () => ({
    ...{ depart: {}, arreter() {}, fermer() {} },
    recevoir({ effet }) {
      if (effet === 'fait') return 0;
      if (effet === 'promis') return Promise.resolve(5);
      return Promise.reject(new ErreurConnexion('Rien ne répond.'));
    },
  }),
};
const avecFaux = (
  corps,
) => `self.steamiBranchements.faux = ({ dire }) => ({ api: { dire }, recevoir() {} });
  export default { interface: 2, nom: 'Faux', branchements: ['faux'], demarrer({ faux, panneau }) {
${corps}
  } };`;

test('what a connection is told has no answer, and a failure stops the device', async () => {
  const recus = [];
  const observee = (depart) => {
    const piece = ouvrirPiece(depart);
    const { port } = piece;
    const envoyer = port.postMessage.bind(port);
    port.postMessage = (m) => {
      recus.push(m.type);
      envoyer(m);
    };
    return piece;
  };
  const options = { branchements: { faux }, ouvrirPiece: observee };
  const b = banc(
    avecFaux(`faux.dire({ effet: 'fait' }); faux.dire({ effet: 'promis' });
      panneau.decrire([{ type: 'ligne', id: 'l' }]);`),
    options,
  );
  try {
    await attendre(() => b.appareil.arret || b.controle('l'));
    await b.appareil.demarree;
    assert.equal(b.appareil.arret, null);
    assert.deepEqual(recus, ['equiper']);
  } finally {
    b.fermer();
  }
  assert.deepEqual(await arret(avecFaux("\nfaux.dire({ effet: 'echec' });"), options), {
    ...{ cause: 'refus', detail: 'Rien ne répond.', ligne: 4 },
  });
});

test('hostile: what is sent before pret stops it, started again too', async () => {
  const avantPret = (message) => `const envoyer = MessagePort.prototype.postMessage;
    MessagePort.prototype.postMessage = function (m) {
      if (m.type === 'pret') envoyer.call(this, ${message});
      envoyer.call(this, m);
    };
    ${enExtension('')}`;
  for (const message of [
    "{ type: 'demarree' }",
    "{ type: 'radio', action: 'arreterScan', n: 1 }",
  ]) {
    const attendu = { cause: 'refus', detail: 'message inattendu', ligne: null };
    assert.deepEqual(await arret(avantPret(message)), attendu, message);
    // Its radio is open already.
    const b = banc(enExtension(''));
    try {
      await b.appareil.demarree;
      b.appareil.relancer(avantPret(message));
      await attendre(() => b.appareil.arret);
      assert.deepEqual(b.appareil.arret, attendu, message);
    } finally {
      b.fermer();
    }
  }
});

test('a flood is stopped on a slow page too: the panel is drawn once for many messages', async () => {
  let dessins = 0;
  const lent = {
    // Each drawing takes longer than the messages allowed meanwhile.
    surChangement() {
      dessins += 1;
      const fin = performance.now() + 25;
      while (performance.now() < fin);
    },
    planifier: (fn) => setTimeout(fn, 16),
    pingMs: 60_000,
  };
  const debut = performance.now();
  const { cause, detail } = await arret(
    enExtension(
      "panneau.decrire([{ type: 'ligne', id: 'l' }]);\nfor (;;) panneau.changer('l', { texte: 'a' });",
    ),
    lent,
  );
  assert.equal(cause, 'refus');
  assert.match(detail, /trop de messages/);
  assert.ok(dessins < 100, `${dessins} drawings`);
  assert.ok(performance.now() - debut < 4000);
});

test('hostile: what would cost the page at each message is refused', async () => {
  // The port of the harness, taken by the extension.
  const vole = (corps) => `
    const envoyer = MessagePort.prototype.postMessage;
    let port;
    MessagePort.prototype.postMessage = function (m) { port = this; envoyer.call(this, m); };
    ${enExtension(`panneau.decrire([]); ${corps}`)}`;
  const pret = await arret(
    vole("envoyer.call(port, { type: 'pret', interface: 1, nom: 'Encore' });"),
  );
  assert.deepEqual([pret.cause, pret.detail], ['refus', 'message inattendu']);
  const suivis = await arret(
    vole("for (let i = 0; i < 11; i++) envoyer.call(port, { type: 'suivre', nom: 'f' + i });"),
  );
  assert.match(suivis.detail, /10 fonctions au plus/);
  const piege = await arret(
    vole("envoyer.call(port, { type: 'panneau', controles: { length: 5, __proto__: null } });"),
  );
  assert.equal(piege.cause, 'refus');
});

test('an endless loop is stopped, at the start and later; one that answers is not', async () => {
  const options = { pingMs: 60 };
  const boucle = { cause: 'boucle', detail: null, ligne: null };
  assert.deepEqual(await arret('while (true);', options), boucle);
  assert.deepEqual(await arret(enExtension('while (true);'), options), boucle);
  assert.deepEqual(
    await arret(enExtension('setTimeout(() => { while (true); }, 100);'), options),
    boucle,
  );
  const b = banc(enExtension(''), options);
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(b.appareil.etat, 'marche');
  b.fermer();
});

test('a room that never opens is given up', async () => {
  const muette = () => ({ port: { postMessage() {} }, fermer() {} });
  const { cause } = await arret('', { ouvrirPiece: muette, ouvertureMs: 20 });
  assert.equal(cause, 'ouverture');
});

test('started again: with another code, its panel new, on the same place of the air', async () => {
  const b = banc(enExtension("throw new Error('oh');"));
  try {
    await attendre(() => b.appareil.etat === 'arret');
    b.appareil.relancer(enExtension("panneau.decrire([{ type: 'ligne', id: 'l', texte: 'ok' }]);"));
    assert.deepEqual([b.appareil.etat, b.appareil.arret], ['demarrage', null]);
    await attendre(() => b.controle('l')?.texte === 'ok');
    b.appareil.relancer();
    assert.deepEqual(b.appareil.controles, []);
    await attendre(() => b.controle('l')?.texte === 'ok');
  } finally {
    b.fermer();
  }
});

// The radio that carries values (radio.annoncerValeur, radio.ecouterValeurs).
const carteDe = (nom, valeur) => {
  const octets = new TextEncoder().encode(nom);
  const donnees = valeur === null ? [] : [valeur.length + 1, 0xff, ...valeur];
  return Uint8Array.of(octets.length + 1, 0x09, ...octets, ...donnees);
};
const JOURNAL = `panneau.decrire([{ type: 'journal', id: 'j', nom: 'J' }]);
  const dire = (...mots) => panneau.ajouter('j', { texte: JSON.stringify(mots) });`;
const journal = (b) => b.appareil.messages('j').map((m) => JSON.parse(m.texte));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

test('values: heard at the first time, when they change, and again after a silence', async () => {
  const b = banc(
    enExtension(`${JOURNAL}
      radio.ecouterValeurs(({ nom, valeur, rssi, deLaCarte }) => dire(nom, valeur, rssi, deLaCarte));`),
  );
  const annoncer = (nom, valeur) =>
    b.autre.agir((ble) => ble.annoncer(20_000, carteDe(nom, valeur), null, false));
  const vu = (n) => attendre(() => journal(b).length === n, `${n}: ${JSON.stringify(journal(b))}`);
  try {
    await attendre(() => b.appareil.etat === 'marche');
    annoncer('CARTE', [0xfb, 0xff]);
    await vu(1);
    await pause(300);
    annoncer('CARTE', [0xfb]); // the same value, in one byte
    await pause(200);
    annoncer('CARTE', [0x02, 0xc3, 0xa9, 0x00]);
    await vu(2);
    annoncer('CARTE', null);
    await vu(3);
    annoncer('CARTE', [0xff, 0xff, 0x01]); // not a value
    await pause(200);
    annoncer('AUTRE', [0x02, 0x00, 0x00]);
    await vu(4);
    // Without a name, or with one that is not a text: nothing.
    b.autre.agir((ble) => ble.annoncer(20_000, Uint8Array.of(2, 0xff, 1), null, false));
    await pause(200);
    b.autre.agir((ble) => ble.annoncer(20_000, Uint8Array.of(2, 0x09, 0xff), null, false));
    await pause(200);
    b.autre.agir((ble) => ble.annoncer(0, null));
    await pause(3100);
    annoncer('AUTRE', [0x02, 0x00, 0x00]);
    await vu(5);
    assert.deepEqual(journal(b), [
      ['CARTE', -5, -64, false],
      ['CARTE', 'é', -64, false],
      ['CARTE', null, -64, false],
      ['AUTRE', '', -64, false],
      ['AUTRE', '', -64, false],
    ]);
    assert.equal(b.appareil.arret, null);
  } finally {
    b.fermer();
  }
});

test('values: heard in a hidden tab too, where the timers of the page are slow', async () => {
  const b = banc(
    enExtension(`${JOURNAL}
      radio.annoncerValeur('S', 1);
      radio.ecouterValeurs(({ valeur }) => dire(valeur));`),
  );
  const { setTimeout: minuterie } = globalThis;
  try {
    await attendre(() => b.appareil.etat === 'marche');
    globalThis.setTimeout = (fn, ms, ...reste) => minuterie(fn, Math.max(ms, 60_000), ...reste);
    b.autre.agir((ble) => ble.annoncer(100_000, carteDe('A', [7]), null, false));
    await new Promise((r) => minuterie(r, 2000));
    assert.deepEqual(journal(b), [[7]]);
  } finally {
    globalThis.setTimeout = minuterie;
    b.fermer();
  }
});

test('values: those of the board of the tab are marked', async () => {
  const nom = `extension-test-${numero++}`;
  const carte = creerPair({ canal: new BroadcastChannel(nom) });
  const { radio, branchements } = brancherRadio({
    ...{ canal: new BroadcastChannel(nom), adresseCarte: carte.adresse },
  });
  const code = enExtension(`${JOURNAL}
    radio.ecouterValeurs(({ nom, deLaCarte }) => dire(nom, deLaCarte));`);
  const appareil = creerAppareil({ branchements, code, ouvrirPiece });
  try {
    carte.agir((ble) => ble.annoncer(20_000, carteDe('X', null), null, false));
    await attendre(() => appareil.messages('j').length === 1);
    assert.equal(appareil.messages('j')[0].texte, '["X",true]');
  } finally {
    for (const x of [appareil, radio, carte]) x.fermer();
  }
});

// What the air sees of the radio of the device: [{ t, annonce, ecoute }], each change.
function observer(radio) {
  const vus = [];
  const agir = radio.agir;
  radio.agir = (fn) =>
    agir((ble) => {
      const resultat = fn(ble);
      const donnees = ble.annonce && [...ble.annonce.adv];
      vus.push({ t: performance.now(), donnees, scanne: ble.scanne });
      return resultat;
    });
  return vus;
}

test('values: announcing and listening alternate alone, and each one stops', async () => {
  const b = banc(
    enExtension(`${JOURNAL}
      const boutons = {
        annoncer: () => radio.annoncerValeur('S', 1),
        ecouter: () => radio.ecouterValeurs(({ valeur }) => dire(valeur)),
        taire: () => radio.arreterAnnonce(),
        finir: () => radio.arreterScan(),
        suite() { let n = 0; setInterval(() => radio.annoncerValeur('S', (n += 1)), 20); },
      };
      panneau.decrire([{ type: 'journal', id: 'j', nom: 'J' },
        ...Object.entries(boutons).map(([id, action]) => ({ type: 'bouton', id, nom: id, action }))]);`),
  );
  const { appareil } = b;
  const vus = observer(b.radio);
  const depuis = async (id, ms) => {
    appareil.agir(id, null);
    await pause(100);
    const debut = vus.length;
    await pause(ms);
    return vus.slice(debut);
  };
  try {
    await attendre(() => appareil.controles.length === 6);
    assert.deepEqual(await depuis('annoncer', 900), [], 'alone: announced without a break');
    assert.deepEqual(vus.at(-1).donnees, [2, 9, 83, 3, 255, 1, 0]);
    const tours = await depuis('ecouter', 2500);
    const ecoutes = tours.filter((e, i) => e.scanne && !tours[i - 1]?.scanne);
    // Turns of 80 to 200 ms: from 6 to 16 cycles, fewer on a loaded machine.
    assert.ok(ecoutes.length >= 4 && ecoutes.length <= 16, `${ecoutes.length} times`);
    assert.ok(tours.every((e) => !(e.donnees && e.scanne)));
    // Values that change all the time do not keep it from listening.
    const presses = await depuis('suite', 2000);
    assert.ok(presses.filter((e, i) => e.scanne && !presses[i - 1]?.scanne).length >= 2);
    b.autre.agir((ble) => ble.annoncer(50_000, carteDe('A', [7]), null, false));
    await attendre(() => journal(b).length === 1);
    appareil.relancer();
    await attendre(() => appareil.controles.length === 6);
    await depuis('ecouter', 0);
    await depuis('annoncer', 400);
    const seule = await depuis('taire', 900);
    assert.deepEqual(seule, [], 'listens without a break');
    assert.deepEqual([vus.at(-1).donnees, vus.at(-1).scanne], [null, true]);
    await depuis('finir', 0);
    assert.equal(vus.at(-1).scanne, false);
    assert.equal(appareil.arret, null);
  } finally {
    b.fermer();
  }
});

test('values: a connection waits for no turn, and the turns go on after it', async () => {
  const b = banc(
    enExtension(`${JOURNAL}
      radio.annoncerValeur('S', 1);
      radio.ecouterValeurs(({ valeur }) => dire(valeur));
      setTimeout(() => radio.connecter('c0:00:00:00:00:09', { delai: 1200 }).catch((e) => dire(e.message)), 400);`),
  );
  const vus = observer(b.radio);
  try {
    await attendre(() => journal(b).length === 1);
    const { t } = vus.at(-1);
    assert.match(journal(b)[0][0], /Pas de réponse/);
    b.autre.agir((ble) => ble.annoncer(50_000, carteDe('A', [7]), null, false));
    await attendre(() => journal(b).length === 2);
    assert.deepEqual(journal(b)[1], [7]);
    await attendre(() => vus.some((e) => e.t > t && e.donnees));
    assert.equal(b.appareil.arret, null);
  } finally {
    b.fermer();
  }
});

test('values: what cannot be announced, and the bytes at the same time, say why', async () => {
  const lire = async (corps) => {
    const { cause, detail, ligne } = await arret(enExtension(corps));
    return [cause, detail, ligne];
  };
  assert.deepEqual(await lire("\nradio.annoncerValeur('S', 40000);"), [
    ...['erreur', 'Error: 40000 ne peut pas être annoncé : de -32768 à 32767.', 4],
  ]);
  const melange =
    'Error: annoncerValeur() et ecouterValeurs() ne vont pas avec annoncer() et scanner() : arrêter les uns (arreterAnnonce(), arreterScan()) avant les autres.';
  for (const corps of [
    "radio.annoncerValeur('S', 1);\nradio.scanner(() => {});",
    "radio.scanner(() => {});\nradio.annoncerValeur('S', 1);",
    'radio.ecouterValeurs(() => {});\nradio.annoncer(new Uint8Array(1));',
    'radio.annoncer(new Uint8Array(1));\nradio.ecouterValeurs(() => {});',
  ]) {
    assert.deepEqual(await lire(corps), ['erreur', melange, 4], corps);
  }
  // One after the other.
  const b = banc(
    enExtension(`${JOURNAL}
      (async () => {
        radio.annoncerValeur('S', 1);
        await radio.arreterAnnonce();
        await radio.scanner(() => {});
        await radio.arreterScan();
        await radio.annoncer(Uint8Array.of(1, 9));
        await radio.arreterAnnonce();
        radio.ecouterValeurs(() => {});
        await radio.arreterScan();
        await radio.annoncer(Uint8Array.of(1, 9));
        await radio.scanner(() => {}).catch(() => dire('refusé'));
        await radio.arreterAnnonce();
        radio.annoncerValeur('S', 2);
        dire('fini');
      })();`),
  );
  try {
    await attendre(() => journal(b).length === 2 || b.appareil.arret);
    assert.deepEqual(journal(b), [['refusé'], ['fini']]);
  } finally {
    b.fermer();
  }
});

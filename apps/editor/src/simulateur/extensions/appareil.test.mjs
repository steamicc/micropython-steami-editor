// The device of an extension, with the real harness (harnais.js) in a worker of Node.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { creerPair } from '../pair.mjs';
import { creerAppareil, MESSAGES_MAX, trouver } from './appareil.mjs';
import { fermerPieces, ouvrirPiece } from './piece.banc.mjs';

after(fermerPieces);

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
  const radio = creerPair({ canal: new BroadcastChannel(nom) });
  const autre = creerPair({ canal: new BroadcastChannel(nom) });
  const pret = [];
  const appareil = creerAppareil({
    ...{ radio, adresseCarte: 'c0:00:00:00:00:01', code, ouvrirPiece },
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
      { nom: 'Essai', utile: { classes: [], fonctions: [], modules: ['x'] } },
    ]);
    appareil.agir('t', 25);
    assert.equal(b.controle('t').valeur, 25, 'at once');
    await attendre(() => b.controle('l').texte === 'reçu 25 25');

    appareil.agir('m', '', { envoyer: true });
    await attendre(() => appareil.erreur('m') === 'Rien');
    appareil.agir('g', true);
    appareil.agir('n', 'é');
    appareil.ecrire('m', 'ok');
    assert.equal(appareil.erreur('m'), null, 'forgotten while it is written');
    appareil.agir('m', 'ok', { envoyer: true });
    await attendre(() => appareil.messages('j').length === 1);
    assert.equal(appareil.messages('j')[0].texte, 'oktrueé');
    await attendre(() => b.controle('m').valeur === '');
    // What is written meanwhile stays.
    appareil.agir('m', 'a', { envoyer: true });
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
    await attendre(() => textes().includes(`${b.autre.adresse} 1,9 -75 false`));
    await attendre(() => textes().includes(`${b.autre.adresse} 1,8 -75 true`));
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
  const futur = await arret('export default { interface: 2, nom: "A", demarrer() {} }');
  assert.match(futur.detail, /interface 2 demandée par l’extension, l’éditeur a l’interface 1/);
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
  const pret = await arret(vole("envoyer.call(port, { type: 'pret', nom: 'Encore' });"));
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

// The Jacdac modules of an extension: what its author writes (harnais.jacdac.js, in a worker of
// Node), then what the page makes of it (branchements/jacdac.mjs), on the modules of the page.
import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { setEnvironmentData } from 'node:worker_threads';
import { creerModulesExternes } from '../modulesExternes.mjs';
import { creerAppareil } from './appareil.mjs';
import { Refus, lireMessage } from './controle.mjs';
import { EXEMPLES_JACDAC, FORMATS_JACDAC } from './formats.banc.mjs';
import { creerBranchementJacdac, fermerPieces, ouvrirPiece } from './piece.banc.mjs';

const ANGLE = 0x02;
const ACTIF = 0x01;
const SERVO = 0x12fc9103;

const ouverts = [];
afterEach(async () => {
  for (const { fermer } of ouverts.splice(0)) fermer();
  await fermerPieces();
});

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function attendre(condition, message = 'not seen') {
  for (let i = 0; i < 800; i++) {
    if (condition()) return;
    await pause(10);
  }
  assert.fail(typeof message === 'function' ? message() : message);
}

// In an extension: retenir() blocks it, until liberer(); a message sent meanwhile is in its mailbox.
const feu = new Int32Array(new SharedArrayBuffer(4));
setEnvironmentData('feu', feu);
const RETENIR = `const feu = process.getBuiltinModule('node:worker_threads').getEnvironmentData('feu');
  const retenir = () => Atomics.wait(feu, 0, 0);`;
function liberer() {
  Atomics.store(feu, 0, 1);
  Atomics.notify(feu, 0);
}

// dire(...): in a journal, as JSON.
const enExtension = (corps, champs = '') =>
  `export default { interface: 2, nom: 'Essai', branchements: ['jacdac'], ${champs} demarrer({ jacdac, panneau }) {
panneau.decrire([{ type: 'journal', id: 'j', nom: 'J' }, { type: 'bouton', id: 'b', nom: 'B', action: () => agir() }]);
let agir = () => {}; const dire = (...mots) => panneau.ajouter('j', { texte: JSON.stringify(mots) });
${corps}
} };`;
const LIGNE = 4; // of the first line of corps

// horloge: { t }, instead of the time, for the groups of writes.
function banc(corps, { externes, horloge, chargerTable, code = enExtension(corps) } = {}) {
  const lots = [];
  externes ??= creerModulesExternes({
    memoire: { deposerModules: (lot) => lots.push(lot), annulerModules() {} },
  });
  const envoyes = []; // to the extension
  const recus = []; // from it
  const observee = (depart) => {
    const piece = ouvrirPiece(depart);
    const { port } = piece;
    const poster = port.postMessage.bind(port);
    port.postMessage = (m) => {
      envoyes.push(m);
      poster(m);
    };
    port.addEventListener('message', ({ data }) => recus.push(data));
    return piece;
  };
  const branchements = {
    jacdac: creerBranchementJacdac({
      externes,
      ...(chargerTable && { chargerTable }),
      ...(horloge && { maintenant: () => horloge.t }),
    }),
  };
  const appareil = creerAppareil({ branchements, code, ouvrirPiece: observee });
  const b = {
    ...{ externes, appareil, envoyes, recus, lots },
    fermer: appareil.fermer,
    // What the program did, as it leaves for the extension.
    groupes: () => envoyes.filter((m) => m.type === 'groupe'),
    dits: () => appareil.messages('j').map((m) => JSON.parse(m.texte)),
    // What the engine says: the program wrote, or sent a command.
    ecrire: (code, octets, { service = 0, genre = 'registre', duProgramme = true, cle } = {}) =>
      externes.recevoir({
        ...{ type: 'jacdac', cle: cle ?? externes.liste[0].cle, service, genre, code },
        ...{ octets: Uint8Array.from(octets), duProgramme },
      }),
    // The engine has read the batch.
    lire: () => externes.recevoir({ type: 'place', quoi: 'modules' }),
    registre: (numero, service = 0, module = 0) => {
      const { registres } = externes.etat()[module].services[service];
      const lu = registres.find(([n]) => n === numero);
      return lu && Buffer.from(lu[1]).toString('hex');
    },
    async pret() {
      await appareil.demarree;
      assert.equal(appareil.arret, null);
      return b;
    },
    dit: (mots) =>
      attendre(
        () => JSON.stringify(b.dits().at(-1)) === JSON.stringify(mots),
        () => `${JSON.stringify(mots)}: ${JSON.stringify(b.dits())} ${appareil.arret?.detail}`,
      ),
  };
  ouverts.push(b);
  return b;
}
const arret = async (corps, options) => {
  const b = banc(corps, options);
  await attendre(() => b.appareil.arret);
  return b.appareil.arret;
};

const REVIVRE = `const revivre = (v) => Array.isArray(v) ? v.map(revivre) : v?.octets ? Uint8Array.from(v.octets) : v;`;

const enHexa = (v) =>
  Array.isArray(v) ? v.map(enHexa) : v?.octets ? Buffer.from(v.octets).toString('hex') : v;

test('the formats: the bytes of each value, and the value again', async () => {
  // Every format of the table, then the examples with their bytes.
  const essais = [
    ...Object.entries(FORMATS_JACDAC)
      .filter(([format]) => format !== '')
      .map(([format, valeur]) => ({ format, valeur })),
    ...EXEMPLES_JACDAC,
  ];
  const lots = [];
  for (let i = 0; i < essais.length; i += 40) lots.push(essais.slice(i, i + 40));
  const b = banc(`${REVIVRE}
    const module = jacdac.brancher({ services: ${JSON.stringify(lots)}.map((lot) => ({
      classe: 0x10000001,
      registres: Object.fromEntries(lot.map(({ format, valeur }, i) =>
        ['r' + i, { numero: i, format, valeur: revivre(valeur) }])),
    })) });
    const montrer = (v) => v instanceof Uint8Array ? enHexa(v) : Array.isArray(v) ? v.map(montrer) : v;
    const enHexa = (octets) => [...octets].map((o) => o.toString(16).padStart(2, '0')).join('');
    module.services.forEach((s, i) => ${JSON.stringify(lots)}[i].forEach((_, j) => dire(montrer(s.lire('r' + j)))));`);
  await b.pret();
  const { services } = b.externes.etat()[0];
  const octets = services.flatMap(({ registres }) =>
    registres.map(([, o]) => Buffer.from(o).toString('hex')),
  );
  assert.equal(octets.length, essais.length);
  essais.forEach(({ format, valeur, octets: attendus }, i) => {
    if (attendus) assert.equal(octets[i], attendus, `${format} ${valeur}`);
  });
  const lus = b.recus
    .filter((m) => m.type === 'ajouter')
    .map((m) => JSON.parse(m.message.texte)[0]);
  essais.forEach(({ format, valeur }, i) => {
    // The only one that a format does not hold: written as the greatest one.
    const attendu = format === 'i1.15' && valeur === 1 ? 1 - 2 ** -15 : enHexa(valeur);
    assert.deepEqual(lus[i], attendu, format);
  });
});

test('a servo: plugged at once, with the first values of its service', async () => {
  const b = await banc(`
    const module = jacdac.brancher({ produit: 918447378, services: ['servo',
      { service: 'servo', valeurs: { max_angle: 270, angle: 90, instance_name: 'bras' } }] });
    const [un, deux] = module.services;
    dire(un.lire('angle'), un.lire('enabled'), deux.lire('angle'), deux.lire('instance_name'));
    jacdac.brancher({ nom: 'Module Power', services: ['power'], appareils: 2 });`).pret();
  await b.dit([0, false, 90, 'bras']);
  assert.deepEqual(
    b.externes.liste.map((m) => m.nom),
    ['Essai', 'Module Power'],
  );
  const [servo, power] = b.externes.etat();
  assert.deepEqual([servo.produit, power.produit], [918447378, null]);
  assert.deepEqual([servo.appareils.length, power.appareils.length], [1, 2]);
  assert.deepEqual(
    servo.services.map((s) => s.classe),
    [SERVO, SERVO],
  );
  assert.deepEqual(b.registre(ANGLE, 1), '00005a00');
  assert.deepEqual(b.registre(0x111, 1), '00000e01');
  // Optional ones and texts: only those that the extension gives.
  assert.deepEqual([b.registre(0x109, 0), b.registre(0x109, 1)], [undefined, '62726173']);
  assert.equal(b.registre(0x83), undefined);
  // What the program may write.
  const ecrits = servo.services[0].registres.filter((r) => r[2]).map((r) => r[0]);
  assert.deepEqual(
    ecrits.sort((x, y) => x - y),
    [ACTIF, ANGLE, 0x81],
  );
  assert.equal(b.registre(ACTIF, 0, 1), '01', 'allowed, true in the table');
});

test('a service that the table does not have', async () => {
  const b = await banc(`
    const { services: [s] } = jacdac.brancher({ services: [{ classe: 0x1abcdef0, registres: {
      niveau: { numero: 0x101, format: 'u0.16', valeur: 0.5 },
      seuil: { numero: 0x80, format: 'u8', ecriture: true } } }] });
    s.surEcriture('seuil', (v) => dire(v));
    s.changer('niveau', 1);`).pret();
  assert.deepEqual(b.externes.etat()[0].services[0].classe, 0x1abcdef0);
  await attendre(() => b.registre(0x101) === 'ffff');
  b.ecrire(0x80, [7]);
  await b.dit([7]);
});

test('the commands and the events of such a service', async () => {
  const b = await banc(`
    const { services: [s] } = jacdac.brancher({ services: [{ classe: 0x1abcdef0,
      registres: {},
      commandes: { sonner: { numero: 0x80 }, regler: { numero: 0xfff, format: 'u8 u16' } },
      evenements: { fini: { numero: 0 }, touche: { numero: 255, format: 'u8' } } }] });
    s.surCommande('sonner', (v) => dire('sonner', v === undefined));
    s.surCommande('regler', (v) => dire('regler', v));
    agir = () => { s.envoyer('fini'); s.envoyer('touche', 5); };`).pret();
  b.externes.enMarche(true);
  b.ecrire(0x80, [], { genre: 'commande' });
  await b.dit(['sonner', true]);
  b.ecrire(0xfff, [1, 2, 0], { genre: 'commande' });
  await b.dit(['regler', [1, 2]]);
  b.appareil.agir('b', null);
  await attendre(() => b.lots.length === 1);
  b.lire();
  await attendre(() => b.lots.length === 2);
  assert.deepEqual(
    b.lots.flat().map(({ code, octets }) => [code, [...octets]]),
    [
      [0, []],
      [255, [5]],
    ],
  );
});

test('the numbers: 1 is the whole of a fraction, and the bounds of a sentence are accepted', async () => {
  const fractions = ['i1.7', 'i1.15', 'i1.31', 'i1.63', 'u0.8', 'u0.16', 'u0.32', 'u0.64'];
  const autres = [
    'i8',
    'u16',
    'i16.16',
    'u12.20',
    'i22.10',
    'u8.8',
    'i32.32',
    'u32.32',
    'i64',
    'u64',
  ];
  const formats = [...fractions, ...autres];
  const b = await banc(`const formats = ${JSON.stringify(formats)};
    const { services: [s] } = jacdac.brancher({ services: [{ classe: 5, registres: Object.fromEntries(
      formats.map((format, numero) => [format, { numero, format }])) }] });
    const ecrire = (format, valeur) => {
      try { s.changer(format, valeur); return s.lire(format); } catch (e) { return e.message; }
    };
    for (const f of ${JSON.stringify(fractions)}) dire(...[1, 0.99999, Math.cos(0.005)].map((v) => ecrire(f, v)));
    dire(ecrire('i1.15', 1.00001), ecrire('i1.15', -1.1));
    for (const f of formats) {
      const [, min, max] = / de (\\S+) à (\\S+)$/.exec(ecrire(f, 1e30)).map(Number);
      dire(min, ecrire(f, min), max, ecrire(f, max));
    }`).pret();
  const fractionsLues = b.dits().slice(0, fractions.length);
  const [refus, ...bornes] = b.dits().slice(fractions.length);
  fractionsLues.forEach((lues, i) => {
    for (const lue of lues) assert.ok(lue > 0.99 && lue <= 1, `${fractions[i]}: ${lue}`);
  });
  for (const lu of refus) assert.match(lu, /^i1.15 : -?1\.\d+ est hors du format, de -1 à 1$/);
  bornes.forEach(([min, minLu, max, maxLu], i) => {
    assert.equal(minLu, min, formats[i]);
    assert.ok(Math.abs(maxLu - max) < 0.01, `${formats[i]}: ${max}, ${maxLu}`);
  });
});

test('what the program writes: decoded, short or long, and what lire() gives', async () => {
  const b = await banc(`const { services: [s] } = jacdac.brancher({ services: ['servo'] });
    for (const nom of ['angle', 'enabled'])
      s.surEcriture(nom, (v) => dire(nom, v, s.lire(nom)));`).pret();
  b.ecrire(ANGLE, [0, 0x80, 0x2d, 0]);
  await b.dit(['angle', 45.5, 45.5]);
  b.ecrire(ANGLE, [0, 0, 0x5a]);
  await b.dit(['angle', 90, 90]);
  b.ecrire(ANGLE, [0, 0, 0xd3, 0xff, 1, 2]);
  await b.dit(['angle', -45, -45]);
  b.ecrire(ACTIF, []);
  await b.dit(['enabled', false, false]);
  b.ecrire(ACTIF, [2]);
  await b.dit(['enabled', true, true]);
});

test('changer(): nothing is sent for the value that is there already', async () => {
  const b = await banc(`const { services: [s] } = jacdac.brancher({ services: ['servo'] });
    s.surEcriture('angle', (v) => { s.changer('angle', v); dire('ecrit'); });
    s.changer('angle', 0); s.changer('angle', 7); s.changer('angle', 7); s.changer('angle', 8);`).pret();
  const changes = () => b.recus.filter((m) => m.action === 'changer').length;
  assert.equal(changes(), 1);
  assert.equal(b.registre(ANGLE), '00000800');
  b.ecrire(ANGLE, [0, 0, 9, 0]);
  await b.dit(['ecrit']);
  assert.equal(changes(), 1);
});

// The Jacdac messages of the page, after those of brancher(): the changes of one, or its action.
const demandesDe = (b) =>
  b.recus
    .filter((m) => m.type === 'jacdac' || m.type === 'ajouter')
    .map(({ action = 'ajouter', changements }) =>
      changements
        ? changements.map((c) => `${c.service}.${c.numero}=${[...c.octets].join('')}`).join(' ')
        : action,
    );

test('the changes of a turn leave in one message, before any other one', async () => {
  const b = await banc(`const module = jacdac.brancher({
      services: Array(2).fill({ service: 'power', valeurs: { current_draw: 0 } }) });
    const [s, t] = module.services;
    const compter = (...n) => { s.changer('current_draw', n[0]); t.changer('current_draw', n[1]); };
    agir = () => {
      compter(1, 2);
      s.changer('current_draw', 3);
      const lu = s.lire('current_draw');
      s.envoyer('power_status_changed', 1);
      compter(4, 5);
      module.debrancher();
      compter(6, 7);
      module.rebrancher();
      compter(8, 9);
      jacdac.brancher({ services: ['servo'] });
      compter(10, 11);
      dire(lu);
      compter(12, 13);
      setTimeout(() => compter(14, 15));
    };`).pret();
  b.recus.length = 0;
  b.appareil.agir('b', null);
  const derniers = '0.257=140 1.257=150';
  await attendre(
    () => demandesDe(b).at(-1) === derniers,
    () => `${JSON.stringify(demandesDe(b))} ${b.appareil.arret?.detail}`,
  );
  assert.deepEqual(demandesDe(b), [
    // The last value of each one, in the order of these.
    ...['1.257=20 0.257=30', 'evenement', '0.257=40 1.257=50', 'alimenter'],
    ...['0.257=60 1.257=70', 'alimenter', '0.257=80 1.257=90', 'brancher'],
    ...['0.257=100 1.257=110', 'ajouter', '0.257=120 1.257=130', derniers],
  ]);
  assert.deepEqual(b.dits(), [[3]]);
  assert.equal(b.registre(0x101, 1), '0f00');
  // Each change says the line of its own call.
  const [{ changements, ligne }] = b.recus.filter((m) => m.action === 'changer');
  assert.deepEqual([ligne, ...changements.map((c) => c.ligne)], [7, 7, 10]);
});

test('a register changed before a control that is refused: it is changed all the same', async () => {
  const b = banc(`const { services: [s] } = jacdac.brancher({ services: ['servo'] });
    s.changer('angle', 7);
    panneau.changer('b', { nom: 5 });
    s.changer('angle', 8);`);
  await attendre(() => b.appareil.arret);
  const { cause, detail, ligne } = b.appareil.arret;
  assert.deepEqual([cause, ligne], ['refus', LIGNE + 2]);
  assert.match(detail, /un texte est attendu/);
  assert.equal(b.registre(ANGLE), '00000800');
});

test('a control changed before the register, then refused: the register is changed all the same', async () => {
  // Refused at the end of the turn, then before it, by a change that cannot be put with it.
  for (const suite of ['', "panneau.changer('p', { min: 1 });"]) {
    const b = banc(`panneau.decrire([{ type: 'nombre', id: 'p', nom: 'P', min: 0, max: 9 }]);
      const { services: [s] } = jacdac.brancher({ services: ['servo'] });
      panneau.changer('p', { valeur: 1 });
      s.changer('angle', 7);
      panneau.changer('p', { nom: 5 });
      ${suite}`);
    await attendre(() => b.appareil.arret);
    const { cause, ligne } = b.appareil.arret;
    assert.deepEqual([cause, ligne], ['refus', LIGNE + 4], suite);
    assert.equal(b.registre(ANGLE), '00000700', suite);
  }
});

test('several registers changed again in a turn: the program is still heard after it', async () => {
  const b =
    await banc(`const { services: [s, t] } = jacdac.brancher({ services: ['servo', 'servo'] });
    s.surEcriture('angle', (v) => dire(v, s.lire('angle'), t.lire('angle')));
    s.changer('angle', 1); t.changer('angle', 2); s.changer('angle', 3);`).pret();
  assert.deepEqual([b.registre(ANGLE), b.registre(ANGLE, 1)], ['00000300', '00000200']);
  b.ecrire(ANGLE, [0, 0, 9, 0], { service: 1 });
  b.ecrire(ANGLE, [0, 0, 8, 0]);
  await b.dit([8, 8, 9]);
});

test('more changes than a message holds, or than a turn puts together: sent in several', async () => {
  const b = await banc(`const module = jacdac.brancher({ services: Array(5).fill({ classe: 5,
      registres: Object.fromEntries(Array.from({ length: 40 }, (_, numero) =>
        ['r' + numero, { numero, format: 'u8' }])) }) });
    for (const s of module.services) for (let i = 0; i < 40; i++) s.changer('r' + i, 1 + i);
    setTimeout(() => { for (let i = 0; i <= 66; i++) module.services[0].changer('r0', 100 + i); });`).pret();
  const tailles = () =>
    b.recus.filter((m) => m.action === 'changer').map((m) => m.changements.length);
  await attendre(() => b.registre(0) === 'a6');
  assert.deepEqual(tailles(), [128, 72, 1, 1, 1]);
  assert.equal(b.registre(39, 4), '28');
  assert.equal(b.appareil.arret, null);
});

test('an endless loop of changes: stopped at once, at its line', async () => {
  const { cause, detail, ligne } =
    await arret(`const { services: [s] } = jacdac.brancher({ services: ['servo'] });
    for (let i = 0; ; i = (i + 1) % 90) s.changer('angle', i);`);
  assert.deepEqual([cause, ligne], ['refus', LIGNE + 1]);
  assert.match(detail, /trop de messages/);
});

test('after a crossing, the extension ends with what the program will read', async () => {
  const b = await banc(`const { services: [s] } = jacdac.brancher({ services: ['servo'] });
    s.surEcriture('angle', (v) => dire(v, s.lire('angle')));
    agir = () => { s.changer('angle', 7); agir = () => dire('lu', s.lire('angle')); };`).pret();
  b.externes.enMarche(true);
  // Its 7 waits for the engine; meanwhile the program has written 50.
  b.appareil.agir('b', null);
  await attendre(() => b.lots.length === 1);
  b.ecrire(ANGLE, [0, 0, 50, 0]);
  await b.dit([50, 7]);
  b.appareil.agir('b', null);
  await b.dit(['lu', 7]);
  // The engine has read it, then the program writes again.
  b.lire();
  b.ecrire(ANGLE, [0, 0, 60, 0]);
  await b.dit([60, 60]);
});

test('a write that crosses the change of the extension on the way does not hide it', async () => {
  // The extension is busy: it asks for 7 when the write of 50 is already in its mailbox.
  const b = await banc(`${RETENIR}
    const { services: [s] } = jacdac.brancher({ services: ['servo'] });
    s.surEcriture('angle', (v) => dire(v, s.lire('angle')));
    agir = () => { dire('occupe'); retenir(); s.changer('angle', 7); };`).pret();
  Atomics.store(feu, 0, 0);
  b.appareil.agir('b', null);
  await b.dit(['occupe']);
  b.ecrire(ANGLE, [0, 0, 50, 0]);
  assert.equal(b.groupes().length, 1);
  liberer();
  await b.dit([50, 7]);
  await attendre(() => b.registre(ANGLE) === '00000700');
});

test('the writes come in groups, one every 50 ms at most, in the order of the last ones', async () => {
  const horloge = { t: 0 };
  const b = await banc(
    `const { services: [s] } = jacdac.brancher({ services: ['servo'] });
    for (const nom of ['angle', 'enabled']) s.surEcriture(nom, (v) => dire(nom, v));`,
    { horloge },
  ).pret();
  b.ecrire(ACTIF, [1]);
  assert.equal(b.groupes().length, 1, 'the first one leaves at once');
  for (let i = 1; i <= 20; i++) {
    b.ecrire(ACTIF, [1]);
    b.ecrire(ANGLE, [0, 0, i, 0]);
  }
  b.ecrire(ACTIF, [0]);
  horloge.t = 49;
  await b.dit(['enabled', true]);
  assert.equal(b.groupes().length, 1);
  // The timer of the page.
  horloge.t = 50;
  await b.dit(['enabled', false]);
  assert.deepEqual(b.dits(), [
    ['enabled', true],
    ['angle', 20],
    ['enabled', false],
  ]);
  assert.equal(b.groupes().length, 2);
  for (let i = 0; i < 100; i++) {
    horloge.t += 10;
    b.ecrire(ANGLE, [0, 0, i, 0]);
  }
  assert.equal(b.groupes().length, 2 + 20);
});

test('a group leaves with the next message, without waiting for the timers of the page', async () => {
  const horloge = { t: 0 };
  const b = await banc(
    `const { services: [s] } = jacdac.brancher({ services: ['servo'] });
    s.surEcriture('angle', (v) => dire(v));`,
    { horloge },
  ).pret();
  b.ecrire(ANGLE, [0, 0, 1, 0]);
  b.ecrire(ANGLE, [0, 0, 2, 0]);
  assert.equal(b.groupes().length, 1);
  horloge.t = 60;
  b.ecrire(ACTIF, [1]);
  assert.equal(b.groupes().length, 2);
  await b.dit([2]);
  assert.deepEqual(b.dits(), [[1], [2]]);
});

test('the commands: in the same groups as the writes, in their order, none lost', async () => {
  const horloge = { t: 0 };
  const b = await banc(
    `const { services: [s, v] } = jacdac.brancher({ services: ['power', 'vibrationmotor'] });
    s.surEcriture('allowed', (v) => dire('allowed', v));
    s.surCommande('shutdown', (v) => dire('shutdown', v === undefined));
    v.surCommande('vibrate', (o) => dire('vibrate', [...o]));`,
    { horloge },
  ).pret();
  const commande = (code, octets, service) =>
    b.ecrire(code, octets, { genre: 'commande', service });
  commande(0x80, [1, 1], 1);
  assert.equal(b.groupes().length, 1, 'the first one leaves at once');
  b.ecrire(ACTIF, [1]);
  b.ecrire(ACTIF, [0]);
  commande(0x80, [], 0);
  commande(0x80, [], 0);
  b.ecrire(ACTIF, [1]);
  commande(0x80, [5, 255], 1);
  commande(0x99, [], 1);
  assert.equal(b.groupes().length, 1);
  horloge.t = 50;
  await b.dit(['vibrate', [5, 255]]);
  assert.equal(b.groupes().length, 2);
  // Of the writes between two commands, the last one of each register.
  assert.deepEqual(b.dits(), [
    ['vibrate', [1, 1]],
    ['allowed', false],
    ['shutdown', true],
    ['shutdown', true],
    ['allowed', true],
    ['vibrate', [5, 255]],
  ]);
});

// The messages that an extension sends to the page while fn(), called every 10 ms, plays the engine.
async function debitDe(b, ms, fn) {
  const avant = b.recus.length;
  const debut = performance.now();
  let fois = 0;
  while (performance.now() - debut < ms) {
    fn(fois);
    fois += 1;
    await pause(10);
  }
  const secondes = (performance.now() - debut) / 1000;
  return { fois, parSeconde: (b.recus.length - avant) / secondes };
}
const valeursDe = (b) =>
  b.appareil.controles.filter((c) => c.type === 'valeur').map((c) => c.valeur);

test('eight services, two registers for each control: the extension goes on', async () => {
  const b = await banc(`const { services } = jacdac.brancher({ services: Array(8).fill('servo') });
    panneau.decrire(services.map((_, i) => ({ type: 'valeur', id: 'bras' + i, nom: 'Bras' })));
    services.forEach((s, i) => {
      const montrer = () => panneau.changer('bras' + i,
        { valeur: s.lire('enabled') ? s.lire('angle') : 'repos' });
      s.surEcriture('angle', montrer);
      s.surEcriture('enabled', montrer);
    });`).pret();
  const tous = (angle, actif) => {
    for (let service = 0; service < 8; service++) {
      b.ecrire(ANGLE, [0, 0, angle + service, 0], { service });
      b.ecrire(ACTIF, [actif], { service });
    }
  };
  const { parSeconde } = await debitDe(b, 4000, (i) => tous(i % 90, i % 2));
  assert.equal(b.appareil.arret, null);
  assert.ok(parSeconde <= 40, `${parSeconde} messages a second`);
  tous(100, 1);
  await attendre(() => valeursDe(b).join() === '100,101,102,103,104,105,106,107');
});

// 2 s of computation alone on a machine, 13 s on a loaded one: more than the limit of npm test.
const LONG = { timeout: 60_000 };

test(
  'a minute of a program that writes every 10 ms, copied by eight services: it goes on',
  LONG,
  async (t) => {
    const horloge = { t: 0 };
    // The page counts the messages with it; the worker has its own.
    t.mock.method(performance, 'now', () => horloge.t);
    const LU = 0x101;
    const b = await banc(
      `const { services } = jacdac.brancher({
      services: Array(8).fill({ service: 'servo', valeurs: { actual_angle: 0 } }) });
    panneau.decrire(services.map((_, i) => ({ type: 'valeur', id: 'bras' + i, nom: 'Bras' })));
    services.forEach((s, i) => s.surEcriture('angle', (v) => {
      s.changer('actual_angle', v);
      panneau.changer('bras' + i, { valeur: v });
    }));`,
      { horloge },
    ).pret();
    const avant = b.recus.length;
    let groupes = b.groupes().length;
    for (; horloge.t < 60_000 && !b.appareil.arret; horloge.t += 10) {
      const angle = 1 + ((horloge.t / 10) % 90);
      for (let service = 0; service < 8; service++) {
        b.ecrire(ANGLE, [0, 0, angle, 0], { service });
      }
      if (b.groupes().length === groupes) continue;
      // The extension answers within these 10 ms.
      groupes = b.groupes().length;
      const { octets, service } = b.groupes().at(-1).faits.at(-1);
      const voulu = Buffer.from(octets).toString('hex');
      for (let i = 0; i < 1e5 && b.registre(LU, service) !== voulu && !b.appareil.arret; i++) {
        await new Promise(setImmediate);
      }
    }
    assert.equal(b.appareil.arret, null, `stopped after ${horloge.t} ms`);
    assert.ok(groupes > 1000, `${groupes} groups`);
    const parSeconde = (b.recus.length - avant) / 60;
    assert.ok(parSeconde <= 50, `${parSeconde} messages a second`);
    horloge.t += 100;
    b.ecrire(ANGLE, [0, 0, 100, 0], { service: 7 });
    await attendre(() => valeursDe(b)[7] === '100' && b.registre(LU, 7) === '00006400');
  },
);

test(
  '300 commands a second, shown one by one: all heard, and the extension goes on',
  LONG,
  async () => {
    const b =
      await banc(`const { services: [s] } = jacdac.brancher({ services: ['vibrationmotor'] });
    panneau.decrire([{ type: 'valeur', id: 'v', nom: 'V' }]);
    let n = 0;
    s.surCommande('vibrate', () => panneau.changer('v', { valeur: (n += 1) }));`).pret();
    const { fois, parSeconde } = await debitDe(b, 4000, () => {
      for (let i = 0; i < 3; i++) b.ecrire(0x80, [1, 2], { genre: 'commande' });
    });
    assert.equal(b.appareil.arret, null);
    assert.ok(parSeconde <= 40, `${parSeconde} messages a second`);
    await attendre(() => valeursDe(b)[0] === String(3 * fois));
  },
);

test('an event, with its values', async () => {
  const b = banc(`const { services: [s, m] } = jacdac.brancher({ services: ['servo', 'power'] });
    agir = () => {
      s.envoyer('status_code_changed', 1, 2);
      m.envoyer('power_status_changed', 3);
    };`);
  await b.pret();
  b.externes.enMarche(true);
  b.appareil.agir('b', null);
  await attendre(() => b.lots.length === 1);
  b.lire();
  await attendre(() => b.lots.length === 2);
  assert.deepEqual(
    b.lots.flat().map(({ genre, service, code, octets }) => [genre, service, code, [...octets]]),
    [
      ['evenement', 0, 4, [1, 0, 2, 0]],
      ['evenement', 1, 3, [3]],
    ],
  );
});

test('unplugged, then plugged again: the extension is told both, with the first values', async () => {
  const b = await banc(`const module = jacdac.brancher({ services: ['servo'] });
    const [s] = module.services;
    module.surBranchement((oui) => dire(oui, s.lire('angle')));
    s.changer('angle', 7);
    agir = () => { module.debrancher(); agir = () => module.rebrancher(); };`).pret();
  const { cle } = b.externes.liste[0];
  b.externes.brancher(cle, false);
  await b.dit([false, 7]);
  b.externes.brancher(cle, true);
  await b.dit([true, 0]);
  b.ecrire(ANGLE, [0, 0, 9, 0]);
  // By the extension: told too.
  b.appareil.agir('b', null);
  await b.dit([false, 9]);
  assert.equal(b.externes.liste[0].branche, false);
  b.appareil.agir('b', null);
  await b.dit([true, 0]);
  assert.ok(b.externes.liste[0].branche);
  assert.equal(b.dits().length, 4, 'nor at the first start');
});

test('started afresh: told in turn before it answers, but the one that the pupil unplugged', async () => {
  const b = await banc(`const modules = ['A', 'B'].map((nom) => {
      const module = jacdac.brancher({ nom, services: ['servo'] });
      const [s] = module.services;
      module.surBranchement((oui) => {
        dire(nom, oui, s.lire('angle'));
        if (oui && nom === 'B') s.changer('angle', 60);
      });
      return module;
    });
    modules[0].services[0].changer('angle', 7);
    agir = () => { modules[0].debrancher(); throw new Error('oh'); };`).pret();
  const [a, autre] = b.externes.liste.map((m) => m.cle);
  await attendre(() => b.registre(ANGLE) === '00000700');
  b.externes.brancher(autre, false);
  await b.dit(['B', false, 0]);
  const reponse = b.appareil.repartir();
  assert.equal(b.registre(ANGLE), '00000000', 'at once');
  assert.equal(b.externes.liste[1].branche, false);
  await reponse;
  assert.deepEqual(b.dits().slice(1), [
    ['A', false, 7],
    ['A', true, 0],
  ]);
  b.externes.brancher(autre, true);
  await b.appareil.repartir();
  assert.equal(b.externes.liste[1].branche, true);
  assert.equal(b.registre(ANGLE, 0, 1), '00003c00', 'what it asks for then');

  // Stopped: its modules all the same, and there is no answer to wait for.
  b.ecrire(ANGLE, [0, 0, 9, 0], { cle: a });
  b.appareil.agir('b', null);
  await attendre(() => b.appareil.arret);
  assert.equal(b.externes.liste[0].branche, false);
  assert.equal(b.appareil.repartir(), null);
  assert.equal(b.externes.liste[0].branche, true);
  assert.deepEqual([b.registre(ANGLE), b.registre(ANGLE, 0, 1)], ['00000000', '00000000']);
});

test('started afresh: without a module, nothing to wait for; stopped meanwhile, the wait ends', async () => {
  const sans = await banc('').pret();
  assert.equal(sans.appareil.repartir(), null);
  const b = await banc(`${RETENIR}
    jacdac.brancher({ services: ['servo'] });
    agir = () => { dire('blocked'); setTimeout(retenir); };`).pret();
  Atomics.store(feu, 0, 0);
  b.appareil.agir('b', null);
  await b.dit(['blocked']);
  await pause(20);
  let finies = 0;
  b.appareil.repartir().then(() => (finies += 1));
  b.appareil.repartir().then(() => (finies += 1));
  await pause(50);
  assert.equal(finies, 0);
  b.appareil.relancer();
  await pause(0);
  assert.equal(finies, 2);
  liberer();
});

test('unplugged: told after the writes that waited, and none after it', async () => {
  const horloge = { t: 0 };
  const b = await banc(
    `const module = jacdac.brancher({ services: ['servo'] });
    module.services[0].surEcriture('angle', (v) => dire(v));
    module.surBranchement((oui) => dire(oui));`,
    { horloge },
  ).pret();
  const { cle } = b.externes.liste[0];
  b.externes.enMarche(true);
  b.ecrire(ANGLE, [0, 0, 1, 0]);
  b.ecrire(ANGLE, [0, 0, 2, 0]);
  b.externes.brancher(cle, false);
  b.ecrire(ANGLE, [0, 0, 3, 0]);
  b.lire();
  b.ecrire(ANGLE, [0, 0, 4, 0]);
  horloge.t = 100;
  b.externes.enMarche(false);
  b.externes.brancher(cle, true);
  b.ecrire(ANGLE, [0, 0, 5, 0]);
  horloge.t = 200;
  await b.dit([5]);
  assert.deepEqual(b.dits(), [[1], [3], [false], [true], [5]]);
});

test('started again: told that a module is unplugged, when the pupil left it so', async () => {
  const b = await banc(`const modules = ['A', 'B'].map((nom) => {
      const module = jacdac.brancher({ nom, services: ['servo'] });
      module.surBranchement((oui) => dire(nom, oui));
      return module;
    });
    agir = () => modules[0].debrancher();`).pret();
  b.appareil.agir('b', null);
  await b.dit(['A', false]);
  b.externes.brancher(b.externes.liste[1].cle, false);
  await b.dit(['B', false]);
  b.appareil.relancer();
  await b.pret();
  // A is plugged, as jacdac.brancher() leaves it: nothing to say.
  await b.dit(['B', false]);
  assert.deepEqual(b.dits(), [['B', false]]);
  assert.deepEqual(
    b.externes.liste.map((m) => m.branche),
    [true, false],
  );
  b.externes.brancher(b.externes.liste[1].cle, true);
  await b.dit(['B', true]);
});

test('unplugged before the extension listens: told once it does, unless plugged again since', async () => {
  // A listens after a wait, B at its button: what comes before is for nobody.
  const corps = `const [a, b] = ['A', 'B'].map((nom) => jacdac.brancher({ nom, services: ['servo'] }));
    agir = () => {
      b.surBranchement((oui) => dire('B', oui));
      dire('B listens');
    };
    await new Promise((r) => setTimeout(r, 60));
    a.surBranchement(() => dire('replaced'));
    a.surBranchement((oui) => dire('A', oui));`;
  const b = await banc(corps, { code: enExtension(corps, 'async') }).pret();
  const [a, autre] = b.externes.liste.map((m) => m.cle);
  await pause(20);
  assert.deepEqual(b.dits(), [], 'plugged: nothing to say');
  b.externes.brancher(a, false);
  await b.dit(['A', false]);
  b.appareil.relancer();
  await b.pret();
  await b.dit(['A', false]);
  b.externes.brancher(a, true);
  await b.dit(['A', true]);
  assert.deepEqual(b.dits(), [
    ['A', false],
    ['A', true],
  ]);

  b.externes.brancher(autre, false);
  b.externes.brancher(autre, true);
  b.appareil.agir('b', null);
  await b.dit(['B listens']);
  b.externes.brancher(autre, false);
  await b.dit(['B', false]);
  assert.deepEqual(b.dits().slice(2), [['B listens'], ['B', false]]);
});

test('started again: plugged if it had unplugged itself, not if the pupil did', async () => {
  const b =
    await banc(`const modules = ['A', 'B', 'C'].map((nom) => jacdac.brancher({ nom, services: ['servo'] }));
    agir = () => { modules[0].debrancher(); modules[2].debrancher(); dire('fait'); };`).pret();
  const branches = () => b.externes.liste.map((m) => m.branche);
  b.externes.brancher(b.externes.liste[1].cle, false);
  b.appareil.agir('b', null);
  await b.dit(['fait']);
  assert.deepEqual(branches(), [false, false, false]);
  // The pupil has plugged this one again, then unplugged it.
  b.externes.brancher(b.externes.liste[2].cle, true);
  b.externes.brancher(b.externes.liste[2].cle, false);
  b.appareil.relancer();
  await b.pret();
  assert.deepEqual(branches(), [true, false, false]);
  assert.deepEqual(
    b.externes.etat().map((m) => m.branche),
    [true, false, false],
  );
});

test('stopped, its modules stay; started again, it takes them back in order', async () => {
  const corps = (noms, plus = '') => `
    const modules = ${JSON.stringify(noms)}.map((nom) => jacdac.brancher({ nom, services: ['servo'] }));
    const [s] = modules[0].services;
    s.surEcriture('angle', (v) => dire(v));
    agir = () => { throw new Error('oh'); }; ${plus}`;
  const b = await banc(corps(['A', 'B', 'C'], "s.changer('angle', 7);")).pret();
  const cles = () => b.externes.liste.map((m) => [m.nom, m.cle]);
  const ids = () => b.externes.etat().map((m) => m.appareils[0].id.join());
  const [avant, idsAvant] = [cles(), ids()];
  b.ecrire(ANGLE, [0, 0, 9, 0]);
  await b.dit([9]);
  b.appareil.agir('b', null);
  await attendre(() => b.appareil.arret);
  assert.deepEqual(cles(), avant);
  // The program goes on writing: nobody hears it.
  b.ecrire(ANGLE, [0, 0, 10, 0]);
  b.ecrire(ANGLE, [0, 0, 11, 0]);
  assert.equal(b.registre(ANGLE), '00000b00');
  // Its first values, those of its code. Until it takes the module back, a write is not for it.
  b.appareil.relancer();
  await attendre(() => b.appareil.etat === 'marche');
  b.ecrire(ANGLE, [0, 0, 12, 0]);
  await b.pret();
  assert.deepEqual([cles(), ids()], [avant, idsAvant]);
  assert.equal(b.registre(ANGLE), '00000700');
  await pause(80);
  assert.deepEqual(b.dits(), [], 'a write of before does not come');
  // Nor one that waited when it was started again.
  b.ecrire(ANGLE, [0, 0, 13, 0]);
  b.ecrire(ANGLE, [0, 0, 14, 0]);
  b.appareil.relancer();
  await b.pret();
  await pause(80);
  assert.deepEqual(b.dits(), []);
  // It asks for less: the others go away, once it has started.
  b.appareil.relancer(enExtension(corps(['A', 'B'])));
  await b.pret();
  assert.deepEqual([cles(), ids()], [avant.slice(0, 2), idsAvant.slice(0, 2)]);
  // It fails before it asks for them: they stay.
  b.appareil.relancer(enExtension("throw new Error('oh');"));
  await attendre(() => b.appareil.arret);
  assert.deepEqual(cles(), avant.slice(0, 2));
  // One that is not the same any more is another module, and those after it too.
  b.appareil.relancer(enExtension(corps(['A', 'Z'])));
  await b.pret();
  assert.deepEqual(
    cles().map(([nom]) => nom),
    ['A', 'Z'],
  );
  assert.deepEqual(cles()[0], avant[0]);
  assert.notEqual(cles()[1][1], avant[1][1]);
  b.appareil.fermer();
  assert.deepEqual(cles(), []);
});

test('what an author may get wrong is an error at his line', async () => {
  const lire = async (corps) => {
    const { cause, detail, ligne } = await arret(`\n${corps}`);
    assert.deepEqual([cause, ligne], ['erreur', LIGNE + 1], `${corps}: ${detail}`);
    return detail;
  };
  const brancher = (services, plus = '') =>
    lire(`jacdac.brancher({ services: ${services}${plus} });`);
  const servo = (suite) =>
    lire(`const [s] = jacdac.brancher({ services: ['servo'] }).services; ${suite}`);
  const seul = (registre) => brancher(`[{ classe: 0x1abcdef0, registres: { r: ${registre} } }]`);
  const paquets = (champ) => brancher(`[{ classe: 0x1abcdef0, registres: {}, ${champ} }]`);
  const essais = [
    [brancher("['servoo']"), /service inconnu, « servoo » : servo \?$/],
    [brancher("['Servo']"), /« Servo » : servo \?$/],
    [brancher("['light_level']"), /« light_level » : lightlevel \?$/],
    [brancher("['toString']"), /« toString » : accelerometer, .*…/],
    [brancher('[5]'), /services/],
    [brancher("'servo'"), /une liste est attendue/],
    [brancher('[]'), /0 services, de 1 à 8/],
    [brancher("Array(9).fill('servo')"), /9 services, de 1 à 8/],
    [brancher("[{ service: 'servo', valeurs: { angl: 1 } }]"), /registre inconnu, « angl »/],
    [brancher("[{ service: 'servo', valeurs: { angle: 'x' } }]"), /angle : un nombre/],
    [brancher("['servo'], nom: 5"), /nom/],
    [brancher(`['servo'], nom: '${'x'.repeat(41)}'`), /41 caractères, 40 au plus/],
    [brancher("['servo'], produit: 'x'"), /produit/],
    [brancher("['servo'], produit: 2 ** 32"), /produit/],
    [brancher("['servo'], appareils: 0"), /appareils/],
    [brancher("['servo'], appareils: 17"), /16/],
    [lire('jacdac.brancher();'), /un objet/],
    [
      lire("for (let i = 0; i < 17; i++) jacdac.brancher({ services: ['servo'] });"),
      /17 modules, 16 au plus/,
    ],
    [brancher('[{ classe: -1, registres: {} }]'), /classe/],
    [brancher('[{ classe: 0x1abcdef0 }]'), /registres/],
    [seul("{ format: 'u8' }"), /numero/],
    [seul("{ numero: 0x1000, format: 'u8' }"), /numero/],
    [seul('{ numero: 1 }'), /format inconnu, undefined/],
    [seul("{ numero: 1, format: 'u7' }"), /format inconnu, « u7 »/],
    [seul("{ numero: 1, format: 'u3.6' }"), /format inconnu/],
    [seul("{ numero: 1, format: 's u8' }"), /format inconnu/],
    [seul("{ numero: 1, format: 'b[237]' }"), /237 octets, 236 au plus/],
    [seul("{ numero: 1, format: 'b[2]', valeur: new Uint8Array(3) }"), /2 octets attendus, pas 3/],
    [
      brancher(
        "[{ classe: 0x1abcdef0, registres: { a: { numero: 1, format: 'u8' }, b: { numero: 1, format: 'u8' } } }]",
      ),
      /deux registres ont le numéro 1/,
    ],
    [
      brancher(
        "[{ classe: 0x1abcdef0, registres: Object.fromEntries(Array.from({ length: 41 }, (_, i) => ['r' + i, { numero: i, format: 'u8' }])) }]",
      ),
      /41 registres, 40 au plus/,
    ],
    [servo("s.changer('toto', 1);"), /registre inconnu, « toto » : .*angle.*enabled/],
    [servo("s.lire('constructor');"), /registre inconnu/],
    [servo("s.changer('angle', NaN);"), /angle : un nombre est attendu, pas NaN/],
    [servo("s.changer('angle', '90');"), /angle : un nombre est attendu, pas « 90 »/],
    [servo("s.changer('angle', 40000);"), /angle : 40000 .*de -32768 à 32767.9999$/],
    [servo("s.changer('enabled', 'oui');"), /enabled : true ou false/],
    [servo("s.changer('actual_angle', 1);"), /« actual_angle » est facultatif/],
    [
      servo("s.surEcriture('min_angle', () => {});"),
      /le programme ne peut pas écrire le registre « min_angle »/,
    ],
    [seul("{ numero: 1, format: 'u8', ecriture: 1 }"), /ecriture : true ou false .*pas 1/],
    [paquets('commandes: { c: { numero: 0x1000 } }'), /c, numero : un entier de 0 à 4095/],
    [paquets('commandes: { c: {} }'), /c, numero/],
    [paquets("commandes: { c: { numero: 1, format: 'u7' } }"), /c, format inconnu, « u7 »/],
    [
      paquets('commandes: { a: { numero: 1 }, b: { numero: 1 } }'),
      /deux commandes ont le numéro 1/,
    ],
    [paquets('evenements: { e: { numero: 256 } }'), /e, numero : un entier de 0 à 255/],
    [
      paquets('evenements: { a: { numero: 1 }, b: { numero: 1 } }'),
      /deux évènements ont le numéro 1/,
    ],
    [paquets("evenements: { e: { numero: 1, format: 'b[237]' } }"), /237 octets, 236 au plus/],
    [paquets('evenements: 5'), /evenements : un objet/],
    [
      paquets(
        'commandes: Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`c${i}`, { numero: i }]))',
      ),
      /41 commandes, 40 au plus/,
    ],
    [servo("s.surEcriture('angle');"), /une fonction est attendue/],
    [servo("s.surEcriture('angl', () => {});"), /registre inconnu/],
    [servo("s.surCommande('vibrer', () => {});"), /commande inconnue, « vibrer »/],
    [servo("s.envoyer('oh');"), /évènement inconnu, « oh » : status_code_changed/],
    [servo("s.envoyer('status_code_changed', 1);"), /2 valeurs/],
    [
      lire("jacdac.brancher({ services: ['button'] }).services[0].envoyer('down', 1);"),
      /down : aucune valeur/,
    ],
    [
      lire("jacdac.brancher({ services: ['button'] }).services[0].envoyer('up');"),
      /up : un nombre est attendu, pas undefined/,
    ],
    [
      brancher(`[{ service: 'servo', valeurs: { instance_name: '${'é'.repeat(119)}' } }]`),
      /instance_name : 238 octets, 236 au plus/,
    ],
  ];
  const lus = await Promise.all(essais.map(([detail]) => detail));
  essais.forEach(([, motif], i) => assert.match(lus[i], motif));
});

const branchement = () => ({ jacdac: creerBranchementJacdac({}) });
const refuse = (message, motif) =>
  assert.throws(
    () => lireMessage({ type: 'jacdac', ...message }, branchement()),
    (e) => e instanceof Refus && motif.test(e.message),
    `${JSON.stringify(message)} ${motif}`,
  );

test('hostile: each field of what the page receives is read again', () => {
  const registre = (numero, n = 1) => [numero, new Uint8Array(n), true];
  const plein = {
    ...{ action: 'brancher', module: 1, nom: 'A', produit: null, appareils: 1 },
    services: [{ classe: SERVO, registres: [registre(1)] }],
  };
  const lu = lireMessage({ type: 'jacdac', ...plein, n: 5, autre: 1 }, branchement());
  assert.deepEqual(lu, { type: 'jacdac', n: 5, ...plein });
  const service = (champs) => ({ services: [{ ...plein.services[0], ...champs }] });
  const beaucoup = Array.from({ length: 41 }, (_, i) => registre(i));
  for (const [champs, motif] of [
    [{ action: 'retirer' }, /inconnu/],
    [{ action: 'toString' }, /inconnu/],
    [{ module: 0 }, /module/],
    [{ module: { toString: null } }, /module/],
    [{ nom: '' }, /nom/],
    [{ nom: { toString: null } }, /un texte/],
    [{ nom: 'x'.repeat(41) }, /41 caractères/],
    [{ produit: 'x' }, /produit/],
    [{ produit: 2 ** 32 }, /produit/],
    [{ appareils: 1e9 }, /appareils/],
    [{ services: { length: 1 } }, /une liste/],
    [{ services: [] }, /services/],
    [{ services: [,] }, /un objet/], // eslint-disable-line no-sparse-arrays
    [{ services: Array(9).fill(plein.services[0]) }, /9 éléments, 8 au plus/],
    [service({ classe: 1.5 }), /classe/],
    [service({ registres: beaucoup }), /41 éléments, 40 au plus/],
    [service({ registres: [registre(0x1000)] }), /numéro/],
    [service({ registres: [registre(1), registre(1)] }), /numéro/],
    [service({ registres: [registre(1, 237)] }), /237 octets, 236 au plus/],
    [service({ registres: [[1, 'x', true]] }), /un Uint8Array/],
    [service({ registres: [null] }), /une liste/],
    [service({ registres: [[1, new Uint8Array(1), 1]] }), /true ou false/],
  ]) {
    refuse({ ...plein, ...champs }, motif);
  }
  const change = {
    ...{ module: 1, service: 0, numero: 2, octets: new Uint8Array(4), rang: 1, ligne: 4 },
  };
  const changer = (changements) => ({ action: 'changer', changements });
  assert.deepEqual(
    lireMessage({ type: 'jacdac', ...changer([{ ...change, autre: 1 }]) }, branchement()),
    { type: 'jacdac', n: null, ...changer([change]) },
  );
  refuse({ ...change, action: 'changer' }, /une liste/);
  refuse(changer({ length: 1 }), /une liste/);
  refuse(changer(Array(129).fill(change)), /129 éléments, 128 au plus/);
  refuse(changer([,]), /un objet/); // eslint-disable-line no-sparse-arrays
  refuse(changer([null]), /un objet/);
  for (const [champs, motif] of [
    [{ module: '1' }, /module/],
    [{ service: -1 }, /service/],
    [{ service: 8 }, /service/],
    [{ numero: 1.5 }, /numéro/],
    [{ octets: new Uint8Array(237) }, /237 octets/],
    [{ octets: new Uint16Array(2) }, /un Uint8Array/],
    [{ rang: NaN }, /rang/],
  ]) {
    const mauvais = { ...change, ...champs, ligne: 7 };
    assert.throws(
      () => lireMessage({ type: 'jacdac', ...changer([change, mauvais]) }, branchement()),
      (e) => e instanceof Refus && motif.test(e.message) && e.ligne === 7,
      `${JSON.stringify(champs)} ${motif}`,
    );
  }
  const evenement = {
    ...{ action: 'evenement', module: 1, service: 0, code: 1, octets: new Uint8Array(0) },
  };
  refuse({ ...evenement, code: 256 }, /code/);
  refuse({ ...evenement, octets: null }, /un Uint8Array/);
  refuse({ action: 'alimenter', module: -1, oui: true }, /module/);
});

// The port of the harness, taken by the extension: what it sends goes to the page as it is.
const vole = (corps) => `const envoyer = MessagePort.prototype.postMessage;
  let port;
  MessagePort.prototype.postMessage = function (m) { port = this; envoyer.call(this, m); };
  const dire = (m) => envoyer.call(port, { type: 'jacdac', ...m });
  ${`export default { interface: 2, nom: 'V', branchements: ['jacdac'], demarrer({ jacdac }) {
    jacdac.brancher({ services: ['servo'] }); ${corps} } };`}`;

test('hostile: what does not go with its modules stops it, not the page', async () => {
  const octets = 'octets: new Uint8Array(1)';
  const changer = (champs) => `dire({ action: 'changer', ligne: 1, changements: [
    { module: 1, service: 0, numero: 2, ${octets}, rang: 1, ligne: 2 },
    { module: 1, service: 0, numero: 2, ${octets}, rang: 2, ligne: 3, ${champs} }] });`;
  const service = `{ classe: 5, registres: [[1, new Uint8Array(1), true]] }`;
  const module = `nom: 'A', produit: null, services: [${service}]`;
  for (const [corps, motif, ligne = null] of [
    [changer('module: 2'), /inatt/, 3],
    [changer('service: 1'), /inatt/, 3],
    [changer('numero: 9'), /inatt/, 3],
    [`dire({ action: 'evenement', module: 1, service: 5, code: 2, ${octets} });`, /inatt/],
    [`dire({ action: 'alimenter', module: 5, oui: true });`, /inatt/],
    [`dire({ action: 'brancher', module: 1, appareils: 1, ${module} });`, /inatt/],
    [`dire({ action: 'brancher', module: 2, appareils: 16, ${module} });`, /16 .*au plus/],
  ]) {
    const b = banc('', { code: vole(corps) });
    await attendre(() => b.appareil.arret);
    assert.equal(b.appareil.arret.cause, 'refus', corps);
    assert.equal(b.appareil.arret.ligne, ligne, corps);
    assert.match(b.appareil.arret.detail, motif, corps);
    assert.equal(b.externes.liste.length, 1);
  }
});

test('the modules of the other devices count: no place left, said at the line', async () => {
  const memoire = { deposerModules() {}, annulerModules() {} };
  const externes = creerModulesExternes({ memoire });
  externes.poser({
    ...{ nom: 'X', appareils: 16, services: [{ classe: 1, registres: [] }] },
  });
  const { cause, detail, ligne } = await arret("\njacdac.brancher({ services: ['servo'] });", {
    externes,
  });
  assert.deepEqual([cause, ligne], ['refus', LIGNE + 1]);
  assert.match(detail, /16/);
});

test('the table is not there: said, and asked for again when it is started again', async () => {
  let essais = 0;
  const b = banc("jacdac.brancher({ services: ['servo'] });", {
    async chargerTable() {
      essais += 1;
      if (essais === 1) throw new Error('network');
      return { servo: [SERVO, [['rw', 'angle', ANGLE, 'i16.16', false]]] };
    },
  });
  await attendre(() => b.appareil.arret);
  assert.equal(b.appareil.arret.cause, 'chargement');
  b.appareil.relancer();
  await b.pret();
  assert.equal(b.externes.liste.length, 1);
  b.appareil.relancer();
  await b.pret();
  assert.equal(essais, 2, 'kept');
});

test('the modules of a device, for the page: those of its extension only, unplugged by the pupil', async () => {
  const corps = `jacdac.brancher({ services: ['servo'] });
jacdac.brancher({ nom: 'Module Power', services: ['power'], appareils: 2 }); dire('fait');`;
  const b = banc(corps);
  await attendre(() => b.appareil.modules.length === 2);
  b.externes.poser({ nom: 'Autre', services: [{ classe: 1, registres: [] }] });
  const vus = () => b.appareil.modules.map(({ nom, branche }) => [nom, branche]);
  assert.deepEqual(vus(), [
    ['Essai', true],
    ['Module Power', true],
  ]);
  const [, power] = b.appareil.modules;
  b.appareil.brancherModule(power.cle, false);
  assert.equal(b.appareil.modules[1].branche, false);
  // One of another device.
  b.appareil.brancherModule(b.externes.liste.at(-1).cle, false);
  assert.equal(b.externes.liste.at(-1).branche, true);

  // Stopped, its modules are still there; started again, what the pupil unplugged stays so.
  b.appareil.relancer(enExtension("throw new Error('oh');"));
  await attendre(() => b.appareil.etat === 'arret');
  assert.deepEqual(vus(), [
    ['Essai', true],
    ['Module Power', false],
  ]);
  b.appareil.relancer(enExtension(corps));
  await b.appareil.demarree;
  assert.deepEqual(vus(), [
    ['Essai', true],
    ['Module Power', false],
  ]);
});

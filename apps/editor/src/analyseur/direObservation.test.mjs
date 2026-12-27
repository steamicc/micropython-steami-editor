// What the view says of an observation, with what a V1b sent of its Jacdac line.
import assert from 'node:assert/strict';
import test from 'node:test';
import vraies from '../bus/captures/jacdac-observations-v1b.json' with { type: 'json' };
import spi from '../bus/captures/spi-observations-v1c.json' with { type: 'json' };
import { creerObservation } from '../observation/observation.mjs';
import { trame } from '../simulateur/puces/ligneJacdac.mjs';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { direObservation } from './direObservation.mjs';

const J = T.jacdac;
const imprimer = (messages) => messages.map((m) => `\x1e${JSON.stringify(m)}\r\n`).join('');

// The state after a program whose observer sent these messages.
async function observer({ programme = 'x = 1\n', ligne, messages, erreur = null, bus = 'jacdac' }) {
  const observation = creerObservation();
  const projet = { id: 'p', fichiers: [{ nom: 'main.py', contenu: programme }] };
  assert.ok(observation.commencer({ ligne, projet, bus }));
  const reponses = [
    { sortie: imprimer([{ type: 'pret', n: 50000 }]) },
    { sortie: imprimer(messages), erreur },
    { sortie: '' },
  ];
  const repl = observation.envelopper({
    async executer(_code, { surSortie } = {}) {
      const { sortie, erreur = null } = reponses.shift();
      surSortie?.(sortie);
      return { erreur, arrete: false };
    },
  });
  await repl.executer(programme, {});
  return observation.etat;
}
const direVraie = async (nom, plus) =>
  direObservation(await observer({ ...vraies[nom], ...plus }), J);

// Levels at 4 MHz.
const REPOS = [1, 400];
const surLeFil = (octets) => [
  [0, 48],
  [1, 160],
  ...octets.flatMap((octet) =>
    [0, ...Array.from({ length: 8 }, (_, i) => (octet >> i) & 1), 1].map((bit) => [bit, 4]),
  ),
  [1, 8],
  [0, 48],
];
const MODULE = [0x87, 0x38, 0x1a, 0xdb, 0xcb, 0x37, 0xe6, 0x95];
const question = [...trame(MODULE, 1, [{ index: 1, commande: 0x1101, charge: [] }])];
const evenement = [...trame(MODULE, 0, [{ index: 1, commande: 0x8001, charge: [] }])];
const abimee = question.map((octet, i) => (i === 13 ? octet ^ 1 : octet));

// The board never sends two runs of the same level in a row.
const fondre = (suites) =>
  suites.reduce((liste, [niveau, n]) => {
    if (liste.at(-1)?.[0] === niveau) liste.at(-1)[1] += n;
    else liste.push([niveau, n]);
    return liste;
  }, []);

function capture(suites, { ligne = 1, passage = 1, pleine = 0, ...plus } = {}) {
  const octets = [];
  let points = 0;
  for (const [niveau, n] of fondre(suites)) {
    points += n;
    for (let reste = n; reste > 0; reste -= 16383) {
      const mot = (niveau << 14) | Math.min(reste, 16383);
      octets.push(mot & 255, mot >> 8);
    }
  }
  return [
    {
      ...{ type: 'capture', ligne, passage, f: 4e6, n: points, us: Math.round(points / 4) },
      ...{ pleine, defaut: 0, ...plus },
    },
    { type: 'suites', d: Buffer.from(octets).toString('base64') },
    { type: 'capture_fin', k: octets.length / 2 },
  ];
}
// A capture up to the 50 000 points of the memory.
const remplir = (suites) => [...suites, [1, 50000 - suites.reduce((somme, [, n]) => somme + n, 0)]];
const fin = (passages) => ({ type: 'fin', passages });
const dire = async (messages) => direObservation(await observer({ ligne: 1, messages }), J);

test('a whole reading: what it is, and nothing else', async () => {
  assert.deepEqual(await direVraie('boucle'), { etat: J.mesure(5, 2, 1), messages: [] });
  assert.deepEqual(await direVraie('ruban'), { etat: J.mesure(6, 2, 1), messages: [] });
});

test('the first call of a sensor: only its preparation, and how to see its reading', async () => {
  assert.deepEqual(await direVraie('uneFois'), {
    // The background frame of the capture is not counted.
    etat: J.mesure(3, 1, 1),
    // The board told how long the line lasted: 213.32 ms.
    messages: [J.pleine('12,5', 213), J.enBoucle],
  });
  assert.match(J.pleine('12,5', 213), /^La ligne a duré au moins 213 ms/);
});

test('the reading is there: no advice of a loop, only that the line went on', async () => {
  assert.deepEqual(await direVraie('alim'), {
    etat: J.mesure(3, 1, 1),
    messages: [J.pleine('12,5', 16)],
  });
});

test('a line that raised after its reading: its error, not a loop', async () => {
  const erreur = [
    'Traceback (most recent call last):',
    '  File "<stdin>", line 8, in <module>',
    '  File "<stdin>", line 7, in f',
    'ZeroDivisionError: divide by zero',
    '',
  ].join('\r\n');
  assert.deepEqual(await direVraie('erreur', { erreur }), {
    etat: J.mesure(7, 1, 1),
    messages: [J.enErreur],
  });
  // An error elsewhere is not said of the line. How long it lasted is not known.
  const ailleurs = erreur.replace('line 7', 'line 5');
  assert.deepEqual((await direVraie('erreur', { erreur: ailleurs })).messages, [
    J.pleine('12,5'),
    J.finNonVue,
  ]);
  // Before any reading: what the end of the capture leaves out, but still no loop.
  const { messages } = await direVraie('attente', {
    erreur:
      'Traceback (most recent call last):\r\n  File "<stdin>", line 3, in <module>\r\nOSError: x',
  });
  assert.deepEqual(messages, [J.enErreur, J.problemes['vide-debut'](3, 12.5)]);
  // Stopped by hand: no error of the program.
  const arretee = await direVraie('erreur', {
    erreur: erreur.replace('ZeroDivisionError: divide by zero', 'KeyboardInterrupt: '),
  });
  assert.ok(!arretee.messages.includes(J.enErreur));
});

test('nothing for the line, with or without a background frame', async () => {
  assert.deepEqual(await direVraie('geste'), { etat: null, messages: [J.problemes.vide(6)] });
  assert.deepEqual(await direVraie('absent'), { etat: null, messages: [J.problemes.vide(3)] });
});

test('nothing went by: the module may not be plugged, and the Console tells it', () => {
  for (const cas of ['vide', 'vide-evenement']) {
    const texte = J.problemes[cas](3);
    assert.match(texte, /Console dit «\u00a0not on the Jacdac bus\u00a0»/);
    // device_id() is known without a frame.
    assert.match(texte, /un identifiant déjà connu/);
    assert.ok(texte.indexOf('Console') < texte.indexOf('normal'), texte);
  }
});

test('nothing before the memory was full: the request may have left after', async () => {
  assert.deepEqual(await direVraie('attente'), {
    etat: null,
    messages: [J.problemes['vide-debut'](3, 12.5), J.enBoucleSiModule],
  });
  assert.match(J.problemes['vide-debut'](3, 12.5), /12,5 ms/);
  // The line may be a sleep_ms().
  assert.match(J.enBoucleSiModule, /^Si la ligne interroge un module/);
});

test('a second try already made is not advised', async () => {
  const vide = remplir([REPOS]);
  const { messages } = await dire([
    ...capture(vide, { pleine: 1 }),
    ...capture(vide, { passage: 2, pleine: 1 }),
    fin(9),
  ]);
  assert.deepEqual(messages, [J.problemes['vide-debut'](1, 12.5)]);
});

test('a second try that is not kept counts too, while the program runs', async () => {
  const sansReponse = remplir([REPOS, ...surLeFil(question)]);
  const une = capture(sansReponse, { pleine: 1 });
  const { messages } = await dire(une);
  assert.deepEqual(messages, [J.sansReponse('12,5'), J.enBoucle]);
  const deux = await dire([...une, ...capture(sansReponse, { passage: 2, pleine: 1 })]);
  // No third passage is captured: only another observation may show the reply.
  assert.deepEqual(deux, {
    etat: J.mesure(1, 1, 1),
    messages: [J.sansReponse('12,5'), J.observerDeNouveau],
  });
});

test('the number of LEDs: read to prepare a ring, unless the line asks for it', async () => {
  const lire = trame(MODULE, 1, [{ index: 1, commande: 0x1182, charge: [] }]);
  const douze = trame(MODULE, 0, [{ index: 1, commande: 0x1182, charge: [12, 0] }]);
  const suites = remplir([REPOS, ...surLeFil([...lire]), ...surLeFil([...douze])]);
  const etat = await observer({ ligne: 1, messages: capture(suites, { pleine: 1 }) });
  const messages = (programme) => direObservation(etat, J, programme).messages;
  assert.deepEqual(messages('anneau.fill((9, 0, 0))\n'), [J.pleine('12,5'), J.enBoucle]);
  assert.deepEqual(messages('print(anneau.num_pixels())\n'), [J.pleine('12,5')]);
});

test('a doubtful frame: never said that nothing went by', async () => {
  const suites = [REPOS, ...surLeFil(abimee), REPOS];
  assert.deepEqual(await dire([...capture(suites), fin(1)]), {
    etat: null,
    messages: [J.problemes['vide-douteux'](1), J.apresDouteux],
  });
  for (const texte of [J.problemes['vide-douteux'](1), J.apresDouteux]) {
    assert.doesNotMatch(texte, /rien/i);
  }
  const { messages } = await dire([...capture(remplir(suites), { pleine: 1 }), fin(1)]);
  assert.deepEqual(messages, [
    J.problemes['vide-debut'](1, 12.5),
    J.apresDouteux,
    J.enBoucleSiModule,
  ]);
  assert.match(J.problemes['vide-douteux'](1), /recommencer l’observation/i);
  // Beside an event, which is in the list: only a request is missing.
  const evenementAvant = [REPOS, ...surLeFil(evenement), ...suites];
  assert.deepEqual(await dire([...capture(evenementAvant), fin(1)]), {
    etat: J.mesure(1, 1, 1),
    messages: [J.problemes['vide-douteux'](1), J.apresDouteux],
  });
  assert.doesNotMatch(J.problemes['vide-douteux'](1), /échange/);
  // Beside an exchange too: it may be of the line.
  const avec = await dire([...capture([...suites, ...surLeFil(question), REPOS]), fin(1)]);
  assert.deepEqual(avec, { etat: J.mesure(1, 1, 1), messages: [J.apresDouteux] });
});

test('an event alone: it went by, but the line asked for nothing', async () => {
  const suites = [REPOS, ...surLeFil(evenement), REPOS];
  assert.deepEqual(await dire([...capture(suites), fin(1)]), {
    etat: J.mesure(1, 1, 1),
    messages: [J.problemes['vide-evenement'](1)],
  });
  assert.doesNotMatch(J.problemes['vide-evenement'](1), /^rien/i);
});

test('a question that the end of the capture leaves without its reply', async () => {
  const { messages } = await dire([
    ...capture(remplir([REPOS, ...surLeFil(question)]), { pleine: 1 }),
    fin(1),
  ]);
  assert.deepEqual(messages, [J.sansReponse('12,5'), J.enBoucle]);
});

test('a capture that is not sure: why, and nothing of what it would hold', async () => {
  const { messages } = await dire([...capture(remplir([REPOS]), { pleine: 1, defaut: 1 }), fin(1)]);
  assert.deepEqual(messages, [T.problemes.dma()]);
});

test('a frame of a module cut by the end of the line lowers nothing', async () => {
  const [, , , ...reste] = surLeFil(evenement);
  const coupee = [[0, 48], [1, 160], ...reste.slice(0, 60)];
  const { messages } = await dire([
    ...capture([REPOS, ...surLeFil(question), REPOS, ...coupee]),
    fin(1),
  ]);
  assert.deepEqual(messages, []);
});

test('a line whose end was not seen: said beside exchanges, not beside the background', async () => {
  const avec = (octets) =>
    dire([...capture([REPOS, ...surLeFil(octets), REPOS], { s: 1 }), fin(1)]);
  assert.deepEqual((await avec(question)).messages, [J.finNonVue]);
  assert.deepEqual((await avec(abimee)).messages.includes(J.finNonVue), false);
});

test('waiting for the line, then the words of the other buses as before', () => {
  const etat = { ligne: 4, passage: null, phase: 'attente', capture: null, echanges: [] };
  assert.deepEqual(direObservation(etat, J), { etat: J.attente(4), messages: [] });
  assert.deepEqual(direObservation(null, J), { etat: null, messages: [] });
  // The program may wait for its user, before that line or in it.
  const question = direObservation(etat, J, "nom = input('Nom ? ')\n\n\nprint(nom)\n").etat;
  assert.equal(question, J.attente(4, true));
  assert.match(
    question,
    /ligne 4\. Si le programme attend une réponse, la taper dans la Console\.$/,
  );
  const pleine = { ...etat, phase: 'recue', capture: { points: 49999, frequence: 2e6 } };
  for (const [mots, debut] of [
    [T, 'Aucun échange sur le bus I²C interne au début de la ligne 4 : '],
    [T.serie, 'Aucun message de la carte vers l’ordinateur au début de la ligne 4 : '],
  ]) {
    const [message] = direObservation({ ...pleine, probleme: 'vide-debut' }, mots).messages;
    assert.ok(message.startsWith(`${debut}la capture s’arrête après 25 ms.`), message);
    const echange = { coupe: false, parties: [] };
    const partie = { ...pleine, passage: 1, incomplete: true, echanges: [echange] };
    assert.deepEqual(direObservation(partie, mots).messages, [mots.incomplete]);
    partie.echanges = [{ ...echange, coupe: true }];
    assert.deepEqual(direObservation(partie, mots).messages, [mots.coupee]);
  }
});

// The SPI bus, with what a V1c sent.
const S = T.spi;
const observerSpi = (nom, plus) => observer({ ...spi[nom], bus: 'spi', ...plus });
const direSpi = async (nom, plus) => direObservation(await observerSpi(nom, plus), S);
const leve = (ligne) => ({
  erreur: `Traceback (most recent call last):\r\n  File "<stdin>", line ${ligne}, in <module>\r\nZeroDivisionError: divide by zero\r\n`,
});

test('SPI: a whole exchange, with nothing to add', async () => {
  for (const nom of ['lecture', 'sansSelection', 'rapide', 'ferme']) {
    const { ligne } = spi[nom];
    assert.deepEqual(await direSpi(nom), { etat: S.mesure(ligne, 1, 1, false), messages: [] }, nom);
  }
  assert.match(S.mesure(6, 1, 1), /^Mesuré sur la carte .* ligne 6, 1er passage · 1 échange$/);
});

test('SPI: the selection alone is no exchange, the clock did not move', async () => {
  const { messages } = await direSpi('selectionSeule');
  assert.deepEqual(messages, [S.problemes.vide(spi.selectionSeule.ligne)]);
  for (const mot of [/aucun coup d’horloge sur P13/, /SPI\(2\)/, /P13 à P15/, /cs\.off\(\)/])
    assert.match(messages[0], mot);
});

test('SPI: nothing in a capture that stops before the end of the line', async () => {
  const { ligne } = spi.attente;
  const { messages } = await direSpi('attente');
  assert.deepEqual(messages, [S.problemes['vide-debut'](ligne, 5)]);
  assert.match(messages[0], /les 5 premières ms de la ligne 5/);
  // The number of points of the capture, not a fixed time.
  assert.match(S.problemes['vide-debut'](1, 3.75), /les 3,8 premières ms/);
});

test('SPI: a line that raised has its whole exchange, the end of the memory said calmly', async () => {
  const etat = await observerSpi('erreur', leve(spi.erreur.ligne));
  assert.ok(etat.incomplete && etat.enErreur);
  const { messages } = direObservation(etat, S);
  assert.deepEqual(messages, [S.incomplete(5)]);
  // A later exchange is not said to exist: there may have been one, past the capture.
  assert.match(messages[0], /5 ms : s’il y a eu un autre échange ensuite/);
  assert.doesNotMatch(messages[0], /incompl|perdu|erreur/i);
});

test('SPI: a line that raised before any exchange says it stopped on an error', async () => {
  // What both boards sent for a write on a closed SPI.
  const { ligne } = spi.fermePuisEcrit;
  const erreur = `Traceback (most recent call last):\r\n  File "<stdin>", line ${ligne}, in <module>\r\nOSError: 16\r\n`;
  const etat = await observerSpi('fermePuisEcrit', { erreur });
  assert.ok(etat.enErreur && etat.probleme === 'vide-debut');
  const { messages } = direObservation(etat, S);
  assert.deepEqual(messages, [S.problemes['vide-debut-erreur'](ligne, 5)]);
  assert.match(messages[0], /arrêtée sur une erreur, écrite dans la Console/);
  assert.match(messages[0], /Aucun échange sur SPI\(2\).*5 premières ms/);
  assert.doesNotMatch(messages[0], /mémoire/);
});

test('SPI: nothing seen with a clock too fast for the capture says so', async () => {
  // A read at 4 MHz: nothing moves but the selection.
  const { ligne } = spi.lectureRapide;
  const { messages } = await direSpi('lectureRapide');
  assert.deepEqual(messages, [S.problemes['vide-rapide'](ligne)]);
  assert.match(messages[0], /trop vite pour cette capture.*baudrate=1_000_000/);
  assert.doesNotMatch(messages[0], /aucun coup d’horloge/);
  // The same with a full memory: 5 ms of still lines, the SPI set at 4 MHz.
  const pleine = spi.fermePuisEcrit.messages.map((m) =>
    m.type === 'capture' ? { ...m, cr1: 860 } : m,
  );
  assert.deepEqual((await direSpi('fermePuisEcrit', { messages: pleine })).messages, [
    S.problemes['vide-debut-rapide'](spi.fermePuisEcrit.ligne, 5),
  ]);
});

test('SPI: a line left by return', async () => {
  const { messages } = await direSpi('retour');
  assert.deepEqual(messages, [S.incomplete(5), S.finNonVue]);
});

test('SPI: a transfer longer than the capture', async () => {
  const { messages } = await direSpi('long');
  assert.deepEqual(messages, [S.coupee]);
});

test('SPI: a capture that is not sure, and the other causes, in words of this bus', async () => {
  const messages = spi.lecture.messages.map((m) =>
    m.type === 'capture' ? { ...m, defaut: 1 } : m,
  );
  assert.deepEqual((await direSpi('lecture', { messages })).messages, [S.problemes.dma()]);
  const causes = [
    'memoire dma reglage points vide vide-debut vide-rapide vide-debut-rapide jamais arretee',
    'vide-debut-erreur redemarree nom refus',
    'preparation perdue sans-capture',
  ];
  for (const cause of causes.join(' ').split(' ')) {
    const phrase = S.problemes[cause](3, 5);
    assert.ok(phrase, cause);
    assert.doesNotMatch(phrase, /SCL|SDA|I²C|I2C/, cause);
  }
  for (const mot of [S.observerAide, S.attente(3), S.memoireApres]) assert.ok(mot);
});

test('SPI: a setting that is not known may also be one that changed', () => {
  assert.match(S.raisons.reglage, /fermé/);
  assert.match(S.raisons.reglage, /réglage changé/);
});

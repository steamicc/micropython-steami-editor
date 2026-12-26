import assert from 'node:assert/strict';
import test from 'node:test';
import { decrire, extrait, memeGeste, regrouper } from './phrases.mjs';

const lire = (adresse, registre, octets, plus = {}) => ({
  bus: 'I2CINT',
  origine: 'mesure',
  coupe: false,
  ...plus,
  parties: [
    { adresse, sens: 'ecriture', octets: registre, accuses: [true, ...registre.map(() => true)] },
    {
      adresse,
      sens: 'lecture',
      octets,
      accuses: [true, ...octets.map((_, i) => i < octets.length - 1)],
    },
  ],
});
const ecrire = (adresse, octets, plus = {}) => ({
  bus: 'I2CINT',
  origine: 'mesure',
  coupe: false,
  ...plus,
  parties: [{ adresse, sens: 'ecriture', octets, accuses: [true, ...octets.map(() => true)] }],
});
const absent = {
  bus: 'I2CINT',
  origine: 'mesure',
  coupe: false,
  parties: [{ adresse: 0x77, sens: 'ecriture', octets: [], accuses: [false] }],
};

test('reading the measures of the BME280', () => {
  const d = decrire(lire(0x76, [0xf7], [0x52, 0x65, 0, 0x80, 0x61, 0, 0x56, 0x89]));
  assert.equal(d.acteurs, 'BME280 → carte');
  assert.equal(d.resume, '8 octets');
  assert.equal(
    d.phrase,
    'La carte lit 8 octets dans le BME280 (0x76) : les mesures : pression, température, humidité (registre 0xF7).',
  );
  assert.equal(d.etat, 'normal'); // the last byte is never acknowledged: the end of a reading
});
test('starting a measure', () =>
  assert.equal(
    decrire(ecrire(0x76, [0xf4, 0x25])).phrase,
    'La carte écrit 0x25 dans le BME280 (0x76) : lance une mesure (registre 0xF4).',
  ));
test('nobody at an address', () => {
  assert.equal(decrire(absent).etat, 'personne');
  assert.equal(
    decrire(absent).phrase,
    'Personne ne répond à l’adresse 0x77. Vérifier l’adresse et le câblage.',
  );
  assert.match(
    decrire({ ...absent, bus: 'I2CEXT', origine: 'simule' }).phrase,
    /aucun appareil n’est branché dans le simulateur/,
  );
});
test('an unknown register, an unknown chip, a chip outside', () => {
  assert.equal(
    decrire(ecrire(0x76, [0x99, 0x12])).phrase,
    'La carte écrit 0x12 dans le registre 0x99 du BME280 (0x76).',
  );
  assert.equal(
    decrire(ecrire(0x42, [0xf4, 0x12])).phrase,
    'La carte écrit 0x12 dans le registre 0xF4 de l’adresse 0x42.',
  );
  assert.doesNotMatch(decrire({ ...lire(0x29, [0, 0x31], [1]), bus: 'I2CEXT' }).phrase, /VL53L1X/);
});
test('registers of 16 bits and the auto-increment bit', () => {
  assert.match(
    decrire(lire(0x29, [0x00, 0x89], Array(17).fill(0))).phrase,
    /la distance mesurée \(registre 0x0089\)/,
  );
  assert.match(decrire(lire(0x5f, [0x8f], [0xbc])).phrase, /registre 0x0F/);
});
test('a data byte refused, a cut exchange, a doubtful one', () => {
  const refus = ecrire(0x76, [0xf4, 0x25]);
  refus.parties[0].accuses[2] = false;
  assert.equal(decrire(refus).etat, 'refus');
  assert.equal(decrire(ecrire(0x76, [0xf4], { coupe: true })).etat, 'coupe');
  const d = decrire(ecrire(0x76, [0xf4, 0x25], { douteux: true }));
  assert.deepEqual([d.etat, d.phrase], ['douteux', null]);
  // The address may be wrong too: nobody is named.
  assert.equal(d.acteurs, 'carte → ?');
});
test('a check without a byte', () =>
  assert.equal(decrire(ecrire(0x76, [])).phrase, 'La carte vérifie que le BME280 (0x76) répond.'));
test('the same readings one after the other make one line, another value does not', () => {
  const pret = (v) => lire(0x76, [0xf3], [v]);
  const g = regrouper([pret(0x0c), pret(0x0c), pret(0x04), pret(0x0c)]);
  assert.deepEqual(
    g.map(({ fois, rang }) => [fois, rang]),
    [
      [2, 1],
      [1, 3],
      [1, 4],
    ],
  );
});
test('a scan of the wires makes one line', () => {
  const sonde = (adresse, oui) => ({
    ...absent,
    parties: [{ adresse, sens: 'ecriture', octets: [], accuses: [oui] }],
  });
  const g = regrouper(
    Array.from({ length: 112 }, (_, i) => sonde(i + 8, [0x1e, 0x76].includes(i + 8))),
  );
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].echange.balayage, [0x1e, 0x76]);
  assert.equal(
    decrire(g[0].echange).phrase,
    'La carte cherche qui est là : 0x1E et 0x76 répondent.',
  );
});

const sonde = (adresse, oui, plus = {}) => ({
  ...absent,
  ...plus,
  parties: [{ adresse, sens: 'ecriture', octets: [], accuses: [oui] }],
});
const sondes = (nombre, repond = () => false, plus) =>
  Array.from({ length: nombre }, (_, i) => sonde(i + 8, repond(i + 8), plus));

test('the sentence of a refused byte and of a cut exchange states only what was seen', () => {
  const refus = ecrire(0x76, [0xf4, 0x25]);
  refus.parties[0].accuses[2] = false;
  assert.equal(
    decrire(refus).phrase,
    'L’octet 0x25, envoyé au BME280 (0x76), n’a pas été acquitté.',
  );
  assert.equal(
    decrire(ecrire(0x42, [0xf4], { coupe: true })).phrase,
    'L’échange avec l’adresse 0x42 n’a pas de fin dans ce qui a été enregistré.',
  );
});
test('an address refused at the second part', () => {
  const e = lire(0x76, [0xf7], [1]);
  e.parties[1].accuses[0] = false;
  assert.equal(decrire(e).etat, 'refus');
  assert.equal(
    decrire(e).phrase,
    'L’adresse 0x76 a été acquittée puis refusée dans le même échange.',
  );
});
test('a register that is named without a read, and a read without a register', () => {
  assert.equal(
    decrire(ecrire(0x6b, [0x28])).phrase,
    'La carte désigne le registre 0x28 de l’ISM330DL (0x6B) : l’accélération.',
  );
  const seule = lire(0x6b, [], [1, 2]);
  seule.parties.shift();
  assert.equal(decrire(seule).phrase, 'La carte lit 2 octets dans l’ISM330DL (0x6B).');
  assert.equal(decrire(seule).acteurs, 'ISM330DL → carte');
});
test('the bridge takes commands', () => {
  assert.equal(
    decrire(ecrire(0x3b, [0x02])).phrase,
    'La carte envoie la commande 0x02 au pont DAPLink (0x3B) : la version de son firmware.',
  );
  assert.equal(
    decrire(ecrire(0x3b, [0x99, 0x01])).phrase,
    'La carte envoie la commande 0x99 au pont DAPLink (0x3B) avec 0x01.',
  );
});
test('a long writing is counted, not listed', () =>
  assert.equal(
    decrire(ecrire(0x42, [0x00, ...Array(32).fill(1)])).phrase,
    'La carte écrit 32 octets dans le registre 0x00 de l’adresse 0x42.',
  ));
test('the same exchange during another passage of a line is another line', () => {
  const pendant = (passage) => lire(0x76, [0xf3], [4], { pendant: { ligne: 6, passage } });
  assert.deepEqual(
    regrouper([pendant(1), pendant(1), pendant(2)]).map(({ fois }) => fois),
    [2, 1],
  );
});
test('seven probes are not a scan, eight are', () => {
  assert.equal(regrouper(sondes(7)).length, 7);
  assert.equal(regrouper(sondes(8)).length, 1);
});
test('a scan where nobody answers, then another one', () => {
  const g = regrouper([...sondes(112), ...sondes(112), ecrire(0x76, [])]);
  assert.deepEqual(
    g.map(({ fois, rang }) => [fois, rang]),
    [
      [2, 1],
      [1, 225],
    ],
  );
  assert.deepEqual(g[0].echange.parties, []);
  assert.equal(decrire(g[0].echange).phrase, 'La carte cherche qui est là : personne ne répond.');
});
test('a scan keeps where and when it was seen', () => {
  const pendant = { ligne: 3, passage: 1 };
  const [{ echange }] = regrouper(sondes(8, () => false, { bus: 'I2CEXT', pendant }));
  assert.deepEqual(
    [echange.bus, echange.origine, echange.coupe, echange.pendant],
    ['I2CEXT', 'mesure', false, pendant],
  );
});

test('the auto-increment bit of the LIS2MDL', () =>
  assert.equal(
    decrire(lire(0x1e, [0xe8], Array(6).fill(0))).phrase,
    'La carte lit 6 octets dans le LIS2MDL (0x1E) : le champ magnétique (registre 0x68).',
  ));
test('the pins of the MCP23009E, not only the buttons', () =>
  assert.match(
    decrire(lire(0x20, [0x09], [0xff])).phrase,
    /l’état de ses broches, dont les boutons de la croix \(registre 0x09\)/,
  ));

const partie = (adresse, sens, octets, accuses = [true, ...octets.map(() => true)]) => ({
  adresse,
  sens,
  octets,
  accuses,
});
const echange = (...parties) => ({ bus: 'I2CINT', origine: 'mesure', coupe: false, parties });

test('two addresses in one exchange are told part by part, without a register', () => {
  const d = decrire(echange(partie(0x76, 'ecriture', [0xf7]), partie(0x20, 'lecture', [1])));
  assert.equal(
    d.phrase,
    'La carte écrit 0xF7 dans le BME280 (0x76), puis lit 1 octet dans le MCP23009E (0x20).',
  );
  assert.equal(d.acteurs, 'carte ↔ BME280, MCP23009E');
});
test('a second address that never answered', () => {
  const d = decrire(
    echange(partie(0x76, 'ecriture', [0xf7]), partie(0x42, 'ecriture', [], [false])),
  );
  assert.equal(d.etat, 'personne');
  assert.equal(d.phrase, 'Personne ne répond à l’adresse 0x42. Vérifier l’adresse et le câblage.');
});
test('a byte refused by the second address is said to be sent to it', () =>
  assert.equal(
    decrire(
      echange(partie(0x76, 'ecriture', [0xf7]), partie(0x42, 'ecriture', [0x01], [true, false])),
    ).phrase,
    'L’octet 0x01, envoyé à l’adresse 0x42, n’a pas été acquitté.',
  ));
test('a cut exchange with two addresses names both', () =>
  assert.equal(
    decrire({
      ...echange(partie(0x76, 'ecriture', [0xf7]), partie(0x42, 'lecture', [1])),
      coupe: true,
    }).phrase,
    'L’échange avec le BME280 (0x76) et l’adresse 0x42 n’a pas de fin dans ce qui a été enregistré.',
  ));
test('two writings to the same address in one exchange are told one after the other', () => {
  const deux = ecrire(0x76, [0xf7]);
  deux.parties.push(...ecrire(0x76, [0x09]).parties);
  const d = decrire(deux);
  assert.equal(
    d.phrase,
    'La carte écrit 0xF7 dans le BME280 (0x76), puis écrit 0x09 dans le BME280 (0x76).',
  );
  assert.equal(d.resume, '2 octets');
});

test('two writings, then a reading, of the same address: no register is read in them', () => {
  const echange = ecrire(0x76, [0xf7]);
  echange.parties.push(...lire(0x76, [0x09], [1]).parties);
  assert.equal(
    decrire(echange).phrase,
    'La carte écrit 0xF7 dans le BME280 (0x76), puis écrit 0x09 dans le BME280 (0x76), puis lit 1 octet dans le BME280 (0x76).',
  );
});

test('a reading followed by a writing is told in that order', () => {
  assert.equal(
    decrire(echange(partie(0x76, 'lecture', [1, 2]), partie(0x76, 'ecriture', [0xf4, 0x25])))
      .phrase,
    'La carte lit 2 octets dans le BME280 (0x76), puis écrit 0xF4 0x25 dans le BME280 (0x76).',
  );
  assert.equal(
    decrire(
      echange(
        partie(0x76, 'ecriture', [0xf7]),
        partie(0x76, 'lecture', [1]),
        partie(0x76, 'ecriture', []),
      ),
    ).phrase,
    'La carte écrit 0xF7 dans le BME280 (0x76), puis lit 1 octet dans le BME280 (0x76), puis vérifie que le BME280 (0x76) répond.',
  );
});
test('no sentence without any part', () => {
  assert.equal(decrire(echange()).phrase, null);
  assert.equal(decrire({ ...echange(), coupe: true }).etat, 'coupe');
});
test('cut probes, or probes without a recorded acknowledge, are not a scan', () => {
  assert.equal(regrouper(sondes(8, () => false, { coupe: true })).length, 8);
  const muettes = sondes(8);
  for (const { parties } of muettes) parties[0].accuses = [];
  assert.equal(regrouper(muettes).length, 8);
});

// A scan of 112 addresses where 0x1E and 0x76 answer, with some exchanges replaced or added.
const balayageTrouble = (modifier) => {
  const liste = sondes(112, (adresse) => [0x1e, 0x76].includes(adresse));
  modifier(liste);
  return regrouper(liste);
};
const sansPartie = { ...absent, douteux: true, parties: [] };
const lignesDe = (g) => g.map(({ echange, fois, rang }) => [Boolean(echange.douteux), fois, rang]);

test('a doubtful probe in the middle of a scan makes the whole scan doubtful', () => {
  const g = balayageTrouble((liste) => (liste[50] = { ...liste[50], douteux: true }));
  assert.deepEqual(lignesDe(g), [[true, 1, 1]]);
  assert.deepEqual(g[0].echange.balayage, [0x1e, 0x76]);
  const d = decrire(g[0].echange);
  assert.deepEqual([d.phrase, d.etat, d.resume], [null, 'douteux', 'décodage douteux']);
});
test('a doubtful exchange without any part does not cut a scan', () => {
  const g = balayageTrouble((liste) => liste.splice(50, 1, sansPartie, sansPartie));
  assert.deepEqual(lignesDe(g), [[true, 1, 1]]);
  assert.equal(decrire(g[0].echange).phrase, null);
});
test('a doubtful exchange right after a scan keeps its line, and the scan is doubtful too', () => {
  const g = balayageTrouble((liste) => liste.push(sansPartie));
  assert.deepEqual(lignesDe(g), [
    [true, 1, 1],
    [true, 1, 113],
  ]);
  assert.equal(decrire(g[0].echange).phrase, null);
});
test('a doubtful exchange just before a scan keeps its line, and the scan is doubtful too', () => {
  const g = balayageTrouble((liste) => liste.unshift(sansPartie));
  assert.deepEqual(lignesDe(g), [
    [true, 1, 1],
    [true, 1, 2],
  ]);
  assert.equal(decrire(g[1].echange).phrase, null);
});
test('a doubt that cannot be a probe of the scan leaves it certain', () => {
  const ailleurs = { ...sansPartie, bus: 'I2CEXT' };
  const ecriture = ecrire(0x76, [0xf4], { douteux: true });
  for (const voisin of [ailleurs, ecriture]) {
    assert.equal(balayageTrouble((liste) => liste.push(voisin))[0].echange.douteux, undefined);
    assert.equal(balayageTrouble((liste) => liste.unshift(voisin))[1].echange.douteux, undefined);
  }
});
test('doubtful exchanges do not count among the eight probes of a scan', () => {
  const liste = sondes(8);
  liste.splice(4, 1, sansPartie);
  assert.equal(regrouper(liste).length, 8);
});
test('the address read in a doubtful exchange takes no part in the order of a scan', () => {
  // A glitch makes a reading at a lower address, or merges two probes in one exchange.
  const fantome = { ...sonde(0x08, true, { douteux: true }) };
  fantome.parties = [{ ...fantome.parties[0], sens: 'lecture' }];
  const deux = { ...absent, douteux: true, parties: [...absent.parties, ...absent.parties] };
  for (const trouble of [fantome, deux]) {
    const g = balayageTrouble((liste) => liste.splice(50, 1, trouble));
    assert.deepEqual(lignesDe(g), [[true, 1, 1]]);
  }
});

test('the same gesture: address, direction and register, whatever the values', () => {
  const pression = lire(0x76, [0xf7], [1, 2]);
  assert.ok(memeGeste(pression, lire(0x76, [0xf7], [3, 4, 5])));
  assert.ok(memeGeste(ecrire(0x76, [0xf4, 1]), ecrire(0x76, [0xf4, 2])));
  assert.ok(!memeGeste(pression, lire(0x76, [0xf3], [1, 2])), 'another register');
  assert.ok(!memeGeste(pression, lire(0x77, [0xf7], [1, 2])), 'another address');
  assert.ok(!memeGeste(pression, ecrire(0x76, [0xf7])), 'another direction');
  // Two bytes of register on the VL53L1X.
  assert.ok(!memeGeste(ecrire(0x29, [0, 0x89]), ecrire(0x29, [0, 0x96])));
});

const message = (texte, plus) => ({
  bus: 'SERIE',
  origine: 'mesure',
  coupe: false,
  ...plus,
  parties: [{ sens: 'ecriture', octets: [...Buffer.from(texte)] }],
});
const phraseDuMessage = (texte, plus) => decrire(message(texte, plus)).phrase;

test('a serial message: its bytes, its text, its end of line', () => {
  const d = decrire(message('Bonjour\r\n'));
  assert.deepEqual([d.acteurs, d.resume, d.etat], ['carte → ordinateur', '9 octets', 'normal']);
  assert.equal(
    d.phrase,
    'La carte envoie 9 octets : le texte «\u00a0\u2068Bonjour\u2069\u00a0», puis la fin de ligne (\\r\\n).',
  );
  assert.equal(phraseDuMessage('Bonjour\r\n', { origine: 'simule' }), d.phrase);
});
test('a serial message without an end of line', () => {
  assert.equal(
    phraseDuMessage('a'),
    'La carte envoie 1 octet : le texte «\u00a0\u2068a\u2069\u00a0», sans fin de ligne.',
  );
  assert.match(phraseDuMessage('a\n'), /2 octets : .*, puis la fin de ligne \(\\n\)\./);
});
test('an empty line', () => {
  assert.equal(
    phraseDuMessage('\r\n'),
    'La carte envoie 2 octets : une ligne vide, avec la fin de ligne (\\r\\n).',
  );
  assert.equal(
    phraseDuMessage('\n'),
    'La carte envoie 1 octet : une ligne vide, avec la fin de ligne (\\n).',
  );
});
test('a tab or a lone return in a text is written as in Python', () =>
  assert.match(phraseDuMessage('a\tb\rc\r\n'), /le texte «\u00a0\u2068a\\tb\\rc\u2069\u00a0»/));
test('bytes that are not a text are listed, not turned into characters', () => {
  assert.equal(
    phraseDuMessage([0xff, 0x00]),
    'La carte envoie 2 octets : des octets qui ne forment pas un texte (0xFF 0x00), sans fin de ligne.',
  );
  assert.equal(
    phraseDuMessage([0xff, 13, 10]),
    'La carte envoie 3 octets : un octet qui n’est pas un texte (0xFF), puis la fin de ligne (\\r\\n).',
  );
  assert.equal(
    phraseDuMessage(Array(20).fill(0xff)),
    'La carte envoie 20 octets : des octets qui ne forment pas un texte, sans fin de ligne.',
  );
});
test('a text of more than 40 characters is shortened, counted in characters', () => {
  assert.match(phraseDuMessage('é'.repeat(40)), /«\u00a0\u2068é{40}\u2069\u00a0»/);
  assert.match(
    phraseDuMessage('😀'.repeat(41)),
    /164 octets : le texte «\u00a0\u2068(😀){40}…\u2069\u00a0»/u,
  );
});
test('a cut serial message states only what was seen', () => {
  const d = decrire(message('Bon', { coupe: true }));
  assert.deepEqual([d.etat, d.resume], ['coupe', 'sans fin']);
  assert.equal(
    d.phrase,
    'La carte envoie au moins 3 octets : le texte «\u00a0\u2068Bon\u2069\u00a0». La fin du message n’a pas été enregistrée.',
  );
  // The cut fell in the middle of a character, or between the two bytes of the end of line.
  for (const octets of [
    [0x42, 0xc3],
    [0x42, 0x0d],
  ]) {
    assert.match(
      phraseDuMessage(octets, { coupe: true }),
      /2 octets : le texte «\u00a0\u2068B\u2069\u00a0»\./,
    );
  }
  assert.equal(
    phraseDuMessage([0xc3], { coupe: true }),
    'La carte envoie au moins 1 octet. La fin du message n’a pas été enregistrée.',
  );
  assert.equal(phraseDuMessage([], { coupe: true }), null);
});
test('a doubtful serial message has no text and no sentence', () => {
  const d = decrire(message('Bon', { douteux: true }));
  assert.deepEqual(
    [d.etat, d.phrase, d.resume, d.acteurs],
    ['douteux', null, 'décodage douteux', 'carte → ordinateur'],
  );
});
test('the same serial messages one after the other make one line', () => {
  const liste = [message('a\r\n'), message('a\r\n'), message('b\r\n')];
  liste.push(message([], { douteux: true }), message([], { coupe: true }));
  assert.deepEqual(
    regrouper(liste).map(({ fois, rang }) => [fois, rang]),
    [
      [2, 1],
      [1, 3],
      [1, 4],
      [1, 5],
    ],
  );
  // Without any byte, it is not the probe of a scan.
  assert.equal(regrouper([message([])]).length, 1);
});
test('two serial messages are the same gesture, whatever their text', () => {
  assert.ok(memeGeste(message('1\r\n'), message('22\r\n')));
  assert.ok(memeGeste(message('a'), message([], { coupe: true })));
  assert.ok(!memeGeste(message([0xf7]), ecrire(0x76, [0xf7])));
  assert.ok(!memeGeste(ecrire(0x76, [0xf7]), message([0xf7])));
});

test('the extract of a serial message is its text, without its end of line', () => {
  const texte = (t, plus) => ({ texte: t, note: false, ...plus });
  assert.deepEqual(extrait(message('Été 21\r\n')), texte('Été 21'));
  assert.deepEqual(extrait(message('a  b\tc')), texte('a  b\\tc'));
  assert.deepEqual(extrait(message('ligne vide')), texte('ligne vide'));
  assert.deepEqual(extrait({ ...message('x'), parties: [{ octets: [0x61, 0xff] }] }), {
    texte: 'a0xFF',
    note: false,
  });
  assert.deepEqual(extrait(message('x'.repeat(80) + '\r\n')), texte('x'.repeat(80)));
  // A cut may leave a character unfinished: it is not shown.
  const coupe = { ...message('', { coupe: true }), parties: [{ octets: [0x61, 0xc3] }] };
  assert.deepEqual(extrait(coupe), texte('a'));
  assert.deepEqual(extrait(message('secret', { douteux: true })), texte(''));
});
test('an empty line or spaces alone are told by a note', () => {
  assert.deepEqual(extrait(message('\r\n')), { texte: 'ligne vide', note: true });
  assert.deepEqual(extrait(message(' \r\n')), { texte: '1 espace', note: true });
  assert.deepEqual(extrait(message('   \r\n')), { texte: '3 espaces', note: true });
  assert.match(phraseDuMessage('   \r\n'), /5 octets : 3 espaces, puis la fin de ligne/);
});
test('the extract of a long message is that of its start, never cutting a character', () => {
  const { texte } = extrait(message(`a${'é'.repeat(500)}\r\n`));
  assert.equal(texte, `a${'é'.repeat(99)}…`);
});
test('invisible characters and special spaces are written as codes', () => {
  const caches = 'a\u200Bb\u202Ec\u00A0d\u202Fe\u2028f\uFEFF\u200D';
  const dit = 'aU+200BbU+202EcU+00A0dU+202FeU+2028fU+FEFFU+200D';
  assert.equal(extrait(message(caches)).texte, dit);
  assert.ok(phraseDuMessage(caches).includes(`\u2068${dit}\u2069`));
});
test('an emoji joined to another one stays whole', () => {
  // A family, a woman astronaut with a skin tone, a rainbow flag, the flag of Scotland.
  const emojis = '👨\u200D👩\u200D👧 👩🏽\u200D🚀 🏳️\u200D🌈 🏴󠁧󠁢󠁳󠁣󠁴󠁿';
  assert.equal(extrait(message(emojis)).texte, emojis);
  assert.equal(extrait(message('a\u200D👧')).texte, 'aU+200D👧');
});
test('a simulated message that is cut goes on in the next one', () => {
  const d = decrire(message('Bon', { coupe: true, origine: 'simule' }));
  assert.deepEqual([d.etat, d.resume], ['normal', 'suite au message suivant']);
  assert.equal(
    d.phrase,
    'La carte envoie 3 octets : le texte «\u00a0\u2068Bon\u2069\u00a0». Ce message est long : la suite est dans le message suivant.',
  );
  // All its bytes are there: a lone head of character, or a return, is one of them.
  const octets = (liste) => ({
    ...message('', { coupe: true, origine: 'simule' }),
    parties: [{ sens: 'ecriture', octets: liste }],
  });
  assert.equal(extrait(octets([0x61, 0xc3])).texte, 'a0xC3');
  assert.match(decrire(octets([0x61, 0x0d])).phrase, /\u2068a\\r\u2069/);
});
test('a message already seen is not read again to gather the lines', () => {
  let lues = 0;
  const liste = ['a', 'b'].map((texte) => {
    const m = message(texte);
    const { octets } = m.parties[0];
    octets.toJSON = () => {
      lues++;
      return [...octets];
    };
    return m;
  });
  regrouper(liste);
  assert.equal(regrouper(liste).length, 2);
  assert.equal(lues, 2);
});

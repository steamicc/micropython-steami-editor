import assert from 'node:assert/strict';
import test from 'node:test';
import { enEchanges } from './jacdac.mjs';
import { decrire, enCours, extrait, memeGeste, regrouper, suiteDe } from './phrases.mjs';
import { trame as fabriquer } from '../simulateur/puces/ligneJacdac.mjs';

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
test('one byte alone, to a chip that is not known: nothing says that it is a register', () => {
  const { phrase, resume } = decrire(ecrire(0x42, [0x28]));
  assert.equal(phrase, 'La carte écrit 0x28 à l’adresse 0x42.');
  assert.equal(resume, '1 octet');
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

const LUMIERE = 'e031165675cb77ef';
const jdModules = {
  [LUMIERE]: [0x17dc9a1c],
  c0a4dacde50f2392: [0x1609d4f0],
  '837a000000000001': [0x183fc4a2],
  '5bed000000000001': [0x1473a263],
  acce000000000001: [0x1f140409],
};
const CMD = 1;
const ACK = 2;
const idDe = (hexa) => Uint8Array.from(Buffer.from(hexa, 'hex'));
const jdPaquets = (id, drapeaux, liste) => ({
  octets: [...fabriquer(idDe(id), drapeaux, liste)],
  juste: true,
  coupe: false,
});
const jd = (id, drapeaux, commande, charge = [], index = 1) =>
  jdPaquets(id, drapeaux, [{ index, commande, charge }]);
const jdAccuse = ({ octets }, id) => jd(id, 0, octets[0] | (octets[1] << 8), [], 0x3f);
const jacdac = (trames, plus) => enEchanges(trames, { modules: jdModules, ...plus });
const direJacdac = (trames, plus) => decrire(jacdac(trames, plus)[0]);
const LED = 'c0a4dacde50f2392';

test('an item is open only when the page says so, whatever it holds', () => {
  const invite = { bus: 'SERIE', origine: 'simule', parties: [{ octets: [0x3f] }] };
  const coupe = { bus: 'I2CINT', origine: 'simule', coupe: true, parties: [] };
  assert.equal(enCours(invite), false);
  assert.equal(enCours(coupe), false);
  assert.equal(enCours({ ...coupe, ouvertApres: 0 }), true);
});

test('what an open item has become: the first one of its bus among those that came after', () => {
  const [a, b] = ['I2CINT', 'I2CEXT'].map((bus) => (nom, plus) => ({ bus, nom, ...plus }));
  const suite = (echange, liste, oublies = 0) => {
    const devenu = suiteDe(echange, { liste, oublies });
    return devenu && [devenu.numero, devenu.echange.nom];
  };
  const ouvert = a('ouvert', { ouvertApres: 1 });
  // The other bus ends one: the open one comes after it.
  assert.deepEqual(suite(ouvert, [a('avant'), b('autre'), a('tenu', { ouvertApres: 2 })]), [
    3,
    'tenu',
  ]);
  // It ends itself, before the open one of the other bus or others of its own.
  assert.deepEqual(suite(ouvert, [a('avant'), a('fini'), a('suivant')]), [2, 'fini']);
  const second = b('second', { ouvertApres: 1 });
  assert.deepEqual(suite(second, [a('avant'), b('fini'), a('tenu', { ouvertApres: 2 })]), [
    2,
    'fini',
  ]);
  assert.deepEqual(suite(ouvert, [a('fini'), a('suivant')], 1), [2, 'fini']);
  // The one after may be forgotten: another one is not taken for it.
  assert.equal(suite(ouvert, [a('suivant')], 2), null);
  assert.equal(suite(ouvert, [a('avant'), b('autre')]), null);
});

test('an open item is still there after many of the other bus, as long as nothing of its own ended', () => {
  const partie = (adresse) => ({
    adresse,
    sens: 'ecriture',
    octets: [0xd0],
    accuses: [true, true],
  });
  const faire = (bus, adresse, plus) => ({ bus, parties: [partie(adresse)], ...plus });
  const ouvert = faire('I2CINT', 0x76, { ouvertApres: 1 });
  const autre = faire('I2CEXT', 0x50);
  const tenu = { ...ouvert, ouvertApres: 902 };
  const suite = (...liste) => suiteDe(ouvert, { liste, oublies: 900 });
  assert.deepEqual(suite(autre, autre, tenu), { numero: 903, echange: tenu });
  // Its bus has ended one since: the open one is another one.
  assert.equal(suite(autre, faire('I2CINT', 0x76), tenu), null);
  assert.equal(suite(autre, autre, faire('I2CINT', 0x20, { ouvertApres: 902 })), null);
  assert.equal(suite(autre, autre), null);
});

test('the open item among the same ones: their line is about it', () => {
  const fini = { bus: 'SERIE', origine: 'simule', parties: [{ octets: [0x3f] }] };
  const ouvert = { ...fini, ouvertApres: 1 };
  const [ligne] = regrouper([fini, ouvert]);
  assert.deepEqual([ligne.fois, ligne.rang], [2, 1]);
  assert.equal(ligne.echange, ouvert);
});

test('two reports of the same register in one frame: both are said, the last one is kept', () => {
  const deux = (...valeurs) =>
    direJacdac([
      jd(LUMIERE, CMD, 0x1101),
      jdPaquets(
        LUMIERE,
        0,
        valeurs.map((charge) => ({ index: 1, commande: 0x1101, charge })),
      ),
    ]);
  const d = deux([0, 0x40], [0, 0x80]);
  assert.match(d.phrase, /Le module répond 25 %, puis 50 %\.$/);
  assert.equal(d.resume, '50 %');
  assert.match(deux([0, 0x40], [0, 0x40]).phrase, /Le module répond 25 %\.$/);
  const retour = deux([0, 0x40], [0, 0x80], [0, 0x40]);
  assert.match(retour.phrase, /Le module répond 25 %, puis 50 %, puis 25 %\.$/);
});

test('a Jacdac reading: who asks what, and the value of the reply', () => {
  const d = direJacdac([jd(LUMIERE, CMD, 0x1101), jd(LUMIERE, 0, 0x1101, [0x0e, 0xed])]);
  assert.deepEqual(
    [d.acteurs, d.resume, d.etat],
    ['capteur de lumière e031 → carte', '92,6 %', 'normal'],
  );
  assert.equal(
    d.phrase,
    'La carte demande sa mesure au capteur de lumière (module e031). Le module répond 92,6 %.',
  );
});
test('a Jacdac reading whose value is a word', () => {
  const d = direJacdac([jd(LUMIERE, CMD, 0x1103), jd(LUMIERE, 0, 0x1103, [3, 0, 0, 0])]);
  assert.equal(d.resume, 'en veille');
  assert.match(d.phrase, /demande son état .* Le module répond «\u00a0en veille\u00a0»\.$/);
});
test('a Jacdac question whose reply was not seen', () => {
  const d = direJacdac([jd(LUMIERE, CMD, 0x1101)]);
  assert.deepEqual([d.resume, d.etat], ['sans réponse', 'personne']);
  assert.equal(
    d.phrase,
    'La carte demande sa mesure au capteur de lumière (module e031). La réponse du module n’a pas été vue.',
  );
  // Nothing hides from the simulator.
  const simule = direJacdac([jd(LUMIERE, CMD, 0x1101)], { origine: 'simule' });
  assert.match(simule.phrase, /Le module ne répond pas\.$/);
});
test('a Jacdac write, acknowledged or not', () => {
  const ecriture = jd(LED, CMD | ACK, 0x2001, [26]);
  const accusee = direJacdac([ecriture, jdAccuse(ecriture, LED)]);
  assert.deepEqual(
    [accusee.acteurs, accusee.resume, accusee.etat],
    ['carte → éclairage à LED c0a4', '10,2 %', 'normal'],
  );
  assert.equal(
    accusee.phrase,
    'La carte règle l’éclairage à LED (module c0a4) : sa luminosité, 10,2 %. Le module accuse réception.',
  );
  const seule = direJacdac([ecriture]);
  assert.deepEqual([seule.resume, seule.etat], ['sans accusé', 'personne']);
  assert.match(seule.phrase, /10,2 %\. L’accusé de réception du module n’a pas été vu\.$/);
  // None was asked for: none is missing.
  const sansDemande = direJacdac([jd(LED, CMD, 0x2001, [26])]);
  assert.equal(sansDemande.etat, 'normal');
  assert.match(sansDemande.phrase, /10,2 %\.$/);
});
test('the colours of a ring', () => {
  const pixels = jd(LED, CMD | ACK, 0x2002, Array(24).fill(9));
  const d = direJacdac([pixels, jdAccuse(pixels, LED)]);
  assert.equal(d.resume, '8 couleurs');
  assert.match(
    d.phrase,
    /^La carte règle l’éclairage à LED \(module c0a4\) : ses LED, 8 couleurs\./,
  );
});
test('a Jacdac command without a reply', () => {
  const id = '837a000000000001';
  const d = direJacdac([jd(id, CMD, 0x80, [25, 255])]);
  assert.deepEqual([d.acteurs, d.etat], ['carte → vibreur 837a', 'normal']);
  assert.equal(
    d.phrase,
    'La carte envoie une commande au vibreur (module 837a) : une vibration de 200 ms à 100 %.',
  );
  assert.match(direJacdac([jd(id, CMD, 0x80)]).phrase, / : l’arrêt de la vibration\.$/);
  assert.match(direJacdac([jd(id, CMD, 0x99, [1])]).phrase, / : commande 0x99, 0x01\.$/);
});
test('a command to the control service names the module alone', () => {
  const d = direJacdac([jd(LUMIERE, CMD, 0x81, [], 0)]);
  assert.equal(d.phrase, 'La carte envoie une commande au module e031 : l’ordre de se signaler.');
});
test('a Jacdac event', () => {
  const d = direJacdac([jd('5bed000000000001', 0, 0x8501)]);
  assert.deepEqual([d.acteurs, d.resume, d.etat], ['bouton 5bed → carte', 'un appui', 'normal']);
  assert.equal(d.phrase, 'Le bouton annonce un appui.');
  const secousse = direJacdac([jd('acce000000000001', 0, 0x818b)]);
  assert.equal(secousse.phrase, 'L’accéléromètre annonce une secousse.');
  const etat = direJacdac([jd('5bed000000000001', 0, 0x8104, [3, 0, 0, 0])]);
  assert.equal(etat.phrase, 'Le bouton annonce un changement d’état : «\u00a0en veille\u00a0».');
  const inconnu = direJacdac([jd('5bed000000000001', 0, 0x8155)]);
  assert.equal(inconnu.phrase, 'Le bouton annonce l’événement 0x55.');
});
test('the axes of the accelerometer are said to be those of the module', () => {
  const id = 'acce000000000001';
  const forces = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xf0, 0xff];
  const { phrase } = direJacdac([jd(id, CMD, 0x1101), jd(id, 0, 0x1101, forces)]);
  assert.match(phrase, /répond x 0 g, y 0 g, z -1 g\. Ces axes sont ceux du module/);
});
test('a Jacdac register, a service or a module that is not known', () => {
  assert.equal(
    direJacdac([jd(LUMIERE, CMD, 0x1155), jd(LUMIERE, 0, 0x1155, [1, 2])]).phrase,
    'La carte demande le registre 0x155 au capteur de lumière (module e031). Le module répond 0x01 0x02.',
  );
  const inconnu = 'abcd000000000001';
  const d = direJacdac([jd(inconnu, CMD, 0x1101), jd(inconnu, 0, 0x1101, [1, 2])]);
  assert.deepEqual([d.acteurs, d.resume], ['module abcd → carte', '2 octets']);
  assert.equal(
    d.phrase,
    'La carte demande le registre 0x101 du service 1 au module abcd. Le module répond 0x01 0x02.',
  );
  assert.equal(
    direJacdac([jd(inconnu, CMD, 0x2101, [7])]).phrase,
    'La carte règle le module abcd : le registre 0x101 du service 1, 0x07.',
  );
  assert.equal(
    direJacdac([jd(inconnu, 0, 0x8501)]).phrase,
    'Le module abcd annonce l’événement 0x01 du service 1.',
  );
  // Too few bytes for the format: no value is made up.
  const court = direJacdac([jd(LUMIERE, CMD, 0x1101), jd(LUMIERE, 0, 0x1101, [7])]);
  assert.match(court.phrase, /Le module répond 0x07\.$/);
});
test('a class that is announced but not known: a number still goes with its service', () => {
  const id = '5bed000000000002';
  const dite = (...trames) => direJacdac(trames, { modules: { [id]: [0x12345678] } }).phrase;
  assert.match(dite(jd(id, CMD, 0x1101)), /^La carte demande le registre 0x101 du service 1 au /);
  assert.match(dite(jd(id, CMD, 0x99)), / : commande 0x99 du service 1\.$/);
  assert.equal(dite(jd(id, 0, 0x8501)), 'Le module 5bed annonce l’événement 0x01 du service 1.');
});
test('the sign of a magnet, which the program does not get, is explained', () => {
  const id = 'a687000000000001';
  const trames = [jd(id, CMD, 0x1101), jd(id, 0, 0x1101, [0x00, 0xc0])];
  const { resume, phrase } = direJacdac(trames, { modules: { [id]: [0x12fe180f] } });
  assert.equal(resume, '-50 %');
  assert.match(
    phrase,
    / Le module répond -50 %\. Le signe indique le pôle de l’aimant : le programme reçoit la valeur sans signe\.$/,
  );
});
test('several packets in a frame of a module: each exchange tells its own', () => {
  const id = '5bed000000000001';
  const appui = { index: 1, commande: 0x8101, charge: [] };
  const relachement = { index: 1, commande: 0x8202, charge: [9, 0, 0, 0] };
  const rapport = { index: 1, commande: 0x1101, charge: [0xff, 0xff] };
  const [lecture, evenement] = jacdac([
    jd(id, CMD, 0x1101),
    jdPaquets(id, 0, [appui, rapport]),
  ]).map(decrire);
  assert.match(lecture.phrase, /Le module répond 100 %\.$/);
  assert.equal(evenement.phrase, 'Le bouton annonce un appui.');

  const deux = jacdac([jdPaquets(id, 0, [appui, relachement])]);
  assert.deepEqual(
    deux.map((e) => decrire(e).phrase),
    ['Le bouton annonce un appui.', 'Le bouton annonce un relâchement.'],
  );
  // They have the same bytes, and are not the same.
  assert.equal(regrouper(deux).length, 2);
  assert.ok(!memeGeste(...deux));
  assert.ok(memeGeste(deux[1], jacdac([jd(id, 0, 0x8302, [1, 0, 0, 0])])[0]));

  const presence = { index: 0, commande: 0, charge: [1, 3, 0, 0, 0x63, 0xa2, 0x73, 0x14] };
  const [, annonce] = jacdac([jdPaquets(id, 0, [appui, presence])]).map(decrire);
  assert.equal(annonce.phrase, 'Le module 5bed annonce sa présence et ses services : bouton.');
});
test('several packets in a frame of the board are counted, not told', () => {
  const vide = { index: 1, commande: 0x1101, charge: [] };
  const d = decrire(jacdac([jdPaquets(LUMIERE, CMD, [vide, vide])])[0]);
  assert.equal(d.phrase, 'La carte envoie 2 paquets au module e031.');
});
test('the background of the Jacdac line', () => {
  const annonce = jd(LUMIERE, 0, 0, [1, 3, 0, 0, 0x1c, 0x9a, 0xdc, 0x17, 1, 0, 0, 0x12], 0);
  const d = direJacdac([annonce]);
  assert.deepEqual([d.acteurs, d.resume], ['module e031 → tous', 'annonce']);
  assert.equal(
    d.phrase,
    'Le module e031 annonce sa présence et ses services : capteur de lumière et 0x12000001.',
  );
  const client = direJacdac([jd('1221000000000001', 0, 0, [1, 0x0f, 1, 0], 0)]);
  assert.equal(client.resume, 'annonce');
  assert.match(client.phrase, /^Annonce sans service, comme celle que la carte envoie/);
  const arret = direJacdac([jd('5ac9a41faaaaaaaa', CMD | 4, 0x80, [], 0x3d)]);
  assert.deepEqual([arret.acteurs, arret.resume], ['? → tous', 'diffusion']);
  assert.equal(
    arret.phrase,
    'Message à tous les modules qui ont ce service : module d’alimentation (commande 0x80).',
  );
  const appel = direJacdac([jd('00000000aaaaaaaa', CMD | 4, 0, [], 0x3d)]);
  assert.equal(appel.phrase, 'Demande à tous les modules d’annoncer leur présence.');
  const seule = direJacdac([jd(LUMIERE, 0, 0x1101, [1, 2])]);
  assert.equal(seule.resume, 'trame isolée');
  assert.equal(
    seule.phrase,
    'Le capteur de lumière (module e031) envoie une trame qui ne répond à aucune demande encore en attente dans ce qui a été vu.',
  );
});
test('a doubtful or cut Jacdac frame gives no sentence, no name and no value', () => {
  const bonne = jd(LUMIERE, 0, 0x1101, [0x0e, 0xed]);
  const fausse = direJacdac([{ ...bonne, juste: false }]);
  assert.deepEqual(fausse, {
    acteurs: '? → ?',
    resume: 'décodage douteux',
    phrase: null,
    etat: 'douteux',
  });
  const coupee = direJacdac([{ ...bonne, juste: false, coupe: true }]);
  assert.deepEqual(coupee, { acteurs: '? → ?', resume: 'sans fin', phrase: null, etat: 'coupe' });
});
test('the same Jacdac exchanges in a row make one line, another value a new one', () => {
  const lecture = (valeur) => [jd(LUMIERE, CMD, 0x1101), jd(LUMIERE, 0, 0x1101, [valeur, 0xed])];
  const lignes = regrouper(jacdac([...lecture(1), ...lecture(1), ...lecture(2)]));
  assert.deepEqual(
    lignes.map(({ fois, rang }) => [fois, rang]),
    [
      [2, 1],
      [1, 3],
    ],
  );
});
test('the same Jacdac gesture, whatever its value', () => {
  const une = (...trames) => jacdac(trames)[0];
  const lecture = une(jd(LUMIERE, CMD, 0x1101), jd(LUMIERE, 0, 0x1101, [1, 2]));
  assert.ok(memeGeste(lecture, une(jd(LUMIERE, CMD, 0x1101))));
  assert.ok(!memeGeste(lecture, une(jd(LUMIERE, CMD, 0x1103))));
  assert.ok(!memeGeste(lecture, une(jd(LED, CMD, 0x1101))));
  assert.ok(memeGeste(une(jd(LED, CMD, 0x2001, [1])), une(jd(LED, CMD, 0x2001, [2]))));
  // The counter of an event is not part of it.
  const bouton = '5bed000000000001';
  assert.ok(memeGeste(une(jd(bouton, 0, 0x8501)), une(jd(bouton, 0, 0x8601))));
  assert.ok(!memeGeste(une(jd(bouton, 0, 0x8501)), une(jd(bouton, 0, 0x8502))));
  const fausse = une({ ...jd(LUMIERE, CMD, 0x1101), juste: false });
  assert.ok(!memeGeste(lecture, fausse));
});
test('a module that is known from now on starts a new line', () => {
  const trames = [jd(LUMIERE, CMD, 0x1101), jd(LUMIERE, 0, 0x1101, [1, 2])];
  const [avant] = jacdac(trames, { modules: {} });
  const [apres] = jacdac(trames);
  assert.equal(regrouper([avant, avant, apres]).length, 2);
});

// An exchange of the SPI bus (bus/spi.mjs): one byte each way at the same time.
const texteEnOctets = (texte) => [...Buffer.from(texte)];
const spi = (envoyes, recus, { selection = true, ...plus } = {}) => ({
  bus: 'SPIEXT',
  origine: 'mesure',
  selection,
  coupe: false,
  ...plus,
  parties: [{ sens: 'double', envoyes, recus, reperes: [] }],
});
const STEAMI = texteEnOctets('STeaMi');
const TEXTE = 'le texte «\u00a0\u2068STeaMi\u2069\u00a0»';

test('SPI: a readable text sent, other bytes received', () => {
  const d = decrire(spi(STEAMI, [1, 2, 3, 4, 5, 6]));
  assert.deepEqual(
    [d.acteurs, d.resume, d.etat],
    ['carte ↔ module', '6 octets dans chaque sens', 'normal'],
  );
  assert.equal(
    d.phrase,
    `La carte envoie 6 octets : ${TEXTE}. En même temps, elle en reçoit 6 : des octets qui ne forment pas un texte (0x01 0x02 0x03 0x04 0x05 0x06).`,
  );
  assert.equal(
    decrire(spi([0x9f], [0x41])).phrase,
    'La carte envoie 1 octet : un octet qui n’est pas un texte (0x9F). En même temps, elle en reçoit 1 : le texte «\u00a0\u2068A\u2069\u00a0».',
  );
});

test('SPI: the bytes received are those sent', () => {
  assert.equal(
    decrire(spi(STEAMI, STEAMI)).phrase,
    `La carte envoie 6 octets : ${TEXTE}. En même temps, elle en reçoit 6 : les mêmes. C’est le cas quand un fil relie P14 et P15.`,
  );
  assert.match(decrire(spi([0x41], [0x41])).phrase, /elle en reçoit 1 : le même\./);
});

test('SPI: all the bytes received at 0x00 or at 0xFF', () => {
  for (const [octet, dit] of [
    [0x00, '0x00'],
    [0xff, '0xFF'],
  ]) {
    assert.equal(
      decrire(spi(STEAMI, Array(6).fill(octet))).phrase,
      `La carte envoie 6 octets : ${TEXTE}. En même temps, elle en reçoit 6. Tous les octets reçus valent ${dit} : le module ne répond peut-être pas, ou rien n’est branché.`,
    );
    // A reading: what is sent says nothing, and receiving the same is no wire.
    assert.equal(
      decrire(spi([octet, octet], [octet, octet])).phrase,
      `La carte envoie 2 octets : tous à ${dit}. En même temps, elle en reçoit 2. Tous les octets reçus valent ${dit} : le module ne répond peut-être pas, ou rien n’est branché.`,
    );
  }
});

test('SPI: a single byte at 0x00 or 0xFF is no hint of anything', () => {
  for (const octet of [0x00, 0xff]) {
    assert.doesNotMatch(decrire(spi([0x9f], [octet])).phrase, /Tous|fil/);
    assert.doesNotMatch(decrire(spi([octet], [octet])).phrase, /Tous|fil|même\./);
  }
});

test('SPI: the selection not seen', () => {
  const d = decrire(spi([0x12, 0x34], [0x56, 0x78], { selection: false }));
  assert.match(d.phrase, /\. Signal de sélection non vu sur P16\.$/);
  assert.equal(d.etat, 'normal');
  assert.doesNotMatch(decrire(spi([0x12], [0x56])).phrase, /P16/);
});

test('SPI: a doubtful exchange says why, and nothing of its bytes', () => {
  const dites = {
    rapide: 'Horloge trop rapide pour cette capture : essayer avec baudrate=1_000_000.',
    reglage:
      'Réglage du SPI non connu (SPI fermé, réglage changé pendant la capture, ou SoftSPI) : le signal est montré, sans les octets.',
    bits: 'Signal incomplet : le nombre de bits n’est pas un multiple de 8, aucun octet n’est affiché.',
  };
  for (const [raison, phrase] of Object.entries(dites)) {
    for (const selection of [true, false]) {
      // Even given bytes, none is told.
      const d = decrire(spi(STEAMI, STEAMI, { selection, douteux: true, raison }));
      assert.deepEqual(
        [d.phrase, d.etat, d.resume],
        [phrase, 'douteux', 'décodage douteux'],
        raison,
      );
    }
  }
});

test('SPI: a cut transfer tells what was seen of it, without any hint', () => {
  const d = decrire(spi([0x53, 0x54], [0, 0], { coupe: true }));
  assert.deepEqual([d.etat, d.resume], ['coupe', 'sans fin']);
  assert.equal(
    d.phrase,
    'La carte envoie au moins 2 octets : le texte «\u00a0\u2068ST\u2069\u00a0». En même temps, elle en reçoit au moins 2 : tous à 0x00. La fin de l’échange n’a pas été enregistrée.',
  );
  assert.equal(
    decrire(spi([], [], { coupe: true })).phrase,
    'La fin de l’échange n’a pas été enregistrée : aucun octet entier n’a été vu.',
  );
});

test('SPI: a long transfer is counted, a simulated one is told the same way', () => {
  const longue = Array.from({ length: 300 }, (_, i) => i % 256);
  assert.equal(
    decrire(spi(longue, longue)).phrase,
    'La carte envoie 300 octets : des octets qui ne forment pas un texte. En même temps, elle en reçoit 300 : les mêmes. C’est le cas quand un fil relie P14 et P15.',
  );
  assert.equal(
    decrire(spi(STEAMI, STEAMI, { origine: 'simule' })).phrase,
    decrire(spi(STEAMI, STEAMI)).phrase,
  );
  const vide = decrire(spi([], []));
  assert.deepEqual([vide.resume, vide.phrase, vide.etat], ['aucun octet', null, 'normal']);
});

test('SPI: the same exchanges in a row are one line, whatever their times', () => {
  const a = (debut, envoyes = [1], recus = [0]) => spi(envoyes, recus, { debut, fin: debut + 1 });
  const lignes = regrouper([
    a(0),
    a(10),
    a(20, [2]),
    a(30, [2], [3]),
    spi([2], [3], { selection: false }),
    spi([], [], { douteux: true, raison: 'rapide' }),
    spi([], [], { douteux: true, raison: 'bits' }),
  ]);
  assert.deepEqual(
    lignes.map(({ fois }) => fois),
    [2, 1, 1, 1, 1, 1],
  );
  assert.ok(memeGeste(a(0), a(9, [7], [8])));
  assert.ok(!memeGeste(a(0), ecrire(0x76, [1])));
});

test('SPI: a character cut in two by the end of the memory is left out', () => {
  const coupes = [...new TextEncoder().encode('étéé')].slice(0, 6);
  const { phrase } = decrire(spi(coupes, coupes, { coupe: true }));
  assert.match(
    phrase,
    /au moins 6 octets : le texte «.{2}été.{2}»\. .* au moins 6 : le texte «.{2}été.{2}»\./,
  );
  assert.match(decrire(spi([0xc3], [0xc3], { coupe: true })).phrase, /0xC3/);
});

test('SPI: a doubtful exchange right after an I2C probe stays apart', () => {
  const sonde = {
    bus: 'I2CEXT',
    origine: 'mesure',
    coupe: false,
    parties: [{ adresse: 0x3c, sens: 'ecriture', octets: [], accuses: [false] }],
  };
  const douteux = spi([], [], { douteux: true, raison: 'rapide' });
  assert.equal(regrouper([sonde, douteux]).length, 2);
  assert.equal(regrouper([douteux, sonde]).length, 2);
});

test('SPI: an irregular clock has its own words', () => {
  const d = decrire(spi([], [], { douteux: true, raison: 'signal' }));
  assert.equal(
    d.phrase,
    'Signal irrégulier : l’horloge ne suit pas le réglage du SPI, aucun octet n’est affiché.',
  );
});

const coupeDite = (envoyes, recus) => decrire(spi(envoyes, recus, { coupe: true })).phrase;
const dites = (envoye, recu, n) =>
  `La carte envoie au moins ${n} octets : ${envoye}. En même temps, elle en reçoit au moins ${n} : ${recu}. La fin de l’échange n’a pas été enregistrée.`;
const binaire = (valeurs) => `des octets qui ne forment pas un texte (${valeurs})`;

test('SPI: a cut transfer of binary data is told with all its bytes', () => {
  // A last byte that could start a character is an ordinary one in binary data.
  assert.equal(
    coupeDite([0, 0, 0xc3], [0xff, 0xff, 0xe2]),
    dites(binaire('0x00 0x00 0xC3'), binaire('0xFF 0xFF 0xE2'), 3),
  );
  assert.equal(
    coupeDite([0x9f, 0, 0, 0], [0, 0, 0, 0xef]),
    dites(binaire('0x9F 0x00 0x00 0x00'), binaire('0x00 0x00 0x00 0xEF'), 4),
  );
  assert.equal(
    coupeDite([0x01, 0xc3], [0x80, 0xc3]),
    dites(binaire('0x01 0xC3'), binaire('0x80 0xC3'), 2),
  );
  assert.equal(coupeDite([0xff, 0xff], [0, 0]), dites('tous à 0xFF', 'tous à 0x00', 2));
});

const simule = (envoyes, recus, plus) => spi(envoyes, recus, { origine: 'simule', ...plus });

test('SPI: a long simulated exchange goes on in the next one', () => {
  const d = decrire(simule(STEAMI, STEAMI, { coupe: true, suite: true }));
  assert.deepEqual([d.etat, d.resume], ['normal', '6 octets, suite au suivant']);
  assert.equal(
    d.phrase,
    `${decrire(spi(STEAMI, STEAMI)).phrase} L’échange est long : la suite est dans le suivant.`,
  );
  const hors = decrire(simule([1], [0], { coupe: true, suite: true, selection: false }));
  assert.match(hors.phrase, /sur P16 n’écoute pas\. L’échange est long/);
});

test('SPI: a simulated selection that is not released yet is no error', () => {
  const d = decrire(simule(STEAMI, STEAMI, { coupe: true }));
  assert.deepEqual([d.etat, d.resume], ['normal', '6 octets, P16 encore à 0']);
  assert.equal(
    d.phrase,
    `${decrire(spi(STEAMI, STEAMI)).phrase} L’échange n’est pas terminé : le programme n’a pas encore remis P16 à 1 (par exemple avec cs.on()).`,
  );
});

test('SPI: a simulated exchange without selection', () => {
  const d = decrire(simule([0x12], [0], { selection: false }));
  // The page knows P16 only: a module may be selected by another pin.
  assert.match(
    d.phrase,
    /\. P16 n’est pas à 0 : un module dont la sélection est sur P16 n’écoute pas\.$/,
  );
  assert.doesNotMatch(d.phrase, /non vu/);
});

test('SPI: a whole exchange, one that goes on and a held one are three lines', () => {
  const lignes = regrouper([
    simule([1], [0], { coupe: true, suite: true }),
    simule([1], [0], { coupe: true, suite: true }),
    simule([1], [0], { coupe: true }),
    simule([1], [0], {}),
  ]);
  assert.deepEqual(
    lignes.map(({ fois }) => fois),
    [2, 1, 1],
  );
});

test('SPI: simulated zeros sent back by the wire are no silent module', () => {
  for (const octets of [[0, 0, 0, 0], [0]]) {
    const { phrase } = decrire(simule(octets, octets));
    assert.match(phrase, /elle en reçoit \d : (les mêmes|le même)\. C’est le cas quand un fil/);
    assert.doesNotMatch(phrase, /répond/);
  }
  // Laid or taken off while P16 was held: only the bytes are told.
  assert.doesNotMatch(decrire(simule([0, 0, 7], [0, 0, 0])).phrase, /répond|fil|mêmes/);
  assert.doesNotMatch(decrire(simule([1, 2], [0, 0])).phrase, /répond/);
});

test('SPI: a simulated exchange without the wire says that nothing is there to answer', () => {
  const rien =
    'Aucun module SPI n’est simulé : sans le fil entre P14 et P15, la carte ne reçoit que des zéros.';
  assert.equal(
    decrire(simule([0, 0], [0, 0], { sansFil: true })).phrase,
    `La carte envoie 2 octets : tous à 0x00. En même temps, elle en reçoit 2 : tous à 0x00. ${rien}`,
  );
  for (const envoyes of [STEAMI, [0x9f], [0]]) {
    const recus = envoyes.map(() => 0);
    const { phrase } = decrire(simule(envoyes, recus, { sansFil: true }));
    assert.ok(phrase.endsWith(` ${rien}`), phrase);
    assert.doesNotMatch(phrase, /peut-être|mêmes|le même/);
  }
});

test('SPI: the exchange that follows a cut one says so', () => {
  const d = decrire(simule(STEAMI, STEAMI, { reprise: true }));
  assert.equal(
    d.phrase,
    `C’est la suite de l’échange précédent. ${decrire(spi(STEAMI, STEAMI)).phrase}`,
  );
});

test('SPI: once the program is over, a held selection will not be released', () => {
  const tenu = simule(STEAMI, STEAMI, { coupe: true });
  const { phrase } = decrire(tenu, { fini: true });
  assert.equal(
    phrase,
    `${decrire(spi(STEAMI, STEAMI)).phrase} L’échange n’a pas été terminé : le programme s’est arrêté sans remettre P16 à 1 (par exemple avec cs.on()).`,
  );
  assert.match(decrire(tenu).phrase, /pas encore/);
});

test('SPI: the wire and the continuation keep lines apart', () => {
  const lignes = regrouper([
    simule([0], [0]),
    simule([0], [0], { sansFil: true }),
    simule([0], [0], { sansFil: true, reprise: true }),
  ]);
  assert.equal(lignes.length, 3);
});

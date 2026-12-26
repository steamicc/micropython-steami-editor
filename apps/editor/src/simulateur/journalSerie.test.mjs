import assert from 'node:assert/strict';
import test from 'node:test';
import { MESSAGE_MAX, creerJournalSerie } from './journalSerie.mjs';

function banc(options) {
  const envois = [];
  const horloge = { t: 0 };
  const journal = creerJournalSerie({
    envoyer: (lot) => envois.push(lot),
    horloge: () => horloge.t,
    ...options,
  });
  const ecrire = (texte) => {
    for (const octet of new TextEncoder().encode(texte)) journal.octet(octet);
  };
  // What has been sent after all has left.
  const tout = () => {
    journal.vider();
    return envois.flatMap(({ liste }) => liste);
  };
  return { journal, envois, horloge, ecrire, tout };
}

const octetsDe = ({ parties }) => parties[0].octets;
const texteDe = (message) => new TextDecoder().decode(Uint8Array.from(octetsDe(message)));

test('one message a line, with the \\r that the board adds before each \\n', () => {
  const { ecrire, tout } = banc();
  ecrire('Bonjour\né\r\n');
  const [premier, second, ...autres] = tout();
  assert.deepEqual(premier, {
    bus: 'SERIE',
    origine: 'simule',
    coupe: false,
    parties: [{ sens: 'ecriture', octets: [...Buffer.from('Bonjour\r\n')] }],
  });
  assert.equal(octetsDe(premier).length, 9);
  // The board adds its own even after that of the program.
  assert.equal(texteDe(second), 'é\r\r\n');
  assert.deepEqual(autres, []);
});

test('an unfinished line is told apart, then completed in the same message', () => {
  const { journal, envois, horloge, ecrire } = banc();
  ecrire('a');
  assert.equal(journal.avantAttente(), 100);
  horloge.t = 100;
  journal.relancer();
  assert.deepEqual(envois[0].liste, []);
  assert.equal(texteDe(envois[0].ouvert), 'a');
  // Nothing new: nothing is sent.
  horloge.t = 300;
  journal.relancer();
  assert.equal(envois.length, 1);
  assert.equal(journal.avantAttente(), Infinity);
  ecrire('b\n');
  journal.expedier();
  assert.equal(envois.length, 2);
  assert.deepEqual(envois[1].liste.map(texteDe), ['ab\r\n']);
  assert.equal(envois[1].ouvert, undefined);
  // What was sent is not changed afterwards.
  assert.equal(texteDe(envois[0].ouvert), 'a');
});

test('the unfinished line goes with each batch, and ends with what ran, not cut', () => {
  const { journal, envois, ecrire, tout } = banc();
  ecrire('x\ny');
  journal.expedier();
  assert.deepEqual(envois[0].liste.map(texteDe), ['x\r\n']);
  assert.equal(texteDe(envois[0].ouvert), 'y');
  assert.deepEqual(
    tout().map((m) => [texteDe(m), m.coupe]),
    [
      ['x\r\n', false],
      ['y', false],
    ],
  );
});

test('couper() ends the line that is open', () => {
  const { journal, ecrire, tout } = banc();
  journal.couper();
  ecrire('? ');
  journal.couper();
  ecrire('z\n');
  assert.deepEqual(tout().map(texteDe), ['? ', 'z\r\n']);
});

test('an endless line is cut, never inside a character', () => {
  const { ecrire, tout } = banc();
  ecrire(`${'x'.repeat(MESSAGE_MAX - 1)}€suite\n`);
  const [premier, second] = tout();
  assert.equal(octetsDe(premier).length, MESSAGE_MAX + 2);
  assert.equal(premier.coupe, true);
  assert.ok(texteDe(premier).endsWith('x€'));
  assert.equal(texteDe(second), 'suite\r\n');
  assert.equal(second.coupe, false);
});

test('a line of exactly the limit is not cut before its end', () => {
  const { ecrire, tout } = banc();
  ecrire(`${'x'.repeat(MESSAGE_MAX)}\n`);
  const [message, ...autres] = tout();
  assert.equal(octetsDe(message).length, MESSAGE_MAX + 2);
  assert.equal(message.coupe, false);
  assert.deepEqual(autres, []);
});

test('bytes that no character starts are cut too', () => {
  const { journal, tout } = banc();
  for (let i = 0; i < 3 * MESSAGE_MAX; i++) journal.octet(0x80);
  assert.ok(tout().every((m) => octetsDe(m).length <= MESSAGE_MAX + 3));
});

test('the last messages only, and how many before them are lost', () => {
  const { envois, ecrire, journal } = banc({ taille: 3 });
  for (let i = 0; i < 10; i++) ecrire(`${i}\n`);
  journal.vider();
  assert.deepEqual(envois.at(-1).liste.map(texteDe), ['7\r\n', '8\r\n', '9\r\n']);
  assert.equal(
    envois.reduce((n, lot) => n + lot.liste.length + lot.oublies, 0),
    10,
  );
});

test('the lines of the observed line tell it, also when its end comes late', () => {
  const { journal, envois, horloge, ecrire } = banc();
  const pendant = { ligne: 2, passage: 1 };
  ecrire('avant\n');
  journal.pendant(pendant);
  ecrire('tot\n');
  horloge.t = 60; // beyond the time that a line is trusted without its end
  ecrire('tard\nouvert');
  journal.sortir();
  ecrire('\n');
  journal.expedier();
  const liste = envois.flatMap((lot) => lot.liste);
  assert.deepEqual(
    liste.map((m) => m.pendant),
    [undefined, pendant, undefined, pendant],
  );
  assert.deepEqual(
    envois.flatMap((lot) => lot.plages ?? []),
    [{ de: 1, a: 3, pendant }],
  );
});

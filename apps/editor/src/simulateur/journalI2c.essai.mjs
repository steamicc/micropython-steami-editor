// The I2C journal in the real engine, with the drivers of the library.
import assert from 'node:assert/strict';
import test from 'node:test';
import { lancer } from './banc.mjs';

// Runs a program; gives what lancer() gives, the batches and their exchanges.
async function observer(programme, { surLot, ...options } = {}) {
  const lots = [];
  const essai = await lancer(programme, {
    ...options,
    courrier: {
      echanges(lot) {
        lots.push(lot);
        surLot?.();
      },
    },
  });
  return { ...essai, lots, echanges: () => lots.flatMap((lot) => lot.liste) };
}

const BME280 = 0x76;
const partiesDe = (echange) =>
  echange.parties.map(({ adresse, sens, octets }) => ({ adresse, sens, octets }));
const vide = ({ parties, balayage }) => parties.length === 0 && !balayage;

test('a measure of the BME280: it is started, then read in one exchange', async () => {
  const { fin, texte, moteur, lots, echanges } = await observer(`from steami import Temperature
capteur = Temperature()
capteur.read()
`);
  assert.equal(fin, 'normale', texte);
  const avant = echanges().length;
  assert.equal(moteur.commander('capteur.read()').fin, 'normale', texte);
  const second = lots.flatMap((lot) => lot.liste).slice(avant);
  assert.ok(!second.some(vide), 'no empty exchange');
  assert.ok(second.every((e) => e.origine === 'simule' && e.bus === 'I2CINT' && !e.coupe));

  const lance = second.findIndex(({ parties: [p] }) => {
    const [registre, valeur] = p.octets;
    return p.adresse === BME280 && p.sens === 'ecriture' && registre === 0xf4 && (valeur & 3) === 1;
  });
  assert.ok(lance >= 0, JSON.stringify(second));
  const lu = second.slice(lance).find(({ parties: [p] }) => p.octets[0] === 0xf7);
  assert.deepEqual(partiesDe(lu)[0], { adresse: BME280, sens: 'ecriture', octets: [0xf7] });
  assert.equal(lu.parties.length, 2);
  assert.equal(lu.parties[1].sens, 'lecture');
  assert.equal(lu.parties[1].octets.length, 8);
});

test('a scan gives the same list, and one line in the journal', async () => {
  const { fin, texte, echanges } = await observer(`from steami import Steami
print(Steami.i2c().scan())
`);
  assert.equal(fin, 'normale', texte);
  const liste = JSON.parse(texte.trim().split('\n').at(-1));
  assert.deepEqual(liste, [0x1e, 0x20, 0x29, 0x3b, 0x55, 0x6b, 0x76]);
  const balayages = echanges().filter((e) => e.balayage);
  assert.equal(balayages.length, 1, JSON.stringify(echanges()));
  assert.deepEqual(balayages[0].balayage, liste);
});

test('a missing device raises the same error, and is in the journal', async () => {
  const { fin, texte, echanges } = await observer(`from steami import Steami
try:
    Steami.i2c().readfrom_mem(0x77, 0xD0, 1)
except OSError as erreur:
    print(repr(erreur))
`);
  assert.equal(fin, 'normale', texte);
  assert.equal(texte.trim().split('\n').at(-1), 'OSError(19,)');
  const absents = echanges().filter((e) => e.parties[0]?.adresse === 0x77);
  assert.deepEqual(
    absents.map((e) => [e.coupe, e.parties]),
    [[false, [{ adresse: 0x77, sens: 'ecriture', octets: [], accuses: [false] }]]],
  );
});

test('a program that reads without a pause: batches of the last 500', async () => {
  let debut = null;
  let page = null;
  const { lots } = await observer(
    `from steami import Steami
bus = Steami.i2c()
while True:
    bus.readfrom_mem(0x76, 0xD0, 1)
`,
    {
      preparer: (laPage) => (page = laPage),
      // As « Arrêter », after a second of exchanges.
      surLot() {
        debut ??= Date.now();
        if (Date.now() - debut >= 900) page.interrompre();
      },
    },
  );
  assert.ok(lots.length <= 15, `${lots.length} batches`);
  assert.ok(lots.every((lot) => lot.liste.length <= 500));
  assert.ok(lots.reduce((n, lot) => n + lot.oublies, 0) > 0);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csvDeCapture } from './chronogrammes.mjs';
import { fausseSortie } from './fausseSortie.mjs';
import { ErreurCapture, creerLecture, placerFront, signer } from './lecture.mjs';

const options = { broches: ['P1', 'P3'], frequence: 100000, echantillons: 6 };
const SIX = [0x01, 0x11, 0x20];

function lire(texte, reglages = options) {
  const lecture = creerLecture(reglages);
  lecture.ajouter(texte);
  return lecture.capture();
}

function codeDe(texte, reglages) {
  try {
    lire(texte, reglages);
  } catch (e) {
    assert.ok(e instanceof ErreurCapture);
    return e.code;
  }
  return null;
}

test('signer gives the CRC-32 of zlib and of binascii', () => {
  assert.equal(signer('abc'), 'abc 891568578');
});

test('decodes 6 samples, low nibble first', () => {
  const r = lire(fausseSortie({ octets: SIX }));
  assert.deepEqual([...r.echantillons], [1, 0, 1, 1, 0, 2]);
  assert.ok(r.echantillons instanceof Uint8Array);
  assert.deepEqual(r.broches, options.broches);
  assert.equal(r.frequence, 100000);
});

test('ignores the other lines and accepts LF', () => {
  const sortie = fausseSortie({ octets: SIX }).replaceAll('\r', '');
  const texte = `MicroPython v1.2\r\n>>> \r\n> \r\n${sortie}>>> `;
  assert.deepEqual([...lire(texte).echantillons], [1, 0, 1, 1, 0, 2]);
});

test('an odd count ignores the high nibble of the last byte', () => {
  const texte = fausseSortie({ octets: [0x01, 0xf1], n: 3 });
  assert.deepEqual([...lire(texte).echantillons], [1, 0, 1]);
});

test('no edge, a DMA error or stall: nothing to ask for again', () => {
  for (const [texte, code] of [
    ['>>> \nLA:AUCUN_FRONT\n', 'aucun-front'],
    ['LA:ERREUR_DMA 15\n', 'dma'],
    ['LA:DMA_FIGE\n', 'dma-fige'],
  ]) {
    assert.equal(codeDe(texte), code);
    const lecture = creerLecture(options);
    lecture.ajouter(texte);
    assert.equal(lecture.refus(), true);
    assert.equal(lecture.aRedemander(), null);
  }
});

test('a traceback or a header alone is incomplete', () => {
  const texte = 'Traceback (most recent call last):\n  File "<stdin>", line 9\nMemoryError: \n';
  assert.equal(codeDe(texte), 'incomplet');
  assert.equal(codeDe(fausseSortie({ octets: SIX, lignes: [] })), 'incomplet');
});

test('a line of the wrong length, or a header that points outside, is incomplete', () => {
  assert.equal(codeDe(fausseSortie({ octets: [...SIX, 0], n: 6 })), 'incomplet');
  assert.equal(codeDe(fausseSortie({ octets: [1, 1], n: 6 })), 'incomplet');
  assert.equal(codeDe(fausseSortie({ octets: SIX, premier: 6 })), 'incomplet');
  assert.equal(codeDe(fausseSortie({ octets: SIX, avant: 6 })), 'incomplet');
});

test('a ring begins at the sample told, and front is the first sample at the level', () => {
  // In time: 1 1 1 0 0 0, the board told the edge one sample late; the ring begins at 2.
  const texte = fausseSortie({ octets: [0x00, 0x11, 0x01], premier: 2, avant: 4 });
  const r = lire(texte, { ...options, declenchement: { broche: 'P1', niveau: 0 } });
  assert.deepEqual([...r.echantillons], [1, 1, 1, 0, 0, 0]);
  assert.equal(r.front, 3);
});

test('front stays where the board says when no sample is at the other level', () => {
  const texte = fausseSortie({ octets: [0x00, 0x00], avant: 1 });
  const declenchement = { broche: 'P1', niveau: 0 };
  const r = lire(texte, { ...options, declenchement });
  assert.equal(r.front, 1);
  assert.equal(r.frontIncertain, false);
  assert.equal(lire(texte).front, 0);
});

test('short pulses (1 or 2 samples) still place 0 ms on the actual edge and in the CSV', () => {
  // 1-sample high pulse at sample 1, board reports avant = 3 where the pin is already low.
  const unEchantillon = fausseSortie({ octets: [0x10, 0x00, 0x00], n: 6, avant: 3 });
  const r1 = lire(unEchantillon, {
    broches: ['P1'],
    frequence: 1000000,
    echantillons: 6,
    declenchement: { broche: 'P1', niveau: 1 },
  });
  assert.deepEqual([...r1.echantillons], [0, 1, 0, 0, 0, 0]);
  assert.equal(r1.front, 1);
  assert.equal(r1.frontIncertain, false);
  const lignesCsv = csvDeCapture(r1).trim().split('\r\n');
  assert.equal(lignesCsv[1], '-0,001;0');
  assert.equal(lignesCsv[2], '0,000;1');

  // 2-sample high pulse at samples 1..2, board reports avant = 4.
  const deuxEchantillons = Uint8Array.from([0, 1, 1, 0, 0, 0]);
  assert.deepEqual(placerFront(deuxEchantillons, { broche: 'P1', niveau: 1 }, ['P1'], 4), {
    front: 1,
    frontIncertain: false,
  });

  // 1-sample low pulse (falling edge) at sample 1, board reports avant = 3.
  const descendant = Uint8Array.from([1, 0, 1, 1, 1, 1]);
  assert.deepEqual(placerFront(descendant, { broche: 'P1', niveau: 0 }, ['P1'], 3), {
    front: 1,
    frontIncertain: false,
  });
});

test('several plausible edges in the window signal uncertainty, while a long plateau stays exact', () => {
  // Two rising edges at 1 and 3 within the window of avant = 4.
  const rafale = Uint8Array.from([0, 1, 0, 1, 0, 0]);
  assert.deepEqual(placerFront(rafale, { broche: 'P1', niveau: 1 }, ['P1'], 4), {
    front: 3,
    frontIncertain: true,
  });

  // Long plateau where avant was delayed beyond the search window.
  const plateau = Uint8Array.from([0, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(placerFront(plateau, { broche: 'P1', niveau: 1 }, ['P1'], 8), {
    front: 1,
    frontIncertain: false,
  });
});

// --- Lines lost on the way ---------------------------------------------------------------------
const PERTE = '<DAPLink:Overflow>\r\n';
const mille = Uint8Array.from({ length: 1000 }, (_, i) => (i * 7) & 0xff);
const grande = { ...options, echantillons: 2000 };
const entiers = [...lire(fausseSortie({ octets: mille }), grande).echantillons];

test('wherever the loss falls, only what is missing is asked for, and nothing is false', () => {
  const sortie = fausseSortie({ octets: mille });
  for (const taille of [1, 40, 700]) {
    for (let a = 0; a < sortie.length - 1; a += 13) {
      const lecture = creerLecture(grande);
      lecture.ajouter(sortie.slice(0, a) + PERTE + sortie.slice(a + taille));
      const manque = lecture.aRedemander();
      if (manque) {
        assert.ok(manque.length <= Math.ceil(taille / 300) + 1, `${manque} at ${a}`);
        lecture.ajouter(fausseSortie({ octets: mille, lignes: manque }));
      }
      assert.equal(lecture.aRedemander(), null);
      assert.deepEqual([...lecture.capture().echantillons], entiers);
    }
  }
});

test('a loss without its marker is seen too', () => {
  const sortie = fausseSortie({ octets: mille });
  const lecture = creerLecture(grande);
  // The start of the line 1 and the end of the line 2, as long as a whole line.
  const debut = sortie.indexOf('\r\n1 ') + 2;
  const longueur = sortie.indexOf('\r\n2 ') - debut + 2;
  lecture.ajouter(sortie.slice(0, debut + 100) + sortie.slice(debut + 100 + longueur));
  assert.deepEqual(lecture.aRedemander(), [1, 2]);
});

test('a header lost alone is asked for without any line', () => {
  const lecture = creerLecture(grande);
  lecture.ajouter(fausseSortie({ octets: mille, entete: false }));
  assert.deepEqual(lecture.aRedemander(), []);
  lecture.ajouter(fausseSortie({ octets: mille, lignes: [] }));
  assert.deepEqual([...lecture.capture().echantillons], entiers);
});

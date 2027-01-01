import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ouvrirCarteReelle } from '../carte/replReel.mjs';
import { sansCodeMachine } from '../simulateur/codeMachine.mjs';
import { creerLecture } from './lecture.mjs';
import {
  ATTENTE_FRONT_S,
  BROCHES_PORT_A,
  delaiAcquisitionMs,
  ECHANTILLONS,
  ECHANTILLONS_DEFAUT,
  FREQUENCES,
  FREQUENCE_DEFAUT,
  MARGE_ACQUISITION_MS,
  SCRIPT_LIBERATION,
  scriptCapture,
  scriptRenvoi,
} from './script.mjs';

const base = { broches: ['P1'], frequence: 100000, echantillons: 10000, declenchement: null };

test('the constants match the plan', () => {
  assert.deepEqual(
    BROCHES_PORT_A.map((b) => [b.nom, b.bit]),
    [
      ['P1', 5],
      ['P3', 2],
      ['P4', 4],
      ['P5', 7],
      ['P7', 9],
      ['P8', 15],
      ['P10', 6],
      ['P11', 8],
    ],
  );
  assert.deepEqual(FREQUENCES, [1000, 10000, 100000, 1000000]);
  assert.equal(FREQUENCE_DEFAUT, 100000);
  assert.deepEqual(ECHANTILLONS, [2000, 5000, 10000, 20000]);
  assert.equal(ECHANTILLONS_DEFAUT, 10000);
  assert.equal(ATTENTE_FRONT_S, 10);
});

test('the script uses the registers and values of the reference capture', () => {
  const s = scriptCapture(base);
  for (const v of ['0x40020480', '0x40020834', '0x19', '0x48000010', '0x40012C00']) {
    assert.ok(s.includes(v), v);
  }
  assert.match(s, /machine\.freq\(\)\[0\] \/\/ 100000\b/);
  assert.match(s, /mem32\[ARR\] = per - 1/);
  assert.ok(!s.includes('64000000'));
  assert.match(s, /while mem32\[CNDTR\]:/);
  assert.match(s, /bytearray\(2 \* n\)/);
  assert.match(s, /n = 10000\b/);
});

test('the frequency is taken from the options', () => {
  assert.match(scriptCapture({ ...base, frequence: 1000 }), /machine\.freq\(\)\[0\] \/\/ 1000\b/);
});

test('only the chosen pins are set as inputs', () => {
  const s = scriptCapture({ ...base, broches: ['P11', 'P1'] });
  assert.deepEqual(s.match(/Pin\('P\d+', Pin\.IN(, Pin\.PULL_UP)?\)/g), [
    "Pin('P11', Pin.IN, Pin.PULL_UP)",
    "Pin('P1', Pin.IN)",
  ]);
});

test('the button pins keep their pull-up, the others have no pull', () => {
  const s = scriptCapture({ ...base, broches: ['P5', 'P1', 'P11'] });
  assert.ok(s.includes("Pin('P5', Pin.IN, Pin.PULL_UP)"));
  assert.ok(s.includes("Pin('P11', Pin.IN, Pin.PULL_UP)"));
  assert.ok(s.includes("Pin('P1', Pin.IN)"));
  assert.ok(!s.includes("Pin('P1', Pin.IN, Pin.PULL_UP)"));
});

test('the nibble bits follow the order of the pins', () => {
  const s = scriptCapture({ ...base, broches: ['P1', 'P11'] });
  assert.ok(s.includes('((s >> 5) & 1)'), 'P1 -> bit 0 of the nibble');
  assert.ok(s.includes('(((s >> 8) & 1) << 1)'), 'P11 -> bit 1 of the nibble');
  const s4 = scriptCapture({ ...base, broches: ['P8', 'P3', 'P7', 'P10'] });
  assert.ok(s4.includes('((s >> 15) & 1)'));
  assert.ok(s4.includes('(((s >> 2) & 1) << 1)'));
  assert.ok(s4.includes('(((s >> 9) & 1) << 2)'));
  assert.ok(s4.includes('(((s >> 6) & 1) << 3)'));
});

test('a trigger waits on its bit and level for at most ATTENTE_FRONT_S s', () => {
  const s = scriptCapture({
    ...base,
    broches: ['P1', 'P3'],
    declenchement: { broche: 'P3', niveau: 0 },
  });
  assert.ok(s.includes('@micropython.viper\ndef _la_wait('));
  assert.ok(s.includes('if ((idr[0] >> 2) & 1) == 0:'));
  assert.ok(s.includes(`>= ${ATTENTE_FRONT_S * 1000}:`));
  assert.ok(s.includes("print('LA:AUCUN_FRONT')"));
  const haut = scriptCapture({ ...base, declenchement: { broche: 'P1', niveau: 1 } });
  assert.ok(haut.includes('if ((idr[0] >> 5) & 1) == 1:'));
});

test('without trigger there is no wait and the timer starts at once', () => {
  const s = scriptCapture(base);
  assert.ok(!s.includes('_la_wait'));
  assert.ok(!s.includes('LA:AUCUN_FRONT'));
  assert.match(s, /mem32\[CR1\] = 1\b/);
});

test('the script prints the output protocol', () => {
  const s = scriptCapture(base);
  assert.ok(s.includes("dire('LA:DEBUT %d %d %d %d' % (n, flags, debut, avant))"));
  assert.ok(s.includes("print('LA:ERREUR_DMA', flags)"));
  assert.ok(s.includes('binascii.b2a_base64'));
});

test('the script leaves only the samples at the global level', () => {
  const s = scriptCapture({ ...base, declenchement: { broche: 'P1', niveau: 0 } });
  assert.ok(s.includes('del _la_run, _la_pack, _la_wait'));
  assert.ok(scriptCapture(base).includes('del _la_run, _la_pack\n'));
  assert.ok(s.includes('gc.collect()'));
});

test('invalid options are refused', () => {
  const refus = [
    { broches: [] },
    { broches: ['P1', 'P3', 'P4', 'P5', 'P7'] },
    { broches: ['P0'] },
    { broches: ['P1', 'P1'] },
    { broches: 'P1' },
    { frequence: 2000 },
    { echantillons: 3000 },
    { declenchement: { broche: 'P3', niveau: 0 } },
    { declenchement: { broche: 'P1', niveau: 2 } },
  ];
  for (const r of refus) {
    assert.throws(() => scriptCapture({ ...base, ...r }), RangeError, JSON.stringify(r));
  }
});

test('the finally clears EN before resetting the DMA channel', () => {
  const s = scriptCapture({ ...base, declenchement: { broche: 'P1', niveau: 0 } });
  const fin = s.slice(s.indexOf('    finally:'));
  const en = fin.indexOf('mem32[CCR] &= ~1');
  assert.ok(en > 0, 'EN cleared in the finally');
  assert.ok(fin.indexOf('mem32[CCR] = 0', en) > en, 'CCR written to 0 after EN is cleared');
});

// --- Run by a real MicroPython, without its machine code ---------------------------------------
// The registers move the time: `pas` samples for each read of the pins or of the count of the DMA,
// and 3 for each access of Python. The level of P1 is that of `niveaux`: [from this sample, level].
const FAUX = ({ niveaux, pas, limite, figerApres = null, erreurDmaApres = null }) => `def _faux():
    import builtins, sys, time
    niveaux = ${JSON.stringify(niveaux)}
    figer = ${figerApres === null ? 'None' : figerApres}
    erreur_dma = ${erreurDmaApres === null ? 'None' : erreurDmaApres}
    TIM1, DMA, CANAL = 0x40012C00, 0x40020400, 0x40020480
    r = {}
    class etat:
        t = 0.0
        pris = 0
        reste = n = 0
        tampon = None
    def niveau(t):
        v = 1
        for de, x in niveaux:
            if t >= de:
                v = x
        return v
    def avancer(d):
        if not (r.get(TIM1, 0) & 1 and r.get(CANAL, 0) & 1):
            return
        etat.t += d
        if erreur_dma is not None and etat.t >= erreur_dma:
            r[DMA] = r.get(DMA, 0) | 0x08000000
            r[CANAL] = r.get(CANAL, 0) & ~1
            return
        if figer is not None and etat.t >= figer:
            return
        while etat.pris <= etat.t:
            if not etat.reste:
                return                        # one-shot: over
            i = etat.n - etat.reste
            s = niveau(etat.pris) << 5 | 0xf01f
            etat.tampon[2 * i] = s & 0xff
            etat.tampon[2 * i + 1] = s >> 8
            etat.pris += 1
            etat.reste -= 1
            if not etat.reste:
                r[DMA] = r.get(DMA, 0) | 0x02000000
                if r[CANAL] & 0x20:
                    etat.reste = etat.n
    def lire(a, d):
        avancer(d)
        if a == 0x48000010:
            return niveau(etat.t) << 5
        return etat.reste if a == CANAL + 4 else r.get(a, 0)
    def ecrire(a, v):
        if a == CANAL + 4:
            etat.n = etat.reste = v
        r[a] = v
        if a == DMA + 4:
            r[DMA] = 0
    class Registre:
        def __init__(self, a):
            self.a = a
        def __getitem__(self, i):
            return lire(self.a + 4 * i, ${pas} if self.a in (0x48000010, CANAL + 4) else 0)
        def __setitem__(self, i, v):
            ecrire(self.a + 4 * i, v)
    class Memoire:
        def __getitem__(self, a):
            return lire(a, 3)
        def __setitem__(self, a, v):
            avancer(3)
            ecrire(a, v)
    builtins.ptr32 = Registre
    class ptr16:
        def __init__(self, o):
            self.o = o
        def __getitem__(self, i):
            return self.o[2 * i] | self.o[2 * i + 1] << 8
    builtins.ptr16 = ptr16
    class machine:
        mem32 = Memoire()
        class Pin:
            IN = 0
            def __init__(self, *a):
                pass
        def freq():
            return (64000000,) * 4
    class uctypes:
        def addressof(b):
            etat.tampon = b
            return 0x20001000
    class faux_time:
        def ticks_ms():
            return int(etat.t * ${limite})
        ticks_diff = time.ticks_diff
    builtins.essai = lambda: print('ARRET', r[TIM1], r[CANAL])
    sys.modules.update({'machine': machine, 'uctypes': uctypes, 'time': faux_time})
_faux()
del _faux
`;

// limite: the ms of the clock for each sample.
async function essayer({
  niveaux,
  pas = 0.6,
  limite = 0.001,
  declenchement = null,
  echantillons = 2000,
  frequence = 1000000,
  figerApres = null,
  erreurDmaApres = null,
}) {
  const reglages = { ...base, frequence, echantillons, declenchement };
  const carte = await ouvrirCarteReelle();
  const repl = carte.brancher();
  const jouer = async (code) => {
    let sortie = '';
    const { erreur } = await repl.executer(code, {
      surSortie: (t) => (sortie += typeof t === 'string' ? t : new TextDecoder().decode(t)),
    });
    assert.equal(erreur, null);
    return sortie;
  };
  await jouer(FAUX({ niveaux, pas, limite, figerApres, erreurDmaApres }));
  const nomsAvant = carte.noms();
  // Plain Python reads bytes where viper reads 16 bits.
  const script = sansCodeMachine(scriptCapture(reglages)).replace(
    '_la_pack(buf, buf, n)',
    '_la_pack(ptr16(buf), buf, n)',
  );
  const sortie = await jouer(script);
  // Whatever happens, the timer and the DMA no longer run.
  assert.match(await jouer('essai()'), /ARRET 0 0/);
  const lecture = creerLecture(reglages);
  lecture.ajouter(sortie);
  return { sortie, jouer, lire: () => lecture.capture(), noms: () => carte.noms(), nomsAvant };
}

const PASSE_A_0 = { broche: 'P1', niveau: 0 };
// The levels as [level, number of samples].
function suites(echantillons) {
  const gardees = [];
  for (const v of echantillons) {
    if (gardees.at(-1)?.[0] === v) gardees.at(-1)[1] += 1;
    else gardees.push([v, 1]);
  }
  return gardees;
}
const proche = (n, attendu, ecart) => assert.ok(Math.abs(n - attendu) <= ecart, `${n}, ${attendu}`);

test('run: the edge comes after a tenth of the samples, in the order of time', async () => {
  // The buffer has gone round several times; the pin goes back to 1 after 300 samples.
  const niveaux = [
    [0, 1],
    [7000, 0],
    [7300, 1],
  ];
  const { echantillons, front } = (await essayer({ niveaux, declenchement: PASSE_A_0 })).lire();
  assert.equal(echantillons.length, 2000);
  proche(front, 200, 5);
  const [avant, bas, apres] = suites(echantillons);
  assert.deepEqual(avant, [1, front]);
  assert.deepEqual(bas, [0, 300]);
  assert.deepEqual(apres, [1, 2000 - front - 300]);
});

test('run: an edge that comes early keeps the few samples before it', async () => {
  const niveaux = [
    [0, 1],
    [50, 0],
  ];
  const { echantillons, front } = (await essayer({ niveaux, declenchement: PASSE_A_0 })).lire();
  proche(front, 50, 5);
  assert.deepEqual(suites(echantillons), [
    [1, front],
    [0, 2000 - front],
  ]);
});

test('run: a pin already at the level is waited for at the other one first', async () => {
  const niveaux = [
    [0, 0],
    [3000, 1],
    [3100, 0],
  ];
  const { echantillons, front } = (await essayer({ niveaux, declenchement: PASSE_A_0 })).lire();
  proche(front, 200, 5);
  assert.deepEqual(suites(echantillons).slice(1), [
    [1, 100],
    [0, 2000 - front],
  ]);
});

test('run: no edge, and nothing goes on after the message', async () => {
  const { sortie } = await essayer({ niveaux: [[0, 1]], limite: 1, declenchement: PASSE_A_0 });
  assert.equal(sortie.trim(), 'LA:AUCUN_FRONT');
});

test('run: without a trigger, the samples from the start', async () => {
  const niveaux = [
    [0, 1],
    [500, 0],
  ];
  const { echantillons, front } = (await essayer({ niveaux, declenchement: null })).lire();
  assert.equal(front, 0);
  assert.deepEqual(suites(echantillons), [
    [1, 500],
    [0, 1500],
  ]);
});

test('run: lines are sent again as they were, then nothing stays on the board', async () => {
  const niveaux = Array.from({ length: 60 }, (_, i) => [i * 37, i & 1]);
  const { sortie, jouer, noms, nomsAvant } = await essayer({ niveaux });
  const lignes = sortie.split('\n');
  // Header, 5 lines for 1000 bytes, then nothing.
  assert.equal(lignes.length, 7);
  assert.ok(lignes.every((l) => l.length < 400));
  assert.deepEqual(noms(), [...nomsAvant, '_la'].sort());
  const attendues = [lignes[0], lignes[2], lignes[5], ''].join('\n');
  assert.equal(await jouer(scriptRenvoi([1, 4])), attendues);
  assert.equal(await jouer(scriptRenvoi([])), `${lignes[0]}\n`);
  await jouer(SCRIPT_LIBERATION);
  assert.deepEqual(noms(), nomsAvant);
});

test('run: the longest capture is whole', async () => {
  const { lire } = await essayer({
    niveaux: [
      [0, 1],
      [19990, 0],
    ],
    echantillons: 20000,
  });
  assert.deepEqual(suites(lire().echantillons), [
    [1, 19990],
    [0, 10],
  ]);
});

test('run: after a capture without an edge, the release has nothing to do', async () => {
  const { jouer, noms, nomsAvant } = await essayer({
    niveaux: [[0, 1]],
    limite: 1,
    declenchement: PASSE_A_0,
  });
  await jouer(SCRIPT_LIBERATION);
  assert.deepEqual(noms(), nomsAvant);
});

test('delaiAcquisitionMs scales with sample count and frequency', () => {
  assert.equal(delaiAcquisitionMs(2000, 1000000), 2 + MARGE_ACQUISITION_MS);
  assert.equal(delaiAcquisitionMs(20000, 1000), 20000 + MARGE_ACQUISITION_MS);
});

test('run: a DMA that freezes after the trigger ends with LA:DMA_FIGE and stops TIM1/DMA2', async () => {
  // Edge at sample 50; DMA freezes at sample 60 while the clock keeps running (1 ms per sample).
  const { sortie } = await essayer({
    niveaux: [
      [0, 1],
      [50, 0],
    ],
    limite: 1,
    figerApres: 60,
    declenchement: PASSE_A_0,
  });
  assert.equal(sortie.trim(), 'LA:DMA_FIGE');
});

test('run: a DMA that freezes without a trigger also ends with LA:DMA_FIGE', async () => {
  const { sortie } = await essayer({
    niveaux: [[0, 1]],
    limite: 1,
    figerApres: 20,
    declenchement: null,
  });
  assert.equal(sortie.trim(), 'LA:DMA_FIGE');
});

test('run: a DMA transfer error (TEIF / EN cleared) during post-edge wait reports LA:ERREUR_DMA', async () => {
  const { sortie } = await essayer({
    niveaux: [
      [0, 1],
      [50, 0],
    ],
    limite: 0.001,
    erreurDmaApres: 60,
    declenchement: PASSE_A_0,
  });
  assert.match(sortie.trim(), /^LA:ERREUR_DMA 8$/);
});

test('run: a slow valid capture (1 kHz, 20000 samples = 20 s) is not cut short after 10 s', async () => {
  // At 1 kHz, 1 sample = 1 ms (limite = 1). Edge at sample 2000 -> 18 000 samples after = 18 s > 10 s.
  const { lire } = await essayer({
    niveaux: [
      [0, 1],
      [2000, 0],
    ],
    frequence: 1000,
    echantillons: 20000,
    pas: 20,
    limite: 1,
    declenchement: PASSE_A_0,
  });
  assert.equal(lire().echantillons.length, 20000);
});

// The observer of the board, run by a real MicroPython (replReel.mjs) without its
// machine code: the registers are lists, and a line of the program plays the DMA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { decoderI2c } from '../bus/i2c.mjs';
import { decoderJacdac } from '../bus/jacdac.mjs';
import { decoderSerie } from '../bus/serie.mjs';
import { decoderSpi } from '../bus/spi.mjs';
import spiDeux from '../bus/captures/spi-deux-v1c.json' with { type: 'json' };
import spiMode0 from '../bus/captures/spi-mode0-v1c.json' with { type: 'json' };
import spiMode3 from '../bus/captures/spi-mode3-v1c.json' with { type: 'json' };
import lumiere from '../bus/captures/jacdac-lecture-v1c.json' with { type: 'json' };
import bonjour from '../bus/captures/serie-bonjour-v1c.json' with { type: 'json' };
import { ouvrirCarteReelle } from '../carte/replReel.mjs';
import { sansCodeMachine } from '../simulateur/codeMachine.mjs';
import lecture from '../bus/captures/lecture-v1c.json' with { type: 'json' };
import { SCRIPT_FIN, scriptInstallation } from './carte.mjs';
import { marquer } from './marques.mjs';
import { creerFiltre } from './messages.mjs';
import { creerReleve } from './releve.mjs';

const TIM = 0x40014800;
const CCR = 0x40020480;
const ISR = 0x40020400;
// What the SPI bus adds: the second DMA channel and its request, CR1 of SPI2, the clock of
// port E and the modes of its pins.
const CS_CANAL = 0x4002046c;
const CS_MUX = 0x40020830;
const CR1 = 0x40003800;
const HORLOGES = 0x5800004c;
const MODES_E = 0x48001000;

// In the builtins: regs, the registers by base address (ptr32 gives the list);
// essai, what the test chooses; capter(), a line that reads the bus: it fills the
// buffer as the DMA would, with noise on the other pins of the port.
const FAUX = `def _faux():
    import binascii, builtins, json, sys, time
    bases = (0x58000048, 0x58000060, ${TIM}, ${CCR}, ${ISR}, 0x40020404, 0x40020834,
             ${CS_CANAL}, ${CS_MUX}, ${CR1}, ${HORLOGES}, ${MODES_E})
    regs = builtins.regs = {a: [0] * 16 for a in bases}
    # P16 is an output, as after Pin('P16', Pin.OUT).
    regs[${HORLOGES}][0] = 0x10
    regs[${MODES_E}][0] = 0x100
    builtins.ptr32 = regs.__getitem__
    class essai:
        libre = 200000
        interrompre = False
        sans_memoire = 0
        couper_au_depart = False
        collectes = 0
        # The clock of ticks_ms, when the test drives it.
        ms = None
        couper_envoi = False
        ns = None
        tampon = None
        # The first of the bits of the port that are read.
        bit = 0
    builtins.essai = essai
    def capter(suites=()):
        i = 0
        for v, n in suites:
            essai.tampon[i:i + n] = bytes([(v << essai.bit | (0xff & ~(3 << essai.bit))) & 0xff]) * n
            i += n
        regs[${CCR}][1] -= i
    builtins.capter = capter
    # A line that uses the SPI bus: a level is SCK, MISO, MOSI and P16, from bit 0. The two
    # channels fill their buffers, with noise on the other pins of each port.
    def capterSpi(suites=(), cs=None):
        a, b = essai.ns['BUF'], essai.ns['BUF2']
        i = 0
        for v, n in suites:
            a[i:i + n] = bytes([(v & 7) << 5 | 0x1f]) * n
            b[i:i + n] = bytes([(v >> 3) << 4 | 0xef]) * n
            i += n
        regs[${CCR}][1] -= i
        regs[${CS_CANAL}][1] -= i if cs is None else cs
    builtins.capterSpi = capterSpi
    class machine:
        def freq():
            return (64000000,) * 4
    class uctypes:
        def addressof(b):
            essai.tampon = b
            return 0x20001000
    class gc:
        def collect():
            essai.collectes += 1
        def mem_free():
            return essai.libre
    b2a = binascii.b2a_base64
    class faux_binascii:
        def b2a_base64(o):
            if essai.interrompre:
                essai.interrompre = False
                raise KeyboardInterrupt
            if essai.sans_memoire:
                essai.sans_memoire -= 1
                raise MemoryError
            return b2a(o)
    vrai_us, vrai_ms, vrai_diff = time.ticks_us, time.ticks_ms, time.ticks_diff
    class faux_time:
        def ticks_us():
            # The first call of an observation is the one that follows the start of the timer.
            if essai.couper_au_depart:
                essai.couper_au_depart = False
                raise KeyboardInterrupt
            return vrai_us()
        def ticks_ms():
            return vrai_ms() if essai.ms is None else essai.ms
        def ticks_diff(a, b):
            return vrai_diff(a, b)
    ecrire = json.dumps
    class faux_json:
        def dumps(o):
            if essai.couper_envoi:
                essai.couper_envoi = False
                raise KeyboardInterrupt
            return ecrire(o)
    # The names of the observer, to see what it holds.
    executer = builtins.exec
    def exec_espionne(code, ns):
        essai.ns = ns
        executer(code, ns)
    builtins.exec = exec_espionne
    class Steami:
        def begin():
            print('[STeaMi] Board')
    class steami:
        pass
    steami.Steami = Steami
    sys.modules.update({'machine': machine, 'uctypes': uctypes, 'gc': gc,
                        'binascii': faux_binascii, 'steami': steami, 'time': faux_time,
                        'json': faux_json})
try:
    _faux()
finally:
    del _faux
`;

async function ouvrir({ fichiers } = {}) {
  const carte = await ouvrirCarteReelle({ fichiers });
  const repl = carte.brancher();
  const recus = [];
  const captures = [];
  const modules = {};
  const releve = creerReleve({
    surModules: (table) => Object.assign(modules, table),
    surCapture: (c) => captures.push(c),
    surFin: (fin) => recus.push({ type: 'releve_fin', ...fin }),
    surEtat: () => {},
  });
  const filtre = creerFiltre((message) => {
    recus.push(message);
    releve.recevoir(message);
  });
  // The text left in the console, and the messages of this command alone.
  async function executer(code) {
    const debut = recus.length;
    let console = '';
    // What the board printed, messages included.
    let brut = '';
    const { erreur } = await repl.executer(code, {
      surSortie: (texte) => {
        brut += texte;
        console += filtre.ajouter(texte);
      },
    });
    console += filtre.finir();
    return { console: console.replaceAll('\r', ''), erreur, messages: recus.slice(debut), brut };
  }
  await executer(FAUX);
  return {
    carte,
    captures,
    modules,
    executer,
    installer: async ({ steami = false, noms = 0, bus, jacdac } = {}) => {
      await executer(`essai.bit = ${{ serie: 2, jacdac: 7 }[bus] ?? 0}`);
      return executer(sansCodeMachine(scriptInstallation({ steami, noms, bus, jacdac })));
    },
    fin: () => executer(SCRIPT_FIN),
  };
}

const types = (messages) => messages.map((m) => m.type).filter((t) => t !== 'releve_fin');
const entetes = (messages) => messages.filter((m) => m.type === 'capture');

test('installing: the buffer, the registers left quiet, no name in the program', async () => {
  const b = await ouvrir();
  await b.executer('pass');
  const avant = b.carte.noms();
  const r = await b.installer();
  assert.equal(r.erreur, null);
  assert.equal(r.console, '');
  assert.deepEqual(r.messages, [{ type: 'pret', n: 50000 }]);
  assert.deepEqual(b.carte.noms(), avant);
  await b.fin();
  assert.deepEqual(b.carte.noms(), avant);
});

test('steami is begun before the program, only when asked', async () => {
  const b = await ouvrir();
  assert.equal((await b.installer()).console, '');
  assert.equal((await b.installer({ steami: true })).console, '[STeaMi] Board\n');
});

test('entry then exit: passage 1 at 1 MHz, passage 2 at 2 MHz, nothing at passage 3', async () => {
  const b = await ouvrir();
  await b.installer();
  const source = `for i in range(3):
    capter([[3, 100 + i]])
    print(i, regs[${TIM}][11], regs[${CCR}][0], regs[${TIM}][0])
`;
  const r = await b.executer(marquer(source, [2]));
  assert.equal(r.erreur, null);
  // The registers after each passage: the timer and the DMA are stopped.
  assert.equal(r.console, '0 63 0 0\n1 31 0 0\n2 31 0 0\n');
  assert.deepEqual(
    entetes(r.messages).map((m) => [m.ligne, m.passage, m.f, m.n, m.pleine, m.defaut]),
    [
      [2, 1, 1000000, 100, 0, 0],
      [2, 2, 2000000, 101, 0, 0],
    ],
  );
  assert.ok(r.messages[0].us >= 0 && r.messages[0].us < 1e6);
  assert.deepEqual(
    b.captures.map((c) => c.capture.suites),
    [[[3, 100]], [[3, 101]]],
  );
  const fin = await b.fin();
  assert.deepEqual(fin.messages, [
    { type: 'fin', passages: 3 },
    { type: 'releve_fin', passages: 3 },
  ]);
  // A mark that runs after the end does nothing, and a second end tells nothing.
  const apres = await b.executer('_steami_pt(2); _steami_pt(-2)\nprint("ok")');
  assert.deepEqual([apres.console, apres.erreur, apres.messages], ['ok\n', null, []]);
  assert.deepEqual((await b.fin()).messages, []);
});

test('without names, a mark of the end given values sends its capture only', async () => {
  const b = await ouvrir();
  await b.installer();
  const source = `capter([[3, 7]]); a = b = c = d = 1.5\n`;
  const r = await b.executer(marquer(source, [1]));
  assert.equal(r.erreur, null);
  assert.deepEqual(types(r.messages), ['capture', 'suites', 'capture_fin']);
  assert.equal(b.captures[0].capture.points, 7);
});

test('a real capture in the buffer gives back its exchanges', async () => {
  const b = await ouvrir();
  await b.installer();
  const source = `capter(${JSON.stringify(lecture.suites)})\n`;
  const r = await b.executer(marquer(source, [1]));
  assert.equal(r.erreur, null);
  const [{ capture }] = b.captures;
  assert.equal(capture.defaut, null);
  assert.equal(capture.points, lecture.points);
  assert.deepEqual(capture.suites, lecture.suites);
  // Same exchanges: only the frequency of the first passage differs.
  assert.deepEqual(decoderI2c({ ...capture, frequence: lecture.frequence }), decoderI2c(lecture));
});

test('long runs are cut in pieces of 14 bits, and a full buffer is told', async () => {
  const b = await ouvrir();
  await b.installer();
  await b.executer(marquer('capter([[3, 40000], [1, 10000]])\n', [1]));
  const [{ capture }] = b.captures;
  assert.equal(capture.pleine, true);
  assert.deepEqual(capture.suites, [
    [3, 40000],
    [1, 10000],
  ]);
});

test('a line that fails: nothing during the program, the capture after the end', async () => {
  const b = await ouvrir();
  await b.installer();
  const source = `def absente():
    capter([[3, 50]])
    raise OSError(19)
v = absente()
`;
  const r = await b.executer(marquer(source, [4]));
  assert.match(r.erreur, /line 4, in <module>[\s\S]*OSError/);
  assert.doesNotMatch(r.erreur, /_obs/);
  assert.deepEqual(r.messages, []);
  const fin = await b.fin();
  assert.deepEqual(types(fin.messages), ['capture', 'suites', 'capture_fin', 'fin']);
  assert.equal(b.captures[0].capture.points, 50);
});

test('a line left by return: its capture leaves at the next entry', async () => {
  const b = await ouvrir();
  await b.installer();
  const source = `def f(n):
    return capter([[3, n]])
f(10)
print('une')
f(20)
print('deux')
`;
  const r = await b.executer(marquer(source, [2]));
  assert.equal(r.console, 'une\ndeux\n');
  assert.deepEqual(types(r.messages), ['capture', 'suites', 'capture_fin']);
  assert.equal(r.messages[0].passage, 1);
  await b.fin();
  assert.deepEqual(
    b.captures.map((c) => [c.passage, c.capture.points]),
    [
      [1, 10],
      [2, 20],
    ],
  );
});

test('a line in a function that calls itself', async () => {
  const b = await ouvrir();
  await b.installer();
  const source = `def f(n):
    capter([[3, 1]])
    x = n and f(n - 1)
f(3)
`;
  const r = await b.executer(marquer(source, [3]));
  assert.equal(r.erreur, null);
  assert.deepEqual(
    entetes(r.messages).map((m) => m.passage),
    [1, 2],
  );
  assert.deepEqual((await b.fin()).messages[0], { type: 'fin', passages: 4 });
});

test('test_heap_locked: with the memory locked, no error, and the capture stays', async () => {
  const b = await ouvrir();
  await b.installer();
  const source = `import micropython
def ligne():
    x = 1
def rappels():
    micropython.heap_lock()
    try:
        ligne()
        ligne()
        ligne()
    finally:
        micropython.heap_unlock()
rappels()
print('ok', regs[${TIM}][0], regs[${CCR}][0])
`;
  const r = await b.executer(marquer(source, [3]));
  assert.equal(r.erreur, null);
  assert.equal(r.console, 'ok 0 0\n');
  assert.deepEqual(r.messages, []);
  const fin = await b.fin();
  assert.deepEqual(types(fin.messages), ['capture', 'capture_fin', 'fin']);
  assert.deepEqual([fin.messages[0].passage, fin.messages.at(-2).passages], [2, 3]);
});

test('not enough memory: told, and the marks do nothing', async () => {
  const b = await ouvrir();
  await b.executer('essai.libre = 15000');
  assert.deepEqual((await b.installer()).messages, [{ type: 'memoire' }]);
  const r = await b.executer(marquer('print("ok")\n', [1]));
  assert.deepEqual([r.console, r.erreur, r.messages], ['ok\n', null, []]);
  assert.deepEqual((await b.fin()).messages[0], { type: 'fin', passages: 1 });
});

test('the buffer is halved when it cannot be made', async () => {
  const b = await ouvrir();
  await b.executer(`def _petit():
    import builtins
    vrai = bytearray
    def bytearray_(n):
        if n > 20000:
            raise MemoryError
        return vrai(n)
    builtins.bytearray = bytearray_
_petit()
del _petit`);
  assert.deepEqual((await b.installer()).messages, [{ type: 'pret', n: 12500 }]);
});

test('a setting changed during the line, or an error of the DMA, is told', async () => {
  for (const [touche, defaut] of [
    [`regs[${TIM}][11] = 5`, 2],
    [`regs[${TIM}][0] = 0`, 2],
    [`regs[${TIM}][3] = 0`, 2],
    [`regs[0x40020834][0] = 0`, 2],
    [`regs[${CCR}][2] = 0`, 2],
    [`regs[${CCR}][0] = 0`, 2],
    [`regs[${ISR}][0] = 1 << 27`, 1],
  ]) {
    const b = await ouvrir();
    await b.installer();
    const r = await b.executer(marquer(`${touche}\n`, [1]));
    assert.equal(r.messages[0]?.defaut, defaut, touche);
  }
});

test('a new installation stops the capture left running', async () => {
  const b = await ouvrir();
  await b.installer();
  await b.executer('_steami_pt(3)');
  const lit = `print(regs[${TIM}][0], regs[${CCR}][0])`;
  assert.equal((await b.executer(lit)).console, `1 ${0x3081}\n`);
  await b.installer();
  assert.equal((await b.executer(lit)).console, '0 0\n');
  assert.deepEqual((await b.fin()).messages[0], { type: 'fin', passages: 0 });
});

const tient = "print(essai.ns['BUF'] is not None)";

test('the buffer is given back as soon as passage 2 is sent', async () => {
  const b = await ouvrir();
  await b.installer();
  const source = `for i in range(3):
    capter([[3, 5]])
    print(essai.ns['BUF'] is not None)
`;
  // Held while the line of passage 1 and then 2 runs, gone for the third one.
  const dedans = `for i in range(3):
    print(essai.ns['BUF'] is not None)
`;
  assert.equal((await b.executer(marquer(dedans, [2]))).console, 'True\nTrue\nFalse\n');
  await b.installer();
  const r = await b.executer(marquer(source, [2]) + tient);
  assert.equal(r.console, 'True\nFalse\nFalse\nFalse\n');
  assert.equal(entetes(r.messages).length, 2);
  assert.deepEqual((await b.fin()).messages[0], { type: 'fin', passages: 3 });
});

test('a sending that is interrupted leaves its line, and is given up', async () => {
  const b = await ouvrir();
  await b.installer();
  await b.executer('essai.interrompre = True');
  const r = await b.executer(marquer('capter([[3, 7]])\n', [1]));
  assert.match(r.erreur, /KeyboardInterrupt/);
  assert.equal(r.console, '\n');
  assert.deepEqual(types(r.messages), ['capture']);
  assert.deepEqual(types((await b.fin()).messages), ['fin']);
  assert.deepEqual(b.captures, []);
});

test('passage 2 interrupted during its sending gives the buffer back', async () => {
  const b = await ouvrir();
  await b.installer();
  const source = `def f():
    capter([[3, 5]])
f()
essai.interrompre = True
f()
`;
  const r = await b.executer(marquer(source, [2]));
  assert.match(r.erreur, /KeyboardInterrupt/);
  assert.equal((await b.executer(tient)).console, 'False\n');
});

test('a sending that lacked memory is tried again at the end, after a collection', async () => {
  const b = await ouvrir();
  await b.installer();
  await b.executer('essai.sans_memoire = 1');
  const r = await b.executer(marquer('capter([[3, 7]])\n', [1]));
  assert.deepEqual([r.erreur, types(r.messages)], [null, ['capture']]);
  const avant = (await b.executer('print(essai.collectes)')).console;
  const fin = await b.fin();
  assert.deepEqual(types(fin.messages), ['capture', 'suites', 'capture_fin', 'fin']);
  assert.equal((await b.executer('print(essai.collectes)')).console, `${Number(avant) + 1}\n`);
  assert.equal(b.captures[0].capture.points, 7);
});

test('a sending that lacks memory twice is given up', async () => {
  const b = await ouvrir();
  await b.installer();
  await b.executer('essai.sans_memoire = 100');
  const source = `for i in range(5):
    capter([[3, 7]])
print(essai.ns['BUF'] is not None)
`;
  const r = await b.executer(marquer(source, [2]));
  assert.deepEqual([r.erreur, r.console], [null, 'False\n']);
  // Two tries for each of the two passages.
  assert.deepEqual(
    entetes(r.messages).map((m) => m.passage),
    [1, 1, 2, 2],
  );
  assert.deepEqual(types((await b.fin()).messages), ['fin']);
});

test('the end stops a capture started just before an interruption', async () => {
  const b = await ouvrir();
  await b.installer();
  await b.executer('essai.couper_au_depart = True');
  assert.match((await b.executer('_steami_pt(1)')).erreur, /KeyboardInterrupt/);
  const lit = `print(regs[${TIM}][0], regs[${CCR}][0])`;
  assert.equal((await b.executer(lit)).console, `1 ${0x3081}\n`);
  await b.fin();
  assert.equal((await b.executer(lit)).console, '0 0\n');
});

test('the end alone, without an observer, says that there is none', async () => {
  const b = await ouvrir();
  const r = await b.fin();
  assert.deepEqual([r.console, r.erreur, r.messages], ['', null, [{ type: 'absent' }]]);
});

test('the header tells a capture that a mark of entry or the end closed', async () => {
  const b = await ouvrir();
  const sansFin = () => b.captures.splice(0).map((c) => Boolean(c.capture.sansFin));
  await b.installer();
  await b.executer(marquer('for i in range(2):\n    capter([[3, 5]])\n', [2]));
  assert.deepEqual(sansFin(), [false, false], 'the mark of the end');
  await b.installer();
  await b.executer(marquer('def f():\n    return capter([[3, 5]])\nf()\nf()\n', [2]));
  await b.fin();
  assert.deepEqual(sansFin(), [true, true], 'the next entry, then the end of the program');
  await b.installer();
  await b.executer(marquer('v = capter([[3, 5]]) or 1 / 0\n', [1]));
  await b.fin();
  assert.deepEqual(sansFin(), [true], 'an error');
});

// A callback may run when envoyer() allocates, before it says that it is busy.
test('a mark that runs while a sending starts: the capture leaves once', async () => {
  const b = await ouvrir();
  await b.installer();
  await b.executer(`def _course():
    ns = essai.ns
    vrai = bytearray
    def bytearray_(n):
        del ns['bytearray']
        ns['marque'](-1)
        return vrai(n)
    ns['bytearray'] = bytearray_
_course()
del _course`);
  const r = await b.executer(marquer('capter([[3, 7]])\n', [1]));
  assert.equal(r.erreur, null);
  assert.deepEqual(types(r.messages), ['capture', 'suites', 'capture_fin']);
});

const valeurs = (messages) =>
  messages.filter((m) => m.type === 'valeur').map((m) => [m.passage, ...m.v]);

// 1 ms a passage for `tours` passages of line 3, or `pas` ms.
const boucle = (tours, affectation, pas = 1) => `essai.ms = 1000
for i in range(1, ${tours} + 1):
    ${affectation}
    essai.ms += ${pas}
`;

test('values: passages 1 and 2, then the last one at the end', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 1 });
  const r = await b.executer(marquer(boucle(22, 'v = i * 10', 5), [3]));
  assert.equal(r.erreur, null);
  assert.deepEqual(valeurs(r.messages), [
    [1, '10'],
    [2, '20'],
  ]);
  const fin = await b.fin();
  assert.deepEqual(types(fin.messages), ['valeur', 'fin']);
  assert.deepEqual(fin.messages[0], { type: 'valeur', ligne: 3, passage: 22, v: ['220'] });
  assert.deepEqual((await b.fin()).messages, []);
});

test('values of a loop without a pause: four messages a second at most', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 1 });
  const r = await b.executer(marquer(boucle(1000, 'v = i'), [3]));
  assert.deepEqual(
    valeurs(r.messages).map(([passage]) => passage),
    [1, 2, 252, 502, 752],
  );
  assert.deepEqual(valeurs((await b.fin()).messages), [[1000, '1000']]);
});

test('values that are not simple are not held, and the end sends none', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 1 });
  const r = await b.executer(marquer(boucle(1000, 'v = [i]'), [3]));
  assert.deepEqual(valeurs(r.messages)[1], [2, '[2]']);
  assert.equal(valeurs(r.messages).length, 5);
  const tenues =
    "print([essai.ns[n] for n in ('VA', 'VB', 'VC', 'VD') if type(essai.ns[n]) is list])";
  assert.equal((await b.executer(tenues)).console, '[]\n');
  assert.deepEqual(types((await b.fin()).messages), ['fin']);
});

test('a value kept is forgotten when the next one is not simple', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 1 });
  await b.executer(marquer(boucle(4, 'v = i if i < 4 else []'), [3]));
  assert.deepEqual(types((await b.fin()).messages), ['fin']);
});

test('the four values of a line, whatever they hold', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 4 });
  const source = `class Robot:
    def __repr__(self):
        print('repr')
a, b, c, d = None, 'é"\\\\\\n', 2.5, Robot()
`;
  const r = await b.executer(marquer(source, [4]));
  assert.deepEqual([r.erreur, r.console], [null, '']);
  assert.deepEqual(valeurs(r.messages), [[1, 'None', `'é"\\\\\\n'`, '2.5', '<Robot>']]);
});

test('values with the memory locked: no error, no message, the capture as before', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 4 });
  const source = (valeur) => `import micropython
def ligne(x):
    a = b = c = d = x
def rappels():
    micropython.heap_lock()
    try:
        ligne(${valeur})
        ligne(${valeur})
        ligne(${valeur})
    finally:
        micropython.heap_unlock()
x = []
rappels()
print('ok', essai.ns['OCCUPE'])
`;
  const r = await b.executer(marquer(source('7'), [3]));
  assert.deepEqual([r.erreur, r.console, r.messages], [null, 'ok False\n', []]);
  // What is kept without memory leaves at the end.
  const fin = await b.fin();
  assert.deepEqual(types(fin.messages), ['capture', 'capture_fin', 'valeur', 'fin']);
  assert.deepEqual(valeurs(fin.messages), [[3, '7', '7', '7', '7']]);

  await b.installer({ noms: 4 });
  const liste = await b.executer(marquer(source('x'), [3]));
  assert.deepEqual([liste.erreur, liste.console, liste.messages], [null, 'ok False\n', []]);
  assert.deepEqual(types((await b.fin()).messages), ['capture', 'capture_fin', 'fin']);
});

test('interrupted while a value is sent: the line is closed, the error reaches the program', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 1 });
  await b.executer('essai.couper_envoi = True');
  const r = await b.executer(marquer('v = 1\n', [1]));
  assert.match(r.erreur, /KeyboardInterrupt/);
  assert.equal(r.console, '\n');
  assert.deepEqual(types(r.messages), ['capture', 'capture_fin']);
  assert.deepEqual(types((await b.fin()).messages), ['fin']);
});

test('at passage 1, the value follows the capture', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 1 });
  const r = await b.executer(marquer('v = capter([[3, 7]])\n', [1]));
  assert.deepEqual(types(r.messages), ['capture', 'suites', 'capture_fin', 'valeur']);
  assert.deepEqual(r.messages.at(-1), { type: 'valeur', ligne: 1, passage: 1, v: ['None'] });
});

test('a line left by a caught error gives no value, the next one has its number', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 1 });
  const source = `for i in (1, 0, 5):
    try:
        v = 10 // i
    except ZeroDivisionError:
        pass
`;
  const r = await b.executer(marquer(source, [3]));
  assert.equal(r.erreur, null);
  assert.deepEqual(valeurs(r.messages), [[1, '10']]);
  assert.deepEqual(valeurs((await b.fin()).messages), [[3, '2']]);
});

// A callback that runs while the capture is sent counts a passage, which is not ours.
test('the passage of a value is that of its own mark', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 1 });
  await b.executer(`def _course():
    ns = essai.ns
    vrai = ns['compresser']
    def compresser(*a):
        ns['compresser'] = vrai
        ns['marque'](1)
        return vrai(*a)
    ns['compresser'] = compresser
_course()
del _course`);
  const r = await b.executer(marquer('v = capter([[3, 7]])\n', [1]));
  assert.deepEqual(valeurs(r.messages), [[1, 'None']]);
});

// _texte() takes time on the board: a loop is only slowed when a message leaves.
const COMPTE = `def _compte():
    ns = essai.ns
    vrai = ns['_texte']
    essai.textes = 0
    def compte(v):
        essai.textes += 1
        return vrai(v)
    ns['_texte'] = compte
_compte()
del _compte`;

test('the text of a value is made only when a message leaves', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 1 });
  await b.executer(COMPTE);
  await b.executer(marquer(boucle(1000, 'v = i'), [3]));
  assert.equal((await b.executer('print(essai.textes)')).console, '5\n');
});

// A sending that fails is not tried again at each passage.
test('a sending of a value that lacks memory waits as one that left', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 1 });
  await b.executer(COMPTE);
  await b.executer(`essai.ns['dumps'] = lambda v: bytearray(1 << 30)`);
  const r = await b.executer(marquer(boucle(1000, 'v = i'), [3]));
  assert.deepEqual([r.erreur, valeurs(r.messages)], [null, []]);
  assert.equal((await b.executer('print(essai.textes)')).console, '5\n');
});

test('a passage 0 is never sent', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 1 });
  const r = await b.executer('_steami_pt(-3, 1)');
  assert.deepEqual([r.erreur, r.messages], [null, []]);
  assert.deepEqual(types((await b.fin()).messages), ['fin']);
});

test('a line entered again before its end: only the exit that follows an entry tells', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 1 });
  const source = `def f(n):
    r = 5 if n == 0 else 100 + f(n - 1)
    return r
f(1)
`;
  const r = await b.executer(marquer(source, [2]));
  assert.equal(r.erreur, null);
  // 105 is the value of passage 1, which is not to be told as that of passage 2.
  assert.deepEqual(valeurs(r.messages), [[2, '5']]);
  assert.deepEqual(valeurs((await b.fin()).messages), []);
});

test('an entry while a sending is under way is an entry for the exit that follows', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 1 });
  await b.executer(`essai.ns['OCCUPE'] = True
_steami_pt(3)
essai.ns['OCCUPE'] = False`);
  const r = await b.executer('_steami_pt(-3, 7)');
  assert.deepEqual(valeurs(r.messages), [[1, '7']]);
});

test('a value with braces: whole on the page, and no piece of it when its message is cut', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 1 });
  const source = `v = '{"temp": 21.5, "hum": 40}'\n`;
  const r = await b.executer(marquer(source, [1]));
  assert.deepEqual(valeurs(r.messages), [[1, `'{"temp": 21.5, "hum": 40}'`]]);
  const ligne = r.brut.split('\n').find((l) => l.startsWith('\x1e{"type":"valeur"')) + '\n';
  assert.equal(ligne.indexOf('{', 2), -1);
  // The DAPLink loses the characters from a to c, its marker in their place. The separator
  // and the brace that opens the message are those of any message: a loss that takes the one
  // or leaves the other is not of this test.
  for (let a = 1; a < ligne.length; a++) {
    for (let c = Math.max(a + 1, 2); c <= ligne.length; c++) {
      const filtre = creerFiltre(() => {});
      const texte = `${ligne.slice(0, a)}<DAPLink:Overflow>\r\n${ligne.slice(c)}vu\r\n`;
      const montre = filtre.ajouter(texte) + filtre.finir();
      assert.equal(montre, 'vu\r\n', `${a} to ${c}`);
    }
  }
});

// A call of a function of the board takes some 20 µs on it: none in the common case of a loop.
test('a number that does not leave yet is kept without any function of the observer', async () => {
  for (const affectation of ['v = i', 'v = i + 0.5', 'v = i > 2', 'v = None', 'v = [i]']) {
    const b = await ouvrir();
    await b.installer({ noms: 1 });
    await b.executer(`def _espion():
    ns = essai.ns
    essai.appels = 0
    def espion(nom):
        f = ns[nom]
        def g(*a):
            essai.appels += 1
            return f(*a)
        ns[nom] = g
    for nom in ('simple', 'ranger', 'dire', 'envoyer', 'couper'):
        espion(nom)
_espion()
del _espion`);
    await b.executer(marquer(boucle(1000, affectation), [3]));
    const appels = Number((await b.executer('print(essai.appels)')).console);
    // Passages 1 and 2 (capture and value), then the three that send.
    assert.ok(appels <= 30, `${affectation}: ${appels} calls`);
  }
});

test('a number kept by the short way has its line, even if no first passage ended', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 1 });
  const source = `essai.ms = 1000
for i in range(9):
    try:
        v = 10 if i > 3 else 1 // 0
    except ZeroDivisionError:
        essai.ms += 1
`;
  // The first exit is that of passage 5; then 251 ms pass without any sending.
  const r = await b.executer(marquer(source, [4]));
  assert.deepEqual(valeurs(r.messages), [[5, '10']]);
  const fin = await b.fin();
  assert.deepEqual(fin.messages[0], { type: 'valeur', ligne: 4, passage: 9, v: ['10'] });
});

test('the short way with the memory locked: no error, and the last number at the end', async () => {
  const b = await ouvrir();
  await b.installer({ noms: 1 });
  const source = `import micropython
def ligne(x):
    v = x
def rappels():
    micropython.heap_lock()
    try:
        for x in (1, 2, 3, 4, 5):
            ligne(x)
    finally:
        micropython.heap_unlock()
essai.ms = 1000
rappels()
print('ok', essai.ns['OCCUPE'])
`;
  const r = await b.executer(marquer(source, [3]));
  assert.deepEqual([r.erreur, r.console, r.messages], [null, 'ok False\n', []]);
  assert.deepEqual(valeurs((await b.fin()).messages), [[5, '5']]);
});

// The script of the I2C bus as it was before the serial line (66313d2).
const EMPREINTES_I2C = {
  true: [
    '870cc0a2962dd7a8ebdb6dde3d9f4068efb3745f5da31397f34ff004547980ca',
    '75e0cf05a89bf7d11765c8b75270efeeda43267f5008a16a83f96069d6474444',
    '0b7e157b95c3a3b8a89f2a013eeeeb4ae8fa9dbe75c911a7ed5dfa1adb957bae',
    'f6a2aa6ba4da48bbccacb7f1d93e55a88825f1337c77e581a26cad9d26e1c23f',
    'dd0777ef4e4ab6184c06b11f3fff6fd6069d3850e6a942dc722110f6fecc8797',
  ],
  false: [
    'ea3712c436626676f67d0b0f28b6e0a9ca935631bd8857e925796705dda971ab',
    '6a733554e9c27671cde3d6b9f31a1d1639ee3688586da75ffb1637bfb76ceabf',
    '6d8b97a8ff7b6425a240d874b6701c093fd159c80afd3ca742f6d018118a329a',
    '892261e39a6ae2b774e34a65a1ece7095c8e99409f559c553be30409ac53d4ab',
    'd9b6ec29d78cf692b9c82af50434bd18dddc0eb64c1cc7ef4e183d62f5e61a3e',
  ],
};

test('the script of the I2C bus has not changed, by default or named', () => {
  for (const steami of [true, false]) {
    for (const [noms, empreinte] of EMPREINTES_I2C[steami].entries()) {
      for (const bus of [undefined, 'i2c']) {
        const script = scriptInstallation({ steami, noms, bus });
        assert.equal(createHash('sha256').update(script).digest('hex'), empreinte);
      }
    }
  }
});

test('the serial script keeps PB10 and PB11, at 1 MHz on both passages, and nothing else differs', () => {
  for (const noms of [0, 2]) {
    const i2c = scriptInstallation({ steami: true, noms }).split('\n');
    const serie = scriptInstallation({ steami: true, noms, bus: 'serie' }).split('\n');
    assert.equal(serie.length, i2c.length);
    assert.deepEqual(
      serie.filter((ligne, i) => ligne !== i2c[i]).map((ligne) => ligne.trim()),
      [
        'v = src[i] >> 2 & 3',
        'while i + k < n and k < 16383 and src[i + k] >> 2 & 3 == v:',
        'ARR = F // 1000000 - 1',
      ],
    );
  }
});

test('in serial, both passages at 1 MHz give the two lines of the port', async () => {
  const b = await ouvrir();
  await b.installer({ bus: 'serie' });
  const source = `for i in range(3):
    capter([[3, 100], [1, 9], [2, 8], [0, 7]])
    print(regs[${TIM}][11])
`;
  const r = await b.executer(marquer(source, [2]));
  assert.equal(r.erreur, null);
  assert.equal(r.console, '63\n63\n63\n');
  assert.deepEqual(
    entetes(r.messages).map((m) => [m.passage, m.f, m.n]),
    [
      [1, 1000000, 124],
      [2, 1000000, 124],
    ],
  );
  for (const { capture } of b.captures) {
    assert.deepEqual(capture.suites, [
      [3, 100],
      [1, 9],
      [2, 8],
      [0, 7],
    ]);
  }
});

test('a real serial capture in the buffer gives back its message', async () => {
  const b = await ouvrir();
  await b.installer({ bus: 'serie' });
  const r = await b.executer(marquer(`capter(${JSON.stringify(bonjour.suites)})\n`, [1]));
  assert.equal(r.erreur, null);
  const [{ capture }] = b.captures;
  assert.equal(capture.defaut, null);
  assert.deepEqual(capture.suites, bonjour.suites);
  assert.deepEqual(decoderSerie(capture), decoderSerie(bonjour));
});

// The script of the serial line as it was before the Jacdac bus (041a182).
const EMPREINTES_SERIE = {
  true: [
    '1b7b3bb81639764cf3ab89962d5c43d8aef78014e2cbe3348a6b43ffd923c5aa',
    '51fc34cd604f548189288654d135f0f8db352413d8c12ba324e82f80b35e28a5',
    '2b185aecfdc8e5a437ef233e75542dcade52125ea52f115cd9fac1f128b09cea',
    '5fccef2742e0d8dbea767c3d14a7d366ea24fe502e4ec7ab5ff59158bab6549e',
    '6059faaf15dd386c13420314dab1a14dfafa0589c1b9c96b5ce678aeb70d090a',
  ],
  false: [
    '1e19bf29642e05af1bcb0d922facba5a7c9aa5bcff50bc747f9f05cb5b3a45c3',
    '30455abe7a2ceff860cf6cd96a0f1622bad5dcf27c5176f66d2b62e099a2d867',
    'cc62eb415f7ca1b727ed1747c2578c94e21b407186f828c93864a04c4cbb87d6',
    'cc1f4881596f4f280ccc47b32e4fcedaf9b85d4ac4fae507fb01b09749ccd295',
    '3f5f097da6ccf8f4bca52a569fd652afd8b3654728967cd617f287549902e3b0',
  ],
};

test('the script of the serial line has not changed, and only the Jacdac bus is begun', () => {
  for (const steami of [true, false]) {
    for (const [noms, empreinte] of EMPREINTES_SERIE[steami].entries()) {
      for (const jacdac of [undefined, false, true]) {
        const script = scriptInstallation({ steami, noms, bus: 'serie', jacdac });
        assert.equal(createHash('sha256').update(script).digest('hex'), empreinte);
        const i2c = scriptInstallation({ steami, noms, bus: 'i2c', jacdac });
        assert.equal(createHash('sha256').update(i2c).digest('hex'), EMPREINTES_I2C[steami][noms]);
      }
    }
  }
});

// The port of the library: a file of its own, which tells that its native code is not there.
const PORT = `print('[STeaMi] Jacdac: native code not loadable (J03)')\n`;
// A jacdac library whose bus and failures the test chooses: essai.echec, 'import' or 'bus', and
// the error that it raises then. Each number of essai.appareils is a module that has so many
// services.
const BIBLIOTHEQUE = `__import__('jacdac_port_stm32wb')
essai.journal.append('import')
if essai.echec == 'import':
    raise essai.erreur
class Device:
    def __init__(self, rang, n):
        self.id = bytes([0xe0, 0x31, 0x16, 0x65, 0x75, 0xcb, 0x77, rang])
        self.services = tuple([essai.classe + i for i in range(n)])
class Bus:
    def devices(self):
        if essai.echec == 'devices':
            raise essai.erreur
        return [Device(i, n) for i, n in enumerate(essai.appareils)]
_bus = None
def get_bus():
    global _bus
    if _bus is None:
        _bus = Bus()
        essai.journal.append('bus')
        print('[STeaMi] bus')
        if essai.echec == 'bus':
            raise essai.erreur
    return _bus
def __getattr__(nom):
    raise AttributeError(nom)
`;

async function ouvrirJacdac(reglages = '') {
  const b = await ouvrir({
    fichiers: { '/lib/jacdac.py': BIBLIOTHEQUE, '/lib/jacdac_port_stm32wb.py': PORT },
  });
  await b.executer(`import sys
sys.path.append('/lib')
del sys
essai.journal = []
essai.echec = None
essai.erreur = MemoryError()
essai.appareils = [1, 2]
essai.classe = 0xf7dc9a1c
${reglages}`);
  return b;
}
const JACDAC = { bus: 'jacdac', jacdac: true };
const moduleDe = (rang) => `e031166575cb77${rang.toString(16).padStart(2, '0')}`;
const servicesDe = (n) => Array.from({ length: n }, (_, i) => 0xf7dc9a1c + i);

test('the Jacdac script reads PB7 at 4 MHz on both passages, from the low byte of the port', () => {
  const script = scriptInstallation({ steami: true, bus: 'jacdac' });
  const fois = (texte) => script.split(texte).length - 1;
  assert.equal(fois('0x48000410'), 2);
  assert.equal(fois('0x48000411'), 0);
  assert.equal(fois('v = src[i] >> 7\n'), 1);
  assert.equal(fois('src[i + k] >> 7 == v:'), 1);
  assert.equal(fois('ARR = F // 4000000 - 1'), 1);
  assert.equal(fois('get_bus'), 0, 'the bus is begun only when asked');
  assert.equal(scriptInstallation({ steami: true, ...JACDAC }).split('get_bus').length, 2);
});

test('in Jacdac, both passages at 4 MHz give the level of the line', async () => {
  const b = await ouvrir();
  await b.installer({ bus: 'jacdac' });
  const source = `for i in range(3):
    capter([[1, 100], [0, 9], [1, 20000]])
    print(regs[${TIM}][11])
`;
  const r = await b.executer(marquer(source, [2]));
  assert.equal(r.erreur, null);
  assert.equal(r.console, '15\n15\n15\n');
  // Without the library, nothing is told of the modules.
  assert.deepEqual(new Set(types(r.messages)), new Set(['capture', 'suites', 'capture_fin']));
  assert.deepEqual(
    b.captures.map((c) => [c.passage, c.capture.frequence, c.capture.defaut, c.capture.suites]),
    [1, 2].map((passage) => [
      passage,
      4000000,
      null,
      [
        [1, 100],
        [0, 9],
        [1, 20000],
      ],
    ]),
  );
});

test('a real Jacdac capture in the buffer gives back its exchanges', async () => {
  const b = await ouvrir();
  await b.installer({ bus: 'jacdac' });
  const r = await b.executer(marquer(`capter(${JSON.stringify(lumiere.suites)})\n`, [1]));
  assert.equal(r.erreur, null);
  const [{ capture }] = b.captures;
  assert.deepEqual(capture.suites, lumiere.suites);
  assert.deepEqual(decoderJacdac(capture), decoderJacdac(lumiere));
});

test('the Jacdac bus is begun after the buffer and the board, and says nothing', async () => {
  const b = await ouvrirJacdac();
  const r = await b.installer({ ...JACDAC, steami: true });
  assert.equal(r.erreur, null);
  assert.equal(r.console, '[STeaMi] Board\n');
  assert.ok(r.brut.indexOf('"pret"') < r.brut.indexOf('Board'));
  const suite = await b.executer(`import jacdac
print(essai.journal, jacdac._bus is not None)
del jacdac`);
  assert.equal(suite.console, "['import', 'bus'] True\n", 'print is back, the bus is begun');
});

test('the start of the Jacdac bus comes after what the board is begun with', async () => {
  const b = await ouvrirJacdac(`import sys
def _begin():
    essai.journal.append('board')
sys.modules['steami'].Steami.begin = _begin
del sys, _begin`);
  await b.installer({ ...JACDAC, steami: true });
  const { console } = await b.executer("print(essai.ns['BUF'] is not None, essai.journal)");
  assert.equal(console, "True ['board', 'import', 'bus']\n");
});

test('the Jacdac bus is not begun unless asked, nor by the messages of the modules', async () => {
  const b = await ouvrirJacdac();
  await b.installer({ bus: 'jacdac' });
  const r = await b.executer(marquer('capter([[1, 7]])\nprint(essai.journal)\n', [1]));
  assert.equal(r.console, '[]\n');
  assert.deepEqual(types(r.messages), ['capture', 'suites', 'capture_fin']);
  // Imported by the program, which has not used it.
  const importee = await ouvrirJacdac();
  await importee.installer({ bus: 'jacdac' });
  const source = 'import jacdac\ncapter([[1, 7]])\nprint(essai.journal, jacdac._bus)\n';
  const s = await importee.executer(marquer(source, [2]));
  assert.match(s.console, /\['import'\] None\n$/);
  assert.deepEqual(types(s.messages), ['capture', 'suites', 'capture_fin']);
});

test('a start of the Jacdac bus that fails leaves the program its own', async () => {
  for (const echec of ['import', 'bus']) {
    for (const erreur of ['MemoryError()', 'OSError(5)', 'ImportError("x")']) {
      const b = await ouvrirJacdac(`essai.echec = '${echec}'\nessai.erreur = ${erreur}`);
      const r = await b.installer(JACDAC);
      assert.deepEqual([r.erreur, r.console], [null, ''], `${echec} ${erreur}`);
      assert.equal(r.messages[0].type, 'pret');
      // The library is read again, and its bus begun, as without the observer.
      const source = `essai.echec = None
del essai.journal[:]
import jacdac
jacdac.get_bus()
capter([[1, 7]])
print(essai.journal)
`;
      const p = await b.executer(marquer(source, [5]));
      assert.equal(p.erreur, null);
      assert.match(p.console, /J03[\s\S]*\[STeaMi\] bus\n\['import', 'bus'\]\n$/);
      // Without memory for the library, the buffer is given back: the program needs both.
      const memoire = erreur === 'MemoryError()';
      assert.equal(r.messages.at(-1).type, memoire ? 'memoire' : 'pret');
      assert.equal(b.captures.length, memoire ? 0 : 1);
    }
  }
});

test('a start of the Jacdac bus that is interrupted: print is back', async () => {
  const b = await ouvrirJacdac(`essai.echec = 'bus'\nessai.erreur = KeyboardInterrupt()`);
  assert.match((await b.installer(JACDAC)).erreur, /KeyboardInterrupt/);
  assert.equal((await b.executer('print("ok")')).console, 'ok\n');
});

test('without the library, the start of the Jacdac bus fails quietly', async () => {
  const b = await ouvrir();
  const r = await b.installer(JACDAC);
  assert.deepEqual([r.erreur, r.console, r.messages], [null, '', [{ type: 'pret', n: 50000 }]]);
});

test('the modules leave before each capture', async () => {
  const b = await ouvrirJacdac();
  await b.installer(JACDAC);
  const source = 'for i in range(3):\n    capter([[1, 7]])\n';
  const r = await b.executer(marquer(source, [2]));
  const passage = ['modules', 'capture', 'suites', 'capture_fin'];
  assert.deepEqual(types(r.messages), [...passage, ...passage]);
  assert.deepEqual(b.modules, { [moduleDe(0)]: servicesDe(1), [moduleDe(1)]: servicesDe(2) });
});

test('thirty modules of six services, and one of many: several messages, none too long', async () => {
  const b = await ouvrirJacdac('essai.appareils = [6] * 30 + [58, 0]');
  await b.installer(JACDAC);
  const r = await b.executer(marquer('capter([[1, 7]])\n', [1]));
  const lignes = r.brut.split(/\r?\n/).filter((l) => l.startsWith('\x1e{"type":"modules"'));
  assert.ok(lignes.length > 1);
  assert.ok(Math.max(...lignes.map((l) => l.length)) < 2048);
  const attendus = [...Array(30).fill(6), 58, 0].map((n, i) => [moduleDe(i), servicesDe(n)]);
  assert.deepEqual(b.modules, Object.fromEntries(attendus));
  assert.equal(b.captures.length, 1);
});

test('a class of a module leaves with its eight digits', async () => {
  const b = await ouvrirJacdac('essai.appareils = [2]\nessai.classe = 0x00000abc');
  await b.installer(JACDAC);
  const r = await b.executer(marquer('capter([[1, 7]])\n', [1]));
  assert.equal(r.messages[0].m, `${moduleDe(0)}:00000abc,00000abd`);
  assert.deepEqual(b.modules, { [moduleDe(0)]: [0xabc, 0xabd] });
});

test('no module on the line: no message of them', async () => {
  const b = await ouvrirJacdac('essai.appareils = []');
  await b.installer(JACDAC);
  const r = await b.executer(marquer('capter([[1, 7]])\n', [1]));
  assert.deepEqual(types(r.messages), ['capture', 'suites', 'capture_fin']);
});

test('modules that cannot be told: the capture leaves all the same, at the first try', async () => {
  for (const erreur of ['MemoryError()', 'OSError(5)']) {
    const b = await ouvrirJacdac(`essai.erreur = ${erreur}`);
    await b.installer(JACDAC);
    await b.executer("essai.echec = 'devices'");
    const r = await b.executer(marquer('capter([[1, 7]])\n', [1]));
    assert.deepEqual([r.erreur, r.console], [null, '']);
    assert.deepEqual(types(r.messages), ['capture', 'suites', 'capture_fin']);
  }
});

test('interrupted while the modules are told: the line is closed, the capture given up', async () => {
  const b = await ouvrirJacdac('essai.erreur = KeyboardInterrupt()');
  await b.installer(JACDAC);
  await b.executer("essai.echec = 'devices'");
  const r = await b.executer(marquer('capter([[1, 7]])\n', [1]));
  assert.match(r.erreur, /KeyboardInterrupt/);
  assert.equal(r.console, '\n');
  assert.deepEqual(r.messages, []);
  const fin = await b.fin();
  assert.deepEqual(types(fin.messages), ['fin']);
});

test('in Jacdac with the memory locked: no error, all of it leaves at the end', async () => {
  const b = await ouvrirJacdac();
  await b.installer(JACDAC);
  const source = `import micropython
def ligne():
    x = 1
def rappels():
    micropython.heap_lock()
    try:
        ligne()
        ligne()
    finally:
        micropython.heap_unlock()
rappels()
print('ok', essai.ns['OCCUPE'])
`;
  const r = await b.executer(marquer(source, [3]));
  assert.deepEqual([r.erreur, r.console, r.messages], [null, 'ok False\n', []]);
  const fin = await b.fin();
  assert.deepEqual(types(fin.messages), ['modules', 'capture', 'capture_fin', 'fin']);
});

test('a message of the modules that the DAPLink cuts shows no piece of it', async () => {
  const b = await ouvrirJacdac();
  await b.installer(JACDAC);
  const r = await b.executer(marquer('capter([[1, 7]])\n', [1]));
  const ligne = r.brut.split('\n').find((l) => l.startsWith('\x1e{"type":"modules"')) + '\n';
  assert.equal(ligne.indexOf('{', 2), -1);
  for (let a = 1; a < ligne.length; a++) {
    for (let c = Math.max(a + 1, 2); c <= ligne.length; c++) {
      const filtre = creerFiltre(() => {});
      const texte = `${ligne.slice(0, a)}<DAPLink:Overflow>\r\n${ligne.slice(c)}vu\r\n`;
      const montre = filtre.ajouter(texte) + filtre.finir();
      assert.equal(montre, 'vu\r\n', `${a} to ${c}`);
    }
  }
});

// Without and with the start of the Jacdac bus, for each count of variables.
const EMPREINTES_JACDAC = {
  true: [
    [
      '08514d22949e03c9b3f712cc6188d4891b20f849daed49ac2f1012df3f00f4aa',
      'b5836533be0c09696410af3e40e45404227ddb7158d430b647baa5cba43c3214',
    ],
    [
      'b77bfdf7c661512852ca82a66ac38e5f54541c5ce63a9fc285749c940357f71e',
      '67f4e0ab2e43dc96de4ed9d4478e377d125b97b41cb2771074abb2c474217817',
    ],
    [
      '95021be9210fbd715440ef2e48ead7f9108b7ce725151eb46e640383cebae352',
      '3748438e2d29482072f1d6dcce44b8949398fe8a4958189fb7f40b26065e9458',
    ],
    [
      'ff087d8dac6f81a728f18e141f466eeac44cdcba280beb934cb1c21e830cc24d',
      '191aa09352fc3eeff6002cd33fca8818ef990b952badeee7a9ced9ea519f4584',
    ],
    [
      '41e1e9d2ca01acada9efc86e8b3b60d8704a3db0a6259de30124900370c08c72',
      '20e579238ff3acb7a81a4dac1c6c232363412f6c84537d87dce23d434d928a9c',
    ],
  ],
  false: [
    [
      '4da93926f936214657ac40b8b12955974e73e5ea9c94d98529e15fd259497e1d',
      'cf60e8e332dd401f31033c1e3d05f271c548c0cd3d2eaab06bf37f86a24fa0bf',
    ],
    [
      '74b1aab54b82d08b24f210a0f7faaca027ce0adda924121a0a228bb5bd6a236d',
      '8d76754b9ea2e5b1b3dfef918adfcd5e7cfa4c9d672b267e52cef505dea3c7d0',
    ],
    [
      'dfe5bf0d8c59bf2a031bf891032a9f8478d9706c9917efcba3eec84bccc4f621',
      '1b9d0480b33d3bda118e87853fcfdba22aa85512594e05b05871bfa175602af1',
    ],
    [
      '14ddc42ef2641d191db02baa8bda7bb668aef1a1a0f9a4aa06b6925a08f6fe05',
      '3b85f342c32dc8ba5eb57286ec2778902eba11a80cb2483f60f7466b20fe61d3',
    ],
    [
      'b30e01757d2b20960bcc733e40fa8e15d69fd5e789934183dc127ea934610188',
      '511f55115ff09d079672c343da798904a14479c478a8b81d1dc2243ada5a1251',
    ],
  ],
};

test('the script of the Jacdac line has not changed', () => {
  for (const steami of [true, false]) {
    for (const [noms, paire] of EMPREINTES_JACDAC[steami].entries()) {
      for (const [i, jacdac] of [false, true].entries()) {
        const script = scriptInstallation({ steami, noms, bus: 'jacdac', jacdac });
        assert.equal(createHash('sha256').update(script).digest('hex'), paire[i]);
      }
    }
  }
});

// The SPI bus of the connector: two ports, two channels.
const SPI = { bus: 'spi' };
const ouvrirSpi = async () => {
  const b = await ouvrir();
  await b.installer(SPI);
  return b;
};
// The level of an idle bus in mode 0: the selection high, the rest low.
const REPOS = 8;
const posee = (cr1) => `regs[${CR1}][0] = ${cr1}\n`;
const ligne = (suites, cr1 = 0x36c) =>
  marquer(`${posee(cr1)}capterSpi(${JSON.stringify(suites)})\n`, [2]);
const quiets = `print(regs[${TIM}][0], regs[${TIM}][3], regs[${CCR}][0], regs[${CS_CANAL}][0])`;
const tailles = "print(len(essai.ns['BUF']), len(essai.ns['BUF2']))";

test('the SPI script reads SCK, MISO and MOSI on port B and P16 on port E, at 4 MHz', () => {
  const script = scriptInstallation({ steami: true, ...SPI });
  const fois = (texte) => script.split(texte).length - 1;
  assert.equal(fois('int(0x48000411)'), 2);
  assert.equal(fois('int(0x48001010)'), 2);
  assert.equal(fois('ARR = F // 4000000 - 1'), 1);
  assert.equal(fois('t[3] = 0x300\n'), 1);
  for (const bus of ['i2c', 'serie', 'jacdac']) {
    assert.doesNotMatch(scriptInstallation({ steami: true, bus }), /4002046C|48001010|BUF2/, bus);
  }
});

test('SPI: two buffers of 20 000 points, less or none when memory is short', async () => {
  const b = await ouvrir();
  assert.deepEqual((await b.installer(SPI)).messages, [{ type: 'pret', n: 20000 }]);
  assert.equal((await b.executer(tailles)).console, '20000 20000\n');
  // Half of the free memory at most, for the two of them.
  await b.executer('essai.libre = 60000');
  assert.deepEqual((await b.installer(SPI)).messages, [{ type: 'pret', n: 15000 }]);
  await b.executer('essai.libre = 15000');
  assert.deepEqual((await b.installer(SPI)).messages, [{ type: 'memoire' }]);
  const r = await b.executer(marquer('print("ok")\n', [1]));
  assert.deepEqual([r.console, r.erreur, r.messages], ['ok\n', null, []]);
});

test('SPI: the two buffers are halved when the second one cannot be made', async () => {
  const b = await ouvrir();
  await b.executer(`def _petit():
    import builtins
    vrai = bytearray
    essai.faits = 0
    def bytearray_(n):
        if n >= 10000:
            essai.faits += 1
            if essai.faits == 2:
                raise MemoryError
        return vrai(n)
    builtins.bytearray = bytearray_
_petit()
del _petit`);
  assert.deepEqual((await b.installer(SPI)).messages, [{ type: 'pret', n: 10000 }]);
  assert.equal((await b.executer(tailles)).console, '10000 10000\n');
});

test('SPI: both channels run during the line, and all of it is stopped after', async () => {
  const b = await ouvrirSpi();
  const source = `def voir():
    t, d, e = regs[${TIM}], regs[${CCR}], regs[${CS_CANAL}]
    print(t[11], t[13], t[3], d[0], e[0], e[1], regs[${CS_MUX}][0], regs[0x40020404][0])
for i in range(3):
    voir()
print(regs[${TIM}][0], regs[${TIM}][3], regs[${CCR}][0], regs[${CS_CANAL}][0])
`;
  const r = await b.executer(marquer(source, [5]));
  assert.equal(r.erreur, null);
  const enCours = `15 0 768 12417 12417 20000 35 ${0x0ff00000}\n`;
  const [premier, second, , apres] = r.console.split('\n');
  assert.equal(`${premier}\n`, enCours);
  assert.equal(`${second}\n`, enCours);
  assert.equal(apres, '0 0 0 0');
  assert.deepEqual(
    entetes(r.messages).map((m) => [m.passage, m.f, m.defaut]),
    [
      [1, 4000000, 0],
      [2, 4000000, 0],
    ],
  );
});

test('SPI: the two ports are joined in one level of four lines, with the setting', async () => {
  const b = await ouvrirSpi();
  const suites = Array.from({ length: 300 }, (_, i) => [(i * 7) % 16, 1 + (i % 5)]);
  const r = await b.executer(ligne(suites));
  assert.equal(r.erreur, null);
  assert.ok(types(r.messages).filter((t) => t === 'suites').length > 1, 'several chunks');
  const [{ capture }] = b.captures;
  assert.equal(capture.defaut, null);
  assert.deepEqual(capture.suites, suites);
  assert.deepEqual(capture.reglage, { polarite: 0, phase: 0, msb: true, horloge: 1000000 });
});

test('SPI: real captures of the board give back their exchanges', async () => {
  for (const reelle of [spiMode0, spiMode3, spiDeux]) {
    const b = await ouvrirSpi();
    const { polarite, phase, horloge } = reelle.reglage;
    // The divider of the clock: 32 MHz >> BR.
    const br = Math.log2(32e6 / horloge);
    const r = await b.executer(ligne(reelle.suites, 0x344 | (br << 3) | (polarite << 1) | phase));
    assert.equal(r.erreur, null);
    const [{ capture }] = b.captures;
    assert.deepEqual(capture.suites, reelle.suites);
    assert.deepEqual(capture.reglage, reelle.reglage);
    assert.deepEqual(
      decoderSpi(capture, { reglage: capture.reglage }),
      decoderSpi(reelle, { reglage: reelle.reglage }),
    );
  }
});

test('SPI: a run longer than 12 bits is cut, and a full memory is told', async () => {
  const b = await ouvrirSpi();
  await b.executer(
    ligne([
      [REPOS, 15000],
      [REPOS | 1, 5000],
    ]),
  );
  const [{ capture }] = b.captures;
  assert.equal(capture.pleine, true);
  assert.equal(capture.defaut, null);
  assert.deepEqual(capture.suites, [
    [REPOS, 15000],
    [REPOS | 1, 5000],
  ]);
});

test('SPI: only the points that both channels have taken are kept', async () => {
  for (const [a, cs] of [
    [100, 99],
    [99, 100],
  ]) {
    const b = await ouvrirSpi();
    await b.executer(marquer(`capterSpi([[${REPOS}, ${a}]], cs=${cs})\n`, [1]));
    assert.deepEqual(b.captures[0].capture.suites, [[REPOS, 99]]);
    assert.equal(b.captures[0].capture.defaut, null);
  }
});

test('SPI: a P16 that nothing drives is not a selection', async () => {
  for (const [reglage, niveau] of [
    ['', 1],
    // An input, that something else drives.
    [`regs[${MODES_E}][0] = 0\n`, 1],
    // An analog pin, as after a reset, and a port that was never used: both read as low.
    [`regs[${MODES_E}][0] = 0x300\n`, 1 | REPOS],
    [`regs[${HORLOGES}][0] = 0\n`, 1 | REPOS],
  ]) {
    const b = await ouvrirSpi();
    await b.executer(marquer(`${reglage}capterSpi([[1, 40]])\n`, [reglage ? 2 : 1]));
    assert.deepEqual(b.captures[0].capture.suites, [[niveau, 40]], reglage);
  }
});

test('SPI: a setting of either channel changed during the line, or an error, is told', async () => {
  for (const [touche, defaut] of [
    [`regs[${TIM}][3] = 0x100`, 2],
    [`regs[${CS_MUX}][0] = 0`, 2],
    [`regs[${CS_CANAL}][2] = 0`, 2],
    [`regs[${CS_CANAL}][0] = 0`, 2],
    [`regs[${CCR}][2] = 0`, 2],
    [`regs[${ISR}][0] = 1 << 23`, 1],
    [`regs[${ISR}][0] = 1 << 27`, 1],
  ]) {
    const b = await ouvrirSpi();
    const r = await b.executer(marquer(`${touche}\n`, [1]));
    assert.equal(r.messages[0]?.defaut, defaut, touche);
  }
});

test('SPI: a sending tried again keeps the levels and the setting of the line', async () => {
  const b = await ouvrirSpi();
  await b.executer('essai.sans_memoire = 1');
  const source = `${posee(0x36f)}capterSpi([[5, 30], [10, 20]])
`;
  const r = await b.executer(marquer(source, [2]) + posee(0));
  assert.deepEqual([r.erreur, types(r.messages)], [null, ['capture']]);
  await b.fin();
  const [{ capture }] = b.captures;
  assert.deepEqual(capture.suites, [
    [5, 30],
    [10, 20],
  ]);
  assert.deepEqual(capture.reglage, { polarite: 1, phase: 1, msb: true, horloge: 1000000 });
});

test('SPI: a line that fails stops the capture, and it is sent after the end', async () => {
  const b = await ouvrirSpi();
  const source = `def absent():
    capterSpi([[${REPOS}, 50]])
    raise OSError(5)
v = absent()
`;
  const r = await b.executer(marquer(source, [4]));
  assert.match(r.erreur, /OSError/);
  assert.deepEqual(r.messages, []);
  assert.deepEqual(types((await b.fin()).messages), ['capture', 'suites', 'capture_fin', 'fin']);
  assert.equal(b.captures[0].capture.points, 50);
  assert.equal((await b.executer(quiets)).console, '0 0 0 0\n');
});

test('SPI: with the memory locked, no error, and the capture leaves at the end', async () => {
  const b = await ouvrirSpi();
  const source = `import micropython
def ligne():
    x = 1
def rappels():
    micropython.heap_lock()
    try:
        ligne()
    finally:
        micropython.heap_unlock()
rappels()
`;
  const r = await b.executer(marquer(source, [3]) + quiets);
  assert.deepEqual([r.erreur, r.console, r.messages], [null, '0 0 0 0\n', []]);
  assert.deepEqual(types((await b.fin()).messages), ['capture', 'capture_fin', 'fin']);
});

test('SPI: the two buffers are given back after passage 2, and at the end', async () => {
  const b = await ouvrirSpi();
  const rendus = "print(essai.ns['BUF'] is None, essai.ns['BUF2'] is None)";
  const source = `for i in range(2):
    capterSpi([[${REPOS}, 5]])
`;
  const r = await b.executer(marquer(source, [2]) + rendus);
  assert.equal(r.console, 'True True\n');
  await b.installer(SPI);
  await b.fin();
  assert.equal((await b.executer(rendus)).console, 'True True\n');
});

test('SPI: a line left by return or by an error keeps its setting, closed or set again after', async () => {
  const reglee = { polarite: 0, phase: 0, msb: true, horloge: 1000000 };
  // An SPI that is opened and not used yet is not enabled: the first transfer does that.
  for (const [avant, dedans, apres, attendu] of [
    [0x32c, 0x36c, 0x36c, reglee],
    // spi.deinit() at the end of the program.
    [0x32c, 0x36c, 0, reglee],
    [0x36c, 0x36c, 0, reglee],
    // The line opens the SPI.
    [0, 0x36c, 0x36c, reglee],
    // Set again after the line, and not used.
    [0x32c, 0x36c, 0x3ac, reglee],
    // Set again and used, or set by the line itself: which of the two is not known.
    [0x32c, 0x36c, 0x3ec, null],
    [0x32c, 0x36c, 0x36e, null],
    [0x36c, 0x36c, 0x3ec, null],
    [0x36d, 0x36c, 0x36c, null],
  ]) {
    for (const sortie of ['return', 'raise']) {
      const b = await ouvrirSpi();
      const source = `def lire():
    ${sortie} sortir()
def sortir():
    poser(${dedans})
    capterSpi([[${REPOS}, 40]])
    return OSError(5)
def poser(cr1):
    regs[${CR1}][0] = cr1
poser(${avant})
try:
    lire()
except OSError:
    pass
poser(${apres})
`;
      const r = await b.executer(marquer(source, [2]));
      assert.equal(r.erreur, null);
      await b.fin();
      const [{ capture }] = b.captures;
      assert.equal(capture.sansFin, true);
      assert.deepEqual(capture.reglage, attendu, `${sortie} ${avant} ${dedans} ${apres}`);
    }
  }
});

test('SPI: the setting of a line that ends is the one read at its end', async () => {
  const b = await ouvrirSpi();
  await b.executer(marquer(`${posee(0x36d)}${posee(0x36c)}capterSpi([[${REPOS}, 40]])\n`, [2]));
  assert.equal(b.captures[0].capture.reglage.phase, 0);
});

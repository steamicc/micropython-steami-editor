// The observer of the board, run by a real MicroPython (replReel.mjs) without its
// machine code: the registers are lists, and a line of the program plays the DMA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decoderI2c } from '../bus/i2c.mjs';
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

// In the builtins: regs, the registers by base address (ptr32 gives the list);
// essai, what the test chooses; capter(), a line that reads the bus: it fills the
// buffer as the DMA would, with noise on the other pins of the port.
const FAUX = `def _faux():
    import binascii, builtins, sys, time
    bases = (0x58000048, 0x58000060, ${TIM}, ${CCR}, ${ISR}, 0x40020404, 0x40020834)
    regs = builtins.regs = {a: [0] * 16 for a in bases}
    builtins.ptr32 = regs.__getitem__
    class essai:
        libre = 200000
        interrompre = False
        sans_memoire = 0
        couper_au_depart = False
        collectes = 0
        ns = None
        tampon = None
    builtins.essai = essai
    def capter(suites=()):
        i = 0
        for v, n in suites:
            essai.tampon[i:i + n] = bytes([v | 0xfc]) * n
            i += n
        regs[${CCR}][1] -= i
    builtins.capter = capter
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
    vrai_us, vrai_diff = time.ticks_us, time.ticks_diff
    class faux_time:
        def ticks_us():
            # The first call of an observation is the one that follows the start of the timer.
            if essai.couper_au_depart:
                essai.couper_au_depart = False
                raise KeyboardInterrupt
            return vrai_us()
        def ticks_diff(a, b):
            return vrai_diff(a, b)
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
                        'binascii': faux_binascii, 'steami': steami, 'time': faux_time})
try:
    _faux()
finally:
    del _faux
`;

async function ouvrir() {
  const carte = await ouvrirCarteReelle();
  const repl = carte.brancher();
  const recus = [];
  const captures = [];
  const releve = creerReleve({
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
    const { erreur } = await repl.executer(code, {
      surSortie: (texte) => (console += filtre.ajouter(texte)),
    });
    console += filtre.finir();
    return { console: console.replaceAll('\r', ''), erreur, messages: recus.slice(debut) };
  }
  await executer(FAUX);
  return {
    carte,
    captures,
    executer,
    installer: ({ steami = false } = {}) =>
      executer(sansCodeMachine(scriptInstallation({ steami }))),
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

test('a mark of the end given four values sends its capture as before', async () => {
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

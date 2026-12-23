// The lines typed in the console, with the real engine: what is left of a program, and its
// stop by a KeyboardInterrupt.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { arreterTout, lancer, lancerDansWorker } from './banc.mjs';

after(arreterTout);

// Runs a program, then gives a function that types a line and gives its output.
async function apres(programme) {
  const { moteur, paquets, page, fin } = await lancer(programme);
  assert.equal(fin, 'normale', paquets.join(''));
  return {
    page,
    taper(texte, options) {
      paquets.length = 0;
      const resultat = moteur.commander(texte, options);
      return { ...resultat, texte: paquets.join('').replaceAll('\r', '') };
    },
  };
}

test('a line sees the variables of the program, and shows its value', async () => {
  const { taper } = await apres('x = 41\ndef suivant():\n    return x + 1\n');
  assert.equal(taper('suivant()').texte, '42\n');
  assert.equal(taper('x = 1').texte, '');
  assert.equal(taper('suivant()').texte, '2\n');
  assert.equal(taper("print('é')").texte, 'é\n');
  assert.equal(taper('for i in range(2):\n    print(i)\n').texte, '0\n1\n');
  assert.equal(taper('a = 2\nprint(a)\na', { mode: 'exec' }).texte, '2\n');
});

test('the files of the project can be imported, and a sensor read as it is now', async () => {
  const { taper, page } = await apres({
    'main.py': 'from steami import Temperature\ncapteur = Temperature()\ncapteur.read()\n',
    'robot.py': 'vitesse = 3\n',
  });
  assert.equal(taper('import robot').texte, '');
  assert.equal(taper('robot.vitesse').texte, '3\n');
  page.regler('temperature', 30);
  assert.equal(taper('round(capteur.read())').texte, '30\n');
});

test('an error is told, and the next line runs', async () => {
  const { taper } = await apres('x = 1');
  const { texte, fin, perdu } = taper('1/0');
  assert.equal(fin, 'erreur');
  assert.equal(perdu, false);
  assert.equal(
    texte,
    'Traceback (most recent call last):\n  File "<stdin>", line 1, in <module>\nZeroDivisionError: divide by zero\n',
  );
  assert.match(taper('foo(').texte, /SyntaxError/);
  assert.equal(taper('x').texte, '1\n');
});

test('machine.reset() ends the engine', async () => {
  const { taper } = await apres('import machine');
  assert.deepEqual(taper('machine.reset()'), { fin: 'normale', perdu: true, texte: '' });
  assert.throws(() => taper('1'));
});

const PROGRAMMES = {
  'time.sleep()': 'import time\nx = 7\nprint("go")\nwhile True:\n    time.sleep(1)\n',
  asyncio:
    'import asyncio\nx = 7\nasync def f():\n    print("go")\n    while True:\n        await asyncio.sleep(1)\nasyncio.run(f())\n',
  'a button that is awaited':
    'from steami import Buttons\nx = 7\nb = Buttons()\nprint("go")\nwhile not b.is_pressed("A"):\n    pass\n',
  'an output without end':
    'x = 7\nprint("go")\nimport time\nwhile True:\n    print(1)\n    time.sleep_ms(1)\n',
};
for (const [nom, programme] of Object.entries(PROGRAMMES)) {
  test(`a stop interrupts the program and keeps its variables: ${nom}`, async () => {
    const banc = await lancerDansWorker(programme);
    await banc.attendreTexte('go');
    banc.page.interrompre();
    const { raison, perdu } = await banc.attendreFin();
    assert.equal(raison, 'erreur');
    assert.equal(perdu, false);
    assert.match(banc.texte, /KeyboardInterrupt/);
    banc.commander('print("x vaut", x)');
    await banc.attendreTexte('x vaut 7');
    await banc.arreter();
  });
}

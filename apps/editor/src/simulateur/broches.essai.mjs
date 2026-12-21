// The pins of the edge connector of the simulated board: machine.ADC and the voltage of the
// panel, machine.PWM and pyb.Timer and what the panel shows of them, the wires to GND of the
// inputs and of the pads, and native and viper as plain Python.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { arreterTout, lancer, lancerDansWorker } from './banc.mjs';
import { decrireSignal } from './signaux.mjs';

after(arreterTout);

const lignes = (page) => page.lireBroches().signaux.map(decrireSignal);

async function attendreQue(condition, message) {
  const debut = Date.now();
  while (!condition()) {
    if (Date.now() - debut > 5000) throw new Error(message());
    await new Promise((resoudre) => setTimeout(resoudre, 10));
  }
}

test('machine.ADC reads the voltage of the panel, on 16 bits as on the board', async () => {
  const { texte, page } = await lancer(
    `
from machine import ADC, Pin
a = ADC(Pin('P2'))
print(a.read_u16())
try:
    ADC(Pin('P8'))
except ValueError as e:
    print(e)
`,
    { preparer: (p) => p.regler('tensionP2', 0.5) },
  );
  // 0.5 V: 620 of 4095, scaled to 16 bits as adc_config_and_read_u16() does.
  assert.equal(texte, '9922\nPin(A15) does not have ADC capabilities\n');
  assert.deepEqual(page.lireBroches().analogiques, ['P2']);
});

test('machine.PWM: the frequency and the duty cycle of the board, and its errors', async () => {
  const { texte, page } = await lancer(`
from machine import PWM, Pin
p = PWM(Pin('P10'), freq=1000, duty_u16=16384)
print(p, p.freq(), p.duty_u16(), p.duty_ns())
p.freq(50)
p.duty_ns(1500000)
print(p.freq(), p.duty_ns(), p.duty_u16())
for nom in ('P0', 'P10'):
    try:
        PWM(Pin(nom), freq=0 if nom == 'P10' else 1000)
    except ValueError as e:
        print(e)
`);
  assert.equal(
    texte,
    [
      '<PWM TIM16_CH1> 1000 16384 250000',
      '50 1500000 4915',
      "Pin(C4) doesn't have PWM capabilities",
      'freq too small',
      '',
    ].join('\n'),
  );
  // freq=0 failed: the former duty cycle and frequency stay.
  assert.deepEqual(lignes(page), ['P10 : servo 1,5 ms']);
});

test('a PWM shows its line while it runs, none after deinit()', async () => {
  const banc = await lancerDansWorker(`
from machine import PWM, Pin
from time import sleep_ms
p = PWM(Pin('P10'), freq=1000, duty_u16=32768)
print('pret')
sleep_ms(300)
p.deinit()
print('fini')
sleep_ms(300)
`);
  try {
    await banc.attendreTexte('pret\n');
    assert.deepEqual(lignes(banc.page), ['P10 : PWM 1 kHz, 50 %']);
    await banc.attendreTexte('fini\n');
    assert.deepEqual(lignes(banc.page), []);
  } finally {
    await banc.arreter();
  }
});

test('the servo of pyb.Timer: its pulse measured on the pin', async () => {
  const banc = await lancerDansWorker(`
from pyb import Pin, Timer
from time import sleep_ms
broche = Pin('P0', Pin.OUT_PP, value=0)
t = Timer(2, freq=50)
largeur = (t.period() + 1) * 1500 // 20000
canal = t.channel(1, Timer.OC_TIMING, compare=largeur, callback=lambda _: broche.value(0))
t.callback(lambda _: broche.value(1))
print(t.period(), 'pret')
sleep_ms(2000)
`);
  try {
    await banc.attendreTexte('pret\n');
    await attendreQue(
      () => lignes(banc.page).includes('P0 : servo 1,5 ms'),
      () => JSON.stringify(lignes(banc.page)),
    );
    // TIM2 counts on 32 bits: no prescaler.
    assert.match(banc.texte, /^1279999 pret\n/);
  } finally {
    await banc.arreter();
  }
});

test('pyb: a channel in PWM mode, and what is not simulated', async () => {
  const { texte, page } = await lancer(`
import pyb
t = pyb.Timer(16, freq=1000)
c = t.channel(1, pyb.Timer.PWM, pin=pyb.Pin('P10'), pulse_width_percent=25)
print(t.period(), c.pulse_width())
for essai in (lambda: pyb.Timer(3), lambda: t.channel(2, pyb.Timer.PWM, pin=pyb.Pin('P10'))):
    try:
        essai()
    except ValueError as e:
        print(e)
try:
    pyb.Switch()
except OSError as e:
    print(e)
`);
  const lignesTexte = texte.split('\n');
  assert.deepEqual(lignesTexte.slice(0, 3), [
    '63999 16000',
    "Timer(3) doesn't exist",
    "Pin(A6) doesn't have an alt for Timer(16)",
  ]);
  assert.match(lignesTexte[3], /Switch/);
  assert.deepEqual(lignes(page), ['P10 : PWM 1 kHz, 25 %']);
});

test('a wire to GND on an input, and the callback of its edge', async () => {
  const banc = await lancerDansWorker(`
from machine import Pin
from time import sleep_ms
p = Pin('P1', Pin.IN, Pin.PULL_UP)
p.irq(lambda _: print('front'), Pin.IRQ_FALLING)
print('pret', p.value())
while p.value():
    sleep_ms(1000)
print('relie', p.value())
`);
  try {
    await banc.attendreTexte('pret 1\n');
    assert.deepEqual(banc.page.lireBroches().entrees, ['P1']);
    const debut = Date.now();
    banc.page.regler('masseP1', 1);
    // The panel wakes the board up: the callback does not wait for the end of the second.
    await banc.attendreTexte('front\n');
    assert.ok(Date.now() - debut < 500, `${Date.now() - debut} ms`);
    await banc.attendreTexte('relie 0\n');
  } finally {
    await banc.arreter();
  }
});

test('a pad wired to GND, as Pad reads it', async () => {
  const banc = await lancerDansWorker(`
from steami import PAD_P24, PAD_P25, Pad
from time import sleep_ms
a, b = Pad(PAD_P24), Pad(PAD_P25)
a.set_input(True)
b.set_input(True)
print('pret', a.read(), b.read())
while a.read():
    sleep_ms(10)
print('relie', a.read(), b.read())
`);
  try {
    await banc.attendreTexte('pret 1 1\n');
    banc.page.regler('masseP24', 1);
    await banc.attendreTexte('relie 0 1\n');
  } finally {
    await banc.arreter();
  }
});

test('native and viper run as plain Python, which the console says once', async () => {
  const { texte, fin } = await lancer(`
import micropython

@micropython.native
def f(n):
    return n + 1

@micropython.viper  # a comment
def g(n: int) -> int:
    return n * 2

print(f(1), g(2))
raise ValueError('ligne')
`);
  assert.equal(fin, 'erreur');
  const [message, resultat, ...trace] = texte.split('\n');
  assert.match(message, /^Simulateur : .*Python ordinaire/);
  assert.equal(resultat, '2 4');
  // The lines keep their numbers.
  assert.match(trace.join('\n'), /line 13/);
});

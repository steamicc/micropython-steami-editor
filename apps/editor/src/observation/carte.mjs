// The observer that runs on the board: a mark before the observed line starts TIM17, which
// paces DMA2 channel 7 copying the byte of GPIOB that holds SCL (PB8, bit 0) and SDA (PB9,
// bit 1) into a buffer; the mark after it stops them and prints the runs of equal levels as
// messages (messages.mjs, releve.mjs). For the serial line the same byte is read for PB10 (RX,
// bit 0) and PB11 (TX, bit 1), and for the Jacdac line the byte below it, for PB7 (bit 7).
// For the SPI bus of the connector, two channels take the same number of points: that byte for
// PB13 to PB15 (SCK, MISO, MOSI), and a second one the byte of GPIOE that holds PE4 (P16, the
// selection). They are joined in place, one level of four bits (SCK, MISO, MOSI, P16 from bit 0),
// and CR1 of SPI2, read as the capture starts and as it stops, leaves with it: a line left by
// return or by an error has no mark of its end, and the SPI may be closed or set again before
// the capture stops.
// Registers proven on a V1c and a V1b. The mark of the end is also given the variables that the
// line sets: their texts (valeurs.mjs) leave once the capture is sent.
//
// What it must keep:
// - a mark may run with the memory locked (Timer callback): starting and stopping allocate
//   nothing, hence viper for the registers, whose addresses are not small integers; only the
//   sending may fail, and the capture then waits for the next mark;
// - a sending that lacks memory has two tries (ATTENTE), which a locked memory does not use
//   up; one that is interrupted is given up, with a last message: it closes a line left open and,
//   unlike an empty print, leaves nothing in the console;
// - the buffer is given back when no capture follows, the hardware stopped first;
// - a capture that a mark of entry or the end closed, not the mark of the end of its line, says
//   so: what follows the line may be in it;
// - the DMA is never circular, and its address and length come from the buffer that exists;
// - a message starts with its type, written by hand: a dict would not keep the order;
// - errors are kept from the program, but not KeyboardInterrupt;
// - values leave for passages 1 and 2, then four times a second at most: the DAPLink loses
//   characters when the page is busy. Meanwhile the last ones are kept, only if they are numbers,
//   booleans or None, so that nothing of the program is held in memory; they leave at the end;
// - only an exit that follows an entry tells values: after that of a line entered again before
//   its end (recursion), the outer exit would give its values with the passage of the inner one.
//   Two asyncio tasks on the same line, or an inner passage left by a caught error, may still
//   shift the number of the passage;
// - the common case of a loop (passage 3 on, one variable, nothing to send) is done in the mark
//   itself: a call of a function of the board takes some 20 µs on it;
// - a brace of a value is written \u007b: a cut message is recognised by the lack of one;
// - for the Jacdac line, the modules leave before each capture, as a flat text for the same
//   reason. What fails there is given up: the capture still leaves, and the next one tells them
//   again. That sending never begins the bus;
// - the mark is a function of the module that uses globals: a closure would not run with the
//   memory locked;
// - for the SPI bus, the levels are joined once, when the capture stops: a sending may be tried
//   again. A P16 that nothing drives (analog, or port E without its clock) reads low: it is told
//   high, not selected.
// The tests run it without its machine code, with lists as registers for ptr32.
import { NOM_MARQUE } from './marques.mjs';
import { CODE_VALEURS } from './valeurs.mjs';

// Installed only when the line sets a variable. NOMS: how many.
const ENVOI_VALEURS = String.raw`from json import dumps
from time import ticks_ms

# VA to VD, of the line VL and the passage GARDE (0: none): the values that wait to be sent.
VA = VB = VC = VD = None
VL = ENVOI = 0

def simple(v):
    t = type(v)
    return t is int or t is float or t is bool or v is None

def dire(ligne, p, a, b, c, d):
    global ENVOI, GARDE
    # Counted from the try: one that lacks memory is not tried again at each passage.
    ENVOI = ticks_ms()
    try:
        v = dumps([_texte(x) for x in (a, b, c, d)[:NOMS]]).replace('{', '\\u007b')
        print('\x1e{"type":"valeur","ligne":%d,"passage":%d,"v":%s}' % (ligne, p, v))
        GARDE = 0
    except KeyboardInterrupt:
        GARDE = 0
        print('\x1e{"type":"coupe"}')
        raise
    except Exception:
        pass

def ranger(ligne, p, a, b, c, d):
    global OCCUPE, GARDE, VL, VA, VB, VC, VD
    # A callback must not mix its values with these, nor its message.
    OCCUPE = True
    try:
        GARDE = 0
        if simple(a) and (NOMS < 2 or simple(b) and (NOMS < 3 or simple(c) and (NOMS < 4 or simple(d)))):
            # One by one: a tuple of four would take memory.
            VL = ligne
            VA = a
            VB = b
            VC = c
            VD = d
            GARDE = p
        # FINI: the end, nothing will come after.
        if p < 3 or FINI or not 0 <= ticks_diff(ticks_ms(), ENVOI) < 250:
            dire(ligne, p, a, b, c, d)
    finally:
        OCCUPE = False
`;

const OBSERVATEUR = String.raw`import builtins, gc
from binascii import b2a_base64
from machine import freq
from time import ticks_diff, ticks_us
from uctypes import addressof

BUF = None
TAILLE = ADRESSE = T0 = US = RESTE = DEFAUT = ARR = LIGNE = PASSAGE = PASSAGES = ATTENTE = 0
GARDE = 0
ENTREE = EN_COURS = OCCUPE = FINI = SANS_FIN = False

@micropython.viper
def arreter_materiel():
    r = ptr32(0x58000048)
    r[0] = r[0] | 7
    r = ptr32(0x58000060)
    r[0] = r[0] | 0x40000
    t = ptr32(0x40014800)
    t[0] = 0
    t[3] = 0
    d = ptr32(0x40020480)
    d[0] = 0

@micropython.viper
def partir():
    global T0
    arreter_materiel()
    ptr32(0x40020404)[0] = 0x0F000000
    d = ptr32(0x40020480)
    d[2] = int(0x48000411)
    d[3] = int(ADRESSE)
    d[1] = int(TAILLE)
    ptr32(0x40020834)[0] = 0x24
    d[0] = 0x3081
    t = ptr32(0x40014800)
    t[10] = 0
    t[11] = int(ARR)
    t[9] = 0
    t[5] = 1
    t[3] = 0x100
    t[0] = 1
    T0 = ticks_us()

@micropython.viper
def couper():
    global US, RESTE, DEFAUT
    fin = ticks_us()
    t = ptr32(0x40014800)
    marche = t[0]
    t[0] = 0
    d = ptr32(0x40020480)
    DEFAUT = 0
    if marche != 1 or t[3] != 0x100 or t[11] != int(ARR) or ptr32(0x40020834)[0] != 0x24:
        DEFAUT = 2
    if d[2] != int(0x48000411) or d[0] != 0x3081:
        DEFAUT = 2
    if ptr32(0x40020400)[0] & 0x08000000:
        DEFAUT = 1
    RESTE = d[1] & 0xFFFF
    arreter_materiel()
    US = ticks_diff(fin, T0)

@micropython.viper
def compresser(src: ptr8, i: int, n: int, dst: ptr8) -> int:
    j = 0
    while i < n and j < 240:
        v = src[i] & 3
        k = 1
        while i + k < n and k < 16383 and src[i + k] & 3 == v:
            k += 1
        s = v << 14 | k
        dst[j] = s
        dst[j + 1] = s >> 8
        j += 2
        i += k
    return i << 8 | j

def liberer():
    global BUF
    arreter_materiel()
    BUF = None

def envoyer():
    global OCCUPE, ATTENTE
    try:
        bytearray(16)
    except MemoryError:
        return
    # A callback that ran meanwhile may have sent it, or may be sending it.
    if OCCUPE or ATTENTE <= 0:
        return
    OCCUPE = True
    ATTENTE -= 1
    try:
        n = TAILLE - RESTE
        print('\x1e{"type":"capture","ligne":%d,"passage":%d,"f":%d,"n":%d,"us":%d,"pleine":%d,"defaut":%d,"s":%d}'
              % (LIGNE, PASSAGE, F // (ARR + 1), n, US, RESTE == 0, DEFAUT, SANS_FIN))
        i = k = 0
        while i < n:
            r = compresser(BUF, i, n, MORCEAU)
            i = r >> 8
            r &= 255
            k += r >> 1
            print('\x1e{"type":"suites","d":"%s"}' % str(b2a_base64(VUE[:r])[:-1], 'ascii'))
        print('\x1e{"type":"capture_fin","k":%d}' % k)
        ATTENTE = 0
    except KeyboardInterrupt:
        ATTENTE = 0
        print('\x1e{"type":"coupe"}')
        raise
    except Exception:
        pass
    finally:
        OCCUPE = False
        if PASSAGE == 2 and not ATTENTE:
            liberer()

# VALEURS
def marque(n, a=None, b=None, c=None, d=None):
    global ARR, LIGNE, PASSAGE, PASSAGES, EN_COURS, ATTENTE, FINI, SANS_FIN, ENTREE
    global OCCUPE, GARDE, VA, VL
    try:
        # A loop, once no capture is left, takes the shortest way: nothing here calls a
        # function of the observer.
        if n > 0:
            PASSAGES += 1
            ENTREE = True
            if PASSAGES > 2 and not EN_COURS and not ATTENTE:
                return
        # Read now: a callback may count another passage while the capture is sent.
        p = PASSAGES
        # Whether this mark follows an entry, even one that is ignored below.
        entree = ENTREE
        ENTREE = n > 0
        if FINI or OCCUPE:
            return
        if n < 0 and p > 2 and not EN_COURS and not ATTENTE:
            if not NOMS:
                return
            # What ranger() does for one variable when nothing leaves.
            if entree and NOMS == 1 and 0 <= ticks_diff(ticks_ms(), ENVOI) < 250:
                t = type(a)
                try:
                    OCCUPE = True
                    if t is int or t is float or t is bool or a is None:
                        if VL != -n:
                            VL = -n
                        VA = a
                        GARDE = p
                    else:
                        GARDE = 0
                finally:
                    OCCUPE = False
                return
        if EN_COURS:
            EN_COURS = False
            couper()
            SANS_FIN = n >= 0
            ATTENTE = 2
        if not n and (ATTENTE or GARDE):
            gc.collect()
        if ATTENTE:
            envoyer()
        if n > 0:
            if PASSAGES < 3 and BUF is not None:
                ATTENTE = 0
                LIGNE = n
                PASSAGE = PASSAGES
                ARR = F // (1000000 * PASSAGES) - 1
                partir()
                EN_COURS = True
        elif n:
            if NOMS and entree:
                ranger(-n, p, a, b, c, d)
        else:
            FINI = True
            if GARDE:
                ranger(VL, GARDE, VA, VB, VC, VD)
            liberer()
            print('\x1e{"type":"fin","passages":%d}' % PASSAGES)
    except Exception:
        pass

arreter_materiel()
builtins.${NOM_MARQUE} = marque
F = freq()[0]
MORCEAU = bytearray(240)
VUE = memoryview(MORCEAU)
gc.collect()
n = min(50000, gc.mem_free() // 2)
while n >= 10000:
    try:
        BUF = bytearray(n)
        break
    except MemoryError:
        n //= 2
if BUF is None:
    print('\x1e{"type":"memoire"}')
else:
    TAILLE = len(BUF)
    ADRESSE = addressof(BUF)
    print('\x1e{"type":"pret","n":%d}' % TAILLE)
if STEAMI:
    try:
        from steami import Steami
        Steami.begin()
    except Exception:
        pass
`;

// The text with its target replaced, which it must hold this many times.
function remplacer(texte, [cible, par, fois]) {
  const morceaux = texte.split(cible);
  if (morceaux.length !== fois + 1) throw new Error(`observer: ${cible}`);
  return morceaux.join(par);
}

// The two bits of the byte that are kept, and 1 MHz on both passages: enough at 115200.
const OBSERVATEUR_SERIE = [
  ['src[i] & 3', 'src[i] >> 2 & 3', 1],
  ['src[i + k] & 3', 'src[i + k] >> 2 & 3', 1],
  ['F // (1000000 * PASSAGES) - 1', 'F // 1000000 - 1', 1],
].reduce(remplacer, OBSERVATEUR);

// The modules on the Jacdac line, from the library that the program uses:
// "<identifier>:<class>,<class>;...", in hexa, with all their digits, so
// that a lost one shows. Four by message, for its length and its memory.
const ENVOI_MODULES = String.raw`def dire_modules():
    try:
        bus = getattr(sys.modules.get('jacdac'), '_bus', None)
        if bus is None:
            return
        m = ['%s:%s' % (d.id.hex(), ','.join(['%08x' % c for c in d.services])) for d in bus.devices()]
        for i in range(0, len(m), 4):
            print('\x1e{"type":"modules","m":"%s"}' % ';'.join(m[i:i + 4]))
    except Exception:
        pass

`;

// The level of PB7, and 4 MHz on both passages: a bit lasts 1 µs.
const OBSERVATEUR_JACDAC = [
  ['import builtins, gc\n', 'import builtins, gc, sys\n', 1],
  ['0x48000411', '0x48000410', 2],
  ['src[i] & 3', 'src[i] >> 7', 1],
  ['src[i + k] & 3', 'src[i + k] >> 7', 1],
  ['F // (1000000 * PASSAGES) - 1', 'F // 4000000 - 1', 1],
  ['def envoyer():\n', `${ENVOI_MODULES}def envoyer():\n`, 1],
  ['        n = TAILLE - RESTE\n', '        dire_modules()\n        n = TAILLE - RESTE\n', 1],
].reduce(remplacer, OBSERVATEUR);

// The search for the modules takes 600 ms, more than a capture: the bus is begun before the
// program. What the library says of it is not for the pupil. When it fails, the library is
// forgotten, with its other files: the program would else find a bus that is half begun. When
// it lacks memory, the program would too: the buffer is given back.
const DEPART_JACDAC = String.raw`def commencer():
    vrai = print
    fait = False
    try:
        builtins.print = lambda *a, **k: None
        import jacdac
        jacdac.get_bus()
        fait = True
    finally:
        builtins.print = vrai
        if not fait:
            for nom in list(sys.modules):
                if nom.startswith('jacdac'):
                    sys.modules.pop(nom)
try:
    commencer()
except MemoryError:
    liberer()
    print('\x1e{"type":"memoire"}')
except Exception:
    pass
`;

// The second channel of the SPI bus: DMA2 channel 6, paced by the compare of TIM17 as the
// timer starts again, with its request in DMAMUX. Stopped with the rest, and only by this bus.
const ARRET_SPI = `    d[0] = 0
    e = ptr32(0x4002046C)
    e[0] = 0
`;
const DEPART_SPI = `    d[0] = 0x3081
    e = ptr32(0x4002046C)
    e[2] = int(0x48001010)
    e[3] = int(ADRESSE2)
    e[1] = int(TAILLE)
    ptr32(0x40020830)[0] = 0x23
    e[0] = 0x3081
`;
const REGLAGE_SPI = `    if d[2] != int(0x48000411) or d[0] != 0x3081:
        DEFAUT = 2
    e = ptr32(0x4002046C)
    if e[2] != int(0x48001010) or e[0] != 0x3081 or ptr32(0x40020830)[0] != 0x23:
        DEFAUT = 2
`;
// The points that both channels have taken, the setting of the SPI, then the levels joined.
const FIN_SPI = `    if e[1] & 0xFFFF > int(RESTE):
        RESTE = e[1] & 0xFFFF
    CR1 = ptr32(0x40003800)[0] & 0xFFFF
    libre = 0
    if not ptr32(0x5800004C)[0] & 0x10 or ptr32(0x48001000)[0] & 0x300 == 0x300:
        libre = 8
    arreter_materiel()
    reunir(BUF, BUF2, int(TAILLE) - int(RESTE), libre)
`;
const REUNIR = `@micropython.viper
def reunir(p: ptr8, q: ptr8, n: int, libre: int):
    i = 0
    while i < n:
        p[i] = p[i] >> 5 | q[i] >> 1 & 8 | libre
        i += 1

`;
// Two buffers: at most half of the free memory for the two, as the one of the other buses.
const MEMOIRE = `n = min(50000, gc.mem_free() // 2)
while n >= 10000:
    try:
        BUF = bytearray(n)
        break
    except MemoryError:
        n //= 2
`;
const MEMOIRE_SPI = `n = min(20000, gc.mem_free() // 4)
while n >= 5000:
    try:
        BUF = bytearray(n)
        BUF2 = bytearray(n)
        break
    except MemoryError:
        BUF = None
        n //= 2
`;

// 4 MHz on both passages: two points for each half of a clock of 1 MHz, and the clock of 4 MHz
// cannot be read at any frequency of the two channels.
const OBSERVATEUR_SPI = [
  ['\nBUF = None\n', '\nBUF = BUF2 = None\n', 1],
  ['TAILLE = ADRESSE = ', 'ADRESSE2 = CR1 = CR1_DEBUT = TAILLE = ADRESSE = ', 1],
  [
    '    global T0\n    arreter_materiel()\n',
    '    global T0, CR1_DEBUT\n    arreter_materiel()\n    CR1_DEBUT = ptr32(0x40003800)[0] & 0xFFFF\n',
    1,
  ],
  [
    '    d[0] = 0\n\n@micropython.viper\ndef partir',
    `${ARRET_SPI}\n@micropython.viper\ndef partir`,
    1,
  ],
  ['0x0F000000', '0x0FF00000', 1],
  ['    d[0] = 0x3081\n', DEPART_SPI, 1],
  [
    '    t[5] = 1\n    t[3] = 0x100\n',
    '    t[13] = 0\n    t[5] = 1\n    t[4] = 0\n    t[3] = 0x300\n',
    1,
  ],
  ['@micropython.viper\ndef couper', `${REUNIR}@micropython.viper\ndef couper`, 1],
  ['global US, RESTE, DEFAUT\n', 'global US, RESTE, DEFAUT, CR1\n', 1],
  ['t[3] != 0x100', 't[3] != 0x300', 1],
  ['    if d[2] != int(0x48000411) or d[0] != 0x3081:\n        DEFAUT = 2\n', REGLAGE_SPI, 1],
  ['& 0x08000000:', '& 0x08800000:', 1],
  ['    arreter_materiel()\n    US = ', `${FIN_SPI}    US = `, 1],
  ['v = src[i] & 3\n', 'v = src[i]\n', 1],
  ['k < 16383 and src[i + k] & 3 == v', 'k < 4095 and src[i + k] == v', 1],
  ['v << 14 | k', 'v << 12 | k', 1],
  [
    '    global BUF\n    arreter_materiel()\n    BUF = None\n',
    '    global BUF, BUF2\n    arreter_materiel()\n    BUF = BUF2 = None\n',
    1,
  ],
  ['"defaut":%d,"s":%d}', '"defaut":%d,"s":%d,"cr1":%d,"cr1_debut":%d}', 1],
  ['DEFAUT, SANS_FIN))', 'DEFAUT, SANS_FIN, CR1, CR1_DEBUT))', 1],
  ['F // (1000000 * PASSAGES) - 1', 'F // 4000000 - 1', 1],
  [MEMOIRE, MEMOIRE_SPI, 1],
  [
    '    ADRESSE = addressof(BUF)\n',
    '    ADRESSE = addressof(BUF)\n    ADRESSE2 = addressof(BUF2)\n',
    1,
  ],
].reduce(remplacer, OBSERVATEUR);

const OBSERVATEURS = {
  i2c: OBSERVATEUR,
  serie: OBSERVATEUR_SERIE,
  jacdac: OBSERVATEUR_JACDAC,
  spi: OBSERVATEUR_SPI,
};

// The code to run before the program. steami: begin the board first, so that finding its
// revision does not fill the capture of the first line. noms: how many variables the mark of
// the end is given. bus: 'i2c', 'serie', 'jacdac' or 'spi', the lines that are captured. jacdac: when
// they are those of the Jacdac bus, begin it too.
export function scriptInstallation({ steami, noms = 0, bus = 'i2c', jacdac = false }) {
  const valeurs = noms ? `${CODE_VALEURS}\n${ENVOI_VALEURS}\n` : '';
  const depart = bus === 'jacdac' && jacdac ? DEPART_JACDAC : '';
  const observateur = OBSERVATEURS[bus].replace('# VALEURS\n', () => valeurs) + depart;
  return `def _installer():
    exec(compile(r'''${observateur}''', '_obs', 'exec'), {'STEAMI': ${steami ? 'True' : 'False'}, 'NOMS': ${noms}})
try:
    _installer()
finally:
    del _installer
`;
}

// The code to run after the program: what waits is sent, and the buffer is given back.
// An observer that is not there any more was taken away by a restart of the board.
export const SCRIPT_FIN = `try:
    ${NOM_MARQUE}(0)
except NameError:
    print('\\x1e{"type":"absent"}')
`;

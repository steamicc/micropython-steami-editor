// What the board knows: the names of Python, of its modules and of their classes. The only
// place that says it: the types given to the checker, the completion and the help are made
// from here. Nothing here depends on the checker. Pure, in the browser as in Node.
//
// api: the description of the board (api.json, completerApi(), apiDuProjet()).
// existeDansPython(nom) -> boolean: Python has it on the board, without an import.
// aLaPlaceDe(nom) -> what to write instead of a name that Python only has on a computer, or
//   null; undefined: it is not one of them.
// connuSansImport(nom, fichier) -> boolean: the compiler, or the start of the board, gives it.
// etatDe(api, module, classe) -> how much is known of a module, or of one of its classes:
//   'complet': all its names, another one does not exist; 'partiel': some may be missing;
//   'present': it is there, or may be, and
//   the checker takes any name in it, though some may be described. When in doubt, 'present'.
// venuDAilleurs(module, nom) -> { lieu, remplacement }, or null: a name that this module of
//   MicroPython only has elsewhere. lieu: 'ordinateur', in Python on a computer, or 'autreCarte';
//   remplacement: what to write instead, a key of REMPLACEMENTS and of the texts, or null.
// nomsDuModule(api, module) -> [name]: those described, and those that the firmware has without a
//   description (noms, in api.json), once each.
// moduleExiste(api, module) -> boolean, also without a description.
// existeSurLaCarte(api, nom) -> boolean: something has this name, whatever it is.
import { membres } from './modele.mjs';
import { PYTHON } from './python.mjs';

const mots = (texte) => texte.trim().split(/\s+/);

// ---- Python.

// The names that every module or object has.
export const DE_CHAQUE_OBJET = mots('__file__ __class__ __dict__ __template__ __repr__');
// And the table of py/modbuiltins.c, with the options of the board: the build checks it against
// the firmware (controlerPython, scripts/controle-reference.mjs).
export const NOMS_DE_PYTHON = new Set([
  ...DE_CHAQUE_OBJET,
  ...mots(`
ArithmeticError AssertionError AttributeError BaseException EOFError Ellipsis
Exception GeneratorExit ImportError IndentationError IndexError KeyError
KeyboardInterrupt LookupError MemoryError NameError NotImplemented
NotImplementedError OSError OverflowError RuntimeError StopAsyncIteration
StopIteration SyntaxError SystemExit TypeError UnicodeError ValueError ViperTypeError
ZeroDivisionError abs all any bin bool bytearray bytes callable chr classmethod
compile complex delattr dict dir divmod enumerate eval exec execfile filter float
frozenset getattr globals hasattr hash help hex id input int isinstance issubclass
iter len list locals map max memoryview min next object oct open ord pow print
property range repr reversed round set setattr slice sorted staticmethod str sum
super tuple type zip
__name__ __import__ __build_class__ __repl_print__
`),
]);

const vers = (autre, noms) => Object.fromEntries(mots(noms).map((nom) => [nom, autre]));
const D_UN_ORDINATEUR = {
  ...vers(
    'OSError',
    `BlockingIOError ChildProcessError ConnectionError BrokenPipeError ConnectionAbortedError
ConnectionRefusedError ConnectionResetError EnvironmentError FileExistsError FileNotFoundError
InterruptedError IOError IsADirectoryError NotADirectoryError PermissionError
ProcessLookupError TimeoutError`,
  ),
  ...vers('ImportError', 'ModuleNotFoundError'),
  ...vers('NameError', 'UnboundLocalError'),
  ...vers('RuntimeError', 'RecursionError'),
  ...vers('IndentationError', 'TabError'),
  ...vers('UnicodeError', 'UnicodeDecodeError UnicodeEncodeError UnicodeTranslateError'),
  ...vers('sys.exit', 'exit quit'),
  ...vers(
    null,
    `aiter anext ascii breakpoint copyright credits format license vars BufferError
FloatingPointError ReferenceError SystemError Warning UserWarning DeprecationWarning
SyntaxWarning RuntimeWarning FutureWarning PendingDeprecationWarning ImportWarning
UnicodeWarning BytesWarning ResourceWarning EncodingWarning BaseExceptionGroup
ExceptionGroup PythonFinalizationError`,
  ),
};

export const existeDansPython = (nom) => NOMS_DE_PYTHON.has(nom);
export const aLaPlaceDe = (nom) =>
  Object.hasOwn(D_UN_ORDINATEUR, nom) ? D_UN_ORDINATEUR[nom] : undefined;

// The types of the machine code (viper) and const(); the names between __ are too many to list.
const DU_COMPILATEUR = /^(ptr|ptr8|ptr16|ptr32|uint|const|NotImplemented|__\w+__)$/;
// The start of the board (boot.py) imports them, in the same place as main.py.
const DU_DEMARRAGE = ['machine', 'pyb'];
export const connuSansImport = (nom, fichier) =>
  DU_COMPILATEUR.test(nom) || (fichier === 'main.py' && DU_DEMARRAGE.includes(nom));

// ---- What a module has elsewhere. The build checks that the board does not have these names, and
// has those that replace them (controlerAilleurs, scripts/controle-reference.mjs).

// The names of the board that each sentence uses (remplacements, in the texts).
export const REMPLACEMENTS = {
  chronoMs: ['time.ticks_ms', 'time.ticks_diff'],
  chronoUs: ['time.ticks_us', 'time.ticks_diff'],
  hypotenuse: ['math.sqrt'],
  racineEntiere: ['math.sqrt'],
  pgcd: [],
  tirages: ['random.choice'],
  unParUn: ['random.randrange'],
};

export const AILLEURS = {
  time: {
    ...vers('chronoMs', 'monotonic perf_counter process_time'),
    ...vers('chronoUs', 'monotonic_ns perf_counter_ns process_time_ns'),
    ...vers(
      null,
      `asctime ctime strptime struct_time timezone altzone tzname daylight tzset clock
thread_time thread_time_ns get_clock_info clock_gettime clock_settime clock_getres`,
    ),
  },
  random: {
    ...vers('tirages', 'choices'),
    // Not by sorting with a random key: some orders come three times as often here.
    ...vers('unParUn', 'shuffle sample'),
    ...vers(
      null,
      `Random SystemRandom gauss normalvariate lognormvariate expovariate triangular betavariate
binomialvariate gammavariate paretovariate vonmisesvariate weibullvariate randbytes getstate
setstate`,
    ),
  },
  math: {
    hypot: 'hypotenuse',
    isqrt: 'racineEntiere',
    gcd: 'pgcd',
    ...vers(
      null,
      'cbrt comb dist exp2 fma fsum lcm log1p nextafter perm prod remainder sumprod ulp',
    ),
  },
  // Read in the documentation and the ports of MicroPython, in December 2026.
  machine: vers(
    null,
    `ADCBlock ADCWiPy CAN Counter DAC DEEPSLEEP Encoder EXT0_WAKE EXT1_WAKE I2S IDLE LED PIN_WAKE
RTCounter RTC_WAKE SD SDCard SLEEP Temp TIMER_WAKE TimerWiPy TOUCHPAD_WAKE TouchPad ULP_WAKE
USBDevice WLAN_WAKE wake_reason DEBUG_IF_RESET LOCKUP_RESET LPCOMP_RESET NFC_RESET`,
  ),
};

export function venuDAilleurs(module, nom) {
  const noms = Object.hasOwn(AILLEURS, module) ? AILLEURS[module] : {};
  if (!Object.hasOwn(noms, nom)) return null;
  return { lieu: module === 'machine' ? 'autreCarte' : 'ordinateur', remplacement: noms[nom] };
}

// ---- The modules.

// Our library describes this one whole. Vector has the names of its sensor.
const COMPLET = 'steami';
const CLASSES_SANS_LISTE = ['Vector'];
// Described for the completion only: what they give is not followed.
export const SANS_LISTE = ['aioble', 'bluetooth'];
// The modules of MicroPython on the board that the API does not describe.
const NON_DECRITS = 'array binascii collections errno framebuf io json micropython os pyb re';

const racineDe = (module) => module.split('.')[0];

export function etatDe(api, module, classe = null) {
  const { source, noms } = api.modules[module] ?? {};
  if (source === 'projet') return 'complet';
  if (source === undefined || SANS_LISTE.includes(racineDe(module))) return 'present';
  // Its classes may have more than what is described.
  if (source === 'micropython') return noms && !classe ? 'complet' : 'partiel';
  return module === COMPLET && !CLASSES_SANS_LISTE.includes(classe) ? 'complet' : 'present';
}

export const nomsDuModule = (api, module) => [
  ...new Set([
    ...membres(api, module, null).map(({ nom }) => nom),
    ...(api.modules[module]?.noms ?? []),
  ]),
];

export const moduleExiste = (api, module) =>
  Object.hasOwn(api.modules, module) || mots(NON_DECRITS).includes(module);

// ---- Any name.

// Those of the objects of bluetooth and of aioble, and a few that no type gives.
const D_AUTRES_OBJETS = `
gap_advertise gap_scan gap_connect gap_disconnect gap_pair gap_passkey
gatts_register_services gatts_read gatts_write gatts_notify gatts_indicate gatts_set_buffer
gattc_discover_services gattc_discover_characteristics gattc_discover_descriptors
gattc_read gattc_write gattc_exchange_mtu l2cap_listen l2cap_accept l2cap_connect
l2cap_disconnect l2cap_send l2cap_recvinto
addr addr_hex addr_type adv_data authenticated bonded characteristic characteristics
connectable connection descriptor descriptors device disconnect disconnected encrypted
exchange_mtu indicate indicated key_size manufacturer mtu notified on_read our_mtu pair
peer_mtu properties recvinto resp_data service services uuid written
awritestr getvalue out_buf pend_throw waiting`;

const tous = new WeakMap(); // api -> Set
export function existeSurLaCarte(api, nom) {
  if (!tous.has(api)) {
    const noms = new Set(mots(D_AUTRES_OBJETS));
    const ajouter = (liste) => liste.forEach((m) => noms.add(m.nom));
    for (const type of Object.keys(PYTHON)) ajouter(membres(api, null, type));
    for (const [module, { classes = {}, instances }] of Object.entries(api.modules)) {
      nomsDuModule(api, module).forEach((nom) => noms.add(nom));
      for (const c of [...Object.keys(classes), ...Object.keys(instances ?? {})])
        ajouter(membres(api, module, c));
    }
    tous.set(api, noms);
  }
  return tous.get(api).has(nom);
}

// What the API file does not say of Python itself: the methods of its values, and what
// its functions give. Pure data, read through modele.mjs.
//
// PYTHON: { type: { methodes, types, phrases } }: methodes and types as in the API file.
//   The methods are those of this MicroPython (py/objstr.c, objlist.c, objdict.c and
//   objtuple.c, with the options of the board STEAM32_WB55RG), the most useful first.
// FONCTIONS: { name: form }: what a function of Python gives.
// MODULES: { module: { name: form } }: the same for the modules of MicroPython.
//
// The forms are those of the API file, and T, K, V: an element of the list or of the tuple, a
// key, a value of the dictionary that the method is asked of. iter[…]: what only a for reads.

// name: [parameters, form, sentence].
const decrire = (table) => {
  const entrees = Object.entries(table);
  const garder = (f) => Object.fromEntries(entrees.map(([nom, lu]) => [nom, f(lu)]));
  return {
    methodes: garder(([parametres]) => parametres),
    types: garder(([, retour]) => (retour ? { retour: [retour] } : {})),
    phrases: garder(([, , phrase]) => phrase ?? null),
  };
};

const BORNES = [
  ['start', '0'],
  ['end', '…'],
];
const MORCEAU = [['sub', null], ...BORNES];
const CARACTERES = [['chars', '…']];
const DECOUPE = [
  ['sep', 'None'],
  ['maxsplit', '-1'],
];

export const PYTHON = {
  str: decrire({
    upper: [[], 'str', 'Donne le texte en majuscules.'],
    lower: [[], 'str', 'Donne le texte en minuscules.'],
    split: [DECOUPE, 'list[str]', 'Découpe le texte, et donne la liste des morceaux.'],
    strip: [CARACTERES, 'str', 'Enlève les espaces au début et à la fin.'],
    replace: [
      [
        ['old', null],
        ['new', null],
        ['count', '-1'],
      ],
      'str',
      'Remplace un morceau du texte par un autre.',
    ],
    startswith: [[['prefix', null], ...BORNES], 'bool', 'Dit si le texte commence ainsi.'],
    endswith: [[['suffix', null], ...BORNES], 'bool', 'Dit si le texte finit ainsi.'],
    find: [MORCEAU, 'int', 'Cherche un morceau du texte : donne sa place, ou -1.'],
    count: [MORCEAU, 'int', 'Compte combien de fois un morceau est dans le texte.'],
    join: [[['iterable', null]], 'str', 'Réunit une liste de textes, avec celui-ci entre eux.'],
    format: [[['*args', null]], 'str', 'Met des valeurs à la place des {} du texte.'],
    isdigit: [[], 'bool', 'Dit s’il n’y a que des chiffres.'],
    isalpha: [[], 'bool', 'Dit s’il n’y a que des lettres.'],
    isupper: [[], 'bool'],
    islower: [[], 'bool'],
    isspace: [[], 'bool'],
    center: [[['width', null]], 'str'],
    index: [MORCEAU, 'int'],
    lstrip: [CARACTERES, 'str'],
    rstrip: [CARACTERES, 'str'],
    splitlines: [[['keepends', 'False']], 'list[str]'],
    partition: [[['sep', null]], 'tuple[str, str, str]'],
    rpartition: [[['sep', null]], 'tuple[str, str, str]'],
    rsplit: [DECOUPE, 'list[str]'],
    rfind: [MORCEAU, 'int'],
    rindex: [MORCEAU, 'int'],
    encode: [[['encoding', "'utf-8'"]], 'bytes'],
  }),
  list: decrire({
    append: [[['value', null]], 'None', 'Ajoute une valeur à la fin de la liste.'],
    pop: [[['index', '-1']], 'T', 'Enlève une valeur, la dernière par défaut, et la donne.'],
    insert: [
      [
        ['index', null],
        ['value', null],
      ],
      'None',
      'Ajoute une valeur à une place choisie.',
    ],
    remove: [[['value', null]], 'None', 'Enlève la première valeur égale à celle-ci.'],
    sort: [
      [
        ['key', 'None', true],
        ['reverse', 'False', true],
      ],
      'None',
      'Range la liste dans l’ordre.',
    ],
    reverse: [[], 'None', 'Met la liste dans l’ordre inverse.'],
    count: [[['value', null]], 'int', 'Compte combien de fois une valeur est dans la liste.'],
    index: [[['value', null], ...BORNES], 'int', 'Donne la place d’une valeur dans la liste.'],
    clear: [[], 'None', 'Vide la liste.'],
    extend: [[['iterable', null]], 'None', 'Ajoute les valeurs d’une autre liste à la fin.'],
    copy: [[], 'list[T]', 'Donne une copie de la liste.'],
  }),
  dict: decrire({
    get: [
      [
        ['key', null],
        ['default', 'None'],
      ],
      'V',
      'Donne la valeur d’une clé, ou None si elle est absente.',
    ],
    keys: [[], 'iter[K]', 'Donne les clés.'],
    values: [[], 'iter[V]', 'Donne les valeurs.'],
    items: [[], 'iter[tuple[K, V]]', 'Donne les clés avec leurs valeurs.'],
    pop: [
      [
        ['key', null],
        ['default', '…'],
      ],
      'V',
      'Enlève une clé, et donne sa valeur.',
    ],
    clear: [[], 'None', 'Vide le dictionnaire.'],
    update: [[['other', '…']], 'None', 'Ajoute les clés et les valeurs d’un autre dictionnaire.'],
    copy: [[], 'dict[K, V]', 'Donne une copie du dictionnaire.'],
    setdefault: [
      [
        ['key', null],
        ['default', 'None'],
      ],
      'V',
    ],
    popitem: [[], 'tuple[K, V]'],
    fromkeys: [
      [
        ['iterable', null],
        ['value', 'None'],
      ],
      'dict',
    ],
  }),
  tuple: decrire({
    count: [[['value', null]], 'int', 'Compte combien de fois une valeur y est.'],
    index: [[['value', null], ...BORNES], 'int', 'Donne la place d’une valeur.'],
  }),
};

const memes = (forme, noms) => Object.fromEntries(noms.split(' ').map((nom) => [nom, forme]));

export const FONCTIONS = {
  ...memes('int', 'int len ord id'),
  ...memes('str', 'str chr input hex bin oct repr'),
  ...memes('bool', 'bool isinstance any all hasattr callable'),
  ...memes('tuple', 'tuple divmod'),
  float: 'float',
  range: 'iter[int]',
  dict: 'dict',
  bytes: 'bytes',
  dir: 'list[str]',
  print: 'None',
};

export const MODULES = {
  random: {
    ...memes('int', 'randint randrange getrandbits'),
    ...memes('float', 'random uniform'),
    seed: 'None',
  },
  time: {
    ...memes('int', 'ticks_ms ticks_us ticks_cpu ticks_add ticks_diff time time_ns mktime'),
    ...memes('None', 'sleep sleep_ms sleep_us'),
    ...memes('tuple', 'localtime gmtime'),
  },
  math: {
    ...memes('int', 'ceil floor trunc factorial'),
    ...memes('bool', 'isclose isfinite isinf isnan'),
    ...memes('float', 'e inf nan pi tau acos acosh asin asinh atan atan2 atanh copysign cos cosh'),
    ...memes('float', 'degrees erf erfc exp expm1 fabs fmod gamma ldexp lgamma log log10 log2'),
    ...memes('float', 'pow radians sin sinh sqrt tan tanh'),
    ...memes('tuple', 'frexp modf'),
  },
};

// The names that Python gives without an import: dir(builtins) of this MicroPython. More than
// the board may have, as they only tell which names are known.
export const NATIFS = new Set(
  `ArithmeticError AssertionError AttributeError BaseException EOFError Ellipsis
Exception GeneratorExit ImportError IndentationError IndexError KeyError
KeyboardInterrupt LookupError MemoryError NameError NotImplemented
NotImplementedError OSError OverflowError RuntimeError StopAsyncIteration
StopIteration SyntaxError SystemExit TypeError UnicodeError ValueError
ZeroDivisionError abs all any bin bool bytearray bytes callable chr classmethod
compile complex delattr dict dir divmod enumerate eval exec execfile filter float
frozenset getattr globals hasattr hash help hex id input int isinstance issubclass
iter len list locals map max memoryview min next object oct open ord pow print
property range repr reversed round set setattr slice sorted staticmethod str sum
super tuple type zip
__name__ __file__ __class__ __dict__ __import__ __build_class__ __repl_print__ __template__ __repr__`.split(
    /\s+/,
  ),
);

// The names that Python gives on a computer, and not on the board -> what to write there
// instead, or null.
const vers = (autre, noms) => Object.fromEntries(noms.split(' ').map((nom) => [nom, autre]));
export const ABSENTS = {
  ...vers(
    'OSError',
    `BlockingIOError ChildProcessError ConnectionError BrokenPipeError ConnectionAbortedError
ConnectionRefusedError ConnectionResetError FileExistsError FileNotFoundError InterruptedError
IsADirectoryError NotADirectoryError PermissionError ProcessLookupError TimeoutError`.replaceAll(
      '\n',
      ' ',
    ),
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
ExceptionGroup PythonFinalizationError`.replaceAll('\n', ' '),
  ),
};

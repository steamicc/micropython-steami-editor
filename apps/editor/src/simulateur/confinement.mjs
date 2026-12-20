// What keeps a program away from JavaScript, that is from the site: a program opened from
// a shared link would otherwise read the projects of the student. Two walls, each enough:
// garderObjets() around the engine, confiner() around the whole worker. The refusal of
// "import js" (python/_carte.py) is for the program to see the board, not a wall.

const estObjet = (valeur) =>
  valeur !== null && (typeof valeur === 'object' || typeof valeur === 'function');

// The functions of a module for MicroPython, which take and give plain values only. An
// object of Python would come as a JavaScript one, with its own code.
export function fermer(fonctions) {
  const fermees = Object.entries(fonctions).map(([nom, fonction]) => [
    nom,
    Object.freeze((...valeurs) => {
      if (valeurs.some(estObjet)) throw new TypeError(`${nom}: plain values only`);
      return fonction(...valeurs);
    }),
  ]);
  return Object.freeze(Object.fromEntries(fermees));
}

// MicroPython finds in one table, proxy_js_ref, every JavaScript object that a program can
// hold. From now on only `module` (of fermer()) and its functions enter it: anything else,
// such as .constructor of a function, is an empty object in its place. Even a program that
// writes in the memory of the engine only gets numbers of this table.
export function garderObjets(module) {
  const permis = new Set([module, ...Object.values(module)]);
  const vide = Object.freeze(Object.create(null));
  const table = globalThis.proxy_js_ref;
  // 0: globalThis, which is the module js; 1: undefined.
  if (table?.length !== 2 || table[0] !== globalThis || !globalThis.proxy_js_ref_map) {
    throw new Error('simulator: the objects of this MicroPython are not where they were');
  }
  globalThis.proxy_js_ref_map.delete(globalThis);
  globalThis.proxy_js_ref = new Proxy([vide, undefined], {
    set(cible, cle, valeur) {
      cible[cle] = estObjet(valeur) && !permis.has(valeur) ? vide : valeur;
      return true;
    },
  });
}

// The names that a worker keeps: the language, and what the engine uses while it runs.
const GARDES = new Set([
  ...['globalThis', 'undefined', 'NaN', 'Infinity', 'isNaN', 'isFinite', 'parseInt'],
  ...['parseFloat', 'Object', 'Array', 'String', 'Number', 'Boolean', 'Symbol', 'BigInt'],
  ...['Math', 'JSON', 'Date', 'RegExp', 'Map', 'Set', 'WeakMap', 'WeakSet', 'WeakRef'],
  ...['Promise', 'Proxy', 'Reflect', 'Iterator', 'FinalizationRegistry', 'Atomics'],
  ...['Error', 'AggregateError', 'EvalError', 'RangeError', 'ReferenceError', 'SyntaxError'],
  ...['TypeError', 'URIError', 'ArrayBuffer', 'SharedArrayBuffer', 'DataView', 'Int8Array'],
  ...['Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array'],
  ...['Uint32Array', 'Float16Array', 'Float32Array', 'Float64Array', 'BigInt64Array'],
  ...['BigUint64Array', 'TextEncoder', 'TextDecoder', 'performance', 'crypto', 'console'],
  ...['WebAssembly', 'Module', 'proxy_js_ref', 'proxy_js_ref_next', 'proxy_js_ref_map'],
  ...['proxy_js_map', 'proxy_js_existing', 'pyProxyFinalizationRegistry'],
]);

function refuser() {
  throw new TypeError('no code from a text in the simulator');
}

// Takes everything else away from this thread, for good: network, storage, messages,
// timers, other workers, and the code made from a text. What the caller still needs has to
// be in a variable before. Gives the names that could not be removed.
export function confiner() {
  for (const f of [function () {}, async () => {}, function* () {}, async function* () {}]) {
    Object.defineProperty(Object.getPrototypeOf(f), 'constructor', {
      value: refuser,
      writable: false,
      configurable: false,
    });
  }
  const restes = [];
  let objet = globalThis;
  while (objet && objet !== Object.prototype) {
    for (const nom of Object.getOwnPropertyNames(objet)) {
      if (!GARDES.has(nom) && !Reflect.deleteProperty(objet, nom)) restes.push(nom);
    }
    objet = Object.getPrototypeOf(objet);
  }
  return restes;
}

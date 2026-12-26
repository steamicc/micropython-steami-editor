// Turns the messages of the observer of the board (carte.mjs) back into captures, for
// controler() and the decoder of the observed bus, and into values. A capture that is not whole is
// never taken for a good one.

// The longest run the board writes in one piece: 14 bits.
const DUREE_MAX = 0x3fff;

// The defects the board tells by number.
const DEFAUTS = [null, 'dma', 'reglage'];

// The runs of a chunk: 2 bytes each, little endian, the level of the two lines (SDA, SCL, or
// TX, RX, or that of the Jacdac line alone), then 14 bits of duration.
// false when the chunk cannot be one.
function ajouterMorceau(capture, d) {
  let octets;
  try {
    octets = atob(d);
  } catch {
    return false;
  }
  if (octets.length % 2) return false;
  for (let i = 0; i < octets.length; i += 2) {
    const mot = octets.charCodeAt(i) | (octets.charCodeAt(i + 1) << 8);
    const niveau = mot >> 14;
    const duree = mot & DUREE_MAX;
    if (!duree) return false;
    capture.points += duree;
    capture.recues += 1;
    const derniere = capture.suites.at(-1);
    if (derniere?.[0] === niveau) {
      // The board cuts a run only at the longest duration: else a level was altered on the way.
      if (capture.precedente !== DUREE_MAX) return false;
      derniere[1] += duree;
    } else capture.suites.push([niveau, duree]);
    capture.precedente = duree;
  }
  return true;
}

// A module of the Jacdac line: its identifier, then the classes of its services, in hexa.
const MODULE = /^([0-9a-f]{16}):((?:[0-9a-f]{1,8}(?:,[0-9a-f]{1,8})*)?)$/;

// { [identifier]: classes }, or null when the text cannot be one of the board.
function lireModules(texte) {
  if (typeof texte !== 'string') return null;
  const lus = texte.split(';').map((un) => MODULE.exec(un));
  if (lus.includes(null)) return null;
  return Object.fromEntries(
    lus.map(([, id, classes]) => [
      id,
      classes ? classes.split(',').map((classe) => parseInt(classe, 16)) : [],
    ]),
  );
}

// surCapture({ ligne, passage, capture }), surFin({ passages }), surEtat('pret' | 'memoire'),
// surValeur({ ligne, passage, textes }), surModules({ [identifier]: classes of its services }).
export function creerReleve({
  surCapture,
  surFin,
  surEtat,
  surValeur = () => {},
  surModules = () => {},
}) {
  // The capture whose chunks are coming.
  let courante = null;

  function recevoir(message) {
    const { type } = message;
    if (type === 'pret' || type === 'memoire') surEtat(type);
    else if (type === 'capture') {
      const { ligne, passage, f, n, us } = message;
      const lisible = [ligne, passage, f, n, us].every(Number.isInteger) && f > 0;
      courante = lisible
        ? { entete: message, suites: [], points: 0, recues: 0, fausse: false }
        : null;
    } else if (type === 'suites' && courante) {
      if (!ajouterMorceau(courante, message.d)) courante.fausse = true;
    } else if (type === 'capture_fin' && courante) {
      const { entete, suites, points, recues, fausse } = courante;
      courante = null;
      const entiere = !fausse && recues === message.k && points === entete.n;
      const connu = Number.isInteger(entete.defaut) && DEFAUTS[entete.defaut] !== undefined;
      surCapture({
        ligne: entete.ligne,
        passage: entete.passage,
        capture: {
          frequence: entete.f,
          points: entete.n,
          duree: entete.us,
          pleine: Boolean(entete.pleine),
          suites,
          // The end of the line was not seen.
          ...(entete.s && { sansFin: true }),
          defaut: entiere && connu ? DEFAUTS[entete.defaut] : 'reglage',
        },
      });
    } else if (type === 'valeur') {
      const { ligne, passage, v } = message;
      const lisible =
        [ligne, passage].every(Number.isInteger) &&
        passage > 0 &&
        Array.isArray(v) &&
        v.every((texte) => typeof texte === 'string');
      if (lisible) surValeur({ ligne, passage, textes: v });
    } else if (type === 'modules') {
      const table = lireModules(message.m);
      if (table) surModules(table);
    } else if (type === 'fin') {
      courante = null;
      surFin({ passages: message.passages });
    }
  }

  // A message of the capture under way was lost: it will not be told.
  const perdre = () => (courante = null);

  return { recevoir, perdre };
}

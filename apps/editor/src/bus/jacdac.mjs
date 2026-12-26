// The frames of the Jacdac line in a capture that the board took of it, and the exchanges that
// frames make, measured or simulated: a question and its reply, a write and its acknowledge, a
// command, an event. An exchange has the shape of bus/phrases.mjs. Pure functions, no UI.
//
// The line is a single wire at 1 Mbit/s: a frame is between two breaks, a low level longer than
// a byte can make. Its bytes: CRC (2), size of the packets (1), flags (1), identifier of the
// module (8), then the packets, each with its size (1), its service (1), its command (2) and its
// data, filled up to a multiple of four.
import { crc16 } from '../simulateur/puces/ligneJacdac.mjs';

// The level of the wire, in those of the capture.
const LIGNE = 1;

const PAUSE_US = 9.6;
// Shorter than any bit, even one that the line shortens.
const PARASITE_US = 0.3;
// A break further than this from the last byte starts another frame: the one that should have
// ended this frame was not seen.
const FIN_US = 40;

const CMD = 0x01;
const ACK = 0x02;
const DIFFUSION = 0x04;
const EN_TETE = 12;
const TETE_DE_PAQUET = 4;
const CONTROLE = 0;
const INDEX_ACK = 0x3f;
const GET = 0x1000;
const SET = 0x2000;
const EVENEMENT = 0x8000;

// How many other requests the board sends before a waiting one is given without its reply. The
// library waits for each reply before its next request, and asks three times.
const DEMANDES_APRES = 4;
// The last events of a service, enough for the late repeats of an older one.
const EVENEMENTS_GARDES = 8;

const seize = (octets, i) => octets[i] | (octets[i + 1] << 8);

function estJuste(octets) {
  return (
    octets.length >= EN_TETE + TETE_DE_PAQUET &&
    octets.length === EN_TETE + octets[2] &&
    seize(octets, 0) === crc16(octets, 2, octets.length)
  );
}

// [{ octets, juste, coupe, debut, fin, reperes }], µs: a frame between two breaks, from the start
// of the first one to the end of the second. juste: whole, with its CRC. coupe: the end of the
// capture cuts it. reperes: [start, end] of each byte. What comes before the first break is not
// given: nothing tells where its frame starts.
export function enTrames({ frequence, suites }) {
  const T = frequence / 1e6;
  const us = (point) => point / T;
  const niveaux = new Uint8Array(suites.reduce((somme, [, n]) => somme + n, 0));
  // Of the low levels: [start, end].
  const pauses = [];
  let bas = null;
  let point = 0;
  for (const [niveau, n] of suites) {
    if (niveau & LIGNE) {
      niveaux.fill(1, point, point + n);
      bas = null;
    } else {
      if (!bas) pauses.push((bas = [point, point]));
      bas[1] = point + n;
    }
    point += n;
  }
  const dernierHaut = niveaux.lastIndexOf(1);
  const longues = pauses.filter(([de, a]) => a - de > PAUSE_US * T);

  // The bytes that start between two points. Each one is taken again from the edge of its start
  // bit, and its bits are read a quarter of a bit before their middle: the line rises early.
  const lireOctets = (de, a) => {
    const octets = [];
    const reperes = [];
    for (let i = de; i < a; i++) {
      if (niveaux[i] || !niveaux[i - 1] || niveaux[i + Math.floor(PARASITE_US * T)]) continue;
      // The capture stops in this byte, or in a break that is still too short to be told from it.
      if (i + 9 * T > niveaux.length || i > dernierHaut) break;
      let octet = 0;
      for (let k = 0; k < 8; k++) octet |= niveaux[Math.floor(i + (1.25 + k) * T)] << k;
      const arret = Math.floor(i + 9.25 * T);
      // The stop bit ends where the next start falls, when the clock of the sender is a bit fast.
      let fin = arret;
      while (fin < i + 10 * T && fin < a && niveaux[fin]) fin++;
      octets.push(octet);
      reperes.push([us(i), us(Math.min(fin, i + 10 * T))]);
      i = arret - 1;
    }
    return { octets, reperes };
  };

  const trames = [];
  longues.forEach(([debut, a], i) => {
    const suivante = longues[i + 1];
    const { octets, reperes } = lireOctets(a, suivante?.[0] ?? niveaux.length);
    if (!octets.length) return;
    const juste = estJuste(octets);
    const dernier = reperes.at(-1)[1];
    let fin = suivante ? us(suivante[1]) : us(niveaux.length);
    if (juste && !(suivante && us(suivante[0]) - dernier <= FIN_US)) fin = dernier;
    trames.push({
      octets,
      juste,
      coupe: !suivante && !juste,
      debut: us(debut),
      fin,
      reperes,
    });
  });
  return trames;
}

// The packets of a right frame: { index, commande, charge, rang }, rang that of its first byte.
export function paquets(octets) {
  const liste = [];
  for (let p = EN_TETE; p + TETE_DE_PAQUET <= octets.length;) {
    const donnees = p + TETE_DE_PAQUET;
    const fin = donnees + octets[p];
    if (fin > octets.length) break;
    const charge = octets.slice(donnees, fin);
    liste.push({ index: octets[p + 1], commande: seize(octets, p + 2), charge, rang: p });
    p = donnees + ((octets[p] + 3) & ~3);
  }
  return liste;
}

export const moduleDe = (octets) =>
  octets
    .slice(4, EN_TETE)
    .map((octet) => octet.toString(16).padStart(2, '0'))
    .join('');

// Who sent a right frame, as far as it says. A frame for a class of modules has the flag of a
// command whoever sent it: the power modules send some.
const venueDeLaCarte = (octets) => (octets[3] & (CMD | DIFFUSION)) === CMD;

// The packets of a module. The command of an acknowledge is a CRC: any number.
const estEvenement = ({ index, commande }) => index !== INDEX_ACK && (commande & EVENEMENT) !== 0;
const estAnnonce = ({ index, commande }) => index === CONTROLE && commande === 0;

// Puts the frames together, one after the other: trame(t) for each, finir() at the end.
// surEchange(echange, rang) gets each exchange once, when it is complete: in the order of
// completion, since a question that waits holds back nothing; rang is that of its first frame
// among those given. A question or a write goes without its reply when the same one is sent
// again, when the board sent DEMANDES_APRES others since, or at the end.
// The repeats of an event are left out: the first one is given at once.
//
// echange: { bus: 'JACDAC', origine, coupe, douteux?, debut?, fin?, delai?, classe, genre, paquet?,
//   parties }.
// genre: 'lecture' | 'ecriture' | 'commande' | 'evenement' | 'fond', the last one for what is no
// exchange of the board: an announce, a broadcast, a frame that answers nothing seen, and one
// that is wrong or cut. classe: that of the service, 0 for the control one, null if not known.
// A frame of a module may hold several packets: it is then in each exchange that one of them makes
// or completes. paquet: of an event or a background frame, the rank in paquets() of the packet it
// is about, when it is not the first one.
// delai: measured, the µs between the end of the first frame and the start of the one that answers
// it; other frames may have gone by meanwhile.
// parties: [{ adresse, sens, octets, reperes? }], one for each frame, all its bytes. adresse is
// the identifier in the frame, 16 hexa digits, and sens 'ecriture' for a request of the board to
// a module, 'lecture' for any other frame; both are null for a wrong or cut one.
//
// modules: { [identifier]: classes of its services, the first one first }, or a function that
// gives it; read at each frame, as the table may grow.
export function creerAssembleur({ modules = {}, origine = 'mesure', surEchange }) {
  // The requests that wait: { cle, trames, rang, genre, classe, apres }.
  let attendues = [];
  let rang = -1;
  // By module and service, the commands of its last events.
  const evenements = new Map();
  const redemarrages = new Map();

  const classeDe = (id, index) => {
    if (index === CONTROLE) return CONTROLE;
    const table = typeof modules === 'function' ? modules() : modules;
    return table?.[id]?.[index - 1] ?? null;
  };

  const partieDe = ({ octets, reperes, juste }) => {
    const sens = venueDeLaCarte(octets) ? 'ecriture' : 'lecture';
    return {
      adresse: juste ? moduleDe(octets) : null,
      sens: juste ? sens : null,
      octets,
      ...(origine === 'mesure' && reperes && { reperes }),
    };
  };

  const donner = ({ genre, trames, classe = null, rang: sien = rang, paquet, marques }) => {
    const [{ debut, fin }, reponse] = trames;
    const echange = {
      bus: 'JACDAC',
      origine,
      coupe: false,
      ...marques,
      ...(origine === 'mesure' &&
        debut !== undefined && {
          ...{ debut, fin: trames.at(-1).fin },
          ...(reponse && { delai: reponse.debut - fin }),
        }),
      classe,
      genre,
      ...(paquet && { paquet }),
      parties: trames.map(partieDe),
    };
    surEchange(echange, sien);
  };

  // Gives the waiting requests that this chooses, with their reply if it is there.
  const rendre = (choisir) => {
    const rendues = attendues.filter(choisir);
    attendues = attendues.filter((a) => !rendues.includes(a));
    rendues.forEach(donner);
  };

  const cleDeReponse = (id, { index, commande }) =>
    index === INDEX_ACK ? `${id}:ack:${commande}` : `${id}:${index}:${commande}`;

  function demande(t, id, liste) {
    const [premier] = liste;
    const type = premier.commande & 0xf000;
    let genre = 'commande';
    // The board sends its packets one by one: several are not told apart here.
    if (liste.length === 1 && type === GET) genre = 'lecture';
    else if (liste.length === 1 && type === SET) genre = 'ecriture';
    const classe = liste.length === 1 ? classeDe(id, premier.index) : null;
    let cle = null;
    if (genre === 'lecture') cle = cleDeReponse(id, premier);
    else if (t.octets[3] & ACK) {
      cle = cleDeReponse(id, { index: INDEX_ACK, commande: seize(t.octets, 0) });
    }

    for (const a of attendues) a.apres++;
    rendre((a) => a.cle === cle || a.apres >= DEMANDES_APRES);
    if (cle) attendues.push({ cle, trames: [t], rang, genre, classe, apres: 0 });
    else donner({ genre, trames: [t], classe });
  }

  // Whether this frame has the reply or the acknowledge of waiting requests, then given.
  function repond(t, id, liste) {
    const cles = liste.map((paquet) => cleDeReponse(id, paquet));
    const servies = attendues.filter((a) => cles.includes(a.cle));
    for (const { trames } of servies) trames.push(t);
    rendre((a) => servies.includes(a));
    return servies.length > 0;
  }

  function evenement(t, id, { index, commande }, paquet) {
    const cle = `${id}:${index}`;
    const vus = evenements.get(cle) ?? [];
    if (vus.includes(commande)) return;
    evenements.set(cle, [...vus, commande].slice(-EVENEMENTS_GARDES));
    donner({ genre: 'evenement', trames: [t], classe: classeDe(id, index), paquet });
  }

  // The number of announces since the start goes down when a module restarts: it then counts its
  // events from the start again.
  function annonce(id, charge) {
    const nombre = charge[0] & 0x0f;
    if (nombre < redemarrages.get(id)) {
      for (const cle of evenements.keys()) if (cle.startsWith(id)) evenements.delete(cle);
    }
    redemarrages.set(id, nombre);
  }

  function trame(t) {
    const { octets, juste, coupe } = t;
    rang++;
    const fond = (classe, plus) => donner({ genre: 'fond', trames: [t], classe, ...plus });
    if (!juste) return fond(null, { marques: coupe ? { coupe } : { douteux: true } });
    // For a class of modules, which is then in the place of the identifier.
    if (octets[3] & DIFFUSION) return fond((seize(octets, 4) | (seize(octets, 6) << 16)) >>> 0);
    const id = moduleDe(octets);
    const liste = paquets(octets);
    if (!liste.length) return fond(null);
    if (octets[3] & CMD) return demande(t, id, liste);

    // The reply first: an event in the same frame, new or repeated, must not hide it.
    const repondu = repond(t, id, liste);
    // At most one background exchange for the frame: its announce, or else what answers nothing.
    const deFond =
      liste.find(estAnnonce) ?? (repondu ? null : liste.find((paquet) => !estEvenement(paquet)));
    liste.forEach((paquet, i) => {
      if (estAnnonce(paquet)) annonce(id, paquet.charge);
      if (estEvenement(paquet)) evenement(t, id, paquet, i);
      else if (paquet === deFond) fond(classeDe(id, paquet.index), { paquet: i });
    });
  }

  return { trame, finir: () => rendre(() => true) };
}

// The exchanges of these frames, in the order of their first ones.
export function enEchanges(trames, options = {}) {
  const liste = [];
  const surEchange = (echange, rang) => liste.push({ echange, rang });
  const { trame, finir } = creerAssembleur({ ...options, surEchange });
  trames.forEach(trame);
  finir();
  return liste.sort((a, b) => a.rang - b.rang).map(({ echange }) => echange);
}

// A capture to its exchanges. A frame that the capture cuts at its start is not among them.
export const decoderJacdac = (capture, { modules } = {}) =>
  enEchanges(enTrames(capture), { modules });

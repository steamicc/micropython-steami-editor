// The messages of a Bluetooth connection between two boards (puces/ble.mjs, puces/gatt.mjs),
// as they cross the air (air.mjs) and the shared memory (memoire.mjs). Neither engine nor
// browser here: a peer that lives in the page speaks the same.
//
// A message: { type, lien, a, b, c, octets }. lien: the number of the connection, drawn by the
// central at its connect: a late message of a former connection is known by it. a, b, c:
// 16 bits, 0 when left out; octets: a Uint8Array, empty when left out. handle: of an
// attribute; statut: of NimBLE, 0 when it went well (0x100 + the ATT error).
//
// The link, C the central, P the peripheral:
//   connecter           C -> P, at an advertising event of P, again at the next ones until
//                       the answer
//   accepter            P -> C: connected
//   rompre { a: reason }  either: disconnected, or the central gives up its connect; nothing
//                       answers it
//   recu { a: n }       n notifications or writes without response have been taken: a board has
//                       EN_VOL of them at most on the way (puces/gatt.mjs)
// The attributes, client -> server and the answer; either board is a client. The server
// answers in the order of the requests:
//   mtu { a: mtu }                        mtuRendu { a: mtu }
//   services { octets: uuid or empty }    service { a: first handle, b: last, octets: uuid }...
//                                         then faite { a: SERVICES, b: statut }
//   caracteristiques { a: first handle, b: last }
//                                         caracteristique { a: handle of its declaration, b: of
//                                         its value, c: properties, octets: uuid }...
//                                         then faite { a: CARACTERISTIQUES, b: statut }
//   descripteurs { a: first handle, b: last }
//                                         descripteur { a: handle, octets: uuid }...
//                                         then faite { a: DESCRIPTEURS, b: statut }
//   lire { a: handle }                    lu { a: handle, b: statut, octets: value }
//   ecrire { a: handle, octets }          ecrit { a: handle, b: statut }
//   ecrireSansReponse { a: handle, octets }   recu
// The updates, server -> client:
//   notifier { a: handle, octets }        recu
//   indiquer { a: handle, octets }        confirmer { a: handle }

const TYPES = [
  ...['connecter', 'accepter', 'rompre', 'recu', 'mtu', 'mtuRendu', 'services', 'service'],
  ...['caracteristiques', 'caracteristique', 'descripteurs', 'descripteur', 'faite', 'lire'],
  ...['lu', 'ecrire', 'ecrit', 'ecrireSansReponse', 'notifier', 'indiquer', 'confirmer'],
];

// What faite ends.
export const SERVICES = 0;
export const CARACTERISTIQUES = 1;
export const DESCRIPTEURS = 2;

// The reasons of rompre, those of HCI.
export const RAISONS = Object.freeze({
  perdue: 0x08, // the other board is gone (its tab closed)
  parLePair: 0x13, // the other board ended it
  parLaCarte: 0x16, // this board ended it
  abandon: 0x3e, // the central no longer waits for the answer
});

const ENTETE = 17; // type, address (6), lien (4), a, b, c (2 each)

// adresse: 6 bytes, of the board that sends the message.
export function encoder(adresse, { type, lien, a = 0, b = 0, c = 0, octets = [] }) {
  const code = TYPES.indexOf(type);
  if (code < 0) throw new Error(`simulator: unknown message ${JSON.stringify(type)}`);
  const trame = new Uint8Array(ENTETE + octets.length);
  const vue = new DataView(trame.buffer);
  trame[0] = code;
  trame.set(adresse, 1);
  vue.setUint32(7, lien);
  [a, b, c].forEach((nombre, i) => vue.setUint16(11 + 2 * i, nombre));
  trame.set(octets, ENTETE);
  return trame;
}

// { adresse, message } of encoder().
export function decoder(trame) {
  const vue = new DataView(trame.buffer, trame.byteOffset, trame.length);
  return {
    adresse: trame.slice(1, 7),
    message: {
      type: TYPES[trame[0]],
      lien: vue.getUint32(7),
      a: vue.getUint16(11),
      b: vue.getUint16(13),
      c: vue.getUint16(15),
      octets: trame.slice(ENTETE),
    },
  };
}

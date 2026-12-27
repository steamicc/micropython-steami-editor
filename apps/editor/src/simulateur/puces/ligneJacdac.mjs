// The simulated Jacdac line (USART1, its TX and RX on the single data wire) and the modules
// plugged on it, described as data. It knows no kind of module: what a module is, what it
// does, comes from its description and its behaviour.
//
// A module: { cle, id: number[8], produit: number | null, branche: boolean, services }, with
// services = [{ classe, registres: [[numero, octets: Uint8Array, ecriture: boolean], ...] }].
// produit is the answer to the product request (0x181), null for a module that does not answer
// it. ecriture: whether the program may write the register, a const or read-only one is
// ignored when written. premiereAnnonce, optional: ms from the power to the first announce, 37
// by default; it is what spreads the modules of a bus. In this interface a service counts from
// 0; in the frames it is index + 1, 0 being the control service.
//
// A behaviour, optional, is what depends on time or on the page. It is an object of
// - avant(t): before the announces of a module at t, it plugs, unplugs and keeps its
//   registers up to date (brancher, changer);
// - apres(t): after them, it sends the events of the time that went by (evenement);
// - ecriture(service, numero, octets) -> octets | null: what a register keeps when the program
//   writes it, null to refuse the write, as a register of a fixed size does.
//
// Every 500 ms a plugged module announces its services; the low nibble of its flags (0x031X)
// counts the announces since it was plugged, up to 15, and the library sees a restart when it
// goes down. A get (0x1000 | register) gets a report, a set (0x2000 | register) with the flag
// ACK an ACK (service 0x3F, command = crc of the frame); the broadcasts are ignored. An event
// (0x8000 | counter << 8 | code) is sent 3 times, 20 ms apart (jacdac-c, not measured on the
// kit). The board reads back all that it writes: TX and RX share the line.
//
// surEcriture(cle, service, numero, octets): the program wrote a register that it may write.
// Both get their own Uint8Array: changing it changes nothing in the line.
// surCommande(cle, service, commande, octets): the program sent a command (below 0x1000).
// identifier(cle): the program asked a module to identify itself. maintenant(): ms.
//
// surTrame(octets, { carte, depart }), optional: a frame is whole on the line, of the board (carte)
// or of a module, in the order of the line, whether the program reads it or not. depart, of the
// board only: what surDepart() gave when that frame left.

const CMD = 0x01;
const ACK = 0x02;
const CLASSE = 0x04;
const CONTROLE = 0;
const INDEX_ACK = 0x3f;
const GET = 0x1000;
const SET = 0x2000;
const EVENEMENT = 0x8000;
const IDENTIFIER = 0x81;
const PRODUIT = 0x181;

// The flags of an announce: 0x10 status LED, 0x100 ACK, 0x200 broadcast, + the counter.
const DRAPEAUX_ANNONCE = 0x0310;
const ANNONCES_MAX = 15;
const PERIODE_ANNONCE_MS = 500;
// The first announce after the module is powered, by default (measured: spread up to about
// 518 ms between modules, which the caller gives with premiereAnnonce).
const PREMIERE_ANNONCE_MS = 37;
const COPIES = 3;
const ECART_COPIES_MS = 20;
// A module answers a get or a set this long after the end of the frame (à confirmer).
const DELAI_REPONSE_MS = 1;
// The bits of a byte on the line: start, 8 data, stop.
const BITS_PAR_OCTET = 10;

export function crc16(octets, debut, fin) {
  let c = 0xffff;
  for (let i = debut; i < fin; i++) {
    c ^= octets[i] << 8;
    for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c;
}

// A frame: id, 8 bytes; paquets: [{ index, commande, charge }].
export function trame(id, flags, paquets) {
  const taille = paquets.reduce((n, p) => n + ((4 + p.charge.length + 3) & ~3), 0);
  const octets = new Uint8Array(12 + taille);
  octets[2] = taille;
  octets[3] = flags;
  octets.set(id, 4);
  let p = 12;
  for (const { index, commande, charge } of paquets) {
    octets.set([charge.length, index, commande & 0xff, commande >> 8], p);
    octets.set(charge, p + 4);
    p += (4 + charge.length + 3) & ~3;
  }
  const c = crc16(octets, 2, octets.length);
  octets[0] = c & 0xff;
  octets[1] = c >> 8;
  return octets;
}

// The end of the frame at debut, -1 when there is none: frame_end() of jacdac.py.
function finDeTrame(octets, debut, n) {
  if (debut + 12 > n) return -1;
  const taille = octets[debut + 2];
  const fin = debut + 12 + taille;
  if (taille < 4 || fin > n) return -1;
  if ((octets[debut] | (octets[debut + 1] << 8)) !== crc16(octets, debut + 2, fin)) return -1;
  return fin;
}

const octetsDe = (n, taille) => Array.from({ length: taille }, (_, i) => (n >> (8 * i)) & 0xff);
const enHexa = (id) => Array.from(id, (octet) => octet.toString(16).padStart(2, '0')).join('');
const memeId = (a, b) => a.every((octet, i) => octet === b[i]);

export function creerLigne({
  maintenant,
  surEcriture,
  surCommande,
  identifier,
  surDepart = () => null,
  surTrame = () => {},
}) {
  let ouverte = false;
  let baud = 9600;
  let capacite = 64;
  let recus = []; // the bytes in the receive buffer
  // [{ temps, octets, cle, trames, dites }] in the order of temps: what is on the line. trames:
  // what surTrame() gets of it, dites once it has it.
  let enRoute = [];
  let etats = [];
  const connus = new Map(); // identifier -> the classes of its services, those that left included
  // The time of the step in progress: a module that plugs itself in avant() is plugged then.
  let ici = null;

  const duree = (n) => (n * BITS_PAR_OCTET * 1000) / baud;
  const heure = () => ici ?? maintenant();
  const trouver = (cle) => etats.find((e) => e.cle === cle);

  function envoyer(temps, octets, cle, trames) {
    const arrivee = { temps: temps + duree(octets.length), octets, cle, trames, dites: false };
    let i = enRoute.length;
    while (i > 0 && enRoute[i - 1].temps > arrivee.temps) i--;
    enRoute.splice(i, 0, arrivee);
  }

  function emettre(m, temps, paquets) {
    const octets = trame(m.id, 0, paquets);
    envoyer(temps, octets, m.cle, [[octets, { carte: false }]]);
  }

  function dire(arrivee) {
    if (arrivee.dites) return;
    arrivee.dites = true;
    for (const recu of arrivee.trames) surTrame(...recu);
  }

  // The registers as the module has them when it starts, copied: the program changes them.
  const registresDe = (module) =>
    module.services.map(
      (s) =>
        new Map(
          s.registres.map(([n, octets, ecriture]) => [
            n,
            { octets: Uint8Array.from(octets), ecriture },
          ]),
        ),
    );

  function allumer(m) {
    Object.assign(m, {
      branche: true,
      annonces: 0,
      prochaine: heure() + (m.module.premiereAnnonce ?? PREMIERE_ANNONCE_MS),
      compteurs: [],
      registres: registresDe(m.module),
    });
  }

  function eteindre(m) {
    m.branche = false;
    const t = heure();
    enRoute = enRoute.filter((e) => e.cle !== m.cle || e.temps <= t);
  }

  function evenement(cle, service, code, charge, t) {
    const m = trouver(cle);
    if (!m?.branche || !m.services[service]) return;
    if (!Number.isInteger(code) || code < 0 || code > 255) return;
    m.compteurs[service] = ((m.compteurs[service] ?? 0) % 127) + 1;
    const commande = EVENEMENT | (m.compteurs[service] << 8) | code;
    for (let k = 0; k < COPIES; k++) {
      emettre(m, t + k * ECART_COPIES_MS, [{ index: service + 1, commande, charge }]);
    }
  }

  // What happened to a module up to t: plugged or not, its announces, its events.
  function suivre(m, t) {
    ici = t;
    try {
      m.comportement.avant?.(t);
      if (m.branche) {
        while (m.prochaine <= t) {
          m.annonces = Math.min(ANNONCES_MAX, m.annonces + 1);
          const drapeaux = octetsDe(DRAPEAUX_ANNONCE | m.annonces, 2);
          const charge = [...drapeaux, 0, 0, ...m.services.flatMap((s) => octetsDe(s.classe, 4))];
          emettre(m, m.prochaine, [{ index: CONTROLE, commande: 0, charge }]);
          m.prochaine += PERIODE_ANNONCE_MS;
        }
        m.comportement.apres?.(t);
      }
    } finally {
      ici = null;
    }
  }

  function repondre(m, index, commande, charge, t) {
    if (index === CONTROLE) {
      if (commande === (GET | PRODUIT) && m.produit !== null) {
        emettre(m, t, [{ index, commande, charge: octetsDe(m.produit, 4) }]);
      } else if (commande === IDENTIFIER) identifier(m.cle);
      return;
    }
    const service = index - 1;
    if (m.services[service] === undefined) return;
    const type = commande & 0xf000;
    const numero = commande & 0x0fff;
    const registre = m.registres[service].get(numero);
    if (type === GET) {
      if (registre) emettre(m, t, [{ index, commande, charge: [...registre.octets] }]);
    } else if (type === SET) {
      if (!registre?.ecriture) return;
      const { ecriture } = m.comportement;
      const octets = ecriture ? ecriture(service, numero, charge) : charge;
      if (octets === null) return;
      registre.octets = Uint8Array.from(octets);
      surEcriture(m.cle, service, numero, Uint8Array.from(registre.octets));
    } else if (type === 0) surCommande(m.cle, service, commande, Uint8Array.from(charge));
  }

  // A frame of the board, whose end is on the line at t.
  function recevoir(octets, debut, fin, t) {
    const flags = octets[debut + 3];
    if (!(flags & CMD) || flags & CLASSE) return;
    const id = octets.subarray(debut + 4, debut + 12);
    const m = etats.find((e) => e.branche && memeId(e.id, id));
    if (!m) return;
    const reponse = t + DELAI_REPONSE_MS;
    for (let p = debut + 12; p + 4 <= fin; p += (4 + octets[p] + 3) & ~3) {
      const commande = octets[p + 2] | (octets[p + 3] << 8);
      const charge = [...octets.subarray(p + 4, p + 4 + octets[p])];
      repondre(m, octets[p + 1], commande, charge, reponse);
    }
    if (flags & ACK) {
      const crc = octets[debut] | (octets[debut + 1] << 8);
      emettre(m, reponse, [{ index: INDEX_ACK, commande: crc, charge: [] }]);
    }
  }

  function avancer(t) {
    for (const m of etats) suivre(m, t);
    let n = 0;
    while (n < enRoute.length && enRoute[n].temps <= t) n++;
    for (const arrivee of enRoute.splice(0, n)) {
      dire(arrivee);
      if (!ouverte) continue;
      for (const octet of arrivee.octets) if (recus.length < capacite) recus.push(octet);
    }
  }

  return {
    // machine.UART(1, baud, rxbuf=capacite): a new receive buffer, empty.
    ouvrir(debit, taille) {
      avancer(maintenant());
      ouverte = true;
      baud = debit;
      capacite = taille;
      recus = [];
    },
    fermer() {
      avancer(maintenant());
      ouverte = false;
      recus = [];
    },
    disponibles() {
      avancer(maintenant());
      return recus.length;
    },
    // At most n bytes of the receive buffer.
    lire(n) {
      avancer(maintenant());
      return Uint8Array.from(recus.splice(0, n));
    },
    // Bytes of the board, from now on.
    ecrire(octets) {
      const t = maintenant();
      avancer(t);
      const fin = t + duree(octets.length);
      const trames = [];
      let sansReponse = false;
      envoyer(t, Uint8Array.from(octets), null, trames);
      for (let i = 0; i + 12 <= octets.length;) {
        const finTrame = finDeTrame(octets, i, octets.length);
        if (finTrame < 0) {
          i++;
          continue;
        }
        trames.push([octets.slice(i, finTrame), { carte: true, depart: surDepart() }]);
        recevoir(octets, i, finTrame, fin);
        // A command: the program may compute for ever without looking at the line again.
        sansReponse ||= (octets[i + 3] & (CMD | ACK)) === CMD && octets[i + 15] >> 4 === 0;
        i = finTrame;
      }
      if (sansReponse) for (const arrivee of enRoute) if (arrivee.temps <= fin) dire(arrivee);
    },
    // Puts a module on the line, powered if module.branche; its behaviour is optional.
    poser(module, comportement = {}) {
      if (trouver(module.cle)) throw new Error(`jacdac: module ${module.cle} already there`);
      const m = {
        cle: module.cle,
        id: module.id,
        produit: module.produit,
        services: module.services,
        module,
        comportement,
        branche: false,
        registres: registresDe(module),
      };
      etats.push(m);
      connus.set(
        enHexa(m.id),
        m.services.map((s) => s.classe),
      );
      if (module.branche) allumer(m);
    },
    // The frames that already arrived stay on the line, as when a module is unplugged.
    retirer(cle) {
      etats = etats.filter((e) => e.cle !== cle);
      const t = heure();
      enRoute = enRoute.filter((e) => e.cle !== cle || e.temps <= t);
    },
    // Plugs a module, its registers back to their start and its announces from 1, or
    // unplugs it: it is silent.
    brancher(cle, oui) {
      const m = trouver(cle);
      if (!m || m.branche === oui) return;
      (oui ? allumer : eteindre)(m);
    },
    // A register changes, without telling the program that wrote it.
    changer(cle, service, numero, octets) {
      const registre = trouver(cle)?.registres[service]?.get(numero);
      if (registre) registre.octets = Uint8Array.from(octets);
    },
    evenement,
    // The step of one module, without giving the line anything to read.
    suivre(cle, t) {
      const m = trouver(cle);
      if (m) suivre(m, t);
    },
    avancer,
    // What runs is over, or stops: the frames that have left are told now, without waiting for the
    // end of the last ones. The program receives them at their time.
    terminer() {
      avancer(maintenant());
      enRoute.forEach(dire);
    },
    // { [identifier, 16 hexa digits]: the classes of its services, the first one first }. Also of
    // the modules taken away, as one of the page that is unplugged: the program may still ask them.
    modules: () => Object.fromEntries(connus),
  };
}

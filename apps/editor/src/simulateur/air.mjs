// The air between the tabs of a browser: each tab is a simulated board, and what its radio
// advertises (puces/ble.mjs) reaches the others through a BroadcastChannel. The page
// relays it: the worker of the engine is blocked in MicroPython and has no channel
// (confinement.mjs). The page writes what it hears in the memory of its engine
// (memoire.mjs, voisin()). It also keeps the distance of each pair of boards, the same in
// both tabs.
//
// The messages of the channel, de and a the addresses (hexDe()):
//   { type: 'annonce', de, etat }   what the board de advertises from now on (ble.mjs)
//   { type: 'lien', de, a, message }  a message of a connection (liaison.mjs) for the board a
//                                  only; the others ignore it
//   { type: 'fin', de }            its program has ended
//   { type: 'distance', de, a, metres }
//   { type: 'bonjour', de }        a new tab: the others tell it what they advertise
//   { type: 'adieu', de }          a tab closes: its board is silent
//
// The board of a tab that closes or whose program ends cannot say that it disconnects: the
// page of the other one tells its engine (rompre), for each connection between them.
//
// memoire: what the air needs of it is adresse, voisin() and recevoir(); so a peer that has no
// engine may be on the air too, with a radio of its own (creerBle()) behind these three.
import { RAISONS } from './liaison.mjs';
import { DISTANCE_DEFAUT, horlogeCommune } from './memoire.mjs';

const NOM_COMPLET = 0x09;
const NOM_COURT = 0x08;

export const hexDe = (adresse) =>
  Array.from(adresse, (o) => o.toString(16).padStart(2, '0')).join(':');
const octetsDe = (hex) => Uint8Array.from(hex.split(':'), (o) => parseInt(o, 16));

// The name of a board that gives none in its advertisements, as those of messages: that of
// Radio.name() of the library, which its program shows on the screen.
export const nomParDefaut = (hex) => `STeaMi-${hex.split(':').slice(-2).join('').toUpperCase()}`;

// The name that an advertisement gives (AD 0x09, else 0x08), null without one.
export function nomDans(...donnees) {
  for (const octets of donnees) {
    for (let i = 0; octets && i + 1 < octets.length && octets[i] > 0; i += 1 + octets[i]) {
      const fin = i + 1 + octets[i];
      if (fin > octets.length || ![NOM_COMPLET, NOM_COURT].includes(octets[i + 1])) continue;
      try {
        return new TextDecoder('utf-8', { fatal: true }).decode(octets.slice(i + 2, fin));
      } catch {
        return null;
      }
    }
  }
  return null;
}

export const silence = (depuis) => ({
  depuis,
  intervalle: 0,
  connectable: false,
  adv: null,
  resp: null,
});

// memoire: creerMemoire() of the page; canal: a BroadcastChannel, the same name in every
// tab; horloge: that of the page (horlogeCommune). surChangement(): the list of voisins or
// a distance changed.
export function creerAir({ memoire, canal, horloge = horlogeCommune, surChangement = () => {} }) {
  const moi = hexDe(memoire.adresse);
  let annonce = null; // what this board advertises, since its program advertised
  // The other boards, those heard and those whose distance was set: address -> { etat, nom,
  // distance, present }. present: its program has advertised, and goes on.
  const voisins = new Map();
  // The connections of this board, from the messages that go by: lien -> { hex (the other
  // board), etabli }.
  const liens = new Map();
  let liste = [];
  let ferme = false;

  const envoyer = (message) => canal.postMessage({ ...message, de: moi });

  function voisin(hex) {
    if (!voisins.has(hex)) {
      voisins.set(hex, { etat: null, nom: null, distance: DISTANCE_DEFAUT, present: false });
    }
    return voisins.get(hex);
  }

  const connectee = (hex) => [...liens.values()].some((l) => l.etabli && l.hex === hex);

  // The boards whose program advertises, even between two advertisements, and those connected
  // to this one (a central never advertises), in the order they were heard.
  function revoir() {
    const suite = [...voisins.entries()]
      .map(([adresse, v]) => ({ adresse, v, connectee: connectee(adresse) }))
      .filter(({ v, connectee: oui }) => v.present || oui)
      .map(({ adresse, v, connectee: oui }) => ({
        adresse,
        nom: v.nom ?? nomParDefaut(adresse),
        distance: v.distance,
        connectee: oui,
      }));
    if (JSON.stringify(suite) === JSON.stringify(liste)) return;
    liste = suite;
    surChangement();
  }

  function entendre(hex, etat, present = true) {
    const v = voisin(hex);
    v.etat = etat;
    v.present = present;
    v.nom = nomDans(etat.adv, etat.resp) ?? v.nom;
    memoire.voisin(octetsDe(hex), { etat, distance: v.distance });
    revoir();
  }

  // A message of a connection goes by, to or from the board hex.
  function suivre(hex, { type, lien }) {
    if (type === 'connecter') {
      if (!liens.has(lien)) liens.set(lien, { hex, etabli: false });
    } else if (type === 'rompre') liens.delete(lien);
    else if (type === 'accepter' && liens.get(lien)?.hex === hex) {
      liens.get(lien).etabli = true;
      voisin(hex);
    } else return;
    revoir();
  }

  // The board hex is gone, with its connections.
  function perdre(hex, raison) {
    for (const [lien, { hex: autre }] of [...liens]) {
      if (autre !== hex) continue;
      liens.delete(lien);
      memoire.recevoir(octetsDe(hex), { type: 'rompre', lien, a: raison });
    }
    if (voisins.has(hex)) entendre(hex, silence(horloge()), false);
  }

  function distance(hex, metres) {
    voisin(hex).distance = metres;
    memoire.voisin(octetsDe(hex), { distance: metres });
    revoir();
  }

  canal.onmessage = ({ data }) => {
    const { type, de } = data ?? {};
    if (typeof de !== 'string' || de === moi) return;
    if (type === 'annonce') entendre(de, data.etat);
    else if (type === 'distance' && data.a === moi) distance(de, data.metres);
    else if (type === 'lien' && data.a === moi) {
      suivre(de, data.message);
      memoire.recevoir(octetsDe(de), data.message);
    } else if (type === 'fin') perdre(de, RAISONS.parLePair);
    else if (type === 'adieu') perdre(de, RAISONS.perdue);
    else if (type === 'bonjour') {
      if (annonce) envoyer({ type: 'annonce', etat: annonce });
      const v = voisins.get(de);
      if (v && v.distance !== DISTANCE_DEFAUT) {
        envoyer({ type: 'distance', a: de, metres: v.distance });
      }
    }
  };
  envoyer({ type: 'bonjour' });

  return {
    // What the board advertises from now on: etat of publier() of ble.mjs, depuis in the
    // time of the page.
    publier(etat) {
      annonce = etat;
      envoyer({ type: 'annonce', etat });
    },
    // A message of a connection (liaison.mjs) of this board, for the board adresse (6 bytes).
    transmettre(adresse, message) {
      const hex = hexDe(adresse);
      suivre(hex, message);
      envoyer({ type: 'lien', a: hex, message });
    },
    // The program has ended: the board is silent, and disconnected.
    arreter() {
      if (!annonce && liens.size === 0) return;
      annonce = null;
      liens.clear();
      envoyer({ type: 'fin' });
      revoir();
    },
    // The other boards whose program advertises, or connected to this one: [{ adresse
    // (hexDe()), nom (nomParDefaut() without one), distance (m), connectee (to this board) }].
    // The same array as long as nothing changed.
    get voisins() {
      return liste;
    },
    // The distance to the board adresse (hexDe()), in both tabs.
    regler(adresse, metres) {
      distance(adresse, metres);
      envoyer({ type: 'distance', a: adresse, metres });
    },
    // Once only: the tab closes.
    fermer() {
      if (ferme) return;
      ferme = true;
      envoyer({ type: 'adieu' });
      canal.close();
    },
  };
}

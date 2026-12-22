// A device of the neighbourhood without an engine: a radio of its own (puces/ble.mjs) on the
// air of the tabs (air.mjs), in the page. appareils.mjs makes one for each device added; what
// the device does with it is in its extension (extensions/).
//
// Its time goes on with what it hears: each message of the air makes it read what came before,
// so that it hears a board even when its timers are slow (hidden tab: one a second, or less).
import { creerAir, hexDe, nomParDefaut, silence } from './air.mjs';
import { horlogeCommune, nouvelleAdresse } from './memoire.mjs';
import { creerBle } from './puces/ble.mjs';

// The events are not read one by one: a board advertises every 20 ms at most often.
const PAUSE_MS = 50;

// canal: a BroadcastChannel of the air, of its own. surEvenement(evenement): an event of the
// radio (lire() of ble.mjs), whose return value is that of the handler of a program.
export function creerPair({ canal, horloge = horlogeCommune }) {
  const adresse = nouvelleAdresse();
  let surEvenement = () => {};
  let minuterie = null;
  let ferme = false;
  let lit = false;

  const ble = creerBle({
    maintenant: horloge,
    publier: (etat) => air.publier(etat),
    transmettre: (a, message) => air.transmettre(a, message),
  });

  // Gives the events up to t, then waits for the next one.
  function avancer(t = horloge()) {
    if (lit || ferme) return;
    lit = true;
    try {
      while (ble.prochain(t) !== null) ble.repondre(surEvenement(ble.lire()) ?? 0);
    } finally {
      lit = false;
    }
    clearTimeout(minuterie);
    const prochaine = ble.echeance();
    if (prochaine === null || prochaine === Infinity) return;
    minuterie = setTimeout(avancer, Math.max(PAUSE_MS, prochaine - horloge()));
  }

  // What the air needs of a memory (air.mjs).
  const air = creerAir({
    canal,
    horloge,
    memoire: {
      adresse,
      voisin(autre, { etat, distance }) {
        ble.entendre(autre, distance, etat);
        // Not further than this state: the next ones may be on their way.
        if (etat) avancer(Math.min(etat.depuis, horloge()));
      },
      recevoir(autre, message) {
        ble.recevoir(autre, message);
        avancer();
      },
    },
  });
  // Silent, but there: the other tabs show it.
  air.publier(silence(horloge()));
  ble.activer(true);

  return {
    // As the other boards know it: 'c0:01:02:03:04:05', and the name of a STeaMi.
    adresse: hexDe(adresse),
    nom: nomParDefaut(hexDe(adresse)),
    horloge,
    ecouter(fn) {
      surEvenement = fn;
    },
    // fn(ble): what the device asks of its radio (ble.mjs, and ble.gatt for a connection).
    // Always through here: the timer of the next event is set again.
    agir(fn) {
      const resultat = fn(ble);
      avancer();
      return resultat;
    },
    // It leaves the air.
    fermer() {
      if (ferme) return;
      ferme = true;
      clearTimeout(minuterie);
      air.fermer();
    },
  };
}

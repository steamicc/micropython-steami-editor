// The radio of a device: a peer on the air of the tabs (pair.mjs), whose requests come from
// harnais.radio.js. What a connection is: appareil.mjs.
import { hexDe } from '../../air.mjs';
import { creerPair } from '../../pair.mjs';
import { ADV_IND, ERREURS, IRQ_SCAN_RESULT, SCAN_RSP } from '../../puces/ble.mjs';
import { TEXTES_SIMULATEUR as TEXTES } from '../../../textes/simulateur.fr.mjs';
import { ErreurConnexion, creerConnexions } from '../connexions.mjs';
import { Refus, absent, connu, donnees, entier, montrer, nombre } from '../controle.mjs';

const DONNEES_MAX = 31; // of an advertisement
const VALEUR_MAX = 512; // of a characteristic, as the specification says
const DELAI_MAX_MS = 30_000; // of a connection
const INTERVALLE_MAX_MS = 10_240; // of the specification
const SCAN_US = 30_000;

const T = TEXTES.simulateurExtensions.radio;

// The Bluetooth numbers written in 128 bits all end like this.
const COURT = /^0000([\da-f]{4})-0000-1000-8000-00805f9b34fb$/;

// An UUID as text, in one way of the several ones: '181a', else 128 bits with dashes.
function uuid(valeur, quoi) {
  const lu = typeof valeur === 'string' ? valeur.trim().toLowerCase() : '';
  if (!/^([\da-f]{4}|[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12})$/.test(lu)) {
    throw new Refus(
      `${quoi} : un UUID est attendu, comme '181a' ou '6e400001-b5a3-f393-e0a9-e50e24dcca9e', pas ${montrer(valeur)}`,
    );
  }
  return COURT.exec(lu)?.[1] ?? lu;
}

// Of a connection: lien null is one that does not exist.
const caracteristiqueDe = (m, quoi) => ({
  lien: entier(m.lien),
  service: uuid(m.service, `${quoi}, service`),
  caracteristique: uuid(m.caracteristique, `${quoi}, caracteristique`),
});

// What each request keeps of its message.
const DEMANDES = {
  annoncer(m) {
    const intervalle = nombre(m.intervalle, 'radio.annoncer, intervalle');
    if (intervalle < 20 || intervalle > INTERVALLE_MAX_MS) {
      throw new Refus(`radio.annoncer, intervalle : de 20 à ${INTERVALLE_MAX_MS} ms`);
    }
    return {
      donnees: donnees(m.donnees, 'radio.annoncer', DONNEES_MAX),
      reponse: absent(m.reponse)
        ? null
        : donnees(m.reponse, 'radio.annoncer, reponse', DONNEES_MAX),
      intervalle,
    };
  },
  arreterAnnonce: () => ({}),
  scanner: (m) => ({ reponses: Boolean(m.reponses) }),
  arreterScan: () => ({}),
  connecter(m) {
    const adresse = typeof m.adresse === 'string' ? m.adresse.toLowerCase() : '';
    if (!/^[\da-f]{2}(:[\da-f]{2}){5}$/.test(adresse)) {
      throw new Refus(
        `radio.connecter : une adresse est attendue, comme 'c0:01:02:03:04:05', pas ${montrer(m.adresse)}`,
      );
    }
    const delai = nombre(m.delai, 'radio.connecter, delai');
    if (delai < 100 || delai > DELAI_MAX_MS) {
      throw new Refus(`radio.connecter, delai : de 100 à ${DELAI_MAX_MS} ms`);
    }
    return { adresse, delai };
  },
  lire: (m) => caracteristiqueDe(m, 'lien.lire'),
  ecrire: (m) => ({
    ...caracteristiqueDe(m, 'lien.ecrire'),
    octets: donnees(m.octets, 'lien.ecrire', VALEUR_MAX),
    reponse: typeof m.reponse === 'boolean' ? m.reponse : null,
  }),
  suivre: (m) => caracteristiqueDe(m, 'lien.suivre'),
  fermer: (m) => ({ lien: entier(m.lien) }),
};

// What the author reads when the radio refuses.
const refusDeLaRadio = (statut) =>
  ({
    [ERREURS.annoncePendantScan]: T.annoncePendantScan,
    [ERREURS.scanPendantAnnonce]: T.scanPendantAnnonce,
  })[statut] ?? T.refus(statut);

// ouvrirCanal(): a BroadcastChannel of the air, a new one for each device. adresseCarte: the
// address of the board of this tab. ouvrirPair: another one in the tests, to look at the radio.
export const creerBranchementRadio = ({
  ouvrirCanal,
  adresseCarte,
  horloge,
  ouvrirPair = creerPair,
}) => ({
  nom: 'radio',
  verifier(m) {
    if (!connu(DEMANDES, m.action)) throw new Refus('message inconnu');
    return { action: m.action, ...DEMANDES[m.action](m) };
  },
  ouvrir({ envoyer }) {
    const radio = ouvrirPair({ canal: ouvrirCanal(), horloge });
    let scan = null; // { reponses } while it scans

    const connexions = creerConnexions({
      radio,
      surNotification: (n, octets) => envoyer({ type: 'notification', n, octets }),
      surDepart: (lien) => envoyer({ type: 'depart', lien }),
    });

    // Each gives the status of the radio, 0 when it is done, or a promise (connexions.mjs).
    const ACTIONS = {
      annoncer: ({ donnees, reponse, intervalle }) =>
        radio.agir((ble) => ble.annoncer(intervalle * 1000, donnees, reponse, false)),
      arreterAnnonce: () => radio.agir((ble) => ble.annoncer(0, null)),
      scanner({ reponses }) {
        scan = { reponses };
        return radio.agir((ble) => {
          if (ble.scanne) ble.arreterScan();
          return ble.scanner(0, SCAN_US, SCAN_US, reponses);
        });
      },
      arreterScan() {
        // What it heard comes first, the turns of radio.ecouterValeurs() (harnais.radio.js) being
        // short.
        const statut = radio.agir((ble) => ble.arreterScan());
        scan = null;
        return statut;
      },
      // As on the board, connecting ends the scan.
      connecter(demande) {
        scan = null;
        return connexions.connecter(demande);
      },
      lire: (demande) => connexions.lire(demande),
      ecrire: (demande) => connexions.ecrire(demande),
      suivre: (demande) => connexions.suivre(demande, demande.n),
      fermer: (demande) => connexions.fermer(demande),
    };

    radio.ecouter((e) => {
      const { evenement, donnees } = e;
      connexions.evenement(e);
      if (evenement !== IRQ_SCAN_RESULT || !scan) return;
      const reponse = donnees.typeAnnonce === SCAN_RSP;
      if (reponse && !scan.reponses) return;
      const { adresse, rssi, typeAnnonce } = donnees;
      const connectable = typeAnnonce === ADV_IND;
      envoyer({
        type: 'annonce',
        annonce: { adresse: hexDe(adresse), rssi, reponse, connectable, donnees: donnees.donnees },
      });
    });

    return {
      depart: { adresse: radio.adresse, nom: radio.nom, adresseCarte },
      recevoir({ action, ...demande }) {
        const resultat = ACTIONS[action](demande);
        if (typeof resultat !== 'number' || resultat === 0) return resultat;
        return Promise.reject(new ErreurConnexion(refusDeLaRadio(resultat)));
      },
      arreter() {
        scan = null;
        connexions.oublier();
        // Active again: the firmware stops what the radio does.
        radio.agir((ble) => ble.activer(true));
      },
      fermer: radio.fermer,
    };
  },
});

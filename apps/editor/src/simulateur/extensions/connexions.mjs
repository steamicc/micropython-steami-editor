// The Bluetooth connections of a device: what radio.connecter() of an extension asks for
// (harnais.radio.js), with the client of its radio (../puces/gatt.mjs), whose answers are events.
// As a phone does, a connection starts by the list of what the other side offers; then its requests
// go one after the other. An extension names a characteristic by its UUID, never by a handle.
//
// A request that fails is an ErreurConnexion, whose message is for the author of the extension
// and may be shown to the pupil.
import { TEXTES_SIMULATEUR as TEXTES } from '../../textes/simulateur.fr.mjs';
import {
  ADRESSE_ALEATOIRE,
  DEPASSE,
  ERRNO,
  IRQ,
  NON_CONNECTE,
  SANS_CONNEXION,
} from '../puces/gatt.mjs';
import { ERREURS } from '../puces/ble.mjs';

const T = TEXTES.simulateurExtensions.radio;

// finie: the connection is over, or was never there.
export class ErreurConnexion extends Error {
  constructor(message, finie = false) {
    super(message);
    this.finie = finie;
  }
}
const finie = () => new ErreurConnexion(T.connexionFinie, true);
const erreurDeStatut = (statut) => {
  if (statut === NON_CONNECTE) return finie();
  return new ErreurConnexion(statut === DEPASSE ? T.sansReponse : T.refusDuPair(statut));
};

// The requests that wait on one connection, at most.
export const EN_ATTENTE_MAX = 50;
// The radio has no free buffer: asked again after this.
const REPRISE_MS = 20;

// Properties of a characteristic.
const LIRE = 0x02;
const ECRIRE_SANS_REPONSE = 0x04;
const ECRIRE = 0x08;
const NOTIFIER = 0x10;
const INDIQUER = 0x20;
const CCCD = '2902';
// Those of every device: its name, its services changed.
const SERVICES_COMMUNS = ['1800', '1801'];

// The bytes of an UUID, the last one first, as uuid() of branchements/radio.mjs writes it.
function texteUuid(octets) {
  const hex = Array.from(octets, (o) => o.toString(16).padStart(2, '0'))
    .reverse()
    .join('');
  if (hex.length < 32) return hex.replace(/^0000(?=.{4}$)/, '');
  const texte = hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  return texte.replace(/^0000(.{4})-0000-1000-8000-00805f9b34fb$/, '$1');
}
const octetsAdresse = (hex) => Uint8Array.from(hex.split(':'), (o) => parseInt(o, 16));

// radio: creerPair(). surNotification(n, octets): a value followed by the request n has come.
// surDepart(lien): the other side has left.
export function creerConnexions({ radio, surNotification, surDepart }) {
  let attendue = null; // the connection that starts: { resolve, reject }
  const liens = new Map(); // number -> the connection
  let numero = 0;

  const gatt = (fn) => radio.agir((ble) => fn(ble.gatt));
  const parConn = (conn) => [...liens.values()].find((l) => l.conn === conn);

  // Starts a request of l, lancer(gatt) -> 0 or an error, and gives the events up to its end.
  function operer(l, lancer, fin) {
    return new Promise((resolve, reject) => {
      if (l.finie) throw finie();
      l.operation = { fin, evenements: [], resolve, reject };
      const essayer = () => {
        if (l.finie) return;
        const erreur = gatt(lancer);
        if (erreur === ERRNO.memoire) setTimeout(essayer, REPRISE_MS);
        else if (erreur === ERRNO.nonConnecte) reject(finie());
        else if (erreur) reject(new ErreurConnexion(T.refus(erreur)));
        else if (fin === null) resolve([]);
      };
      essayer();
    });
  }
  // The same; the last number of the last event is a status.
  async function reussir(l, lancer, fin) {
    const evenements = await operer(l, lancer, fin);
    const statut = evenements.at(-1).nombres.at(-1);
    if (statut) throw erreurDeStatut(statut);
    return evenements.slice(0, -1);
  }

  // One after the other. fn(l): a promise.
  function enFile(lien, fn) {
    const l = liens.get(lien);
    if (!l) return Promise.reject(finie());
    if (l.enAttente >= EN_ATTENTE_MAX) {
      return Promise.reject(new ErreurConnexion(T.tropDeDemandes(EN_ATTENTE_MAX)));
    }
    l.enAttente += 1;
    const resultat = l.file.then(() => fn(l));
    l.file = resultat.catch(() => {}).then(() => (l.enAttente -= 1));
    return resultat;
  }

  async function decouvrir(l) {
    const mtu = await operer(l, (g) => g.echangerMtu(l.conn), IRQ.mtu);
    l.max = mtu.at(-1).nombres[1] - 3;
    const services = await reussir(l, (g) => g.chercherServices(l.conn, null), IRQ.servicesFinis);
    for (const { nombres, uuid } of services) {
      const [, debut, fin] = nombres;
      const service = texteUuid(uuid);
      if (SERVICES_COMMUNS.includes(service)) continue;
      const trouvees = await reussir(
        l,
        (g) => g.chercherCaracteristiques(l.conn, debut, fin, null),
        IRQ.caracteristiquesFinies,
      );
      l.services.push({
        uuid: service,
        caracteristiques: trouvees.map((c) => ({
          uuid: texteUuid(c.uuid),
          fin: c.nombres[1],
          poignee: c.nombres[2],
          proprietes: c.nombres[3],
        })),
      });
    }
  }

  // The first one with these UUIDs.
  function trouver(l, service, caracteristique) {
    const services = l.services.filter((s) => s.uuid === service);
    if (services.length === 0) throw new ErreurConnexion(T.sansService(service));
    const c = services
      .flatMap((s) => s.caracteristiques)
      .find(({ uuid }) => uuid === caracteristique);
    if (!c) throw new ErreurConnexion(T.sansCaracteristique(caracteristique, service));
    return c;
  }

  function ouvrir(conn) {
    numero += 1;
    const l = {
      ...{ numero, conn, max: 0, services: [] },
      suivies: new Map(), // handle of a value -> number of the request that follows it
      operation: null, // the request in progress: { fin, evenements, resolve, reject }
      ...{ file: Promise.resolve(), enAttente: 0 },
      donnee: false, // the extension has it
      ...{ finie: false, fermeture: null, fermee: null },
    };
    liens.set(numero, l);
    return l;
  }
  function perdre(l) {
    l.finie = true;
    liens.delete(l.numero);
    l.operation?.reject(finie());
    if (l.fermee) l.fermee();
    else if (l.donnee) surDepart(l.numero);
  }
  // The other side is told; done once the radio has nothing left of it.
  function fermer(l) {
    l.fermeture ??= new Promise((resolve) => {
      l.fermee = resolve;
      gatt((g) => g.deconnecter(l.conn));
    });
    return l.fermeture;
  }

  const EVENEMENTS = {
    [IRQ.peripheriqueConnecte]({ nombres: [conn] }) {
      attendue?.resolve(ouvrir(conn));
    },
    [IRQ.peripheriqueParti]({ nombres: [conn] }) {
      if (conn === SANS_CONNEXION) attendue?.reject(new ErreurConnexion(T.sansReponse));
      else if (parConn(conn)) perdre(parConn(conn));
    },
    [IRQ.notification]: recue,
    [IRQ.indication]: recue,
  };
  function recue({ nombres: [conn, poignee], octets }) {
    const n = parConn(conn)?.suivies.get(poignee);
    if (n !== undefined) surNotification(n, octets.slice());
  }

  return {
    // An event of the radio (lire() of ble.mjs); those of a scan are ignored.
    evenement(e) {
      if (!e.nombres) return;
      if (EVENEMENTS[e.evenement]) {
        EVENEMENTS[e.evenement](e);
        return;
      }
      const operation = parConn(e.nombres[0])?.operation;
      // The other side may exchange the MTU too, in the middle of anything.
      if (!operation || (e.evenement === IRQ.mtu && operation.fin !== IRQ.mtu)) return;
      operation.evenements.push(e);
      if (e.evenement === operation.fin) operation.resolve(operation.evenements);
    },
    // The radio has been started again: nothing is left, nobody is told.
    oublier() {
      attendue = null;
      for (const l of liens.values()) l.finie = true;
      liens.clear();
    },

    // { lien, max (bytes of a write), services: [{ uuid, caracteristiques: [{ uuid, lire,
    // ecrire, ecrireSansReponse, suivre }] }] }
    async connecter({ adresse, delai }) {
      if (attendue) throw new ErreurConnexion(T.connexionEnCours);
      let l;
      try {
        l = await new Promise((resolve, reject) => {
          attendue = { resolve, reject };
          const erreur = radio.agir((ble) =>
            ble.connecter(ADRESSE_ALEATOIRE, octetsAdresse(adresse), delai),
          );
          if (!erreur) return;
          const phrases = {
            [ERREURS.dejaConnecte]: T.dejaConnecte,
            [ERREURS.memoire]: T.tropDeConnexions,
          };
          reject(new ErreurConnexion(phrases[erreur] ?? T.refus(erreur)));
        });
        await decouvrir(l);
      } catch (e) {
        if (l && !l.finie) fermer(l);
        // Lost before the extension has it.
        throw e.finie ? new ErreurConnexion(T.sansReponse) : e;
      } finally {
        attendue = null;
      }
      l.donnee = true;
      return {
        lien: l.numero,
        max: l.max,
        services: l.services.map(({ uuid, caracteristiques }) => ({
          uuid,
          caracteristiques: caracteristiques.map(({ uuid: sien, proprietes }) => ({
            uuid: sien,
            lire: Boolean(proprietes & LIRE),
            ecrire: Boolean(proprietes & ECRIRE),
            ecrireSansReponse: Boolean(proprietes & ECRIRE_SANS_REPONSE),
            suivre: Boolean(proprietes & (NOTIFIER | INDIQUER)),
          })),
        })),
      };
    },
    lire: ({ lien, service, caracteristique }) =>
      enFile(lien, async (l) => {
        const { poignee, proprietes } = trouver(l, service, caracteristique);
        if (!(proprietes & LIRE)) throw new ErreurConnexion(T.nonLisible(caracteristique));
        const [lu] = await reussir(l, (g) => g.lireDistant(l.conn, poignee), IRQ.lectureFinie);
        return lu.octets.slice();
      }),
    // reponse null: with a response when the characteristic has one.
    ecrire: ({ lien, service, caracteristique, octets, reponse }) =>
      enFile(lien, async (l) => {
        const { poignee, proprietes } = trouver(l, service, caracteristique);
        const avec = reponse ?? Boolean(proprietes & ECRIRE);
        if (!(proprietes & (avec ? ECRIRE : ECRIRE_SANS_REPONSE))) {
          const possible = proprietes & (ECRIRE | ECRIRE_SANS_REPONSE);
          throw new ErreurConnexion(
            possible ? T.ecritureAutre(caracteristique, avec) : T.nonEcrite(caracteristique),
          );
        }
        // The harness has said it to an honest extension.
        if (octets.length > l.max) throw new ErreurConnexion(T.tropLong(octets.length, l.max));
        const lancer = (g) => g.ecrireDistant(l.conn, poignee, octets, avec ? 1 : 0);
        if (avec) await reussir(l, lancer, IRQ.ecritureFinie);
        else await operer(l, lancer, null);
      }),
    // n: the number of the request, for surNotification(). A characteristic has one: the last.
    suivre: ({ lien, service, caracteristique }, n) =>
      enFile(lien, async (l) => {
        const { poignee, fin, proprietes } = trouver(l, service, caracteristique);
        if (!(proprietes & (NOTIFIER | INDIQUER))) {
          throw new ErreurConnexion(T.nonSuivie(caracteristique));
        }
        const descripteurs = await reussir(
          l,
          (g) => g.chercherDescripteurs(l.conn, poignee, fin),
          IRQ.descripteursFinis,
        );
        const cccd = descripteurs.find((d) => texteUuid(d.uuid) === CCCD);
        if (!cccd) throw new ErreurConnexion(T.nonSuivie(caracteristique));
        const bits = Uint8Array.of(proprietes & NOTIFIER ? 1 : 2, 0);
        l.suivies.set(poignee, n);
        await reussir(
          l,
          (g) => g.ecrireDistant(l.conn, cccd.nombres[1], bits, 1),
          IRQ.ecritureFinie,
        );
      }),
    // What waits fails. Of a connection that is over: nothing to do.
    async fermer({ lien }) {
      if (liens.has(lien)) await fermer(liens.get(lien));
    },
  };
}

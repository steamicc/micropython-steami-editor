// Limits of the service. Counters per address are in memory (lost when the
// instance sleeps); the totals of the service are recounted from the store at
// start, then once a day, by recompter(). Answers: null (allowed), or the refusal:
// { code: HTTP code, erreur: reason for the client }.
import { isIPv4, isIPv6 } from 'node:net';

const Mo = 1024 * 1024;
const Go = 1024 * Mo;
const MINUTE = 60 * 1000;
const JOUR = 24 * 60 * MINUTE;

export const SEUILS = {
  creationsMinute: 60,
  lecturesMinute: 300,
  octetsIpJour: 50 * Mo,
  octetsJour: 200 * Mo,
  octetsTotal: 10 * Go,
};

// Smallest size counted for an object, whatever its real one (29 bytes for a copy,
// 0 for a deletion mark): an object has a cost of its own, in requests and in time
// to list, so that the byte limits also bound the number of objects.
export const TAILLE_COMPTEE_MIN = 8 * 1024;
const tailleComptee = (taille) => Math.max(taille, TAILLE_COMPTEE_MIN);

const COMPTAGE = { code: 503, erreur: 'comptage' };
const INVALIDE = { code: 400, erreur: 'invalide' };
const TROP_DE_DEMANDES = { code: 429, erreur: 'trop-de-demandes' };
const QUOTA_JOUR = { code: 429, erreur: 'quota-jour' };
const PLEIN = { code: 507, erreur: 'plein' };

// Most addresses kept in memory: past it, a new address is answered 429 while
// known ones keep working (rotating addresses must not grow the memory).
export const MAX_ADRESSES = 100000;
const CLE_INCONNUE = 'inconnue';

// Counting key of an address: IPv4 as is, IPv4-mapped IPv6 as the IPv4 address,
// other IPv6 by its /64 prefix (any spelling), anything else one shared key.
export function cleAdresse(ip) {
  if (typeof ip !== 'string') return CLE_INCONNUE;
  if (isIPv4(ip)) return ip;
  if (!isIPv6(ip)) return CLE_INCONNUE;
  let texte = ip.toLowerCase().split('%')[0];
  let queue = [];
  const v4 = texte.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const o = v4[2].split('.').map(Number);
    queue = [((o[0] << 8) | o[1]).toString(16), ((o[2] << 8) | o[3]).toString(16)];
    texte = v4[1].endsWith('::') ? v4[1] : v4[1].slice(0, -1);
  }
  const [gauche, droite] = texte.split('::');
  const g = gauche ? gauche.split(':') : [];
  const d = droite === undefined ? [] : droite ? droite.split(':') : [];
  const fin = [...d, ...queue];
  const groupes =
    droite === undefined
      ? [...g, ...queue]
      : [...g, ...Array(Math.max(0, 8 - g.length - fin.length)).fill('0'), ...fin];
  const n = groupes.map((x) => parseInt(x, 16));
  if (n.length !== 8 || n.some(Number.isNaN)) return CLE_INCONNUE;
  if (n.slice(0, 5).every((x) => x === 0) && n[5] === 0xffff) {
    return `${n[6] >> 8}.${n[6] & 255}.${n[7] >> 8}.${n[7] & 255}`;
  }
  return n
    .slice(0, 4)
    .map((x) => x.toString(16))
    .join(':');
}

export function creerLimites({
  maintenant = Date.now,
  seuils = {},
  maxAdresses = MAX_ADRESSES,
} = {}) {
  const s = { ...SEUILS, ...seuils };
  // ip -> { minute, creations, lectures, jour, octets }. Fixed one-minute window.
  const adresses = new Map();
  let total = 0;
  let octetsJour = 0;
  let jourCourant = Math.floor(maintenant() / JOUR);
  let minuteBalayee = Math.floor(maintenant() / MINUTE);
  let pret = false;
  let generation = 0;
  // Bytes recorded whose write in the store has not ended.
  let enEcriture = 0;
  // Bytes that the list of the count in progress may not show.
  let horsListe = 0;
  let annoncer;
  let resultat;
  const preparerResultat = () => (resultat = new Promise((suite) => (annoncer = suite)));
  preparerResultat();

  // Rolls the day, and forgets the addresses whose counters are over.
  function entretien() {
    const t = maintenant();
    const jour = Math.floor(t / JOUR);
    const minute = Math.floor(t / MINUTE);
    if (jour !== jourCourant) {
      jourCourant = jour;
      octetsJour = 0;
    }
    if (minute === minuteBalayee) return;
    minuteBalayee = minute;
    for (const [ip, a] of adresses) {
      if (a.jour !== jour || (a.octets === 0 && a.minute !== minute)) adresses.delete(ip);
    }
  }

  // null when the address is new and the map is full.
  function adresse(ip) {
    const cle = cleAdresse(ip);
    const minute = Math.floor(maintenant() / MINUTE);
    let a = adresses.get(cle);
    if (!a) {
      if (adresses.size >= maxAdresses) return null;
      a = { minute, creations: 0, lectures: 0, jour: jourCourant, octets: 0 };
      adresses.set(cle, a);
    }
    if (a.minute !== minute) {
      a.minute = minute;
      a.creations = 0;
      a.lectures = 0;
    }
    if (a.jour !== jourCourant) {
      a.jour = jourCourant;
      a.octets = 0;
    }
    return a;
  }

  return {
    // Checks and records at once. A refused creation consumes no byte quota
    // but counts in the per-minute rate. Bytes are recorded before the write:
    // if the write is then refused (409, 410...) they stay counted. That
    // overcount is accepted: it ends with the day for the quotas of the day, at
    // the next recompter() for the total. After null, the caller must call
    // ecritureFinie(taille) once the write is over, well or badly.
    creation(ip, taille) {
      entretien();
      if (!pret) return COMPTAGE;
      // NaN would poison the counters, a negative size would lower them.
      if (!Number.isSafeInteger(taille) || taille < 0) return INVALIDE;
      const a = adresse(ip);
      if (!a) return TROP_DE_DEMANDES;
      a.creations += 1;
      if (a.creations > s.creationsMinute) return TROP_DE_DEMANDES;
      const poids = tailleComptee(taille);
      if (a.octets + poids > s.octetsIpJour) return QUOTA_JOUR;
      if (octetsJour + poids > s.octetsJour) return PLEIN;
      if (total + poids > s.octetsTotal) return PLEIN;
      a.octets += poids;
      octetsJour += poids;
      total += poids;
      enEcriture += poids;
      horsListe += poids;
      return null;
    },

    ecritureFinie(taille) {
      enEcriture -= tailleComptee(taille);
    },

    // The refusal that creation() would give for the rate of this address, or null.
    // Only a question: nothing is counted.
    creationsEpuisees(ip) {
      const a = adresses.get(cleAdresse(ip));
      const minute = Math.floor(maintenant() / MINUTE);
      const epuisees = a?.minute === minute && a.creations >= s.creationsMinute;
      return epuisees ? TROP_DE_DEMANDES : null;
    },

    lecture(ip) {
      entretien();
      const a = adresse(ip);
      if (!a) return TROP_DE_DEMANDES;
      a.lectures += 1;
      return a.lectures > s.lecturesMinute ? TROP_DE_DEMANDES : null;
    },

    // Counts the store. Creations answer 503 until a first count has finished;
    // during a later one they go on with the figures at hand. If lister() throws,
    // the returned promise rejects and nothing changes: the caller must retry. With
    // overlapping calls only the latest one publishes.
    // What was created during the count, or was still being written when it began,
    // may be missing from the list: it is added to it. A copy that the list does
    // show is then counted twice, until the next count (accepted: never too little).
    // The first count also finds the bytes of the day, from the objects dated today:
    // a copy renewed today counts too (accepted: it only makes the quota stricter).
    // Later ones leave them alone: deleting copies must not give the quota back.
    async recompter(stockage) {
      const moi = ++generation;
      try {
        let somme;
        let duJour;
        let jour;
        do {
          entretien();
          jour = jourCourant;
          somme = 0;
          duJour = 0;
          horsListe = enEcriture;
          for await (const objet of stockage.lister()) {
            const poids = tailleComptee(objet.taille);
            somme += poids;
            if (Math.floor(objet.date / JOUR) === jour) duJour += poids;
          }
          if (moi !== generation) return;
          // The day changed during the first count: count again for the new day.
        } while (!pret && Math.floor(maintenant() / JOUR) !== jour);
        entretien();
        total = somme + horsListe;
        if (!pret) octetsJour = duJour;
        pret = true;
      } finally {
        if (moi === generation) {
          annoncer();
          preparerResultat();
        }
      }
    },

    // Resolves when the count in progress (or the next one) succeeds or fails:
    // pret() then tells which. Never rejects.
    prochainCompte: () => resultat,

    // true once a count has finished: creations are open.
    pret: () => pret,

    // Number of addresses kept in memory (for the tests).
    adressesSuivies: () => adresses.size,
  };
}

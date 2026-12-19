// Limits of the service. Counters per address are in memory (lost when the
// instance sleeps); the totals of the service are recounted from the store at
// start by recompter(). Answers: null (allowed) or an HTTP code.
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

export function creerLimites({ maintenant = Date.now, seuils = {} } = {}) {
  const s = { ...SEUILS, ...seuils };
  // ip -> { minute, creations, lectures, jour, octets }. Fixed one-minute window.
  const adresses = new Map();
  let total = 0;
  let octetsJour = 0;
  let jourCourant = Math.floor(maintenant() / JOUR);
  let minuteBalayee = Math.floor(maintenant() / MINUTE);
  let pret = false;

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

  function adresse(ip) {
    const minute = Math.floor(maintenant() / MINUTE);
    let a = adresses.get(ip);
    if (!a) {
      a = { minute, creations: 0, lectures: 0, jour: jourCourant, octets: 0 };
      adresses.set(ip, a);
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
    // overcount is accepted (it ends with the day, or at the next recompter).
    creation(ip, taille) {
      entretien();
      if (!pret) return 503;
      const a = adresse(ip);
      a.creations += 1;
      if (a.creations > s.creationsMinute) return 429;
      if (a.octets + taille > s.octetsIpJour) return 429;
      if (octetsJour + taille > s.octetsJour) return 507;
      if (total + taille > s.octetsTotal) return 507;
      a.octets += taille;
      octetsJour += taille;
      total += taille;
      return null;
    },

    lecture(ip) {
      entretien();
      const a = adresse(ip);
      a.lectures += 1;
      return a.lectures > s.lecturesMinute ? 429 : null;
    },

    // Recounts the totals from the store. Creations answer 503 meanwhile.
    // The bytes of the day are those of the objects dated today: a copy renewed
    // today counts too (accepted: it only makes the quota stricter).
    async recompter(stockage) {
      pret = false;
      entretien();
      let somme = 0;
      let duJour = 0;
      for await (const objet of stockage.lister()) {
        somme += objet.taille;
        if (Math.floor(objet.date / JOUR) === jourCourant) duJour += objet.taille;
      }
      total = somme;
      octetsJour = duJour;
      pret = true;
    },

    // Number of addresses kept in memory (for the tests).
    adressesSuivies: () => adresses.size,
  };
}

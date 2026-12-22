// The checker of the programs, on the page, whatever it is: one request at a time, given up when
// it is too slow, started again when it breaks. What it is comes from an adapter.
// demarrer({ types, surPanne }) -> { preparer, analyser, arreter }, the adapter:
//   types: { path: text }, the files .pyi of the board, in /typeshed/stdlib/ (typesDe, in
//   scripts/types.mjs); surPanne(): it broke;
//   preparer(): promise, it is ready; analyser({ nom, contenu, fichiers }): promise of the
//   findings (constats.mjs) in a file, or null; arreter(): ends it.
// lireTypes(): promise of types; surPret(): it is ready, after a request that could not wait
// for it; delaiMs: what an answer may take; delaiChargementMs: what it may take to get ready.
//
// analyser({ nom, contenu, fichiers }) -> [Constat, with existe], or null: no checker (not
//   loaded, failed, too slow), or a more recent request took the place. nom, contenu: the
//   file; fichiers: [{ nom, contenu }], those of its project, itself or not; existe: some type
//   has the name of the finding.
// reessayer(): after a failure of loading, tries again (the page is online again).
// arreter(): ends it.
// Too slow this many times running, on texts of a usual length: this computer cannot.
const LENTEURS_MAX = 2;
const LONGUEUR_USUELLE = 20_000;

const NOM_DE_TYPE = /^\s*(?:(?:async\s+)?(?:def|class)\s+(\w+)|(\w+)\s*[:=])/gm;
// All the names that the types give, to a class or to a module.
function nomsDesTypes(types) {
  const noms = new Set();
  for (const [chemin, texte] of Object.entries(types)) {
    if (!chemin.endsWith('.pyi')) continue;
    for (const [, defini, donne] of texte.matchAll(NOM_DE_TYPE)) noms.add(defini ?? donne);
  }
  return noms;
}

export function creerMoteurDeVerification({
  demarrer,
  lireTypes,
  surPret = () => {},
  delaiMs = 2000,
  delaiChargementMs = 120_000,
}) {
  let etat = 'absent'; // absent, chargement, pret, echec, or abandon: never again
  let serveur = null;
  let noms = null; // those of its types
  let generation = 0; // of the server: what comes from an older one is dropped
  let minuteurChargement = null;
  let enVol = null; // { resolve, minuteur, longueur }: its answer is awaited even when replaced
  let suivante = null; // { demande, resolve, minuteur }: the latest, not sent yet
  let manquee = false; // a request could not wait for the end of the loading
  let lenteurs = 0;
  let longueurMax = Infinity; // of the texts that it can read in time

  function repondreSuivante(valeur) {
    clearTimeout(suivante?.minuteur);
    suivante?.resolve(valeur);
    suivante = null;
  }

  // Ends the server, and answers null to the request in flight.
  function terminer(nouvelEtat) {
    generation += 1;
    clearTimeout(minuteurChargement);
    serveur?.arreter();
    serveur = null;
    etat = nouvelEtat;
    clearTimeout(enVol?.minuteur);
    enVol?.resolve(null);
    enVol = null;
  }

  function echouer() {
    terminer('echec');
    repondreSuivante(null);
  }

  // Too slow, or broken, with a text of this length: a new server, which says when it is ready.
  function relancer(longueur) {
    if (longueur > LONGUEUR_USUELLE) longueurMax = Math.min(longueurMax, longueur);
    else lenteurs += 1;
    const fini = lenteurs >= LENTEURS_MAX;
    terminer(fini ? 'abandon' : 'absent');
    if (fini) return repondreSuivante(null);
    manquee = true;
    charger();
  }

  async function charger() {
    etat = 'chargement';
    generation += 1;
    const mienne = generation;
    minuteurChargement = setTimeout(echouer, delaiChargementMs);
    try {
      const types = await lireTypes();
      if (mienne !== generation) return;
      const surPanne = () => {
        if (mienne !== generation) return;
        if (etat === 'chargement') echouer();
        else relancer(enVol?.longueur ?? 0);
      };
      noms = nomsDesTypes(types);
      serveur = demarrer({ types, surPanne });
      await serveur.preparer();
    } catch {
      if (mienne === generation) echouer();
      return;
    }
    if (mienne !== generation) return;
    clearTimeout(minuteurChargement);
    etat = 'pret';
    avancer();
    if (manquee) surPret();
    manquee = false;
  }

  async function avancer() {
    if (etat !== 'pret' || enVol || !suivante) return;
    const { demande, resolve, minuteur: attente } = suivante;
    suivante = null;
    clearTimeout(attente);
    const { length: longueur } = demande.contenu;
    const minuteur = setTimeout(() => relancer(longueur), delaiMs);
    const mienne = { resolve, minuteur, longueur };
    enVol = mienne;
    let constats = null;
    try {
      const trouves = await serveur.analyser(demande);
      constats = trouves?.map((c) => ({ ...c, existe: noms.has(c.nom) })) ?? null;
    } catch {
      // This text is too much for it; the next one may not be.
    }
    if (enVol !== mienne) return;
    clearTimeout(minuteur);
    enVol = null;
    lenteurs = 0;
    mienne.resolve(constats);
    avancer();
  }

  function analyser(demande) {
    return new Promise((resolve) => {
      if (etat === 'echec' || etat === 'abandon') return resolve(null);
      repondreSuivante(null);
      if (demande.contenu.length >= longueurMax) return resolve(null);
      if (enVol) {
        enVol.resolve(null);
        enVol.resolve = () => {};
      }
      suivante = { demande, resolve, minuteur: null };
      if (etat === 'absent') charger();
      if (etat === 'chargement') {
        suivante.minuteur = setTimeout(() => {
          manquee = true;
          repondreSuivante(null);
        }, delaiMs);
      }
      avancer();
    });
  }

  function reessayer() {
    if (etat !== 'echec') return;
    manquee = true;
    charger();
  }

  return {
    analyser,
    reessayer,
    arreter() {
      terminer('absent');
      repondreSuivante(null);
    },
  };
}

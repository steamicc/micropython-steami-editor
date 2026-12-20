// The series of boards a teacher prepares one after another, kept in the
// browser so a reload does not lose it. Pure logic: the screen drives it.
//
// etat = { commencee, enCours: numeroSerie | null, cartes: Ligne[] }, replaced
// (never mutated) on each change. A line: { numeroSerie, avant, apres,
// resultat, raison, etape } with avant/apres = { daplink, pile, micropython,
// revision, pilotes } (null when unknown) and resultat 'prete' | 'inachevee' | 'a-mettre-de-cote'
// | 'echec', or null while the board is being prepared. etape is the step
// reached ('daplink' | 'pile' | 'micropython' | 'revision' | 'pilotes'), set by
// noterEtape. A series stored by an older editor has no pilotes: null.
// installees: the steps that installed something (['pile', 'micropython'],
// even at the same version), set with the outcome.
//
// Design: a board that is left unfinished (carteQuittee, another board
// plugged in carteBranchee, or a reload) becomes 'inachevee' at its step.
// Plugging it back resumes the same line (also after 'echec' or
// 'a-mettre-de-cote', as a retry); a 'prete' one is left untouched.
export const CLE_SERIE = 'steami-preparer-serie-v1';
const VERSION_STOCKAGE = 1;
export const ETAPES = Object.freeze(['daplink', 'pile', 'micropython', 'revision', 'pilotes']);
const RESULTATS = ['prete', 'inachevee', 'a-mettre-de-cote', 'echec'];

const VIDE = Object.freeze({ commencee: false, enCours: null, cartes: Object.freeze([]) });
const versionsVides = () => ({
  daplink: null,
  pile: null,
  micropython: null,
  revision: null,
  pilotes: null,
});

// The default stockage: { lire, ecrire } over a Storage. ecrire(null) removes.
export function stockageLocal(storage) {
  return {
    lire() {
      try {
        const brut = storage.getItem(CLE_SERIE);
        return brut === null ? null : JSON.parse(brut);
      } catch {
        return null;
      }
    },
    ecrire(objet) {
      if (objet === null) storage.removeItem(CLE_SERIE);
      else storage.setItem(CLE_SERIE, JSON.stringify(objet));
    },
  };
}

const texteOuNull = (v) => (typeof v === 'string' && v !== '' ? v : null);
function versions(v) {
  const base = versionsVides();
  if (v && typeof v === 'object') {
    for (const cle of Object.keys(base)) base[cle] = texteOuNull(v[cle]);
  }
  return base;
}

function ligneValide(l) {
  if (!l || typeof l !== 'object' || typeof l.numeroSerie !== 'string' || l.numeroSerie === '')
    return null;
  return {
    numeroSerie: l.numeroSerie,
    avant: versions(l.avant),
    apres: versions(l.apres),
    resultat: RESULTATS.includes(l.resultat) ? l.resultat : null,
    raison: texteOuNull(l.raison),
    etape: ETAPES.includes(l.etape) ? l.etape : null,
    installees: installees(l.installees),
  };
}

const installees = (liste) => (Array.isArray(liste) ? ETAPES.filter((e) => liste.includes(e)) : []);

// What was stored, or an empty series if it is missing, corrupt or foreign.
// The board that was in progress is marked unfinished at its step.
function charger(stockage) {
  let brut;
  try {
    brut = stockage.lire();
  } catch {
    return VIDE;
  }
  if (
    !brut ||
    typeof brut !== 'object' ||
    brut.version !== VERSION_STOCKAGE ||
    !Array.isArray(brut.cartes)
  ) {
    return VIDE;
  }
  const cartes = brut.cartes
    .map(ligneValide)
    .filter(Boolean)
    .map((l) => (l.resultat === null ? { ...l, resultat: 'inachevee' } : l));
  return { commencee: brut.commencee === true, enCours: null, cartes };
}

export function creerSerie(stockage) {
  let etat = charger(stockage);
  const abonnes = new Set();

  function changer(suivant) {
    etat = suivant;
    try {
      stockage.ecrire({ version: VERSION_STOCKAGE, ...etat });
    } catch {
      // Storage full or forbidden: the series goes on in memory.
    }
    for (const fn of [...abonnes]) fn(etat);
  }

  const trouver = (numeroSerie) => etat.cartes.find((l) => l.numeroSerie === numeroSerie);
  function modifier(numeroSerie, fn) {
    if (!trouver(numeroSerie)) return false;
    changer({
      ...etat,
      cartes: etat.cartes.map((l) => (l.numeroSerie === numeroSerie ? fn(l) : l)),
    });
    return true;
  }
  const inacheve = (l) => (l.resultat === null ? { ...l, resultat: 'inachevee' } : l);

  // A reload that marked a board unfinished must be persisted too.
  if (etat !== VIDE) {
    try {
      stockage.ecrire({ version: VERSION_STOCKAGE, ...etat });
    } catch {
      // Same as in changer.
    }
  }

  return {
    get etat() {
      return etat;
    },
    abonner(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
    commencer() {
      changer({ ...etat, commencee: true });
    },
    // A board is plugged: 'nouvelle', 'reprise' or 'deja-preparee'. The board
    // that was in progress, if another one, is left unfinished first.
    carteBranchee(numeroSerie) {
      const precedent = etat.enCours;
      const existante = trouver(numeroSerie);
      let cartes = etat.cartes;
      if (precedent && precedent !== numeroSerie) {
        cartes = cartes.map((l) => (l.numeroSerie === precedent ? inacheve(l) : l));
      }
      let retour;
      if (!existante) {
        cartes = [
          ...cartes,
          {
            numeroSerie,
            avant: versionsVides(),
            apres: versionsVides(),
            resultat: null,
            raison: null,
            etape: null,
            installees: [],
          },
        ];
        retour = 'nouvelle';
      } else if (existante.resultat === 'prete') {
        retour = 'deja-preparee';
      } else {
        cartes = cartes.map((l) =>
          l.numeroSerie === numeroSerie ? { ...l, resultat: null, raison: null } : l,
        );
        retour = 'reprise';
      }
      changer({ ...etat, enCours: numeroSerie, cartes });
      return retour;
    },
    // A board already ready is prepared again: it has no outcome until the new one.
    recommencer(numeroSerie) {
      modifier(numeroSerie, (l) => ({
        ...l,
        resultat: null,
        raison: null,
        etape: null,
        installees: [],
      }));
    },
    // The versions found on the board before any change.
    noterBilan(numeroSerie, versionsAvant) {
      modifier(numeroSerie, (l) => ({ ...l, avant: versions(versionsAvant) }));
    },
    // The step the board is at, kept if it is left unfinished.
    noterEtape(numeroSerie, etape) {
      modifier(numeroSerie, (l) => ({ ...l, etape: ETAPES.includes(etape) ? etape : null }));
    },
    // The outcome. resultat: 'prete' | 'inachevee' | 'a-mettre-de-cote' | 'echec'.
    // installees: the steps that installed something during this run.
    noterResultat(
      numeroSerie,
      { resultat, raison = null, versionsApres = null, installees: faites },
    ) {
      if (!RESULTATS.includes(resultat)) return;
      modifier(numeroSerie, (l) => ({
        ...l,
        resultat,
        raison: texteOuNull(raison),
        apres: versions(versionsApres),
        etape: resultat === 'prete' ? null : l.etape,
        installees: installees(faites),
      }));
    },
    // The board is unplugged: unfinished unless an outcome was noted.
    carteQuittee(numeroSerie) {
      if (etat.enCours !== numeroSerie) return;
      changer({
        ...etat,
        enCours: null,
        cartes: etat.cartes.map((l) => (l.numeroSerie === numeroSerie ? inacheve(l) : l)),
      });
    },
    // Empties the series and the storage.
    nouvelleSerie() {
      etat = VIDE;
      try {
        stockage.ecrire(null);
      } catch {
        // Same as in changer.
      }
      for (const fn of [...abonnes]) fn(etat);
    },
  };
}

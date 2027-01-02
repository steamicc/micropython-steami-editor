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
import { creerVerrou } from '../projet/verrou.mjs';
import { creerVerrouProjet } from '../projet/verrouWeb.mjs';

export const CLE_SERIE = 'steami-preparer-serie-v1';
export const ID_VERROU_SERIE = 'preparer-serie';
export const NOM_CANAL_SERIE = 'steami-editeur:preparer-serie';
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
// When `terminerEnCours` is true (the tab holds the write lock), any board left
// without outcome from a previous crash/reload is marked unfinished at its step.
// A read-only tab (`terminerEnCours: false`) keeps the stored state as is.
function charger(stockage, { terminerEnCours = true } = {}) {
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
  const lignes = brut.cartes.map(ligneValide).filter(Boolean);
  const cartes = terminerEnCours
    ? lignes.map((l) => (l.resultat === null ? { ...l, resultat: 'inachevee' } : l))
    : lignes;
  const enCours = terminerEnCours ? null : texteOuNull(brut.enCours);
  return { commencee: brut.commencee === true, enCours, cartes };
}

export function creerSerie(stockage, { lectureSeule = false, surEcriture = () => {} } = {}) {
  let enLectureSeule = Boolean(lectureSeule);
  let etat = charger(stockage, { terminerEnCours: !enLectureSeule });
  const abonnes = new Set();

  function notifier() {
    for (const fn of [...abonnes]) fn(etat);
  }

  function persister(valeur) {
    try {
      stockage.ecrire(valeur);
    } catch {
      // Storage full or forbidden: the series goes on in memory.
    }
    surEcriture();
  }

  function changer(suivant) {
    if (enLectureSeule) return false;
    etat = suivant;
    persister({ version: VERSION_STOCKAGE, ...etat });
    notifier();
    return true;
  }

  const trouver = (numeroSerie) => etat.cartes.find((l) => l.numeroSerie === numeroSerie);
  function modifier(numeroSerie, fn) {
    if (enLectureSeule || !trouver(numeroSerie)) return false;
    return changer({
      ...etat,
      cartes: etat.cartes.map((l) => (l.numeroSerie === numeroSerie ? fn(l) : l)),
    });
  }
  const inacheve = (l) => (l.resultat === null ? { ...l, resultat: 'inachevee' } : l);

  // A reload that marked a board unfinished must be persisted too, only by the
  // tab that actually holds the series.
  if (!enLectureSeule && etat !== VIDE) {
    persister({ version: VERSION_STOCKAGE, ...etat });
  }

  return {
    get etat() {
      return etat;
    },
    get lectureSeule() {
      return enLectureSeule;
    },
    abonner(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
    // Re-reads storage without mutating or writing (for a read-only tab).
    relire() {
      etat = charger(stockage, { terminerEnCours: false });
      notifier();
    },
    // Acquires write ownership: reloads fresh storage, marks any orphaned board
    // unfinished (no other tab holds the lock now) and persists if needed.
    prendreLaMain() {
      enLectureSeule = false;
      etat = charger(stockage, { terminerEnCours: true });
      if (etat !== VIDE) persister({ version: VERSION_STOCKAGE, ...etat });
      notifier();
    },
    passerEnLectureSeule() {
      enLectureSeule = true;
      etat = charger(stockage, { terminerEnCours: false });
      notifier();
    },
    commencer() {
      changer({ ...etat, commencee: true });
    },
    // A board is plugged: 'nouvelle', 'reprise' or 'deja-preparee', or null when
    // read-only. The board that was in progress, if another one, is left
    // unfinished first.
    carteBranchee(numeroSerie) {
      if (enLectureSeule) return null;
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
      if (enLectureSeule || etat.enCours !== numeroSerie) return;
      changer({
        ...etat,
        enCours: null,
        cartes: etat.cartes.map((l) => (l.numeroSerie === numeroSerie ? inacheve(l) : l)),
      });
    },
    // Empties the series and the storage.
    nouvelleSerie() {
      if (enLectureSeule) return;
      etat = VIDE;
      persister(null);
      notifier();
    },
  };
}

// Coordinates a series across tabs: at most one tab holds the exclusive lock and
// can mutate the series (or mark an orphaned board unfinished); any other tab
// stays read-only and follows updates live until promoted.
export function coordonnerSerie({
  stockage,
  locks = globalThis.navigator?.locks,
  CanalImpl = globalThis.BroadcastChannel,
  fabriqueVerrou = null,
  delaiRepli = 150,
} = {}) {
  let canal = null;
  let ferme = false;
  const serie = creerSerie(stockage, {
    lectureSeule: true,
    surEcriture: () => canal?.postMessage({ type: 'maj' }),
  });

  if (CanalImpl) {
    canal = new CanalImpl(NOM_CANAL_SERIE);
    canal.onmessage = ({ data }) => {
      if (!ferme && data?.type === 'maj' && serie.lectureSeule) serie.relire();
    };
  }

  let verrou;
  const surChangement = (seule) => {
    if (ferme) return;
    if (seule) serie.passerEnLectureSeule();
    else serie.prendreLaMain();
  };

  if (fabriqueVerrou) {
    verrou = fabriqueVerrou(ID_VERROU_SERIE, surChangement);
  } else if (locks) {
    verrou = creerVerrouProjet({
      projetId: ID_VERROU_SERIE,
      locks,
      surPromotion: () => surChangement(false),
    });
  } else if (!CanalImpl) {
    verrou = { initial: Promise.resolve(false), fermer() {} };
  } else {
    let resoudre;
    let etabli = false;
    let minuteur = null;
    const initial = new Promise((resolve) => {
      resoudre = resolve;
    });
    const conclure = (seule) => {
      if (etabli) return;
      etabli = true;
      clearTimeout(minuteur);
      minuteur = null;
      resoudre(seule);
    };
    let premier = true;
    const v = creerVerrou({
      projetId: ID_VERROU_SERIE,
      CanalImpl,
      surChangement(seule) {
        // creerVerrou starts optimistically with surChangement(false) before
        // any 'present' reply arrives over BroadcastChannel: ignore that first
        // call and keep this tab read-only until ownership is established.
        if (premier) {
          premier = false;
          return;
        }
        if (!etabli) {
          if (seule) conclure(true);
          return;
        }
        surChangement(seule);
      },
    });
    if (!etabli) minuteur = setTimeout(() => conclure(false), delaiRepli);
    verrou = {
      initial,
      fermer() {
        conclure(true);
        v.fermer();
      },
    };
  }

  const pret = verrou.initial.then((seule) => {
    if (ferme) return seule;
    if (!seule) serie.prendreLaMain();
    else if (serie.lectureSeule) serie.relire();
    return seule;
  });

  return {
    serie,
    pret,
    async fermer() {
      ferme = true;
      // Revoke write access before releasing the lock so a late response from
      // this controller cannot overwrite changes persisted by the next holder.
      serie.passerEnLectureSeule();
      canal?.close();
      canal = null;
      await verrou.fermer();
    },
  };
}

// The values printed by a program, kept over time for the curves. Fed by the
// same output chunks as the console journal, but with its own limits.
import { texteConsole } from '@steamicc/board-connection/deroulement';
import { lireLigne } from './lignes.mjs';

const parImage = (fn) =>
  (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : setTimeout)(fn);

// ASCII control characters other than tab (the raw REPL sends \x04).
// eslint-disable-next-line no-control-regex
const CONTROLE = /[\x00-\x08\x0a-\x1f\x7f]/g;

const vide = () => ({ debut: null, lignes: [], graphiques: [], ignores: false });

export function creerCourbes({
  maintenant = () => performance.now(),
  planifier = parImage,
  maxLignes = 20000,
  maxGraphiques = 8,
  maxSeries = 6,
} = {}) {
  let etat = vide();
  let reste = '';
  let version = 0;
  let planifie = false;
  const abonnes = new Set();

  function publier() {
    version += 1;
    for (const fn of [...abonnes]) fn();
  }

  function demander() {
    if (planifie) return;
    planifie = true;
    planifier(() => {
      planifie = false;
      publier();
    });
  }

  function serie(graphique, nom) {
    let g = etat.graphiques.find((x) => x.nom === graphique);
    if (!g) {
      if (etat.graphiques.length >= maxGraphiques) return null;
      g = { nom: graphique, series: [] };
      etat.graphiques.push(g);
    }
    let s = g.series.find((x) => x.nom === nom);
    if (!s) {
      if (g.series.length >= maxSeries) return null;
      s = { nom, t: [], v: [] };
      g.series.push(s);
    }
    return s;
  }

  function bornerLignes() {
    if (etat.lignes.length <= maxLignes) return;
    // Drop the oldest tenth at once, not one line per new line.
    const n = Math.max(1, Math.ceil(maxLignes / 10), etat.lignes.length - maxLignes);
    const retirees = etat.lignes.splice(0, n);
    const parSerie = new Map();
    for (const { valeurs } of retirees) {
      for (const { graphique, serie: nom } of valeurs) {
        const cle = `${graphique}\0${nom}`;
        parSerie.set(cle, (parSerie.get(cle) ?? 0) + 1);
      }
    }
    for (const g of etat.graphiques) {
      for (const s of g.series) {
        const k = parSerie.get(`${g.nom}\0${s.nom}`);
        if (k) {
          s.t.splice(0, k);
          s.v.splice(0, k);
        }
      }
      g.series = g.series.filter((s) => s.v.length > 0);
    }
    etat.graphiques = etat.graphiques.filter((g) => g.series.length > 0);
  }

  function ligne(texte, t) {
    const lues = lireLigne(texte.replace(CONTROLE, ''));
    if (!lues) return false;
    // One value per series on a line: the last one.
    const dernieres = new Map();
    for (const l of lues) dernieres.set(`${l.graphique}\0${l.serie}`, l);
    const valeurs = [];
    for (const l of dernieres.values()) {
      const s = serie(l.graphique, l.serie);
      if (!s) {
        etat.ignores = true;
        continue;
      }
      s.t.push(t);
      s.v.push(l.valeur);
      valeurs.push(l);
    }
    if (valeurs.length === 0) return false;
    if (etat.debut === null) etat.debut = t;
    etat.lignes.push({ t, valeurs });
    return true;
  }

  return {
    get version() {
      return version;
    },
    get etat() {
      return etat;
    },
    abonner(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
    ajouter(morceau) {
      reste += morceau;
      // A final \r may be the start of \r\n: wait for the next chunk.
      const attente = reste.endsWith('\r') ? '\r' : '';
      const pieces = texteConsole(reste.slice(0, reste.length - attente.length)).split('\n');
      reste = pieces.pop() + attente;
      if (pieces.length === 0) return;
      const t = maintenant();
      let change = false;
      for (const p of pieces) change = ligne(p, t) || change;
      if (!change) return;
      bornerLignes();
      demander();
    },
    // Takes back the end of the output, when it turns out not to be one.
    retirerFin(fin) {
      if (reste.endsWith(fin)) reste = reste.slice(0, reste.length - fin.length);
    },
    effacer(n) {
      reste = reste.slice(0, Math.max(0, reste.length - n));
    },
    vider() {
      reste = '';
      etat = vide();
      publier();
    },
  };
}

// A journal whose changes also go to the curves.
export function journalAvecCourbes(journal, courbes) {
  return Object.create(journal, {
    ajouter: {
      value(morceau) {
        journal.ajouter(morceau);
        courbes.ajouter(morceau);
      },
    },
    retirerFin: {
      value(fin) {
        journal.retirerFin(fin);
        courbes.retirerFin(fin);
      },
    },
    effacer: {
      value(n) {
        journal.effacer(n);
        courbes.effacer(n);
      },
    },
    vider: {
      value() {
        journal.vider();
        courbes.vider();
      },
    },
  });
}

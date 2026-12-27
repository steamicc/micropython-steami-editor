// The values printed by a program, kept over time for the curves. Fed by the
// same output chunks as the console journal, but with its own limits.
import { texteConsole } from './deroulement.mjs';
import { LONGUEUR_MAX_LIGNE, lireEntete, lireLigne, lireTableau } from './courbes-lignes.mjs';

const parImage = (fn) =>
  (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : setTimeout)(fn);

// ASCII control characters other than tab (the raw REPL sends \x04).
// eslint-disable-next-line no-control-regex
const CONTROLE = /[\x00-\x08\x0a-\x1f\x7f]/g;

// How much of an unfinished line is kept before it is given up as text, and
// how many committed lines can still be taken back by retirerFin.
const MARGE = 16;
const LIGNES_REPRISES = 64;

// ruptures: the times at which another run of a table starts: no line is drawn from one to the other.
const vide = () => ({ debut: null, lignes: [], graphiques: [], ruptures: [], ignores: false });

export function creerCourbes({
  maintenant = () => performance.now(),
  planifier = parImage,
  maxLignes = 20000,
  maxGraphiques = 8,
  maxSeries = 6,
} = {}) {
  let etat = vide();
  let reste = ''; // the unfinished line
  let retenu = false; // a final \r, maybe the start of \r\n
  let ignorer = false; // the rest of an overlong line, up to its end
  let queue = []; // the last lines: { texte, ligne }, to take them back
  let entete = null; // of the table that the program prints (lireEntete)
  let origine = null; // when the time of the table was 0, and the last time read
  let tempsLu = 0;
  let avance = 0; // how far a table, printed all at once, went ahead of the clock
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
      for (const { graphique, serie: nom, horsCourbe } of valeurs) {
        if (horsCourbe) continue;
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

  // Where the row of a table goes: at the time it tells, which may come long after the measures,
  // all rows at once. A time that goes back starts another run, just after the one before.
  function placer(temps, t) {
    if (temps === null) return t;
    if (origine === null) origine = t - temps;
    else if (temps < tempsLu) {
      origine = Math.max(t, etat.lignes.length > 0 ? etat.lignes.at(-1).t + 1 : t) - temps;
      etat.ruptures.push(origine + temps);
    }
    tempsLu = temps;
    return origine + temps;
  }

  function ligne(brut, arrivee) {
    const texte = brut.replace(CONTROLE, '');
    // The times never go back (courbes-trace.mjs). What comes after a table that went ahead of the
    // clock follows it, at its own pace.
    avance = Math.max(avance, (etat.lignes.at(-1)?.t ?? arrivee) - arrivee);
    let t = arrivee + avance;
    let lues = lireLigne(texte);
    if (!lues) {
      const rangee = lireTableau(texte, entete);
      if (!rangee) {
        const lue = lireEntete(texte);
        if (lue) {
          entete = lue;
          origine = null;
        }
        return null;
      }
      t = Math.max(placer(rangee.temps, t), etat.lignes.at(-1)?.t ?? -Infinity);
      lues = rangee.valeurs;
    }
    // One value per series on a line: the last one.
    const dernieres = new Map();
    for (const l of lues) dernieres.set(`${l.graphique}\0${l.serie}`, l);
    const valeurs = [];
    let traces = 0;
    for (const l of dernieres.values()) {
      if (l.horsCourbe) {
        valeurs.push(l);
        continue;
      }
      const s = serie(l.graphique, l.serie);
      if (!s) {
        etat.ignores = true;
        continue;
      }
      s.t.push(t);
      s.v.push(l.valeur);
      valeurs.push(l);
      traces += 1;
    }
    if (traces === 0) return null;
    if (etat.debut === null) etat.debut = t;
    const ajoutee = { t, valeurs };
    etat.lignes.push(ajoutee);
    return ajoutee;
  }

  // The line is complete: plot it and remember it for retirerFin.
  function terminer(t) {
    let entree;
    if (ignorer) {
      ignorer = false;
      entree = { texte: '\n', ligne: null };
    } else {
      entree = { texte: `${reste}\n`, ligne: ligne(reste, t) };
    }
    reste = '';
    queue.push(entree);
    if (queue.length > LIGNES_REPRISES) queue.shift();
    return entree.ligne !== null;
  }

  function accumuler(segment) {
    if (ignorer) return;
    reste += segment;
    if (reste.length > LONGUEUR_MAX_LIGNE + MARGE) {
      // Text anyway: forget it, and what came before can no longer be taken back.
      reste = '';
      ignorer = true;
      queue = [];
    }
  }

  // Takes back the points of a line that was plotted.
  function defaire(entree) {
    const l = entree.ligne;
    if (!l) return;
    // Trimmed away with its points already: nothing to take back.
    if (etat.lignes.at(-1) !== l) return;
    etat.lignes.pop();
    for (const { graphique, serie: nom, horsCourbe } of l.valeurs) {
      if (horsCourbe) continue;
      const g = etat.graphiques.find((x) => x.nom === graphique);
      const s = g?.series.find((x) => x.nom === nom);
      if (!s || s.v.length === 0) continue;
      s.t.pop();
      s.v.pop();
      if (s.v.length === 0) {
        g.series.splice(g.series.indexOf(s), 1);
        if (g.series.length === 0) etat.graphiques.splice(etat.graphiques.indexOf(g), 1);
      }
    }
    if (etat.lignes.length === 0) etat.debut = null;
  }

  return {
    get version() {
      return version;
    },
    // Arrays are changed in place: depend on `version`, not on identity.
    get etat() {
      return etat;
    },
    abonner(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
    ajouter(morceau) {
      // A final \r waits for the next chunk: it may be the start of \r\n.
      const brut = (retenu ? '\r' : '') + morceau;
      retenu = brut.endsWith('\r');
      // Only the new text is looked at, never the whole buffer.
      const segments = texteConsole(retenu ? brut.slice(0, -1) : brut).split('\n');
      const dernier = segments.pop();
      const t = maintenant();
      let change = false;
      for (const segment of segments) {
        accumuler(segment);
        change = terminer(t) || change;
      }
      accumuler(dernier);
      if (!change) return;
      bornerLignes();
      demander();
    },
    // Takes back the end of the output, when it turns out not to be one: the
    // unfinished line and, if need be, the last complete lines.
    retirerFin(fin) {
      if (retenu) {
        retenu = false;
        if (terminer(maintenant())) demander();
      }
      const cherche = texteConsole(fin);
      const tout = queue.map((e) => e.texte).join('') + reste;
      let n = tout.endsWith(cherche) ? cherche.length : cherche.endsWith(tout) ? tout.length : 0;
      if (n === 0 || ignorer) return;
      const dansReste = Math.min(n, reste.length);
      reste = reste.slice(0, reste.length - dansReste);
      n -= dansReste;
      let change = false;
      while (n > 0 && queue.length > 0) {
        const entree = queue.pop();
        defaire(entree);
        change = change || entree.ligne !== null;
        if (n < entree.texte.length) {
          // Only the end of this line goes: the start is unfinished again.
          reste = entree.texte.slice(0, entree.texte.length - n);
          n = 0;
        } else n -= entree.texte.length;
      }
      if (change) demander();
    },
    vider() {
      reste = '';
      retenu = false;
      ignorer = false;
      queue = [];
      entete = null;
      origine = null;
      avance = 0;
      etat = vide();
      publier();
    },
  };
}

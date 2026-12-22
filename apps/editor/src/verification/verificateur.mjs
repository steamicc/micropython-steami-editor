// The client of the worker of MicroPython (verification.worker.mjs), on the page. One worker at most, made at the first
// request and kept; one request in the worker at a time, and only the latest waits.
// creerWorker(): a Worker of verification.worker.mjs; base: the absolute URL of the folder
// simulateur/. delaiMs: what an answer may take, counted from the moment the request is
// sent, so from a worker that is ready: a slow network never restarts the download.
//
// verifier(texte, curseur, candidate) -> { faute, enCours }, or null: no checker (not loaded, failed,
// stopped, too slow), or a more recent request took the place. curseur may be null; candidate:
// see trancher.mjs.
// A worker that is too slow, or whose engine throws on a text ('casse'), is ended without
// being a failure of loading: the newest request goes to a new worker.
// preparer(): makes the worker, before the first request.
// reessayer(): after a failure of loading, tries again (the page is online again).
// arreter(): ends the worker.
export function creerVerificateur({ creerWorker, base, delaiMs = 5000 }) {
  let worker = null;
  let etat = 'absent'; // absent, chargement, pret or echec
  let numero = 0;
  // The request in the worker, answered or not: its answer is awaited even when replaced,
  // as the engine is busy until then. resolve is null once replaced.
  let enVol = null; // { numero, resolve, minuteur }
  let suivante = null; // { numero, texte, curseur, candidate, resolve }, the latest, not sent yet

  // Ends the worker and answers null to the request in flight. The one that waits is
  // answered null too, unless the worker ends only because it is slow or broken (garder):
  // it goes to a new worker, and has not been sent before, so there is no loop.
  function abandonner(nouvelEtat, garder = false) {
    const fin = worker;
    worker = null;
    etat = nouvelEtat;
    fin?.terminate();
    if (enVol) {
      clearTimeout(enVol.minuteur);
      enVol.resolve?.(null);
      enVol = null;
    }
    if (garder && suivante) return demarrer();
    suivante?.resolve(null);
    suivante = null;
  }

  function avancer() {
    if (etat !== 'pret' || enVol || !suivante) return;
    const { numero: n, resolve, ...demande } = suivante;
    suivante = null;
    const minuteur = setTimeout(() => abandonner('absent', true), delaiMs);
    minuteur.unref?.(); // Node, for the tests: it does not wait for it
    enVol = { numero: n, resolve, minuteur };
    worker.postMessage({ type: 'verifier', numero: n, ...demande });
  }

  function recevoir({ type, numero: n, faute, enCours }) {
    if (type === 'pret') {
      etat = 'pret';
      avancer();
    } else if (type === 'echec') {
      abandonner('echec');
    } else if (type === 'casse' && enVol?.numero === n) {
      abandonner('absent', true);
    } else if (type === 'reponse' && enVol?.numero === n) {
      clearTimeout(enVol.minuteur);
      const { resolve } = enVol;
      enVol = null;
      resolve?.({ faute, enCours });
      avancer();
    }
  }

  function demarrer() {
    try {
      const nouveau = creerWorker();
      worker = nouveau;
      etat = 'chargement';
      const ecouter = (type, fn) =>
        nouveau.addEventListener(type, (evenement) => {
          if (worker === nouveau) fn(evenement);
        });
      ecouter('message', ({ data }) => recevoir(data));
      ecouter('error', () => abandonner('echec'));
      ecouter('messageerror', () => abandonner('echec'));
      nouveau.postMessage({ type: 'preparer', base });
    } catch {
      abandonner('echec');
    }
  }

  function preparer() {
    if (!worker && etat === 'absent') demarrer();
  }

  function verifier(texte, curseur, candidate = null) {
    return new Promise((resolve) => {
      if (etat === 'echec') return resolve(null);
      suivante?.resolve(null);
      if (enVol) {
        enVol.resolve?.(null);
        enVol.resolve = null;
      }
      suivante = { numero: ++numero, texte, curseur, candidate, resolve };
      if (!worker) demarrer();
      avancer();
    });
  }

  function reessayer() {
    if (etat === 'echec') {
      etat = 'absent';
      demarrer();
    }
  }

  return { verifier, preparer, reessayer, arreter: () => abandonner('absent') };
}

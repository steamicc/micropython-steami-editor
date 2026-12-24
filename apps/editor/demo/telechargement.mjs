// The large files of the engine, read by the page itself: it shows how much has come, and it keeps
// them for the next engines. The script of the worker and micropython.mjs are asked for again by each
// engine: in a page still open once the wiki has changed version, and they have left the cache of the
// browser, « Relancer » fails, and the wiki offers to load its page again.

async function lire(reponse, surMorceau) {
  const morceaux = [];
  const lecteur = reponse.body.getReader();
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    morceaux.push(value);
    surMorceau(value.length);
  }
  return new Uint8Array(await new Blob(morceaux).arrayBuffer());
}

// base: the absolute URL of the folder simulateur/; tailles: { name: bytes }, once unpacked, of the
// files to read. surChangement(): bytes have come. Gives { part, fichiers }: part, from 0 to 1;
// fichiers, the promise of { name: Uint8Array }.
export function creerTelechargement({ base, tailles, recuperer = fetch, surChangement }) {
  const total = Object.values(tailles).reduce((a, b) => a + b, 0);
  let recu = 0;
  const lireFichier = async (nom) => {
    const reponse = await recuperer(new URL(nom, base).href);
    if (!reponse.ok) throw new Error(`${nom}: HTTP ${reponse.status}`);
    return [
      nom,
      await lire(reponse, (n) => {
        recu += n;
        surChangement();
      }),
    ];
  };
  return {
    get part() {
      return Math.min(1, recu / total);
    },
    fichiers: Promise.all(Object.keys(tailles).map(lireFichier)).then(Object.fromEntries),
  };
}

// Tells a loading from which nothing comes any more for delai ms, however long it takes in all.
// signe(): something came.
export function creerVeille({ delai, surSilence }) {
  let minuterie = null;
  const arreter = () => {
    clearTimeout(minuterie);
    minuterie = null;
  };
  const demarrer = () => {
    arreter();
    minuterie = setTimeout(() => {
      minuterie = null;
      surSilence();
    }, delai);
  };
  return { demarrer, arreter, signe: () => minuterie !== null && demarrer() };
}

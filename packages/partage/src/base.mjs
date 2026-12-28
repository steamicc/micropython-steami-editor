// A small base of the browser (IndexedDB).
import { wrap } from 'idb';

// Opens the version 1 of a base. `delai` (ms) bounds the opening: a base blocked
// by another connection (event 'blocked') would otherwise leave the caller
// waiting forever.
export async function ouvrirBase(indexedDB, nom, creerMagasins, delai) {
  // idb's openDB() always uses the global indexedDB, so open by hand (to accept
  // another factory, such as fake-indexeddb) and let idb wrap the request.
  const requete = indexedDB.open(nom, 1);
  requete.addEventListener('upgradeneeded', () => creerMagasins(requete.result));
  let minuteur;
  const trop = new Promise((_, rejeter) => {
    minuteur = setTimeout(() => rejeter(new Error('IndexedDB open timed out')), delai);
  });
  const ouverture = wrap(requete);
  let base;
  try {
    base = await Promise.race([ouverture, trop]);
  } catch (e) {
    // A connection that arrives after the delay would never be closed, and
    // would block every later upgrade: close it as soon as it comes.
    ouverture.then(
      (tardive) => tardive.close(),
      () => {},
    );
    throw e;
  } finally {
    clearTimeout(minuteur);
  }
  // A newer version of the schema is being opened elsewhere: let it through.
  base.addEventListener('versionchange', () => base.close());
  return base;
}

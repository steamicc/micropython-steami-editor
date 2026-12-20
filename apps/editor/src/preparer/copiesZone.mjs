// The copies of configuration zones being written by « Préparer les cartes » (hex), one
// key of the browser per board: they outlive « Nouvelle série », and two tabs that
// prepare two boards do not write over each other. See revision.mjs.
const PREFIXE = 'steami-preparer-zone-';

// storage: a Storage, or null without one. copies(numeroSerie) gives { lire, garder }:
// garder() is true once the copy can be read again; null removes it.
export function creerCopiesZone(storage) {
  return (numeroSerie) => {
    const cle = PREFIXE + numeroSerie;
    const lire = () => {
      try {
        const copie = storage.getItem(cle);
        return /^([0-9a-f]{2})+$/.test(copie ?? '') ? copie : null;
      } catch {
        return null;
      }
    };
    return {
      lire,
      garder(zone) {
        try {
          if (zone === null) storage.removeItem(cle);
          else storage.setItem(cle, zone);
        } catch {
          // Full, forbidden or missing: lire() says so.
        }
        return lire() === zone;
      },
    };
  };
}

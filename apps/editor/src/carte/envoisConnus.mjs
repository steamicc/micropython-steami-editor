// What each project last sent to each board: the sha256 of the files, in
// localStorage. Kept apart from the projects, so that it is in no link nor
// archive. Sending again over one's own file needs no question.
export const CLE_ENVOIS = 'steami-editeur.envois.v1';
export const LIMITE_ENVOIS = 100;
const VERSION = 1;

function lireTout(stockage) {
  try {
    const brut = JSON.parse(
      (stockage === undefined ? globalThis.localStorage : stockage).getItem(CLE_ENVOIS),
    );
    if (brut?.version !== VERSION || !Array.isArray(brut.envois)) return [];
    return brut.envois.filter(
      (e) =>
        typeof e?.projet === 'string' && typeof e.carte === 'string' && Array.isArray(e.fichiers),
    );
  } catch {
    return []; // storage missing, refused or damaged
  }
}

const estCelui =
  ({ projet, carte }) =>
  (e) =>
    e.projet === projet && e.carte === carte;

// The sha256 of the file this project last sent to this board, or null.
// carte: serial number; without it, nothing is known.
export function lireEnvoi(ou, nom, stockage) {
  if (!ou.carte) return null;
  const fichiers = lireTout(stockage).find(estCelui(ou))?.fichiers ?? [];
  // /flash is FAT: the case of a name does not count.
  return fichiers.find((f) => f?.[0] === nom.toLowerCase())?.[1] ?? null;
}

export function retenirEnvoi(ou, nom, empreinte, stockage) {
  if (!ou.carte) return;
  const tous = lireTout(stockage);
  const cle = nom.toLowerCase();
  const avant = tous.find(estCelui(ou))?.fichiers ?? [];
  const fichiers = [...avant.filter((f) => f?.[0] !== cle), [cle, empreinte]];
  const autres = tous.filter((e) => !estCelui(ou)(e));
  const envois = [{ projet: ou.projet, carte: ou.carte, fichiers }, ...autres].slice(
    0,
    LIMITE_ENVOIS,
  );
  try {
    (stockage === undefined ? globalThis.localStorage : stockage).setItem(
      CLE_ENVOIS,
      JSON.stringify({ version: VERSION, envois }),
    );
  } catch {
    // Not remembered: the question will be asked.
  }
}

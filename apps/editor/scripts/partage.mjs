// The setting that turns the sharing service on in the editor
// (epinglage/partage.json). All four fields empty: the service is not open, the
// editor stays as it was (long link) and the information page is not built. The
// address filled: the other three must be too, otherwise the build fails and
// names the empty field.
import { readFileSync } from 'node:fs';

const CHAMPS = ['adresse', 'responsable', 'contact', 'joursJournaux'];
const FICHIER = new URL('../epinglage/partage.json', import.meta.url);

const vide = (valeur) => valeur === undefined || valeur === null || valeur === '';

// The address of the service is an origin: https, or http on localhost for the
// trials; no path (so no final slash), query, fragment nor credentials.
function adresseValide(adresse) {
  if (typeof adresse !== 'string' || /\s/.test(adresse)) return false;
  let url;
  try {
    url = new URL(adresse);
  } catch {
    return false;
  }
  const protocoleOk =
    url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === 'localhost');
  return protocoleOk && url.origin === adresse;
}

// Returns null (service not open) or { adresse, responsable, contact,
// joursJournaux }. Throws an error that names the field at fault.
export function lireReglagePartage(json, nom = 'partage.json') {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    throw new Error(`${nom}: must be an object with the fields ${CHAMPS.join(', ')}`);
  }
  const reglage = json;
  for (const champ of Object.keys(reglage)) {
    if (!CHAMPS.includes(champ)) throw new Error(`${nom}: unknown field ${champ}`);
  }
  for (const champ of CHAMPS) {
    if (!(champ in reglage)) throw new Error(`${nom}: missing field ${champ}`);
  }
  if (vide(reglage.adresse)) {
    const rempli = CHAMPS.filter((champ) => !vide(reglage[champ]));
    if (rempli.length > 0) {
      throw new Error(`${nom}: adresse is empty but ${rempli.join(', ')} is filled`);
    }
    return null;
  }
  if (!adresseValide(reglage.adresse)) {
    throw new Error(
      `${nom}: invalid adresse ${JSON.stringify(reglage.adresse)} ` +
        '(an https origin, or http://localhost, without final slash, path or credentials)',
    );
  }
  for (const champ of ['responsable', 'contact']) {
    const valeur = reglage[champ];
    if (typeof valeur !== 'string' || valeur.trim() === '') {
      throw new Error(`${nom}: ${champ} is empty while adresse is filled`);
    }
  }
  const { joursJournaux } = reglage;
  if (vide(joursJournaux)) {
    throw new Error(`${nom}: joursJournaux is empty while adresse is filled`);
  }
  if (!Number.isInteger(joursJournaux) || joursJournaux < 1 || joursJournaux > 365) {
    throw new Error(
      `${nom}: invalid joursJournaux ${JSON.stringify(joursJournaux)} (a whole number, 1 to 365)`,
    );
  }
  return Object.fromEntries(CHAMPS.map((champ) => [champ, reglage[champ]]));
}

// The pinned file, or the one named by PARTAGE_REGLAGE (the e2e trials). That
// variable must never reach a deployment: it warns, and it is refused in any
// GitHub workflow other than CI (whose Playwright run builds the second site).
export function lireReglagePartageFichier(env = process.env, avertir = console.warn) {
  const chemin = env.PARTAGE_REGLAGE || FICHIER;
  const nom = env.PARTAGE_REGLAGE ? String(chemin) : 'partage.json';
  if (env.PARTAGE_REGLAGE) {
    if (env.GITHUB_ACTIONS === 'true' && env.GITHUB_WORKFLOW !== 'CI') {
      throw new Error(
        `PARTAGE_REGLAGE is set in the workflow ${JSON.stringify(env.GITHUB_WORKFLOW)}: ` +
          'it is for the trials only, never for a deployment',
      );
    }
    avertir(
      `WARNING: PARTAGE_REGLAGE is set, the sharing setting comes from ${nom}, not from ` +
        'epinglage/partage.json. Never deploy this build.',
    );
  }
  let json;
  try {
    json = JSON.parse(readFileSync(chemin, 'utf8'));
  } catch (err) {
    throw new Error(`${nom}: unreadable (${err.message})`, { cause: err });
  }
  return lireReglagePartage(json, nom);
}

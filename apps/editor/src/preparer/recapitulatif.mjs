// The summary of a series of boards, as pure functions on the lines of
// serie.mjs: a CSV to download and a text to copy.
import { TEXTES } from '../textes/fr.mjs';
import { ETAPES } from './serie.mjs';

export const ENTETE_CSV = [
  'numero_serie',
  'daplink_avant',
  'daplink_apres',
  'pile_avant',
  'pile_apres',
  'micropython_avant',
  'micropython_apres',
  'revision_avant',
  'revision_apres',
  'pilotes_avant',
  'pilotes_apres',
  'resultat',
  'raison',
].join(';');

// A field containing ; " or a line break is quoted, its quotes doubled.
function champ(valeur) {
  const texte = valeur ?? '';
  return /[;"\r\n]/.test(texte) ? `"${texte.replaceAll('"', '""')}"` : texte;
}

// Separator ;, rows ended by CRLF (RFC 4180; spreadsheets read it well), no
// final line break. A missing version or reason is an empty field.
export function versCsv(cartes) {
  const lignes = cartes.map((c) =>
    [
      c.numeroSerie,
      c.avant?.daplink,
      c.apres?.daplink,
      c.avant?.pile,
      c.apres?.pile,
      c.avant?.micropython,
      c.apres?.micropython,
      c.avant?.revision,
      c.apres?.revision,
      c.avant?.pilotes,
      c.apres?.pilotes,
      c.resultat,
      c.raison,
    ]
      .map(champ)
      .join(';'),
  );
  return [ENTETE_CSV, ...lignes].join('\r\n');
}

// One version cell of the summary: « avant → après », « avant (inchangée) »,
// « avant → avant (réinstallée) » when its step installed the same version,
// « avant → ? » when the step was reached but nothing was read after it (a
// failure; MicroPython is erased by the radio stack step), « avant → — » when
// the board did not get to it. A board in progress: what was found so far.
export function celluleVersion(carte, cle) {
  const avant = carte.avant?.[cle] ?? TEXTES.versionInconnue;
  if (carte.resultat === null || carte.resultat === undefined) return avant;
  const apres = carte.apres?.[cle];
  // The drivers of a V1c, or kept in the firmware: nothing before nor after.
  if (apres === TEXTES.pilotesSansObjet) return apres;
  // A board prepared by an older editor, which had no such step.
  if (cle === 'pilotes' && !apres && !carte.avant?.pilotes && carte.etape !== 'pilotes') {
    return TEXTES.versionNonAtteinte;
  }
  if (apres) {
    if (apres !== carte.avant?.[cle]) return `${avant} → ${apres}`;
    return carte.installees?.includes(cle)
      ? TEXTES.versionReinstallee(avant)
      : TEXTES.versionInchangee(avant);
  }
  // A board that is ready went through them all.
  const etape = carte.resultat === 'prete' ? ETAPES.length : ETAPES.indexOf(carte.etape);
  const atteinte =
    etape >= 0 && (ETAPES.indexOf(cle) <= etape || (cle === 'micropython' && etape >= 1));
  return `${avant} → ${atteinte ? TEXTES.versionInconnue : TEXTES.versionNonAtteinte}`;
}

// The outcome of a board, as the summary shows it.
export function libelle({ resultat, raison, etape }) {
  const motif = raison || TEXTES.serieSansRaison;
  switch (resultat) {
    case 'prete':
      // Ready, with something to tell (its revision code).
      return raison ? TEXTES.seriePreteNote(raison) : TEXTES.seriePrete;
    case 'inachevee':
      return etape
        ? TEXTES.serieInachevee(TEXTES.serieEtapes[etape] ?? etape)
        : TEXTES.serieInacheveeSansEtape;
    case 'a-mettre-de-cote':
      return TEXTES.serieAMettreDeCote(motif);
    case 'echec':
      return TEXTES.serieEchec(motif);
    default:
      return TEXTES.serieEnCours;
  }
}

// One line per board, to copy, with its versions before → after:
// « A1 : prête (DAPLink 2026-11-29.5 (inchangée), pile radio 1.13.0 → 1.20.0,
// MicroPython v0.50.0 → v0.75.0) », each line ended by a line break.
export function versTexte(cartes) {
  return cartes
    .map((c) => {
      const versions = ETAPES.map(
        (cle) => `${TEXTES.recapVersions[cle]} ${celluleVersion(c, cle)}`,
      ).join(', ');
      return `${c.numeroSerie} : ${libelle(c)} (${versions})\n`;
    })
    .join('');
}

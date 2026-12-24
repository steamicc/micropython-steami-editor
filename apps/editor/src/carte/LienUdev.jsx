import { TEXTES } from '../textes/fr.mjs';

const URL_REGLES_UDEV = 'https://wiki.steami.cc/docs/software/preparer/linux-udev';

// The page that the message names when the system refuses the board. raison: etatCarte.raison.
export function LienUdev({ raison }) {
  if (raison !== 'acces-refuse') return null;
  return (
    <a href={URL_REGLES_UDEV} target="_blank" rel="noopener noreferrer">
      {TEXTES.reglesUdev}
    </a>
  );
}

// The board of the package, which only flashes the pinned firmware: its sha256
// is checked in the page before anything is erased. A school network filter, or
// a server that answers index.html for a missing file, gives a wrong file with
// a 200.
import { ErreurLecteur, telechargerFirmware } from '@steamicc/board-connection/carte-logique';
import { TEXTES } from '../textes/fr.mjs';

export async function empreinte(donnees) {
  const octets = new Uint8Array(await crypto.subtle.digest('SHA-256', donnees));
  return Array.from(octets, (o) => o.toString(16).padStart(2, '0')).join('');
}

// avantFlash(): the file is the right one, the board is about to be erased.
// surCoupure(): the flash started and did not finish, the board may be left
// without a valid firmware.
export function carteVerifiee(
  carte,
  { sha256, avantFlash = () => {}, surCoupure = () => {}, recuperer },
) {
  return Object.create(carte, {
    flasherFirmware: {
      async value(id, url) {
        const donnees = await telechargerFirmware(url, recuperer);
        // essayer() shows the message and ends the run.
        if ((await empreinte(donnees)) !== sha256) {
          throw new ErreurLecteur(TEXTES.firmwareAltere, 'empreinte');
        }
        const connectee = carte.etat.connectee;
        avantFlash();
        const reussi = await carte.flasherDonnees(id, donnees);
        if (!reussi && connectee) surCoupure();
        return reussi;
      },
    },
  });
}

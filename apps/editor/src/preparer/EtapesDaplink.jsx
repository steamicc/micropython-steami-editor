// Guided update of the DAPLink: the browser cannot flash it, the teacher copies
// the file served by the site on its MAINTENANCE drive. Ported from the wiki
// (src/components/EssayerExemple/EtapesDaplink.js), without « Plus tard »: a
// board whose DAPLink is not the pinned one goes no further. The focus comes
// here when the steps show, so that they are read.
import { useEffect, useRef } from 'react';
import { texteMiseAJourDaplink } from '@steamicc/board-connection/micropython-logique';
import { TEXTES } from '../textes/fr.mjs';

const NOM_FIRMWARE_DAPLINK = 'stm32f103xb_steami32_if_crc.bin';
export const URL_FIRMWARE_DAPLINK = `${import.meta.env.BASE_URL}daplink/firmware.bin`;

export function EtapesDaplink({ release, onReconnecter, reconnexionPossible }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div
      ref={ref}
      className="etapes-daplink"
      role="group"
      aria-label={TEXTES.daplinkTitre}
      tabIndex={-1}
    >
      <p>{texteMiseAJourDaplink(release)}</p>
      <ol>
        <li>
          <a href={URL_FIRMWARE_DAPLINK} download={NOM_FIRMWARE_DAPLINK}>
            {TEXTES.daplinkTelecharger}
          </a>
          {TEXTES.daplinkFichierArrive(NOM_FIRMWARE_DAPLINK)}
        </li>
        <li>{TEXTES.daplinkMaintenance}</li>
        <li>{TEXTES.daplinkCopier}</li>
        <li>{TEXTES.daplinkReconnecter}</li>
      </ol>
      <p>{TEXTES.daplinkSansMaintenance}</p>
      <p className="preparer-note">{TEXTES.daplinkAutreCarte}</p>
      <button
        type="button"
        className="bouton bouton-principal"
        onClick={onReconnecter}
        disabled={!reconnexionPossible}
      >
        {TEXTES.reconnecterCarte}
      </button>
    </div>
  );
}

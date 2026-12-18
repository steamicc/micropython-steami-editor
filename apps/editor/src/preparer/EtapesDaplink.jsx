// Guided update of the DAPLink: the browser cannot flash it, the teacher copies
// the file served by the site on its MAINTENANCE drive. The steps come from
// the package (etapes-daplink), as on the wiki, without « Plus tard »: a board
// whose DAPLink is not the pinned one goes no further. The focus comes here
// when the steps show, so that they are read.
import { useEffect, useRef } from 'react';
import { NOM_FIRMWARE_DAPLINK, etapesDaplink } from '@steamicc/board-connection/etapes-daplink';
import { texteMiseAJourDaplink } from '@steamicc/board-connection/micropython-logique';
import { TEXTES } from '../textes/fr.mjs';

export const URL_FIRMWARE_DAPLINK = `${import.meta.env.BASE_URL}daplink/firmware.bin`;

const ETAPES = etapesDaplink({ derniereEtape: TEXTES.daplinkReconnecter });

// The pieces of one text of the package.
function Morceaux({ morceaux }) {
  return morceaux.map((m, i) => {
    if (m.fort) return <strong key={i}>{m.fort}</strong>;
    if (m.code) return <code key={i}>{m.code}</code>;
    if (m.lien === 'firmware') {
      return (
        <a key={i} href={URL_FIRMWARE_DAPLINK} download={NOM_FIRMWARE_DAPLINK}>
          {m.texte}
        </a>
      );
    }
    return m.texte;
  });
}

export function EtapesDaplink({ release, onReconnecter, reconnexionPossible }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div ref={ref} className="etapes-daplink" role="group" aria-label={ETAPES.titre} tabIndex={-1}>
      <p>{texteMiseAJourDaplink(release)}</p>
      <ol>
        {ETAPES.etapes.map((morceaux, i) => (
          <li key={i}>
            <Morceaux morceaux={morceaux} />
          </li>
        ))}
      </ol>
      <p>
        <Morceaux morceaux={ETAPES.recours} />
      </p>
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

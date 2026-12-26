// Mise à jour du DAPLink, guidée à la main : le DAPLink ne peut pas se
// flasher lui-même. Les étapes viennent du paquet @steamicc/board-connection
// (etapes-daplink), comme dans l'éditeur python.steami.cc. Partagée par
// « Essayer sur la carte » (EssayerMicroPython), « Téléverser »
// (EssayerExemple) et « Vérifier la pile radio » (PileRadio).
// Le focus y passe à l'affichage, comme pour une question, pour
// que les étapes soient lues.
//
// release : la release épinglée du DAPLink ; href : son firmware sur le wiki ;
// surPlusTard : appelé par « Plus tard » ; derniereEtape : ce qu'il faut
// faire une fois le DAPLink à jour (par défaut, relancer « Essayer sur la
// carte ») ; prendreFocus : faux pour un encart réaffiché sans action du
// lecteur (retour sur une page, l'état du DAPLink étant celui du module).
import React, { useEffect, useRef } from 'react';
import LienWiki from '../wiki/LienWiki.jsx';
import { NOM_FIRMWARE_DAPLINK, etapesDaplink } from '@steamicc/board-connection/etapes-daplink';
import { texteMiseAJourDaplink } from '@steamicc/board-connection/micropython-logique';
import styles from './styles.module.css';

const DERNIERE_ETAPE =
  "Cliquer de nouveau sur « Essayer sur la carte », puis choisir la carte si la fenêtre de connexion s'ouvre.";

const DEPANNAGE =
  '/docs/software/arduino/outils/codespace/depannage#le-bouton-redémarrer-la-carte-ne-fonctionne-pas';

// Les morceaux d'un texte du paquet (etapes-daplink), avec les liens du wiki.
function Morceaux({ morceaux, href }) {
  return morceaux.map((m, i) => {
    if ('fort' in m) return <strong key={i}>{m.fort}</strong>;
    if ('code' in m) return <code key={i}>{m.code}</code>;
    if (m.lien === 'firmware') {
      return (
        <a key={i} href={href} download={NOM_FIRMWARE_DAPLINK}>
          {m.texte}
        </a>
      );
    }
    if (m.lien === 'depannage') {
      return (
        <LienWiki key={i} to={DEPANNAGE}>
          {m.texte}
        </LienWiki>
      );
    }
    return <React.Fragment key={i}>{m.texte}</React.Fragment>;
  });
}

export default function EtapesDaplink({
  release,
  href,
  surPlusTard,
  derniereEtape = DERNIERE_ETAPE,
  prendreFocus = true,
}) {
  const ref = useRef(null);
  // Seulement au montage : la valeur de prendreFocus à l'affichage compte.
  const prendreFocusRef = useRef(prendreFocus);
  useEffect(() => {
    if (prendreFocusRef.current) ref.current?.focus();
  }, []);
  const etapes = etapesDaplink({ derniereEtape, depannage: true });
  return (
    <div ref={ref} className={styles.encart} role="group" aria-label={etapes.titre} tabIndex={-1}>
      <p>{texteMiseAJourDaplink(release)}</p>
      <ol className={styles.etapes}>
        {etapes.etapes.map((morceaux, i) => (
          <li key={i}>
            <Morceaux morceaux={morceaux} href={href} />
          </li>
        ))}
      </ol>
      <p>
        <Morceaux morceaux={etapes.recours} href={href} />
      </p>
      <button type="button" className={styles.boutonSecondaire} onClick={surPlusTard}>
        Plus tard
      </button>
    </div>
  );
}

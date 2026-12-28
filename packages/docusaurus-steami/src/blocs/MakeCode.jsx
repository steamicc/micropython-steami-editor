// Un programme de <Blocs> dans MakeCode : la même barre que sous un exemple Arduino (« Essayer sur
// la carte », état de la carte, console), avec la carte simulée de MakeCode et le lien qui ouvre le
// programme dans son éditeur. Le .hex est compilé par makecode.steami.cc, dans le navigateur.
import React, { useState } from 'react';
import BrowserOnly from '@docusaurus/BrowserOnly';
import { etatWebUSB } from '@steamicc/board-connection/carte-logique';
import { Controles } from '../essayer-exemple/index.jsx';
import BlocCode from '../essayer-exemple/BlocCode.jsx';
import communs from '../essayer-exemple/styles.module.css';
import liens from '../essayer-micropython/styles.module.css';
import {
  adresseSimulateur,
  cadrePossible,
  creerCompilateur,
  lienMakeCode,
  questionAvantEnvoi,
} from './makecode.mjs';
import { octetsDuHex } from './hex.mjs';
import styles from './styles.module.css';

const compiler = creerCompilateur();
// Le lecteur sait que MicroPython sera effacé : dit une fois par visite.
let remplacementDit = false;

function OuvrirDansMakeCode({ sample }) {
  return (
    <p className={liens.ouvrirDans}>
      Ouvrir dans{' '}
      <a
        href={lienMakeCode(sample)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Ouvrir dans MakeCode (nouvel onglet)"
      >
        MakeCode
      </a>
    </p>
  );
}

function Simulateur({ code }) {
  if (!cadrePossible()) {
    return (
      <p className={styles.note}>
        Ce navigateur n’affiche pas la carte simulée ici. Le lien « Ouvrir dans MakeCode » la
        montre.
      </p>
    );
  }
  return (
    <iframe
      // Une page isolée (« Simuler » en MicroPython) refuse sinon le cadre d'un autre site.
      ref={(cadre) => {
        if (!cadre || cadre.src) return;
        cadre.credentialless = true;
        cadre.src = adresseSimulateur(code);
      }}
      className={styles.simulateur}
      title="Carte simulée de MakeCode"
      allow="autoplay"
    />
  );
}

function Barre({ sample, code, confirmation, children }) {
  const [simulee, setSimulee] = useState(false);
  const [dit, setDit] = useState(remplacementDit);
  const pret = typeof code === 'string';
  const simuler = {
    bouton: (
      <button
        type="button"
        className={communs.bouton}
        disabled={!pret}
        aria-expanded={simulee}
        onClick={() => setSimulee(!simulee)}
      >
        {simulee ? 'Fermer la simulation' : 'Simuler'}
      </button>
    ),
    panneau: simulee && pret && <Simulateur code={code} />,
  };
  const lien = <OuvrirDansMakeCode sample={sample} />;
  if (etatWebUSB(navigator, window.top === window.self) !== 'ok') {
    return (
      <>
        <div className={communs.controles} data-pagefind-ignore>
          <div className={communs.boutons}>{simuler.bouton}</div>
          {lien}
          <p className={liens.sansWebUSB}>
            Pour envoyer ce programme à la carte, l’ouvrir dans MakeCode, cliquer sur{' '}
            <strong>Télécharger</strong> et copier le fichier sur le lecteur STEAMI (le bouton «
            Essayer sur la carte » demande Chrome ou Edge).
          </p>
        </div>
        {simuler.panneau}
        <BlocCode>{children}</BlocCode>
      </>
    );
  }
  return (
    <Controles
      id={`makecode/${sample}`}
      source="makecode"
      confirmation={questionAvantEnvoi(confirmation, dit)}
      obtenir={async () => octetsDuHex(await compiler(await codeOuErreur(code))).buffer}
      apresReponse={() => {
        remplacementDit = true;
        setDit(true);
      }}
      simuler={simuler}
      liens={lien}
    >
      {children}
    </Controles>
  );
}

async function codeOuErreur(code) {
  if (typeof code === 'string') return code;
  throw new Error('Le programme n’a pas pu être chargé. Recharger la page.');
}

/** code : null tant qu'il n'est pas chargé. children : les onglets et leurs panneaux. */
export default function MakeCode({ sample, code, confirmation, children }) {
  return (
    <div className={communs.exempleAvecCode}>
      <BrowserOnly fallback={<BlocCode>{children}</BlocCode>}>
        {() => (
          <Barre sample={sample} code={code} confirmation={confirmation}>
            {children}
          </Barre>
        )}
      </BrowserOnly>
    </div>
  );
}

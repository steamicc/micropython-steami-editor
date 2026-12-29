// Composant <TableauJacdac /> : les modules Jacdac branchés sur la carte et leurs valeurs en direct,
// quel que soit le programme qui tourne, s'il parle à ces modules. Lecture seule. Sans tel
// programme, il propose d'installer le programme universel de MakeCode.
import React, { useRef, useState } from 'react';
import BrowserOnly from '@docusaurus/BrowserOnly';
import useBaseUrl from '@docusaurus/useBaseUrl';
import { carte } from '@steamicc/board-connection/carte';
import { ErreurLecteur, etatWebUSB, statutCarte } from '@steamicc/board-connection/carte-logique';
import { octetsDuHex } from '../blocs/hex.mjs';
import Encart from '../essayer-exemple/Encart.jsx';
import { EtatCarte, Progression } from '../essayer-exemple/index.jsx';
import { URL_REGLES_UDEV } from '../essayer-exemple/logique.mjs';
import LienWiki from '../wiki/LienWiki.jsx';
import { PROGRAMME_UNIVERSEL, TEXTES as T, noteDe, peutInstaller } from './logique.mjs';
import { Annonce, Modules, Selecteur, useCarte, useVue } from './Modules.jsx';
import { useSuivi } from './suivi.mjs';
import communs from '../essayer-exemple/styles.module.css';
import styles from './styles.module.css';

const ID = 'tableau-jacdac';

async function telechargerProgramme(url) {
  let hex;
  try {
    const reponse = await fetch(url);
    if (!reponse.ok) throw new Error(String(reponse.status));
    hex = await reponse.text();
  } catch {
    throw new ErreurLecteur(T.telechargement);
  }
  return octetsDuHex(hex).buffer;
}

function Tableau() {
  const urlDapjs = useBaseUrl('/vendor/dapjs-2.3.0/dap.umd.js');
  const urlProgramme = useBaseUrl(PROGRAMME_UNIVERSEL);
  const etat = useCarte();
  const { connectee, occupee, erreur, raison, progression, dernierClic } = etat;
  const { modules, actif, muet } = useSuivi({ connectee, libre: !occupee });
  const [question, setQuestion] = useState(false);
  const [vue, choisirVue] = useVue();
  const boutonRef = useRef(null);

  const envoi = connectee && occupee;
  const proposer = peutInstaller({ connectee, actif }) && !occupee;

  function repondre(reponse) {
    setQuestion(false);
    boutonRef.current?.focus({ preventScroll: true });
    if (reponse === 'installer' && !carte.etat.occupee) {
      void carte.televerser(ID, () => telechargerProgramme(urlProgramme));
    }
  }

  return (
    <>
      <div className={styles.barre}>
        <button
          ref={boutonRef}
          type="button"
          className={connectee ? communs.boutonSecondaire : communs.bouton}
          disabled={occupee}
          onClick={() =>
            // Rien ici ne vient du port série : il reste aux autres logiciels.
            connectee ? carte.deconnecter() : carte.connecter(ID, urlDapjs, { serie: false })
          }
        >
          {connectee ? 'Déconnecter' : 'Connecter la carte'}
        </button>
        {proposer && !question && (
          <button type="button" className={communs.bouton} onClick={() => setQuestion(true)}>
            {T.installer}
          </button>
        )}
        <EtatCarte statut={statutCarte(etat, ID)} />
        {modules.length > 0 && <Selecteur vue={vue} choisir={choisirVue} />}
      </div>
      {proposer && question && (
        <Encart
          contenu={
            <>
              <p>
                <strong>{T.question}</strong>
              </p>
              <p>{T.effacement}</p>
            </>
          }
          boutons={[
            ['installer', 'Installer'],
            ['annuler', 'Annuler'],
          ]}
          ouverture={question}
          blocRef={boutonRef}
          surReponse={repondre}
        />
      )}
      {envoi && <Progression progression={progression} />}
      <div aria-live="polite">
        {!envoi && (
          <Annonce illustree={!connectee || (actif === true && !modules.length)} gris={connectee}>
            {noteDe({ connectee, actif, nombre: modules.length, muet })}
          </Annonce>
        )}
        {erreur && dernierClic === ID && <p className={communs.erreur}>{erreur}</p>}
        {erreur && raison === 'acces-refuse' && (
          <p>
            <LienWiki to={URL_REGLES_UDEV}>Linux : accès à la carte</LienWiki>
          </p>
        )}
      </div>
      <Modules modules={modules} actif={actif} vue={vue} />
    </>
  );
}

export default function TableauJacdac() {
  return (
    <section className={styles.tableau} aria-label={T.titre} data-pagefind-ignore>
      <BrowserOnly fallback={<Annonce illustree>{T.sansWebUSB}</Annonce>}>
        {() =>
          etatWebUSB(navigator, window.top === window.self) === 'ok' ? (
            <Tableau />
          ) : (
            <Annonce illustree>{T.sansWebUSB}</Annonce>
          )
        }
      </BrowserOnly>
    </section>
  );
}

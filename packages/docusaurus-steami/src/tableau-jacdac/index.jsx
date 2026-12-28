// Composant <TableauJacdac /> : les modules Jacdac branchés sur la carte et leurs valeurs en direct,
// quel que soit le programme qui tourne, s'il parle à ces modules. Lecture seule. Sans tel
// programme, il propose d'installer le programme universel de MakeCode.
import React, { useRef, useState, useSyncExternalStore } from 'react';
import BrowserOnly from '@docusaurus/BrowserOnly';
import useBaseUrl from '@docusaurus/useBaseUrl';
import { ETAT_INITIAL, carte } from '@steamicc/board-connection/carte';
import { ErreurLecteur, etatWebUSB, statutCarte } from '@steamicc/board-connection/carte-logique';
import { octetsDuHex } from '../blocs/hex.mjs';
import Encart from '../essayer-exemple/Encart.jsx';
import { EtatCarte, Progression } from '../essayer-exemple/index.jsx';
import { URL_REGLES_UDEV } from '../essayer-exemple/logique.mjs';
import LienWiki from '../wiki/LienWiki.jsx';
import { PROGRAMME_UNIVERSEL, TEXTES as T, insecable, noteDe, peutInstaller } from './logique.mjs';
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

function Service({ service: { nom, valeur, evenement } }) {
  return (
    <div className={styles.service}>
      <dt>{nom}</dt>
      <dd>
        <span className={valeur ? styles.valeur : styles.detail}>
          {valeur ? insecable(valeur.texte) : T.pasLu}
        </span>
        {valeur?.couleurs && (
          <span className={styles.couleurs} aria-hidden="true">
            {valeur.couleurs.map((couleur, i) => (
              <span key={i} style={{ background: couleur }} />
            ))}
          </span>
        )}
        {evenement && (
          // Une autre clé à chaque événement : il s'allume de nouveau.
          <span key={evenement.numero} className={styles.evenement}>
            {T.evenement(evenement.texte)}
          </span>
        )}
      </dd>
    </div>
  );
}

function Modules({ modules, actif }) {
  return (
    <ul className={styles.modules} data-arretes={actif ? undefined : ''}>
      {modules.map(({ id, court, services }) => (
        <li key={id} className={styles.module}>
          <dl>
            {services.map((service) => (
              <Service key={service.index} service={service} />
            ))}
          </dl>
          <p className={styles.detail}>{T.module(court)}</p>
        </li>
      ))}
    </ul>
  );
}

function Tableau() {
  const urlDapjs = useBaseUrl('/vendor/dapjs-2.3.0/dap.umd.js');
  const urlProgramme = useBaseUrl(PROGRAMME_UNIVERSEL);
  const etat = useSyncExternalStore(
    carte.abonner,
    () => carte.etat,
    () => ETAT_INITIAL,
  );
  const { connectee, occupee, erreur, raison, progression, dernierClic } = etat;
  const { modules, actif } = useSuivi({ connectee, libre: !occupee });
  const [question, setQuestion] = useState(false);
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
          onClick={() => (connectee ? carte.deconnecter() : carte.connecter(ID, urlDapjs))}
        >
          {connectee ? 'Déconnecter' : 'Connecter la carte'}
        </button>
        {proposer && !question && (
          <button type="button" className={communs.bouton} onClick={() => setQuestion(true)}>
            {T.installer}
          </button>
        )}
        <EtatCarte statut={statutCarte(etat, ID)} />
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
          <p className={styles.note}>{noteDe({ connectee, actif, nombre: modules.length })}</p>
        )}
        {erreur && dernierClic === ID && <p className={communs.erreur}>{erreur}</p>}
        {erreur && raison === 'acces-refuse' && (
          <p>
            <LienWiki to={URL_REGLES_UDEV}>Linux : accès à la carte</LienWiki>
          </p>
        )}
      </div>
      {modules.length > 0 && <Modules modules={modules} actif={actif} />}
    </>
  );
}

export default function TableauJacdac() {
  return (
    <section className={styles.tableau} aria-label={T.titre} data-pagefind-ignore>
      <BrowserOnly fallback={<p className={styles.note}>{T.sansWebUSB}</p>}>
        {() =>
          etatWebUSB(navigator, window.top === window.self) === 'ok' ? (
            <Tableau />
          ) : (
            <p className={styles.note}>{T.sansWebUSB}</p>
          )
        }
      </BrowserOnly>
    </section>
  );
}

// Composant <TableauJacdac /> : les modules Jacdac branchés sur la carte et leurs valeurs en direct,
// quel que soit le programme qui tourne, s'il parle à ces modules. Lecture seule. Sans tel
// programme, il propose d'installer le programme universel de MakeCode.
import React, { useEffect, useId, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import BrowserOnly from '@docusaurus/BrowserOnly';
import useBaseUrl from '@docusaurus/useBaseUrl';
import { ETAT_INITIAL, carte } from '@steamicc/board-connection/carte';
import { ErreurLecteur, etatWebUSB, statutCarte } from '@steamicc/board-connection/carte-logique';
import { octetsDuHex } from '../blocs/hex.mjs';
import Encart from '../essayer-exemple/Encart.jsx';
import { EtatCarte, Progression } from '../essayer-exemple/index.jsx';
import { URL_REGLES_UDEV } from '../essayer-exemple/logique.mjs';
import LienWiki from '../wiki/LienWiki.jsx';
import Courbe from './Courbe.jsx';
import Dessin from './Dessin.jsx';
import {
  PROGRAMME_UNIVERSEL,
  TEXTES as T,
  VUES,
  estLong,
  garderVue,
  insecable,
  noteDe,
  peutInstaller,
  vueGardee,
} from './logique.mjs';
import { cleDe, echelleDe, genreDe, mesureDe, seTrace } from './mesures.mjs';
import { historique, useSuivi } from './suivi.mjs';
import communs from '../essayer-exemple/styles.module.css';
import styles from './styles.module.css';

const ID = 'tableau-jacdac';
const ARC_EN_CIEL = [
  '#ff2a2a',
  '#ff8c00',
  '#ffd900',
  '#00b83a',
  '#00a3e0',
  '#3f3fff',
  '#a000e0',
  '#ff0090',
];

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

const AXES = ['x', 'y', 'z'];

// Un axe par bout de texte, avec la couleur de sa courbe ; les autres valeurs d'un seul tenant.
function Valeur({ service: { classe, valeur } }) {
  if (!valeur) return <span className={styles.detail}>{T.pasLu}</span>;
  const texte = insecable(valeur.texte);
  if (genreDe(classe) === 'accelerometre') {
    return (
      <span className={`${styles.valeur} ${styles.longue}`}>
        {texte.split(', ').map((axe, i) => (
          <React.Fragment key={AXES[i]}>
            {i > 0 && ' '}
            <span className={styles.axe} data-axe={AXES[i]}>
              {axe}
            </span>
          </React.Fragment>
        ))}
      </span>
    );
  }
  return (
    <span className={estLong(texte) ? `${styles.valeur} ${styles.longue}` : styles.valeur}>
      {texte}
    </span>
  );
}

const Evenement = ({ evenement }) =>
  evenement && (
    // Une autre clé à chaque événement : il s'allume de nouveau.
    <span key={evenement.numero} className={styles.evenement}>
      {T.evenement(evenement.texte)}
    </span>
  );

// Le servomoteur se dessine depuis le bout de sa course, que dit son échelle.
function DessinDe({ cle, service, className }) {
  const { classe, valeur } = service;
  const genre = genreDe(classe);
  let mesure = mesureDe(service);
  if (genre === 'servo' && mesure !== null) {
    mesure -= echelleDe(classe, [mesure, ...historique.points(cle).map(({ v }) => v)]).min;
  }
  return (
    <Dessin
      className={className}
      genre={genre}
      mesure={mesure}
      texte={valeur?.texte}
      gris={!valeur}
    />
  );
}

function Dessins({ modules }) {
  return modules.map((module) => (
    <li
      key={module.id}
      className={styles.module}
      data-large={module.services.length > 1 || undefined}
    >
      <dl className={styles.services}>
        {module.services.map((service) => (
          <div key={service.index} className={styles.service} data-lu={Boolean(service.valeur)}>
            <dt>
              <DessinDe cle={cleDe(module, service)} service={service} className={styles.scene} />
              <span className={styles.nom}>{service.nom}</span>
            </dt>
            <dd>
              <Valeur service={service} />
              <Evenement evenement={service.evenement} />
            </dd>
          </div>
        ))}
      </dl>
      <p className={styles.detail}>{T.module(module.court)}</p>
    </li>
  ));
}

const reduireMouvement = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Le temps passe même quand aucune valeur ne change.
function useHorloge(enMarche) {
  const [, avancer] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    if (!enMarche) return undefined;
    const minuterie = setInterval(
      () => {
        if (!document.hidden) avancer();
      },
      reduireMouvement() ? 1000 : 100,
    );
    return () => clearInterval(minuterie);
  }, [enMarche]);
}

function Rang({ module, service }) {
  const cle = cleDe(module, service);
  const { classe, nom, valeur, evenement } = service;
  let trace = null;
  let echelle = null;
  if (valeur && seTrace(classe)) {
    const points = historique.points(cle);
    echelle = echelleDe(
      classe,
      points.map(({ v }) => v),
    );
    trace = <Courbe points={points} echelle={echelle} />;
  } else if (valeur?.couleurs) {
    trace = (
      <span className={styles.couleurs} aria-hidden="true">
        {valeur.couleurs.map((couleur, i) => (
          <span key={i} style={{ background: couleur }} />
        ))}
      </span>
    );
  }
  return (
    <div className={styles.rang} data-sans-trace={trace ? undefined : ''}>
      <dt>
        <DessinDe cle={cle} service={service} className={styles.mini} />
        <span>
          {nom}
          <span className={styles.detail}>{T.module(module.court)}</span>
        </span>
      </dt>
      {trace && <dd className={styles.trace30s}>{trace}</dd>}
      <dd className={styles.lecture}>
        <Valeur service={service} />
        {echelle?.texte && <span className={styles.detail}>{echelle.texte}</span>}
        <Evenement evenement={evenement} />
      </dd>
    </div>
  );
}

function Courbes({ modules, actif }) {
  useHorloge(actif === true);
  return modules.map((module) => (
    <li key={module.id} className={styles.module}>
      <dl className={styles.rangs}>
        {module.services.map((service) => (
          <Rang key={service.index} module={module} service={service} />
        ))}
      </dl>
    </li>
  ));
}

function Selecteur({ vue, choisir }) {
  const nom = useId();
  return (
    <fieldset className={styles.vues}>
      <legend>{T.vues.titre}</legend>
      {VUES.map((v) => (
        <label key={v}>
          <input type="radio" name={nom} checked={v === vue} onChange={() => choisir(v)} />
          <span>{T.vues[v]}</span>
        </label>
      ))}
    </fieldset>
  );
}

const Accueil = ({ children, gris = false }) => (
  <div className={styles.accueil}>
    <div>
      <Dessin genre="curseur" mesure={60} gris={gris} />
      <Dessin genre="led" mesure={ARC_EN_CIEL} gris={gris} />
      <Dessin genre="servo" mesure={125} gris={gris} />
      <Dessin genre="sol" mesure={100} gris={gris} />
    </div>
    {children}
  </div>
);

function Annonce({ illustree, gris, children }) {
  const note = <p className={styles.note}>{children}</p>;
  return illustree ? <Accueil gris={gris}>{note}</Accueil> : note;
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
  const { modules, actif, muet } = useSuivi({ connectee, libre: !occupee });
  const [question, setQuestion] = useState(false);
  const [vue, setVue] = useState(() => vueGardee(() => window.localStorage));
  const boutonRef = useRef(null);

  const envoi = connectee && occupee;
  const proposer = peutInstaller({ connectee, actif }) && !occupee;

  function choisirVue(choisie) {
    setVue(choisie);
    garderVue(choisie, () => window.localStorage);
  }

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
      {modules.length > 0 && (
        <>
          <ul
            className={vue === 'courbes' ? styles.liste : styles.modules}
            data-arretes={actif ? undefined : ''}
          >
            {vue === 'courbes' ? (
              <Courbes modules={modules} actif={actif} />
            ) : (
              <Dessins modules={modules} />
            )}
          </ul>
          {vue === 'courbes' && (
            <p className={styles.temps}>
              {T.temps.map((texte) => (
                <span key={texte}>{texte}</span>
              ))}
            </p>
          )}
        </>
      )}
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

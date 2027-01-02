// Les modules Jacdac branchés sur la carte et leurs valeurs en direct, sans rien de Docusaurus : pour
// toute page React qui connecte la carte (carte.connecter). <TableauJacdac /> y ajoute la connexion
// et le programme universel.
import React, { useId, useState, useSyncExternalStore } from 'react';
import { ETAT_INITIAL, carte } from '@steamicc/board-connection/carte';
import Courbe from './Courbe.jsx';
import Dessin from './Dessin.jsx';
import { TEXTES as T, VUES, estLong, garderVue, insecable, noteDe, vueGardee } from './logique.mjs';
import { cleDe, echelleDe, genreDe, mesureDe, seTrace } from './mesures.mjs';
import { historique, useSuivi } from './suivi.mjs';
import styles from './styles.module.css';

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

// Une seule horloge partagée, écoutée uniquement par les courbes tracées : le temps passe
// même quand aucune valeur ne change, sans re-rendre toute la liste des modules.
const horloge = (() => {
  let tic = 0;
  let minuterie = null;
  const abonnes = new Set();
  const abonner = (fn) => {
    abonnes.add(fn);
    if (!minuterie) {
      minuterie = setInterval(
        () => {
          if (document.hidden) return;
          tic += 1;
          for (const ecouteur of [...abonnes]) ecouteur();
        },
        reduireMouvement() ? 1000 : 200,
      );
    }
    return () => {
      abonnes.delete(fn);
      if (!abonnes.size && minuterie) {
        clearInterval(minuterie);
        minuterie = null;
      }
    };
  };
  return { abonner, lire: () => tic };
})();

const SANS_ABONNEMENT = () => () => {};
const ZERO = () => 0;

function CourbeEnDirect({ cle, classe, actif }) {
  useSyncExternalStore(actif ? horloge.abonner : SANS_ABONNEMENT, horloge.lire, ZERO);
  const points = historique.points(cle);
  const echelle = echelleDe(
    classe,
    points.map(({ v }) => v),
  );
  return <Courbe points={points} echelle={echelle} />;
}

function Rang({ module, service, actif }) {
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
    trace = <CourbeEnDirect cle={cle} classe={classe} actif={actif === true} />;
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
  return modules.map((module) => (
    <li key={module.id} className={styles.module}>
      <dl className={styles.rangs}>
        {module.services.map((service) => (
          <Rang key={service.index} module={module} service={service} actif={actif} />
        ))}
      </dl>
    </li>
  ));
}

export function Selecteur({ vue, choisir }) {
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

export function Annonce({ illustree, gris, children }) {
  const note = <p className={styles.note}>{children}</p>;
  return illustree ? <Accueil gris={gris}>{note}</Accueil> : note;
}

/** L'état de la carte (carte.etat), suivi. */
export const useCarte = () =>
  useSyncExternalStore(
    carte.abonner,
    () => carte.etat,
    () => ETAT_INITIAL,
  );

/** [vue, choisir] : la vue de la dernière visite, puis celle que l'on choisit. */
export function useVue() {
  const [vue, setVue] = useState(() => vueGardee(() => window.localStorage));
  return [
    vue,
    (choisie) => {
      setVue(choisie);
      garderVue(choisie, () => window.localStorage);
    },
  ];
}

/** Les modules, dans la vue choisie. */
export function Modules({ modules, actif, vue }) {
  if (!modules.length) return null;
  return (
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
  );
}

/**
 * Tout l'affichage, pour une page qui connecte la carte elle-même. La carte n'est lue que tant qu'il
 * est monté : la lecture partage la liaison USB avec la console. textes : les phrases de l'hôte, à la
 * place de sansCarte, recherche, sansProgramme, aucunModule, arrete ou muet (logique.mjs).
 */
export default function ModulesJacdac({ textes }) {
  const { connectee, occupee } = useCarte();
  const { modules, actif, muet } = useSuivi({ connectee, libre: !occupee });
  const [vue, choisirVue] = useVue();
  return (
    <div className={styles.tableau} data-pagefind-ignore>
      {modules.length > 0 && (
        <div className={styles.barre}>
          <Selecteur vue={vue} choisir={choisirVue} />
        </div>
      )}
      <div aria-live="polite">
        <Annonce illustree={!connectee || (actif === true && !modules.length)} gris={connectee}>
          {noteDe({ connectee, actif, nombre: modules.length, muet }, textes)}
        </Annonce>
      </div>
      <Modules modules={modules} actif={actif} vue={vue} />
    </div>
  );
}

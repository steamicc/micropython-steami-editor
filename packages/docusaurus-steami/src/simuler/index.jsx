// « Simuler » : le programme du bloc dans une carte simulée, sans carte et sans quitter la page.
// La carte est une page construite par l'éditeur en ligne (bin/steami-recuperer-demo.sh), affichée
// dans un cadre entre la barre du bloc et le programme. Rien ne se charge avant le clic.
//
// Pour le composant du site qui montre le programme ; il place le bouton et le panneau :
//   const { ouverte, bouton, panneau } = useSimuler({ id, code, fichiers, simulation, … });
// Le bloc entier porte data-simuler={id}, et sa barre est son premier enfant. simulation : attribut
// posé par le greffon des blocs marqués `simuler` ; sans lui, ni bouton ni panneau.
import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import useBaseUrl from '@docusaurus/useBaseUrl';
import { useColorMode } from '@docusaurus/theme-common';
import { defilement, direProgramme, direTheme, lireMessage, lireSimulation } from './cadre.mjs';
import { FERMEE, creerSimulations } from './deroulement.mjs';
import styles from './styles.module.css';

const simulations = creerSimulations();
export const fermerSimulation = () => simulations.fermer();

// Sans réponse de la page de démo : elle n'est plus en ligne, ou le réseau est coupé.
const ATTENTE_CADRE_MS = 20000;

const sansBlocage = () => null;
const blocDe = (element) => element.closest('[data-simuler]');

// Montre le cadre en bougeant la page le moins possible. voulu : la place du bloc avant le
// rechargement, absente quand la page ne s'est pas rechargée.
function montrer(cadre, voulu) {
  const bloc = blocDe(cadre);
  const barre = bloc.firstElementChild;
  const { top: haut } = bloc.getBoundingClientRect();
  const { top, height: hauteur } = cadre.getBoundingClientRect();
  const site = document.querySelector('.navbar')?.getBoundingClientRect().bottom ?? 0;
  const collee = window.getComputedStyle(barre).position === 'sticky' ? barre.offsetHeight : 0;
  window.scrollBy({
    top: defilement({
      ...{ haut, voulu: voulu ?? haut, debut: top - haut, hauteur },
      ...{ fenetre: window.innerHeight, libre: site + collee },
    }),
    behavior: 'instant',
  });
}

function Cadre({ id, version, code, fichiers, simulation, haut }) {
  const zoneRef = useRef(null);
  const cadreRef = useRef(null);
  const [prete, setPrete] = useState(false);
  const { colorMode } = useColorMode();
  const themeRef = useRef(colorMode);
  const adresse = useBaseUrl(`/demo/${version.replaceAll('.', '-')}/`);

  // Le clavier quitte aussitôt le bouton, devenu « Fermer » : Espace, qui vaut MENU sur la carte,
  // refermerait la démo.
  useLayoutEffect(() => {
    montrer(zoneRef.current, haut);
    zoneRef.current.focus({ preventScroll: true });
  }, [haut]);

  useEffect(() => {
    const envoyer = (message) =>
      cadreRef.current.contentWindow.postMessage(message, window.location.origin);
    const attente = setTimeout(() => simulations.echouer(id, 'chargement'), ATTENTE_CADRE_MS);
    const surMessage = (evenement) => {
      const cadre = cadreRef.current?.contentWindow;
      const message = lireMessage(evenement, { cadre, location: window.location });
      if (!message) return;
      clearTimeout(attente);
      if (message.type === 'echec') {
        simulations.echouer(id, message.code);
        return;
      }
      // Le lecteur a pu partir ailleurs dans la page pendant le chargement.
      const clavier = zoneRef.current.contains(document.activeElement);
      const theme = themeRef.current;
      envoyer(direProgramme({ id, code, fichiers, simulation, theme, clavier }));
      setPrete(true);
    };
    window.addEventListener('message', surMessage);
    return () => {
      clearTimeout(attente);
      window.removeEventListener('message', surMessage);
    };
    // Le programme d'un bloc ne change pas : id suffit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    themeRef.current = colorMode;
    if (!prete) return;
    cadreRef.current.contentWindow.postMessage(direTheme(colorMode), window.location.origin);
  }, [colorMode, prete]);

  // Avant que la carte n'ait le clavier : ces touches ne font pas défiler la page du site.
  const retenirTouches = (evenement) => {
    if (evenement.key === ' ' || evenement.key.startsWith('Arrow')) evenement.preventDefault();
  };

  return (
    <div
      ref={zoneRef}
      className={styles.zone}
      style={{ '--capteurs': simulation.lecture.capteurs.length }}
      role="group"
      aria-label="Simulateur"
      tabIndex={-1}
      onKeyDown={retenirTouches}
    >
      {!prete && (
        <p className={styles.attente} role="status">
          Chargement du simulateur…
        </p>
      )}
      <iframe
        ref={cadreRef}
        className={styles.cadre}
        // Invisible jusque-là : il aurait un instant les couleurs du système, pas celles du site.
        data-prete={prete ? 'oui' : 'non'}
        src={adresse}
        title="Carte STeaMi simulée"
      />
    </div>
  );
}

// Un dessin, pas le caractère ▶ : les téléphones en font un emoji.
const Lecture = () => (
  <svg className={styles.lecture} viewBox="0 0 10 10" aria-hidden="true">
    <path d="M1 0.5 9.5 5 1 9.5z" fill="currentColor" />
  </svg>
);

function Message({ etat, classes, reessayer }) {
  if (etat.phase === 'preparation') return <p>Préparation du simulateur…</p>;
  switch (etat.probleme) {
    case 'carte':
      return (
        <p>
          Une carte est connectée à cette page. Cliquer sur «&nbsp;Déconnecter&nbsp;», puis sur
          «&nbsp;Simuler&nbsp;».
        </p>
      );
    case 'cadre':
      return (
        <p>
          <a href={window.location.href} target="_blank" rel="noopener noreferrer">
            Ouvrir cette page dans un onglet
          </a>{' '}
          pour lancer le simulateur.
        </p>
      );
    case 'refusee':
      return <p>Le simulateur ne peut pas s'ouvrir dans ce navigateur.</p>;
    default:
      return (
        <p className={styles.echec}>
          Le simulateur ne s'est pas chargé.
          <button type="button" className={classes.boutonSecondaire} onClick={reessayer}>
            Réessayer
          </button>
        </p>
      );
  }
}

// version : celle de la carte simulée (demo.json du site), qui dit son adresse.
// classes : celles de la barre du site, { bouton, boutonSecondaire, details, detailsVide, messages }.
// blocage, occupee, connectee : état de la vraie carte, quand le bloc peut en utiliser une.
// blocage() est relu au moment d'agir (deroulement.mjs).
export default function useSimuler({
  id,
  code,
  fichiers,
  simulation: texte,
  version,
  classes,
  blocage = sansBlocage,
  occupee = false,
  connectee = false,
}) {
  const boutonRef = useRef(null);
  const etat = useSyncExternalStore(
    simulations.abonner,
    () => simulations.etat,
    () => FERMEE,
  );
  const simulation = lireSimulation(texte);
  const possible = simulation !== null;
  const phase = etat.id === id ? etat.phase : undefined;
  const ouverte = phase === 'ouverte';

  // Au retour du rechargement demandé par un clic sur ce bloc ; et fermer la démo en le quittant.
  useEffect(() => {
    if (!possible) return undefined;
    simulations.arriver(id);
    return () => simulations.fermer(id);
  }, [id, possible]);

  // Le cadre a disparu sur un échec, avec le clavier s'il l'avait.
  const avantRef = useRef(phase);
  useEffect(() => {
    const avant = avantRef.current;
    avantRef.current = phase;
    if (avant !== 'ouverte' || phase !== 'probleme') return;
    if (document.activeElement === document.body) boutonRef.current?.focus({ preventScroll: true });
  }, [phase]);

  if (!possible) return { ouverte, bouton: null, panneau: null };

  const demande = {
    ...{ id, blocage },
    haut: () => blocDe(boutonRef.current).getBoundingClientRect().top,
  };
  const surClic = (evenement) => {
    // Le second clic d'un double-clic tomberait sur « Fermer ».
    if (evenement.detail > 1) return;
    if (!ouverte) {
      void simulations.demander(demande);
      return;
    }
    simulations.fermer(id);
    // Safari ne donne pas le clavier à un bouton cliqué.
    boutonRef.current.focus({ preventScroll: true });
  };
  // La carte a été déconnectée depuis : la phrase n'a plus lieu d'être.
  const aDire = phase && !ouverte && !(etat.probleme === 'carte' && !connectee);

  return {
    ouverte,
    bouton: (
      <button
        ref={boutonRef}
        type="button"
        className={ouverte ? classes.boutonSecondaire : classes.bouton}
        // Libellé court : la barre, à la ligne sur un téléphone, ne change pas de hauteur.
        aria-label={ouverte ? 'Fermer le simulateur' : undefined}
        disabled={occupee && !ouverte}
        onClick={surClic}
      >
        {ouverte ? (
          'Fermer'
        ) : (
          <>
            <Lecture />
            Simuler
          </>
        )}
      </button>
    ),
    panneau: (
      <>
        <div className={aDire ? classes.details : classes.detailsVide}>
          <div className={`${classes.messages} ${styles.messages}`} aria-live="polite">
            {aDire && (
              <Message
                etat={etat}
                classes={classes}
                reessayer={() => void simulations.reessayer(demande)}
              />
            )}
          </div>
        </div>
        {ouverte && <Cadre {...{ id, version, code, fichiers, simulation }} haut={etat.haut} />}
      </>
    ),
  };
}

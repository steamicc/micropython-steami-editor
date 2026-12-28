// <Blocs sample="carte/version" alt="…" /> : le programme d'un sample de
// micropython-steami-sample en blocs, dans l'éditeur choisi par le lecteur :
// - Vittascience : image static/blocs/carte__version.svg et code MicroPython régénéré, dans le cadre
//   d'EssayerMicroPython (« Essayer sur la carte », liens vers Vittascience et STeaMi Python) ;
// - MakeCode, si le programme y existe : image et code JavaScript de static/blocs/makecode/, dans le
//   cadre de MakeCode.jsx.
// Le choix vaut pour toutes les pages (makecode.mjs). confirmation="…" (facultatif) : ce que le
// programme modifie durablement, demandé avant de le lancer. Données : manifestes et codes publiés
// par greffon/blocs.cjs ; un sample absent du manifeste fait échouer le build.
import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import CodeBlock from '@theme/CodeBlock';
import useBaseUrl from '@docusaurus/useBaseUrl';
import { usePluginData } from '@docusaurus/useGlobalData';
import EssayerMicroPython from '../essayer-micropython/index.jsx';
import MakeCode from './MakeCode.jsx';
import {
  ONGLETS,
  entreeDuManifeste,
  fichierBlocs,
  ongletInitial,
  proprietesEssai,
} from './logique.mjs';
import { EDITEURS, creerChoix } from './makecode.mjs';
import styles from './styles.module.css';

const choix = creerChoix();

// Au rendu serveur, l'effet de mise en page n'existe pas.
const useEffetVisible = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// Le code JavaScript d'un programme, lu quand le lecteur choisit MakeCode : null en attendant,
// false s'il n'a pas pu être lu.
function useCodeMakeCode(adresse, voulu) {
  const [code, setCode] = useState(null);
  useEffect(() => {
    if (!voulu) return undefined;
    let quitte = false;
    fetch(adresse)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then(
        (texte) => quitte || setCode(texte),
        () => quitte || setCode(false),
      );
    return () => {
      quitte = true;
    };
  }, [adresse, voulu]);
  return code;
}

function Selecteur({ nom, boutons, choisi, surChoix, classe, attributs }) {
  return (
    <div className={`${styles.onglets} ${classe ?? ''}`} aria-label={nom} {...attributs?.liste}>
      {boutons.map(({ id, libelle }) => (
        <button
          key={id}
          type="button"
          className={`${styles.onglet} ${choisi === id ? styles.actif : ''}`}
          onClick={(evenement) => surChoix(id, evenement)}
          {...attributs?.bouton(id)}
        >
          {libelle}
        </button>
      ))}
    </div>
  );
}

export default function Blocs({ sample, alt, confirmation }) {
  const donnees = usePluginData('wiki-blocs');
  const { code } = entreeDuManifeste(donnees, sample);
  if (!alt) {
    throw new Error(`<Blocs sample="${sample}"> : l'attribut alt est obligatoire.`);
  }
  const editeur = useSyncExternalStore(
    choix.abonner,
    () => choix.editeur,
    () => 'vittascience',
  );
  const taille = donnees.makecode?.[sample];
  const makecode = Boolean(taille) && editeur === 'makecode';
  const fichier = fichierBlocs(sample);
  const image = useBaseUrl(`/blocs/${makecode ? 'makecode/' : ''}${fichier}.svg`);
  const codeMakeCode = useCodeMakeCode(useBaseUrl(`/blocs/makecode/${fichier}.ts`), makecode);
  const [onglet, setOnglet] = useState('blocs');
  useEffect(() => {
    // Au montage : le rendu serveur ne connaît pas le fragment de l'adresse.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOnglet(ongletInitial(window.location.hash));
  }, []);

  // Changer d'éditeur change le cadre : le bouton cliqué est refait. Il garde le focus et sa place à
  // l'écran, même si les programmes au-dessus n'ont plus la même hauteur.
  const corpsRef = useRef(null);
  const cliqueRef = useRef(null);
  useEffetVisible(() => {
    if (cliqueRef.current === null) return;
    const bouton = corpsRef.current?.querySelector(`[data-editeur="${editeur}"]`);
    if (!bouton) return;
    bouton.focus({ preventScroll: true });
    window.scrollBy({
      top: bouton.getBoundingClientRect().top - cliqueRef.current,
      behavior: 'instant',
    });
    cliqueRef.current = null;
  }, [editeur]);

  const id = (nom, role) => `blocs-${fichier}-${role}-${nom}`;
  const libelleCode = makecode ? 'JavaScript' : 'MicroPython';
  // Le cadre, la barre de commandes et tout le comportement de la carte viennent du cadre ; ici,
  // seulement le corps : sélecteurs et panneaux. « Essayer » lance le même programme, quel que soit
  // l'onglet affiché.
  const corps = (
    <div className={styles.corps} ref={corpsRef}>
      <div className={styles.choix}>
        <Selecteur
          nom="Affichage du programme"
          boutons={ONGLETS.map((nom) => ({
            id: nom,
            libelle: nom === 'blocs' ? 'Blocs' : libelleCode,
          }))}
          choisi={onglet}
          surChoix={setOnglet}
          attributs={{
            liste: { role: 'tablist' },
            bouton: (nom) => ({
              role: 'tab',
              id: id(nom, 'onglet'),
              'aria-selected': onglet === nom,
              'aria-controls': id(nom, 'panneau'),
            }),
          }}
        />
        {taille && (
          <Selecteur
            nom="Éditeur de blocs"
            boutons={EDITEURS}
            choisi={editeur}
            surChoix={(voulu, evenement) => {
              if (voulu === editeur) return;
              cliqueRef.current = evenement.currentTarget.getBoundingClientRect().top;
              choix.choisir(voulu);
            }}
            attributs={{
              liste: { role: 'group' },
              bouton: (nom) => ({ 'aria-pressed': editeur === nom, 'data-editeur': nom }),
            }}
          />
        )}
      </div>
      {!taille && editeur === 'makecode' && (
        <p className={styles.note}>Ce programme n’existe pas dans MakeCode : voici Vittascience.</p>
      )}
      <div
        role="tabpanel"
        id={id('blocs', 'panneau')}
        aria-labelledby={id('blocs', 'onglet')}
        hidden={onglet !== 'blocs'}
        className={styles.panneauImage}
      >
        <img
          // Une autre image, pas la même qui change de taille.
          key={image}
          className={styles.image}
          src={image}
          alt={alt}
          width={makecode ? taille.largeur : undefined}
          height={makecode ? taille.hauteur : undefined}
        />
      </div>
      <div
        role="tabpanel"
        id={id('micropython', 'panneau')}
        aria-labelledby={id('micropython', 'onglet')}
        hidden={onglet !== 'micropython'}
        className={styles.panneauCode}
      >
        {makecode && typeof codeMakeCode !== 'string' ? (
          <p className={styles.note} aria-live="polite">
            {codeMakeCode === false
              ? 'Le programme n’a pas pu être chargé. Recharger la page.'
              : 'Chargement du programme…'}
          </p>
        ) : (
          <CodeBlock language={makecode ? 'typescript' : 'python'}>
            {makecode ? codeMakeCode : code}
          </CodeBlock>
        )}
      </div>
    </div>
  );
  if (makecode) {
    return (
      <MakeCode sample={sample} code={codeMakeCode} confirmation={confirmation}>
        {corps}
      </MakeCode>
    );
  }
  return (
    <EssayerMicroPython {...proprietesEssai(sample, code, confirmation)}>
      {corps}
    </EssayerMicroPython>
  );
}

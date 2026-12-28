// Ce qu'une page dit pour un éditeur de blocs ou pour l'autre, selon le choix fait au-dessus des
// programmes (<Blocs>) :
// - <Selon vittascience="attendre 1 seconde" makecode="pause 1000 ms" /> : le nom d'un bloc, en gras,
//   dans une phrase ;
// - <Vittascience>…</Vittascience>, <MakeCode>…</MakeCode> : des paragraphes, une liste, une image.
//   Pas de titre dedans : le sommaire de la page le montrerait toujours ;
// - <ChoixEditeur /> : les boutons du choix, pour une page qui n'a pas de programme.
// Les deux versions sont dans la page, l'autre est cachée : la recherche du site trouve les deux.
import React from 'react';
import Selecteur from '../blocs/Selecteur.jsx';
import { EDITEURS } from '../blocs/makecode.mjs';
import { choix, useEditeur } from '../blocs/editeur.mjs';
import styles from './styles.module.css';

export function Selon({ vittascience, makecode }) {
  if (!vittascience || !makecode) {
    throw new Error('<Selon> : les attributs vittascience et makecode sont obligatoires.');
  }
  const editeur = useEditeur();
  return (
    <>
      <strong hidden={editeur !== 'vittascience'}>{vittascience}</strong>
      <strong hidden={editeur !== 'makecode'}>{makecode}</strong>
    </>
  );
}

export function Vittascience({ children }) {
  return <div hidden={useEditeur() !== 'vittascience'}>{children}</div>;
}

export function MakeCode({ children }) {
  return <div hidden={useEditeur() !== 'makecode'}>{children}</div>;
}

export function ChoixEditeur() {
  const editeur = useEditeur();
  return (
    <div className={styles.seul}>
      <Selecteur
        nom="Éditeur de blocs"
        boutons={EDITEURS}
        choisi={editeur}
        surChoix={choix.choisir}
        attributs={{
          liste: { role: 'group' },
          bouton: (nom) => ({ 'aria-pressed': editeur === nom }),
        }}
      />
    </div>
  );
}

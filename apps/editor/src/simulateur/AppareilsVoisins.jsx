import { useEffect, useId } from 'react';
import { TEXTES_SIMULATEUR as TEXTES } from '../textes/simulateur.fr.mjs';
import { Connectee, Distance } from './extensions/Appareil.jsx';
import { BlocAppareils } from './extensions/BlocAppareils.jsx';
import { lieuDe } from './extensions/catalogue.mjs';
import { useRadioUtilisee } from './useVoisinsVisibles.js';

const V = TEXTES.simulateurVoisins;

// The board of another tab.
function Carte({ voisin, simulateur }) {
  const idEtat = useId();
  return (
    <li className="simu-reglage">
      <Distance voisin={voisin} nom={voisin.nom} simulateur={simulateur} idEtat={idEtat}>
        {voisin.connectee && <Connectee id={idEtat} />}
      </Distance>
    </li>
  );
}

// The neighbours that the radio of the board hears: the boards of the other tabs, and the
// devices that the pupil adds, those that are under « Modules Jacdac » apart (PanneauModules.jsx).
// visible: useVoisinsVisibles().
export function AppareilsVoisins({ simulateur, programme, visible }) {
  const fichiers = programme?.fichiers;
  useEffect(() => {
    if (fichiers) simulateur.lireProgramme(fichiers);
  }, [simulateur, fichiers]);

  const radio = useRadioUtilisee(simulateur, programme);
  const { appareils, voisins } = simulateur;
  const cartes = voisins.filter((v) => !appareils.some((a) => a.adresse === v.adresse));
  const jacdac = Boolean(programme?.jacdac);
  const ici = appareils.filter((a) => lieuDe(a, { jacdac, radio }) === 'voisins');
  // One that is under « Modules Jacdac », and that the board hears.
  const ailleurs = appareils.some((a) => a.adresse && !ici.includes(a));
  return (
    <BlocAppareils
      place="voisins"
      titre={V.titre}
      ajouter={V.ajouter.nom}
      vide={ailleurs ? V.aucunAutre : V.aucun}
      appareils={ici}
      simulateur={simulateur}
      programme={programme}
      visible={visible}
    >
      {cartes.map((voisin) => (
        <Carte key={voisin.adresse} voisin={voisin} simulateur={simulateur} />
      ))}
    </BlocAppareils>
  );
}

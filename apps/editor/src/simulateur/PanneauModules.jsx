import { TEXTES_SIMULATEUR as TEXTES } from '../textes/simulateur.fr.mjs';
import { BlocAppareils } from './extensions/BlocAppareils.jsx';

const J = TEXTES.simulateurJacdac;

// « Modules Jacdac », with the modules that extensions bring: given by the editor to Reglages.jsx,
// which gives it those of kit A, as <li> (children). visible: the program imports jacdac.
export function PanneauModules({ simulateur, programme, visible, children }) {
  return (
    <BlocAppareils
      place="jacdac"
      titre={J.titre}
      ajouter={J.ajouter.nom}
      simulateur={simulateur}
      programme={programme}
      visible={visible}
    >
      {children}
    </BlocAppareils>
  );
}

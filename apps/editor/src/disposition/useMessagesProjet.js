// What lasts under the header: the state of the project, and the advice of the first visit, wired
// to React.
import { useState } from 'react';
import { conseilDejaVu, marquerConseilVu } from '../projet/conseil.mjs';
import { fermesApres } from './messages.mjs';

// Gives { conflit, erreur, lectureSeule, conseil }, for premierMessage().
export function useMessagesProjet({ lectureSeule, etatEnregistrement, idProjet }) {
  const [conseilVisible, setConseilVisible] = useState(() => !conseilDejaVu());
  // A closed message about the project comes back when its cause comes back
  // (fermesApres), adjusted during the render that sees the cause change.
  const [fermes, setFermes] = useState({ lectureSeule: false, erreur: false });
  const causesActuelles = { lectureSeule, etatEnregistrement, idProjet };
  const [causes, setCauses] = useState(causesActuelles);
  if (Object.keys(causes).some((cle) => causes[cle] !== causesActuelles[cle])) {
    setCauses(causesActuelles);
    setFermes(fermesApres(fermes, causes, causesActuelles));
  }
  const fermer = (cle) => ({ fermer: () => setFermes((f) => ({ ...f, [cle]: true })) });
  return {
    // Settled by one of its two buttons only.
    conflit: etatEnregistrement === 'conflit' && {},
    erreur: etatEnregistrement === 'erreur' && !fermes.erreur && fermer('erreur'),
    lectureSeule: lectureSeule && !fermes.lectureSeule && fermer('lectureSeule'),
    conseil: conseilVisible && {
      fermer() {
        marquerConseilVu();
        setConseilVisible(false);
      },
    },
  };
}

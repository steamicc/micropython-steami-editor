import { useCallback } from 'react';
import { TEXTES_SIMULATEUR as TEXTES } from '../../textes/simulateur.fr.mjs';
import { Controles } from '../extensions/PanneauExtension.jsx';
import { useAppuis } from '../useAppuis.js';

const J = TEXTES.simulateurJacdac;

const estBouton = ({ type }) => type === 'bouton' || type === 'touche';

// The row of a module of kit A that the page describes: those of the engine are in Reglages.jsx.
// module: of modulesKitA.mjs, liste. children: its button to unplug it, on the line of the others.
export function ModuleKitA({ module, simulateur, children }) {
  const { cle, genre, nom, branche, identifie, panneau } = module;
  // By the controller: at a stop of the step by step, a press stays held.
  const appuyer = useCallback(() => simulateur.appuyerJacdac(cle), [simulateur, cle]);
  const relacher = useCallback(() => simulateur.relacherJacdac(cle), [simulateur, cle]);
  const { appuis } = useAppuis(appuyer, relacher);
  const { controles } = panneau;
  return (
    <li className="simu-module" data-identifie={identifie || undefined}>
      <p className="simu-module-nom">{branche ? nom : J.debranche(nom)}</p>
      <Controles
        controles={controles.filter((c) => !estBouton(c))}
        appareil={panneau}
        nommer={({ type }) =>
          type === 'curseur' ? { nom: J.curseurs[genre](nom) } : type === 'leds' ? { nom } : null
        }
      />
      <div className="simu-actions">
        <Controles
          controles={controles.filter(estBouton)}
          appareil={panneau}
          appuis={appuis}
          nommer={({ id }) => ({ dit: J[id].nom(nom) })}
        />
        {children}
      </div>
    </li>
  );
}

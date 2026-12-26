import { TEXTES_SIMULATEUR as TEXTES } from '../../textes/simulateur.fr.mjs';
import { Controles } from '../extensions/PanneauExtension.jsx';

const J = TEXTES.simulateurJacdac;

// The row of a module of kit A that the page describes: those of the engine are in Reglages.jsx.
// module: of modulesKitA.mjs, liste. children: its button to unplug it.
export function ModuleKitA({ module: { genre, nom, branche, identifie, panneau }, children }) {
  return (
    <li className="simu-module" data-identifie={identifie || undefined}>
      <p className="simu-module-nom">{branche ? nom : J.debranche(nom)}</p>
      <Controles
        controles={panneau.controles}
        appareil={panneau}
        nommer={() => ({ nom: J.curseurs[genre](nom) })}
      />
      <div className="simu-actions">{children}</div>
    </li>
  );
}

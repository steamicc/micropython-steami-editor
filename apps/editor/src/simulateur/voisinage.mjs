// What surrounds the simulated board: the air of the radio (air.mjs), with the boards of the other
// tabs, the devices that the pupil adds (appareils.mjs), how they come
// (extensions/extensions.mjs), and the Jacdac modules of the page (modulesExternes.mjs). Given to
// creerSimulateur() by a page that wants them: without it, the board is alone.
import { creerAir, hexDe } from './air.mjs';
import { creerAppareils } from './appareils.mjs';
import { creerExtensions } from './extensions/extensions.mjs';
import { creerModulesExternes } from './modulesExternes.mjs';

// ouvrirCanal(): a BroadcastChannel to the other tabs, a new one at each call; null without one:
// then null is given. extensions: what creerExtensions() needs of the page, and modules of
// creerAppareils() under Node. memoire, planifier, surChangement: those of the simulator.
export function creerVoisinage({
  ouvrirCanal,
  extensions: { modules, ...venues } = {},
  memoire,
  planifier,
  surChangement,
}) {
  const canal = ouvrirCanal();
  if (!canal) return null;
  const air = creerAir({ memoire, canal, surChangement });
  const appareils = creerAppareils({
    ...{ ouvrirCanal, modules, planifier, surChangement },
    carte: hexDe(memoire.adresse),
  });
  return {
    ...{ air, appareils },
    extensions: creerExtensions({ ...venues, appareils, surChangement }),
    externes: creerModulesExternes({ memoire, surChangement }),
  };
}

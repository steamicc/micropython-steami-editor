// The Jacdac modules of the page (modulesExternes.mjs) in the engine, on the line of the board:
// it reads the batches of the page and tells it what becomes of the registers. A module that has
// several ids is as many ones on the line, which hold the same registers.
//
// ligne: creerLigne() of ligneJacdac.mjs. memoire: the side of the engine. courrier: the messages to
// the page. maintenant(): ms. Without a module nor a batch, nothing is made nor sent.
//
// Every change is told at once: the program may never wait again (while True: pass), and what waits
// would never leave. The page groups them for the extensions (extensions/branchements/jacdac.mjs).
export function creerExternes({ ligne, memoire, courrier, maintenant }) {
  const modules = new Map(); // cle -> as etat() of the page gives it
  const surLaLigne = new Map(); // key on the line -> that of the module

  const clesDe = ({ cle, appareils }) => appareils.map((_, i) => `${cle}/${i}`);

  function retirer(cle) {
    const module = modules.get(cle);
    if (!module) return;
    for (const cleLigne of clesDe(module)) {
      ligne.retirer(cleLigne);
      surLaLigne.delete(cleLigne);
    }
    modules.delete(cle);
  }

  function poser(module) {
    retirer(module.cle);
    modules.set(module.cle, module);
    clesDe(module).forEach((cleLigne, i) => {
      surLaLigne.set(cleLigne, module.cle);
      ligne.poser({ ...module, ...module.appareils[i], cle: cleLigne });
    });
  }

  // sauf: the key on the line of the one that has it already.
  function changer(cle, service, code, octets, { duProgramme, sauf = null }) {
    const module = modules.get(cle);
    if (!module) return;
    for (const cleLigne of clesDe(module)) {
      if (cleLigne !== sauf) ligne.changer(cleLigne, service, code, octets);
    }
    courrier.jacdac({ cle, service, genre: 'registre', code, octets, duProgramme });
  }

  const DEMANDES = {
    poser: ({ module }) => poser(module),
    retirer: ({ cle }) => retirer(cle),
    registre: ({ cle, service, code, octets }) =>
      changer(cle, service, code, Uint8Array.from(octets), { duProgramme: false }),
    evenement({ cle, service, code, octets }, t) {
      const module = modules.get(cle);
      if (!module) return;
      for (const cleLigne of clesDe(module)) ligne.evenement(cleLigne, service, code, octets, t);
    },
  };

  return {
    // The state that the page gives when something starts: a module that did not start again
    // meanwhile goes on, and only takes its registers.
    accorder(etat) {
      ligne.avancer(maintenant());
      for (const cle of [...modules.keys()]) if (!etat.some((m) => m.cle === cle)) retirer(cle);
      for (const module of etat) {
        const la = modules.get(module.cle);
        if (la?.version !== module.version || la.branche !== module.branche) {
          poser(module);
          continue;
        }
        module.services.forEach(({ registres }, service) => {
          for (const [code, octets] of registres) {
            for (const cleLigne of clesDe(la)) ligne.changer(cleLigne, service, code, octets);
          }
        });
      }
    },
    // The board looks at the page. Whether it told an event, as that of a button.
    suivre() {
      const lots = memoire.lotsModules();
      let evenement = false;
      for (let i = 0; i < lots.length; i++) {
        // Before all that comes of it: the page knows in which order.
        courrier.place('modules');
        const t = maintenant();
        // Also what makes the line forget the frames that nobody reads.
        ligne.avancer(t);
        for (const demande of lots[i]) {
          DEMANDES[demande.genre](demande, t);
          evenement ||= demande.genre === 'evenement';
        }
      }
      return evenement;
    },

    // Those of the line (creerLigne()).
    surEcriture(cleLigne, service, code, octets) {
      const cle = surLaLigne.get(cleLigne);
      changer(cle, service, code, octets, { duProgramme: true, sauf: cleLigne });
    },
    surCommande(cleLigne, service, code, octets) {
      const cle = surLaLigne.get(cleLigne);
      courrier.jacdac({ cle, service, genre: 'commande', code, octets, duProgramme: true });
    },
    identifier(cleLigne) {
      courrier.jacdac({
        ...{ cle: surLaLigne.get(cleLigne), service: null, genre: 'identifier', code: 0x81 },
        ...{ octets: new Uint8Array(0), duProgramme: true },
      });
    },
  };
}

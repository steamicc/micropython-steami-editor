// The Jacdac modules of the page (modulesExternes.mjs) in the engine, on the line of the board:
// it reads the batches of the page and tells it what becomes of the registers. A module that has
// several ids is as many ones on the line, which hold the same registers.
//
// ligne: that of creerLigneJacdac(). memoire: the side of the engine. courrier: the messages to
// the page. maintenant(): ms. Without a module nor a batch, nothing is made nor sent.

// A register is told to the page once an image at most, but before a command and at the end.
const PERIODE_MS = 16;

export function creerExternes({ ligne, memoire, courrier, maintenant }) {
  const modules = new Map(); // cle -> as etat() of the page gives it
  const surLaLigne = new Map(); // key on the line -> that of the module
  // For each one, by the name of a register: those that changed since they were told, the last
  // written at the end; and when each one was told.
  const attentes = new Map(); // cle -> { aDire: Map, dits: Map }

  const clesDe = ({ cle, appareils }) => appareils.map((_, i) => `${cle}/${i}`);

  function retirer(cle) {
    const module = modules.get(cle);
    if (!module) return;
    for (const cleLigne of clesDe(module)) {
      ligne.retirer(cleLigne);
      surLaLigne.delete(cleLigne);
    }
    modules.delete(cle);
    attentes.delete(cle);
  }

  function poser(module) {
    retirer(module.cle);
    modules.set(module.cle, module);
    attentes.set(module.cle, { aDire: new Map(), dits: new Map() });
    clesDe(module).forEach((cleLigne, i) => {
      surLaLigne.set(cleLigne, module.cle);
      ligne.poser({ ...module, ...module.appareils[i], cle: cleLigne });
    });
  }

  // The registers of a module, in the order they were last written: one that was told too
  // recently keeps those after it.
  function dire({ aDire, dits }, tout) {
    if (aDire.size === 0) return;
    const t = maintenant();
    for (const [nom, registre] of aDire) {
      if (!tout && t - (dits.get(nom) ?? -Infinity) < PERIODE_MS) return;
      aDire.delete(nom);
      dits.set(nom, t);
      courrier.jacdac(registre);
    }
  }

  // sauf: the key on the line of the one that has it already.
  function changer(cle, service, code, octets, { duProgramme, sauf = null }) {
    const module = modules.get(cle);
    if (!module) return;
    for (const cleLigne of clesDe(module)) {
      if (cleLigne !== sauf) ligne.changer(cleLigne, service, code, octets);
    }
    const registre = { cle, service, genre: 'registre', code, octets, duProgramme };
    const { aDire } = attentes.get(cle);
    const nom = `${service} ${code}`;
    aDire.delete(nom);
    aDire.set(nom, registre);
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
    // The board looks at the page.
    suivre() {
      const lots = memoire.lotsModules();
      for (let i = 0; i < lots.length; i++) {
        // Before all that comes of it: the page knows in which order.
        courrier.place('modules');
        const t = maintenant();
        // Also what makes the line forget the frames that nobody reads.
        ligne.avancer(t);
        for (const demande of lots[i]) DEMANDES[demande.genre](demande, t);
      }
      if (attentes.size > 0) for (const attente of attentes.values()) dire(attente, false);
    },
    // When there is something to tell again, Infinity without anything.
    echeance() {
      let premiere = Infinity;
      if (attentes.size === 0) return premiere;
      for (const { aDire, dits } of attentes.values()) {
        if (aDire.size === 0) continue;
        // Told at least once: otherwise, it would not wait.
        const [nom] = aDire.keys();
        premiere = Math.min(premiere, dits.get(nom) + PERIODE_MS);
      }
      return premiere;
    },
    // All that was not told yet: what runs is over.
    rendre() {
      for (const attente of attentes.values()) dire(attente, true);
    },

    // Those of the line (creerLigneJacdac(), autres).
    surEcriture(cleLigne, service, code, octets) {
      const cle = surLaLigne.get(cleLigne);
      changer(cle, service, code, octets, { duProgramme: true, sauf: cleLigne });
      dire(attentes.get(cle), false);
    },
    surCommande(cleLigne, service, code, octets) {
      const cle = surLaLigne.get(cleLigne);
      // It may use what was written just before.
      dire(attentes.get(cle), true);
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

// The Jacdac modules of the page (modulesExternes.mjs) in the engine, on the line of the board:
// it reads the batches of the page and tells it what becomes of the registers. A module that has
// several ids is as many ones on the line, which hold the same registers.
//
// ligne: that of creerLigneJacdac(). memoire: the side of the engine. courrier: the messages to
// the page. maintenant(): ms. Without a module nor a batch, nothing is made nor sent.

// A register is told to the page once an image at most.
const PERIODE_MS = 16;

export function creerExternes({ ligne, memoire, courrier, maintenant }) {
  const modules = new Map(); // cle -> as etat() of the page gives it
  const surLaLigne = new Map(); // key on the line -> that of the module
  // The registers that changed since they were told, and when each one was: by the name of the
  // register.
  const aDire = new Map();
  const dits = new Map();

  const clesDe = ({ cle, appareils }) => appareils.map((_, i) => `${cle}/${i}`);

  function oublier(cle) {
    for (const table of [aDire, dits]) {
      for (const nom of table.keys()) if (nom.startsWith(`${cle} `)) table.delete(nom);
    }
  }

  function retirer(cle) {
    const module = modules.get(cle);
    if (!module) return;
    for (const cleLigne of clesDe(module)) {
      ligne.retirer(cleLigne);
      surLaLigne.delete(cleLigne);
    }
    modules.delete(cle);
    oublier(cle);
  }

  function poser(module) {
    retirer(module.cle);
    modules.set(module.cle, module);
    clesDe(module).forEach((cleLigne, i) => {
      surLaLigne.set(cleLigne, module.cle);
      ligne.poser({ ...module, ...module.appareils[i], cle: cleLigne });
    });
  }

  function dire(tout = false) {
    const t = maintenant();
    for (const [nom, registre] of aDire) {
      if (!tout && t - (dits.get(nom) ?? -Infinity) < PERIODE_MS) continue;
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
    aDire.set(`${cle} ${service} ${code}`, registre);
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
      if (aDire.size > 0) dire();
    },
    // When there is something to tell again, Infinity without anything.
    echeance() {
      let premiere = Infinity;
      if (aDire.size === 0) return premiere;
      for (const nom of aDire.keys()) premiere = Math.min(premiere, dits.get(nom) + PERIODE_MS);
      return premiere;
    },
    // All that was not told yet: what runs is over.
    rendre: () => dire(true),

    // Those of the line (creerLigneJacdac(), autres).
    surEcriture(cleLigne, service, code, octets) {
      const cle = surLaLigne.get(cleLigne);
      changer(cle, service, code, octets, { duProgramme: true, sauf: cleLigne });
      dire();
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

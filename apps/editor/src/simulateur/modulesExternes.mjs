// The Jacdac modules that the page plugs on the line of the simulated board: an extension, or a
// file of kitA/, describes one, changes it while the program runs, and hears what the program writes.
// The engine answers for them (puces/externes.mjs): the page is never on time.
//
// While something runs, the engine is the only judge: what the page asks for goes there in a
// batch, one at a time, and the copy of the page follows what the engine says, in its order.
// Meanwhile, the page keeps the last value of each register and the last events. When nothing
// runs, nothing is sent: the page changes its copy, which goes with the next program or line of
// the console (etat()). A module stays powered in between, as on the real board.
//
// What is asked for:
//   { genre: 'poser', module }  puts a module there, or starts it again, plugged again for one;
//                               module: see etat()
//   { genre: 'retirer', cle }   taken away or unplugged
//   { genre: 'registre' | 'evenement', cle, service, code, octets }
import {
  IDENTIFICATION_MS,
  PLACES_EXTERNES,
  appareilDuKit,
  appareilExterne,
} from './puces/jacdac.mjs';

// Of a module, of a service, and in bytes the payload of a frame.
export const LIMITES = Object.freeze({
  ...{ appareils: PLACES_EXTERNES, services: 8, registres: 40, octets: 236, numero: 0xfff },
});
const EVENEMENTS_MAX = 64;
const {
  services: SERVICES_MAX,
  registres: REGISTRES_MAX,
  octets: OCTETS_MAX,
  numero: NUMERO_MAX,
} = LIMITES;

const refuser = (raison) => {
  throw new Error(`jacdac: ${raison}`);
};

function verifierOctets({ length }) {
  if (length > OCTETS_MAX) refuser(`${length} bytes, ${OCTETS_MAX} bytes at most`);
}

function verifierServices(services) {
  if (services.length < 1 || services.length > SERVICES_MAX) {
    refuser(`${services.length} services, a module has 1 to ${SERVICES_MAX} services`);
  }
  for (const { registres } of services) {
    if (registres.length > REGISTRES_MAX) {
      refuser(`${registres.length} registers, ${REGISTRES_MAX} registers at most in a service`);
    }
    for (const [numero, octets] of registres) {
      if (!Number.isInteger(numero) || numero < 0 || numero > NUMERO_MAX) {
        refuser(`register ${numero}, a number up to ${NUMERO_MAX} is expected`);
      }
      verifierOctets(octets);
    }
  }
}

// services: those of a Module (puces/ligneJacdac.mjs) <-> the same, with a Map of registers.
const enTable = (services) =>
  services.map(({ classe, registres }) => ({
    classe,
    registres: new Map(
      registres.map(([numero, octets, ecriture]) => [
        numero,
        { octets: Uint8Array.from(octets), ecriture },
      ]),
    ),
  }));
const enListe = (services) =>
  services.map(({ classe, registres }) => ({
    classe,
    registres: [...registres].map(([numero, { octets, ecriture }]) => [numero, octets, ecriture]),
  }));

// memoire: creerMemoire(). surChangement(): liste changed.
export function creerModulesExternes({ memoire, surChangement = () => {} }) {
  const modules = new Map(); // cle -> module, in the order they came
  // The places kept for a device, whose module may not be there yet.
  const reserves = new Set();
  let numero = 1;
  let liste = Object.freeze([]);

  let marche = false; // something runs
  let enVol = null; // the batch that the engine has not read yet
  // What waits for the next one: a name -> what is asked for. One that comes again under the same
  // name keeps its place: a register is there before the event that follows it.
  const attente = new Map();
  let evenements = 0; // for their names
  let retenue = false; // what is asked for goes in one batch

  function publier() {
    liste = Object.freeze(
      [...modules.values()].map(({ cle, nom, branche, identifie }) =>
        Object.freeze({ cle, nom, branche, identifie }),
      ),
    );
    surChangement();
  }

  function deposer() {
    if (enVol || retenue || attente.size === 0) return;
    enVol = [...attente.values()];
    attente.clear();
    memoire.deposerModules(enVol);
  }

  const registreDe = (cle, service, code) =>
    modules.get(cle)?.copie[service]?.registres.get(code) ?? null;

  // The first time that this is said: plugged, or not.
  function direBranchement(m, oui, dire = m.surBranchement) {
    if (m.alimente === oui) return;
    m.alimente = oui;
    dire?.(oui);
  }

  // To the copy of the page, once the engine has read it, or when nothing runs. An event leaves
  // nothing, nor does a module taken away.
  function appliquer(demandes) {
    const dits = []; // [module, plugged]
    const noter = (m, oui) => direBranchement(m, oui, () => dits.push([m, oui]));
    for (const { genre, module, cle, service, code, octets } of demandes) {
      if (genre === 'registre') {
        const registre = registreDe(cle, service, code);
        if (registre) registre.octets = octets;
      } else if (genre === 'poser') {
        const m = modules.get(module.cle);
        if (!m) continue;
        m.copie = enTable(module.services);
        m.posee = module.version;
        if (m.rebranche && m.posee === m.version) {
          m.rebranche = false;
          // The engine may not have seen it unplugged.
          noter(m, false);
          noter(m, true);
        }
      } else if (genre === 'retirer') {
        const m = modules.get(cle);
        // Not when its extension, relaunched meanwhile, has it plugged.
        if (m && (!m.branche || m.rebranche)) noter(m, false);
      }
    }
    // At the end: what they ask for comes after all this.
    for (const [{ surBranchement }, oui] of dits) surBranchement?.(oui);
  }

  function demander(nom, demande) {
    if (!marche) {
      appliquer([demande]);
      return;
    }
    attente.set(nom, demande);
    deposer();
  }

  // Of too many events, the first of those that come most often goes: a button held while the
  // program does not look says so each half second, and was pressed once.
  function faireDeLaPlace() {
    const memes = new Map(); // of one kind -> their names, the first ones first
    let total = 0;
    for (const [nom, { genre, cle, service, code }] of attente) {
      if (genre !== 'evenement') continue;
      const sorte = `${cle} ${service} ${code}`;
      memes.set(sorte, [...(memes.get(sorte) ?? []), nom]);
      total += 1;
    }
    if (total < EVENEMENTS_MAX) return;
    const [premier] = [...memes.values()].reduce((a, b) => (b.length > a.length ? b : a));
    attente.delete(premier);
  }

  function oublier(cle) {
    for (const [nom, demande] of attente) {
      if ((demande.module ?? demande).cle === cle) attente.delete(nom);
    }
  }

  const decrire = ({ cle, appareils, produit, branche }, version, services) => ({
    ...{ cle, appareils, produit, branche, version, services },
  });

  // With its first values. What was asked of it before is lost with its power.
  function poser(m) {
    m.version += 1;
    oublier(m.cle);
    const module = decrire(m, m.version, enListe(m.depart));
    demander(`poser ${m.cle}`, { genre: 'poser', module });
  }

  // Of kit A, whose code is in the page: told now. What it asks for then leaves in the same batch as
  // its first values, that the program never reads.
  function rebrancherDuKit(m) {
    retenue = true;
    m.rebranche = false; // said here, not by appliquer()
    try {
      poser(m);
      direBranchement(m, false);
      direBranchement(m, true);
    } finally {
      retenue = false;
      deposer();
    }
  }

  const retirer = (cle) => demander(`retirer ${cle}`, { genre: 'retirer', cle });

  const verifierService = (m, service) => {
    if (!m.depart[service]) refuser(`no service ${service} in this module`);
  };

  // The last bytes asked for a register in liste, a batch: undefined when it says nothing of it,
  // null when the module starts again without this register.
  function demandee(liste, { cle, service, code }) {
    const derniere = liste.findLast(
      (d) =>
        (d.genre === 'poser' && d.module.cle === cle) ||
        (d.genre === 'registre' && d.cle === cle && d.service === service && d.code === code),
    );
    if (derniere?.genre !== 'poser') return derniere?.octets;
    const registres = derniere.module.services[service]?.registres ?? [];
    return registres.find(([numero]) => numero === code)?.[1] ?? null;
  }

  // What the engine says of a module (courrier.mjs). A module being plugged again or relaunched
  // is still the former one there: what it says is lost with it. Nor is an unplugged one heard.
  function entendre({ cle, service, genre, code, octets, duProgramme }) {
    const m = modules.get(cle);
    if (!m || m.posee !== m.version || !m.alimente) return;
    if (genre === 'registre') {
      const registre = registreDe(cle, service, code);
      if (registre) registre.octets = octets;
      if (duProgramme) m.surEcriture?.(service, code, Uint8Array.from(octets));
    } else if (genre === 'commande') m.surCommande?.(service, code, octets);
    else if (genre === 'identifier') {
      clearTimeout(m.minuterie);
      m.minuterie = setTimeout(() => {
        m.identifie = false;
        publier();
      }, IDENTIFICATION_MS);
      m.minuterie.unref?.(); // Node, for the tests: it does not wait for it
      if (m.identifie) return;
      m.identifie = true;
      publier();
    }
  }

  // The places where there is no module, in order.
  function placesLibres() {
    const pris = [...modules.values()].flatMap((m) => m.rangs);
    return Array.from({ length: PLACES_EXTERNES }, (_, rang) => rang).filter(
      (rang) => !pris.includes(rang),
    );
  }

  return {
    // [{ cle, nom, branche, identifie (it blinks, after identify()) }], in the order they came.
    // The same array as long as nothing changed.
    get liste() {
      return liste;
    },
    // services: those of a Module (puces/ligneJacdac.mjs), with their first values. produit: null
    // for a module that does not say it. appareils:
    // under how many ids it shows on the bus, one module for the pupil all the same. Gives its
    // key. Throws 'plein' when there are not enough ids left. rang: the place of its first id, given
    // by reserver(); when a module is there, or without it, those that are not reserved.
    // emplacement: of a module of kit A ('Slider1'), its key then, whose id it has: it takes none of
    // those places.
    // surEcriture(service, numero, octets): the program wrote a register, whose bytes are as
    // they came, perhaps not as many as before. surCommande(service, commande, octets).
    // surBranchement(oui): plugged again, it has its first values; or unplugged, after all that the
    // program wrote before: nothing more comes until it is plugged again. In turn.
    poser(
      { nom, produit = null, services, appareils = 1, rang = null, emplacement = null },
      { surEcriture, surCommande, surBranchement } = {},
    ) {
      verifierServices(services);
      if (!Number.isInteger(appareils) || appareils < 1) {
        refuser(`${appareils} devices, a module has 1 at least`);
      }
      const libres = emplacement ? [] : placesLibres();
      const rangs = [
        ...libres.filter((place) => place === rang),
        ...libres.filter((place) => place !== rang && !reserves.has(place)),
      ].slice(0, appareils);
      if (emplacement) {
        if (appareils > 1) refuser(`${appareils} devices, a module of kit A has 1`);
        if (modules.has(emplacement)) refuser(`${emplacement} is taken`);
      } else if (rangs.length < appareils) throw new Error('plein');
      const m = {
        ...{ cle: emplacement ?? `ext:${numero++}`, nom, produit, rangs },
        duKit: emplacement !== null,
        appareils: emplacement ? [appareilDuKit(emplacement)] : rangs.map(appareilExterne),
        ...{ surEcriture, surCommande, surBranchement },
        // parExtension: who has plugged or unplugged it last.
        ...{ branche: true, parExtension: false },
        // As the engine has it: what surBranchement() said last.
        alimente: true,
        ...{ identifie: false, minuterie: null, rebranche: false },
        // depart: its services with their first values; copie: with those of now.
        ...{ depart: enTable(services), copie: [] },
        // version grows each time it starts again; posee: that of the copy, the former one until
        // the engine has read the batch.
        ...{ version: 0, posee: 0 },
      };
      modules.set(m.cle, m);
      poser(m);
      publier();
      return m.cle;
    },
    // Keeps a place for a module to come: the lowest one above auDessusDe, else the lowest one. The
    // ids are in the order of the places, as X(0) then X(1) for a program. Null: none is left.
    reserver(auDessusDe = -1) {
      const libres = placesLibres().filter((place) => !reserves.has(place));
      const rang = libres.find((place) => place > auDessusDe) ?? libres[0] ?? null;
      if (rang !== null) reserves.add(rang);
      return rang;
    },
    // rang: given by reserver(), null too.
    liberer(rang) {
      reserves.delete(rang);
    },
    retirer(cle) {
      const m = modules.get(cle);
      if (!m) return;
      clearTimeout(m.minuterie);
      modules.delete(cle);
      oublier(cle);
      retirer(cle);
      publier();
    },
    // Its extension is relaunched: the same ids, with these services. Plugged or not as it was, but
    // plugged again when it had unplugged itself. surBranchement() says nothing of it: see liste.
    reposer(cle, services) {
      verifierServices(services);
      const m = modules.get(cle);
      if (!m) return;
      m.depart = enTable(services);
      m.rebranche = false;
      const revient = !m.branche && m.parExtension;
      if (revient) m.branche = true;
      m.alimente = m.branche;
      poser(m);
      if (revient) publier();
    },
    // A power cut, for a new program: plugged, with its first values, even when its extension had
    // unplugged it. surBranchement() says false then true, or true only when it was unplugged. The
    // events that wait are lost. One that the pupil has unplugged stays so until they plug it again,
    // unless revient: the program before did not name it.
    repartir(cle, { revient = false } = {}) {
      const m = modules.get(cle);
      if (!m || (!m.branche && !m.parExtension && !revient)) return;
      const debranche = !m.branche;
      const eteint = m.identifie;
      clearTimeout(m.minuterie);
      Object.assign(m, { branche: true, parExtension: false, rebranche: true, identifie: false });
      poser(m);
      if (debranche || eteint) publier();
    },
    // Of a module taken away meanwhile, changer(), evenement() and brancher() do nothing.
    changer(cle, service, code, octets) {
      const m = modules.get(cle);
      if (!m) return;
      verifierService(m, service);
      if (!m.depart[service].registres.has(code)) {
        refuser(`no register ${code} in the service ${service}`);
      }
      verifierOctets(octets);
      const demande = { genre: 'registre', cle, service, code, octets: Uint8Array.from(octets) };
      demander(`registre ${cle} ${service} ${code}`, demande);
    },
    // What the program will read there: the value on its way to the engine, if there is one, which
    // comes after what the program wrote meanwhile. A Uint8Array of its own, null without such a
    // register or module.
    lire(cle, service, code) {
      if (!modules.has(cle)) return null;
      const registre = { cle, service, code };
      let octets = demandee([...attente.values()], registre);
      if (octets === undefined) octets = demandee(enVol ?? [], registre);
      if (octets === undefined) octets = registreDe(cle, service, code)?.octets;
      return octets ? Uint8Array.from(octets) : null;
    },
    evenement(cle, service, code, octets) {
      const m = modules.get(cle);
      if (!m) return;
      verifierService(m, service);
      if (!Number.isInteger(code) || code < 0 || code > 255) refuser(`event ${code}, 0 to 255`);
      verifierOctets(octets);
      faireDeLaPlace();
      const demande = { genre: 'evenement', cle, service, code, octets: Uint8Array.from(octets) };
      demander(`evenement ${evenements++}`, demande);
    },
    // By the pupil, or by its extension.
    brancher(cle, oui, { parExtension = false } = {}) {
      const m = modules.get(cle);
      if (!m || m.branche === oui) return;
      m.branche = oui;
      m.parExtension = parExtension;
      m.rebranche = oui;
      if (oui && m.duKit) rebrancherDuKit(m);
      else if (oui) poser(m);
      else retirer(cle);
      publier();
    },
    // What an engine that starts gets: [{ cle, appareils: [{ id, premiereAnnonce }], produit,
    // branche, version, services }], a Module (puces/ligneJacdac.mjs) under each of its ids, with
    // the values of now.
    etat: () => [...modules.values()].map((m) => decrire(m, m.version, enListe(m.copie))),
    // A message of the engine: see relayerModules() of courrier.mjs.
    recevoir(message) {
      if (message.type !== 'place') {
        entendre(message);
        return;
      }
      const lot = enVol ?? [];
      enVol = null;
      appliquer(lot);
      deposer();
    },
    // At a stop of the step by step, where the engine reads nothing: all that was asked for since
    // then goes in one batch, that it reads when it goes on. In two, the next line would see a
    // button that was pressed then released there as still held.
    regrouper() {
      if (!enVol || attente.size === 0) return;
      memoire.annulerModules();
      enVol = [...enVol, ...attente.values()];
      attente.clear();
      memoire.deposerModules(enVol);
    },
    // Something runs from now on, with the state just given; or nothing runs any more, and the
    // engine reads nothing until the next time: what it did not read goes to the copy.
    enMarche(oui) {
      if (oui === marche) return;
      marche = oui;
      if (oui) return;
      memoire.annulerModules();
      const restes = [...(enVol ?? []), ...attente.values()];
      enVol = null;
      attente.clear();
      appliquer(restes);
    },
  };
}

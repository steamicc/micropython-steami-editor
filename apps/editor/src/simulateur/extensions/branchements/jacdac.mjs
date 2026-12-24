// The Jacdac modules of a device: what harnais.jacdac.js asks for, on the modules of the page
// (modulesExternes.mjs), for which the engine answers. What a connection is: appareil.mjs.
//
// To the extension:
//   ecritures { ecritures: [{ module, service, numero, octets, lus, rang }] }  the program wrote
//     octets, in the order of the last writes; lus: what it would read there now. One message
//     every GROUPE_MS at most, and one before a command;
//   commande { module, service, commande, octets }
//   branchement { module, registres: [[service, numero, lus]], rang }  plugged again.
// rang: of the last change of this module that the page has: the extension keeps what it has
// asked for since.
import { TEXTES_SIMULATEUR as TEXTES } from '../../../textes/simulateur.fr.mjs';
import { LIMITES } from '../../modulesExternes.mjs';
import {
  NOM_MAX,
  Refus,
  absent,
  connu,
  donnees,
  libelle,
  liste,
  montrer,
  objet,
} from '../controle.mjs';

const T = TEXTES.simulateurExtensions;
const GROUPE_MS = 50;
const UINT32_MAX = 0xffffffff;

const chargerServices = async () => (await import('../servicesJacdac.json')).default.services;

function entre(valeur, quoi, min, max) {
  if (Number.isInteger(valeur) && valeur >= min && valeur <= max) return valeur;
  throw new Refus(`${quoi} : un entier de ${min} à ${max} est attendu, pas ${montrer(valeur)}`);
}

const octetsDe = (valeur, quoi) => donnees(valeur, quoi, LIMITES.octets);

function serviceDe(valeur) {
  const { classe, registres } = objet(valeur, 'jacdac.brancher, services');
  const quoi = 'jacdac.brancher, registres';
  const vus = new Set();
  return {
    classe: entre(classe, 'jacdac.brancher, classe', 1, UINT32_MAX),
    registres: Array.from(liste(registres, quoi, LIMITES.registres), (registre) => {
      const [numero, octets, ecriture] = liste(registre, quoi, 3);
      entre(numero, `${quoi}, numéro`, 0, LIMITES.numero);
      if (vus.has(numero)) throw new Refus(`${quoi} : deux fois le numéro ${numero}`);
      vus.add(numero);
      return [numero, octetsDe(octets, quoi), ecriture === true];
    }),
  };
}

const place = (m, quoi) => ({
  module: entre(m.module, `${quoi}, module`, 1, LIMITES.appareils),
  service: entre(m.service, `${quoi}, service`, 0, LIMITES.services - 1),
});

// What each request keeps of its message. module: its number in this start of the extension, from
// 1, in the order of jacdac.brancher().
const DEMANDES = {
  brancher(m) {
    const services = liste(m.services, 'jacdac.brancher, services', LIMITES.services);
    if (services.length === 0) throw new Refus('jacdac.brancher, services manque');
    return {
      module: entre(m.module, 'jacdac.brancher, module', 1, LIMITES.appareils),
      nom: libelle(m.nom, 'jacdac.brancher, nom', NOM_MAX),
      produit: absent(m.produit)
        ? null
        : entre(m.produit, 'jacdac.brancher, produit', 1, UINT32_MAX),
      appareils: entre(m.appareils, 'jacdac.brancher, appareils', 1, LIMITES.appareils),
      services: Array.from(services, serviceDe),
    };
  },
  changer: (m) => ({
    ...place(m, 'changer'),
    numero: entre(m.numero, 'changer, numéro', 0, LIMITES.numero),
    octets: octetsDe(m.octets, 'changer'),
    rang: entre(m.rang, 'changer, rang', 1, Number.MAX_SAFE_INTEGER),
  }),
  evenement: (m) => ({
    ...place(m, 'envoyer'),
    code: entre(m.code, 'envoyer, code', 0, 255),
    octets: octetsDe(m.octets, 'envoyer'),
  }),
  // By the extension: the pupil has a button of the page.
  alimenter: (m) => ({
    module: entre(m.module, 'module', 1, LIMITES.appareils),
    oui: m.oui === true,
  }),
};

// externes: creerModulesExternes(). chargerTable(): the services of servicesJacdac.json, loaded
// with the first extension that asks for this connection; another one under Node, which does not
// import a JSON file as Vite does.
export function creerBranchementJacdac({ externes, chargerTable = chargerServices }) {
  let table = null;
  function lireTable() {
    table ??= chargerTable().catch((e) => {
      table = null; // for the next time
      throw e;
    });
    return table;
  }

  function ouvrir({ envoyer }) {
    // Those of this start, then those of the one before that it has not taken back yet:
    // { cle, numero (its place in modules, null for a former one), rang, ...what brancher() said }.
    let modules = [];
    let anciens = [];

    let attente = new Map(); // name of a register -> what the program wrote there, the last at the end
    let dernier = -Infinity; // when the last message left
    let minuterie = null;

    function envoyerEcritures() {
      clearTimeout(minuterie);
      minuterie = null;
      if (attente.size === 0) return;
      const ecritures = [...attente.values()].map(({ m, service, numero, octets }) => ({
        ...{ module: m.numero, service, numero, octets },
        ...{ lus: externes.lire(m.cle, service, numero), rang: m.rang },
      }));
      attente.clear();
      dernier = performance.now();
      envoyer({ type: 'ecritures', ecritures });
    }
    // Called by all that comes too: the timers of a hidden tab are slow.
    function envoyerSiDu() {
      if (attente.size === 0) return;
      const reste = dernier + GROUPE_MS - performance.now();
      if (reste <= 0) envoyerEcritures();
      else {
        minuterie ??= setTimeout(() => {
          minuterie = null;
          envoyerSiDu();
        }, reste);
      }
    }

    // What the engine says of a former module is for nobody.
    const suivre = (m) => ({
      surEcriture(service, numero, octets) {
        if (m.numero === null) return;
        const nom = `${m.numero} ${service} ${numero}`;
        attente.delete(nom);
        attente.set(nom, { m, service, numero, octets });
        envoyerSiDu();
      },
      surCommande(service, commande, octets) {
        if (m.numero === null) return;
        envoyerEcritures();
        envoyer({ type: 'commande', module: m.numero, service, commande, octets });
      },
      surBranchement() {
        if (m.numero === null) return;
        envoyerEcritures();
        const registres = m.services.flatMap(({ registres: siens }, service) =>
          siens.map(([numero]) => [service, numero, externes.lire(m.cle, service, numero)]),
        );
        envoyer({ type: 'branchement', module: m.numero, registres, rang: m.rang });
      },
    });

    function poser(description) {
      const m = { ...description, cle: null, numero: null, rang: 0 };
      try {
        m.cle = externes.poser(description, suivre(m));
      } catch (e) {
        if (e.message === 'plein') throw new Refus(T.jacdacPlein(LIMITES.appareils));
        throw e;
      }
      return m;
    }
    const oublierAnciens = () => anciens.splice(0).forEach((m) => externes.retirer(m.cle));

    const moduleDe = (numero) => {
      const m = modules[numero - 1];
      if (!m) throw new Refus(T.messageInattendu);
      return m;
    };
    // The module of a request about one of its services, which has this register if it is given.
    function cible({ module, service, numero }) {
      const m = moduleDe(module);
      const registres = m.services[service]?.registres;
      if (!registres || (numero !== undefined && !registres.some(([n]) => n === numero))) {
        throw new Refus(T.messageInattendu);
      }
      return m;
    }

    const ACTIONS = {
      brancher({ module: numero, nom, produit, appareils, services }) {
        if (numero !== modules.length + 1) throw new Refus(T.messageInattendu);
        const [ancien] = anciens;
        const meme =
          ancien?.nom === nom && ancien.produit === produit && ancien.appareils === appareils;
        let m;
        if (meme) {
          m = Object.assign(anciens.shift(), { services, rang: 0 });
          externes.reposer(m.cle, services);
        } else {
          // Its code has changed: those that follow are not the same ones either.
          oublierAnciens();
          m = poser({ nom, produit, appareils, services });
        }
        m.numero = numero;
        modules.push(m);
      },
      changer({ rang, ...demande }) {
        const m = cible(demande);
        m.rang = rang;
        externes.changer(m.cle, demande.service, demande.numero, demande.octets);
      },
      evenement: ({ code, ...demande }) =>
        externes.evenement(cible(demande).cle, demande.service, code, demande.octets),
      alimenter: ({ module, oui }) => externes.brancher(moduleDe(module).cle, oui),
    };

    function arreter() {
      clearTimeout(minuterie);
      minuterie = null;
      attente = new Map();
      dernier = -Infinity;
      for (const m of modules) m.numero = null;
      anciens = [...modules, ...anciens];
      modules = [];
    }

    return {
      // At each start: the table may not have come before.
      get depart() {
        return lireTable().then((services) => ({
          services,
          limites: { ...LIMITES, nom: NOM_MAX },
        }));
      },
      recevoir({ action, ...demande }) {
        ACTIONS[action](demande);
        envoyerSiDu();
        return 0;
      },
      // Those that it did not ask for again go away.
      demarree: oublierAnciens,
      arreter,
      fermer() {
        arreter();
        oublierAnciens();
      },
    };
  }

  return {
    nom: 'jacdac',
    verifier(m) {
      if (!connu(DEMANDES, m.action)) throw new Refus('message inconnu');
      return { action: m.action, ...DEMANDES[m.action](m) };
    },
    ouvrir,
  };
}

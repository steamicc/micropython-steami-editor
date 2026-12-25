// The Jacdac modules of a device: what harnais.jacdac.js asks for, on the modules of the page
// (modulesExternes.mjs), for which the engine answers. What a connection is: appareil.mjs.
//
// To the extension:
//   groupe { faits: [{ genre, module, service, numero, octets, lus, rang }] }  what the program did,
//     in its order, one message every groupeMs at most. genre: 'ecriture', it wrote these octets in
//     a register, the last ones between two commands; lus: what it would read there now; 'commande',
//     without lus nor rang: it sent this one;
//   branchement { module, oui, registres: [[service, numero, lus]], rang }  plugged again, with
//     all its registers; or unplugged, without any, after all that the program wrote before.
// rang: of the last change of this module that the page has: the extension keeps what it has
// asked for since.
// The descriptions of kit A use this connection too, in the page (kitA/jacdacDirect.mjs).
import { TEXTES_SIMULATEUR as TEXTES } from '../../../textes/simulateur.fr.mjs';
import { LIMITES } from '../../modulesExternes.mjs';
import {
  NOM_MAX,
  Refus,
  aSaLigne,
  absent,
  connu,
  donnees,
  libelle,
  ligneDe,
  liste,
  montrer,
  objet,
} from '../controle.mjs';

const T = TEXTES.simulateurExtensions;
const GROUPE_MS = 50;
const UINT32_MAX = 0xffffffff;
// The registers that a message of the extension changes: the harness sends several ones beyond.
const CHANGEMENTS_MAX = LIMITES.appareils * LIMITES.services;

// What the harness refuses beyond.
export const LIMITES_JACDAC = Object.freeze({
  ...{ ...LIMITES, nom: NOM_MAX, changements: CHANGEMENTS_MAX },
});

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
      if (typeof ecriture !== 'boolean') throw new Refus(`${quoi} : true ou false est attendu`);
      return [numero, octetsDe(octets, quoi), ecriture];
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
  // Those of a turn of the extension, each with its line.
  changer: (m) => ({
    // from(): a hole in the list is read too.
    changements: Array.from(liste(m.changements, 'changer', CHANGEMENTS_MAX), (c) =>
      aSaLigne(ligneDe(c), () => ({
        ...place(objet(c, 'changer'), 'changer'),
        numero: entre(c.numero, 'changer, numéro', 0, LIMITES.numero),
        octets: octetsDe(c.octets, 'changer'),
        rang: entre(c.rang, 'changer, rang', 1, Number.MAX_SAFE_INTEGER),
        ligne: ligneDe(c),
      })),
    ),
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

// externes: creerModulesExternes(). chargerTable(): a promise of the services of
// servicesJacdac.json, asked for with the first extension that has this connection, by depart only.
// groupeMs: with 0, what the program does is told at once. maintenant(): ms. rang: the place reserved
// for the first module of the device (reserver() of modulesExternes.mjs), null without one.
export function creerBranchementJacdac({
  externes,
  chargerTable,
  groupeMs = GROUPE_MS,
  maintenant = () => performance.now(),
  rang = null,
}) {
  let table = null;
  function lireTable() {
    table ??= chargerTable().catch((e) => {
      table = null; // for the next time
      throw e;
    });
    return table;
  }

  // emplacement: that of its module, for poser() of creerModulesExternes().
  function ouvrir({ envoyer, emplacement = null }) {
    // Those of this start, then those of the one before that it has not taken back yet:
    // { cle, numero (its place in modules, null for a former one), rang, ...what brancher() said }.
    let modules = [];
    let anciens = [];

    // What waits to leave: up to the last command, then the registers written since, the last at
    // the end: name -> what the program wrote there.
    let faits = [];
    const ecrits = new Map();
    let dernier = -Infinity; // when the last message left
    let minuterie = null;

    function finirEcritures() {
      faits.push(...ecrits.values());
      ecrits.clear();
    }
    function envoyerGroupe() {
      clearTimeout(minuterie);
      minuterie = null;
      finirEcritures();
      if (faits.length === 0) return;
      const partis = faits.map(({ genre, m, service, numero, octets }) => ({
        ...{ genre, module: m.numero, service, numero, octets },
        ...(genre === 'ecriture' && {
          ...{ lus: externes.lire(m.cle, service, numero), rang: m.rang },
        }),
      }));
      faits = [];
      dernier = maintenant();
      envoyer({ type: 'groupe', faits: partis });
    }
    // Called by all that comes too: the timers of a hidden tab are slow.
    function envoyerSiDu() {
      if (faits.length + ecrits.size === 0) return;
      const reste = dernier + groupeMs - maintenant();
      if (reste <= 0) envoyerGroupe();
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
        ecrits.delete(nom);
        ecrits.set(nom, { genre: 'ecriture', m, service, numero, octets });
        envoyerSiDu();
      },
      surCommande(service, numero, octets) {
        if (m.numero === null) return;
        finirEcritures();
        faits.push({ genre: 'commande', m, service, numero, octets });
        envoyerSiDu();
      },
      surBranchement(oui) {
        if (m.numero === null) return;
        envoyerGroupe();
        const registres = m.services.flatMap(({ registres: siens }, service) =>
          siens.map(([numero]) => [service, numero, externes.lire(m.cle, service, numero)]),
        );
        envoyer({
          ...{ type: 'branchement', module: m.numero, oui },
          ...{ registres: oui ? registres : [], rang: m.rang },
        });
      },
    });

    function poser(description, place) {
      const m = { ...description, cle: null, numero: null, rang: 0 };
      try {
        m.cle = externes.poser({ ...description, emplacement, rang: place }, suivre(m));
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
          m = poser({ nom, produit, appareils, services }, numero === 1 ? rang : null);
        }
        m.numero = numero;
        modules.push(m);
        // brancher() plugs it, for the extension: the pupil had left this one unplugged.
        if (!externes.liste.find(({ cle }) => cle === m.cle).branche) {
          suivre(m).surBranchement(false);
        }
      },
      changer({ changements }) {
        for (const { octets, rang, ligne, ...demande } of changements) {
          aSaLigne(ligne, () => {
            const m = cible(demande);
            m.rang = rang;
            externes.changer(m.cle, demande.service, demande.numero, octets);
          });
        }
      },
      evenement: ({ code, ...demande }) =>
        externes.evenement(cible(demande).cle, demande.service, code, demande.octets),
      alimenter: ({ module, oui }) =>
        externes.brancher(moduleDe(module).cle, oui, { parExtension: true }),
    };

    function arreter() {
      clearTimeout(minuterie);
      minuterie = null;
      faits = [];
      ecrits.clear();
      dernier = -Infinity;
      for (const m of modules) m.numero = null;
      anciens = [...modules, ...anciens];
      modules = [];
    }

    const siens = () => [...modules, ...anciens].map(({ cle }) => cle);

    return {
      // Those of this extension, as in creerModulesExternes().liste, stopped or not.
      get modules() {
        return siens().flatMap((cle) => externes.liste.find((m) => m.cle === cle) ?? []);
      },
      // By the pupil.
      brancher(cle, oui) {
        if (siens().includes(cle)) externes.brancher(cle, oui);
      },
      // A new program, the extension stopped or not: repartir() of modulesExternes.mjs.
      repartir() {
        siens().forEach((cle) => externes.repartir(cle));
      },
      // At each start: the table may not have come before.
      get depart() {
        return lireTable().then((services) => ({ services, limites: LIMITES_JACDAC }));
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
    verifier(m) {
      if (!connu(DEMANDES, m.action)) throw new Refus('message inconnu');
      return { action: m.action, ...DEMANDES[m.action](m) };
    },
    ouvrir,
  };
}

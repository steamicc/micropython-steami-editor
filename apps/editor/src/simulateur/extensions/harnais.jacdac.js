// The Jacdac modules of an extension, in the worker of its room: what its connection
// (branchements/jacdac.mjs) puts in the api. A classic script put after harnais.js, which says what
// it receives and gives.
//
// The simulated board answers for these modules, from the registers that the extension describes and
// keeps up to date. Here are the names and the values, there are the numbers and the bytes.
(() => {
  const montrer = (valeur) => {
    if (typeof valeur === 'object' && valeur !== null) return 'un objet';
    const texte = typeof valeur === 'string' ? `« ${valeur} »` : String(valeur);
    return texte.length > 40 ? `${texte.slice(0, 40)}…` : texte;
  };

  // --- The formats -------------------------------------------------------------------
  //
  // A format is a list of parts, 'u8 u16'. A part: { taille, depart, ecrire(valeur, quoi), lire(octets)
  // }. taille: in bytes, null when it depends on the value. depart: its bytes when nothing gives
  // them, zero. lire() gets taille bytes, or for a part without a size all that is left: { valeur,
  // pris } says then how many it took.

  const octetsDe = (texte) => new TextEncoder().encode(texte);
  const texteDe = (octets) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(octets);
  const jusquAuZero = (octets) => {
    const fin = octets.indexOf(0);
    return fin < 0 ? octets : octets.subarray(0, fin);
  };

  function verifierNombre(valeur, quoi) {
    if (typeof valeur !== 'number' || !Number.isFinite(valeur)) {
      throw new TypeError(`${quoi} : un nombre est attendu, pas ${montrer(valeur)}`);
    }
  }
  function verifierTexte(valeur, quoi) {
    if (typeof valeur !== 'string') {
      throw new TypeError(`${quoi} : un texte est attendu, pas ${montrer(valeur)}`);
    }
    return octetsDe(valeur);
  }
  function verifierOctets(valeur, quoi) {
    if (!(valeur instanceof Uint8Array)) {
      throw new TypeError(`${quoi} : un Uint8Array est attendu, pas ${montrer(valeur)}`);
    }
    return Uint8Array.from(valeur);
  }

  // u8, i16.16...: a whole number of bits, divided by 2 ** virgule. u0.16 goes to 1 included, and
  // 1 is the whole of an i1.15 too, that holds a little less.
  function partieNombre(signe, entiers, virgule) {
    const bits = entiers + virgule;
    const echelle = !signe && entiers === 0 ? 2 ** bits - 1 : 2 ** virgule;
    const min = signe ? -(2 ** (bits - 1)) : 0;
    const fin = signe ? 2 ** (bits - 1) : 2 ** bits; // the first one too large
    const fraction = signe ? entiers === 1 : entiers === 0;
    const plusGrand = 2n ** BigInt(signe ? bits - 1 : bits) - 1n;
    // For a sentence: a number that is accepted. 64 bits hold more than the numbers of JavaScript do.
    function montrerMax() {
      if (fraction) return 1;
      const max = (fin - Math.max(1, fin / 2 ** 53)) / echelle;
      return max < 2 ** 30 ? Math.floor(max * 1e4) / 1e4 : max;
    }
    return {
      taille: bits / 8,
      ecrire(valeur, quoi) {
        verifierNombre(valeur, quoi);
        const n = Math.round(valeur * echelle);
        const plein = fraction && n >= fin && valeur <= 1;
        if (n < min || (n >= fin && !plein)) {
          throw new RangeError(
            `${quoi} : ${valeur} est hors du format, de ${min / echelle} à ${montrerMax()}`,
          );
        }
        const octets = new Uint8Array(bits / 8);
        let reste = BigInt.asUintN(bits, plein ? plusGrand : BigInt(n));
        for (let i = 0; i < octets.length; i++) {
          octets[i] = Number(reste & 0xffn);
          reste >>= 8n;
        }
        return octets;
      },
      lire(octets) {
        const n = octets.reduceRight((somme, octet) => (somme << 8n) | BigInt(octet), 0n);
        return Number(signe ? BigInt.asIntN(bits, n) : n) / echelle;
      },
    };
  }

  const flottant = (taille) => ({
    taille,
    ecrire(valeur, quoi) {
      verifierNombre(valeur, quoi);
      const vue = new DataView(new ArrayBuffer(taille));
      if (taille === 4) vue.setFloat32(0, valeur, true);
      else vue.setFloat64(0, valeur, true);
      if (taille === 4 && !Number.isFinite(vue.getFloat32(0, true))) {
        throw new RangeError(`${quoi} : ${valeur} est hors du format`);
      }
      return new Uint8Array(vue.buffer);
    },
    lire(octets) {
      const vue = new DataView(Uint8Array.from(octets).buffer);
      return taille === 4 ? vue.getFloat32(0, true) : vue.getFloat64(0, true);
    },
  });

  const PARTIES = {
    bool: {
      taille: 1,
      ecrire: (valeur, quoi) => Uint8Array.of(Number(vraiOuFaux(valeur, quoi))),
      lire: (octets) => octets[0] !== 0,
    },
    f32: flottant(4),
    f64: flottant(8),
    // The rest of the bytes: at the end only.
    s: {
      taille: null,
      ecrire: verifierTexte,
      lire: (octets) => ({ valeur: texteDe(octets), pris: octets.length }),
    },
    b: {
      taille: null,
      ecrire: verifierOctets,
      lire: (octets) => ({ valeur: Uint8Array.from(octets), pris: octets.length }),
    },
    // A text that ends with a zero.
    z: {
      taille: null,
      ecrire(valeur, quoi) {
        const octets = verifierTexte(valeur, quoi);
        if (octets.includes(0)) throw new RangeError(`${quoi} : un texte sans « \\0 » est attendu`);
        return Uint8Array.of(...octets, 0);
      },
      lire(octets) {
        const texte = jusquAuZero(octets);
        return { valeur: texteDe(texte), pris: texte.length + 1 };
      },
    },
  };
  const texteFixe = (taille) => ({
    taille,
    ecrire(valeur, quoi) {
      const lettres = verifierTexte(valeur, quoi);
      if (lettres.length > taille) {
        throw new RangeError(`${quoi} : ${lettres.length} octets, ${taille} au plus`);
      }
      const octets = new Uint8Array(taille);
      octets.set(lettres);
      return octets;
    },
    lire: (octets) => texteDe(jusquAuZero(octets)),
  });
  const octetsFixes = (taille) => ({
    taille,
    ecrire(valeur, quoi) {
      const octets = verifierOctets(valeur, quoi);
      if (octets.length !== taille) {
        throw new RangeError(`${quoi} : ${taille} octets attendus, pas ${octets.length}`);
      }
      return octets;
    },
    lire: (octets) => Uint8Array.from(octets),
  });

  // Null for a part that does not exist.
  function partieDe(mot) {
    if (Object.hasOwn(PARTIES, mot)) return PARTIES[mot];
    const [, genre, taille] = /^([sb])\[([1-9]\d{0,3})\]$/.exec(mot) ?? [];
    if (genre) return (genre === 's' ? texteFixe : octetsFixes)(Number(taille));
    const [, signe, entiers, virgule = '0'] = /^([ui])(\d{1,2})(?:\.(\d{1,2}))?$/.exec(mot) ?? [];
    if (!signe || ![8, 16, 32, 64].includes(Number(entiers) + Number(virgule))) return null;
    return partieNombre(signe === 'i', Number(entiers), Number(virgule));
  }

  // { depart, texte (whether it holds a text), ecrire(valeur, quoi), lire(octets) }, or null. One
  // part: a value; several: the list of their values; none: undefined; with r:, which repeats, the
  // bytes themselves.
  function formatDe(format) {
    if (typeof format !== 'string') return null;
    const mots = format === '' ? [] : format.split(' ');
    const repete = mots.includes('r:');
    const parties = mots.filter((mot) => mot !== 'r:').map(partieDe);
    if (parties.includes(null)) return null;
    if (repete) return { depart: new Uint8Array(0), texte: false, ...enOctets };
    const sansFin = [PARTIES.s, PARTIES.b];
    if (parties.slice(0, -1).some((partie) => sansFin.includes(partie))) return null;
    const taille = parties.reduce((somme, partie) => somme + (partie.taille ?? 0), 0);
    return {
      depart: new Uint8Array(taille),
      texte: mots.some((mot) => /^[sz]/.test(mot)),
      ecrire(valeur, quoi) {
        if (parties.length === 0) {
          if (valeur === undefined) return new Uint8Array(0);
          throw new TypeError(`${quoi} : aucune valeur n’est attendue`);
        }
        const valeurs = parties.length === 1 ? [valeur] : valeur;
        if (!Array.isArray(valeurs) || valeurs.length !== parties.length) {
          throw new TypeError(
            `${quoi} : ${parties.length} valeurs sont attendues, pour « ${format} »`,
          );
        }
        return Uint8Array.of(...parties.flatMap((p, i) => [...p.ecrire(valeurs[i], quoi)]));
      },
      // The program may have written too few bytes, read as zeros, or too many.
      lire(octets) {
        let debut = 0;
        const valeurs = parties.map((partie) => {
          if (partie.taille === null) {
            const { valeur, pris } = partie.lire(octets.subarray(debut));
            debut += pris;
            return valeur;
          }
          const siens = new Uint8Array(partie.taille);
          siens.set(octets.subarray(debut, debut + partie.taille));
          debut += partie.taille;
          return partie.lire(siens);
        });
        return parties.length > 1 ? valeurs : valeurs[0];
      },
    };
  }
  const enOctets = { ecrire: verifierOctets, lire: (octets) => Uint8Array.from(octets) };

  // --- The names ---------------------------------------------------------------------

  // The letters to add, take away or change to go from one to the other.
  function ecart(un, autre) {
    let ligne = Array.from({ length: autre.length + 1 }, (_, i) => i);
    for (let i = 0; i < un.length; i++) {
      const suite = [i + 1];
      for (let j = 0; j < autre.length; j++) {
        suite.push(
          Math.min(ligne[j + 1] + 1, suite[j] + 1, ligne[j] + (un[i] === autre[j] ? 0 : 1)),
        );
      }
      ligne = suite;
    }
    return ligne.at(-1);
  }
  const NOMS_MONTRES = 12;
  // What to write instead of a name, among a few ones or among many.
  function conseil(nom, noms) {
    const reduit = (texte) => texte.toLowerCase().replace(/[^a-z\d]/g, '');
    const voulu = reduit(String(nom).slice(0, 40));
    const proches = noms.filter((n) => ecart(voulu, reduit(n)) <= (voulu.length > 3 ? 1 : 0));
    if (proches.length > 0) return `${proches.join(', ')} ?`;
    const reste = noms.length > 2 * NOMS_MONTRES ? noms.slice(0, NOMS_MONTRES) : noms;
    if (reste.length === 0) return 'il n’y en a pas';
    return reste.length < noms.length ? `${reste.join(', ')}…` : reste.join(', ');
  }
  // genre: 'service inconnu'...
  function trouver(table, nom, genre) {
    const trouve = typeof nom === 'string' ? table.get(nom) : undefined;
    if (trouve) return trouve;
    throw new Error(`${genre}, ${montrer(nom)} : ${conseil(nom, [...table.keys()])}`);
  }

  // --- The description of a module -----------------------------------------------------

  const QUOI = 'jacdac.brancher';

  function objet(valeur, quoi) {
    if (typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur)) return valeur;
    throw new TypeError(`${quoi} : un objet est attendu, pas ${montrer(valeur)}`);
  }
  function vraiOuFaux(valeur, quoi) {
    if (typeof valeur === 'boolean') return valeur;
    throw new TypeError(`${quoi} : true ou false est attendu, pas ${montrer(valeur)}`);
  }
  function entier(valeur, quoi, min, max) {
    if (Number.isInteger(valeur) && valeur >= min && valeur <= max) return valeur;
    throw new TypeError(
      `${quoi} : un entier de ${min} à ${max} est attendu, pas ${montrer(valeur)}`,
    );
  }

  // services, limites: what the page gives (branchements/jacdac.mjs).
  function creerDescriptions({ services: table, limites }) {
    const services = new Map(Object.entries(table));

    function ecrire({ format }, valeur, quoi) {
      const octets = format.ecrire(valeur, quoi);
      if (octets.length > limites.octets) {
        throw new RangeError(`${quoi} : ${octets.length} octets, ${limites.octets} au plus`);
      }
      return octets;
    }

    // { classe, registres, commandes, evenements }: Maps name -> { numero, format }, and for a
    // register octets, null when the module does not have it, and ecriture.
    function deLaTable({ service, valeurs = {} }) {
      const [classe, lignes] = trouver(services, service, 'service inconnu');
      const lu = {
        ...{ classe, registres: new Map(), commandes: new Map(), evenements: new Map() },
      };
      for (const [genre, nom, numero, format, facultatif, depart] of lignes) {
        const paquet = { numero, format: formatDe(format) };
        if (genre === 'command') lu.commandes.set(nom, paquet);
        else if (genre === 'event') lu.evenements.set(nom, paquet);
        else {
          paquet.ecriture = genre === 'rw';
          if (facultatif || paquet.format.texte) paquet.octets = null;
          else if (depart === undefined) paquet.octets = paquet.format.depart;
          else paquet.octets = ecrire(paquet, depart, nom);
          lu.registres.set(nom, paquet);
        }
      }
      for (const [nom, valeur] of Object.entries(objet(valeurs, `${QUOI}, valeurs`))) {
        const registre = trouver(lu.registres, nom, 'registre inconnu');
        registre.octets = ecrire(registre, valeur, nom);
      }
      return lu;
    }

    // Those of a service that the author describes: descriptions, { name: { numero, format } },
    // under this name of champ. noms: how to say several of them. formatVide: its format when it
    // says none, undefined when it must.
    function deLAuteur(descriptions, champ, { noms, max, formatVide }) {
      const lus = Object.entries(objet(descriptions, `${QUOI}, ${champ}`));
      if (lus.length > limites.registres) {
        throw new RangeError(`${QUOI} : ${lus.length} ${noms}, ${limites.registres} au plus`);
      }
      const numeros = new Set();
      return lus.map(([nom, description]) => {
        const { numero, format = formatVide, ...reste } = objet(description, nom);
        entier(numero, `${nom}, numero`, 0, max);
        if (numeros.has(numero)) throw new Error(`deux ${noms} ont le numéro ${numero}`);
        numeros.add(numero);
        const lu = format === '' && formatVide === undefined ? null : formatDe(format);
        if (!lu) {
          throw new Error(
            `${nom}, format inconnu, ${montrer(format)} : comme u8, i32, u0.16, i16.16, f32, bool, s, z, b, b[4] ou « u8 u16 »`,
          );
        }
        if (lu.depart.length > limites.octets) {
          throw new RangeError(`${nom} : ${lu.depart.length} octets, ${limites.octets} au plus`);
        }
        return [nom, { numero, format: lu }, reste];
      });
    }
    function serviceDeLAuteur({ classe, registres, commandes = {}, evenements = {} }) {
      const siens = deLAuteur(registres, 'registres', {
        ...{ noms: 'registres', max: limites.numero, formatVide: undefined },
      }).map(([nom, lu, { valeur, ecriture = false }]) => {
        const octets = valeur === undefined ? lu.format.depart : ecrire(lu, valeur, nom);
        return [nom, { ...lu, octets, ecriture: vraiOuFaux(ecriture, `${nom}, ecriture`) }];
      });
      // Below the requests about a register, that the board answers itself.
      const options = { noms: 'commandes', max: limites.numero, formatVide: '' };
      return {
        classe: entier(classe, `${QUOI}, classe`, 1, 0xffffffff),
        registres: new Map(siens),
        commandes: new Map(deLAuteur(commandes, 'commandes', options)),
        evenements: new Map(
          deLAuteur(evenements, 'evenements', { ...options, noms: 'évènements', max: 255 }),
        ),
      };
    }

    function lireService(element) {
      if (typeof element === 'string') return deLaTable({ service: element });
      const service = objet(element, `${QUOI}, services`);
      return service.classe === undefined ? deLaTable(service) : serviceDeLAuteur(service);
    }

    return {
      ecrire,
      // { nom, produit, appareils, services }, checked. nomExtension: when it has no name.
      lire(description, nomExtension) {
        const {
          nom = nomExtension,
          produit = null,
          appareils = 1,
          services: demandes,
        } = objet(description, QUOI);
        if (typeof nom !== 'string' || nom.trim() === '') {
          throw new TypeError(`${QUOI}, nom : un texte est attendu, pas ${montrer(nom)}`);
        }
        if (nom.length > limites.nom) {
          throw new RangeError(`${QUOI}, nom : ${nom.length} caractères, ${limites.nom} au plus`);
        }
        if (produit !== null) entier(produit, `${QUOI}, produit`, 1, 0xffffffff);
        entier(appareils, `${QUOI}, appareils`, 1, limites.appareils);
        if (!Array.isArray(demandes)) {
          throw new TypeError(
            `${QUOI}, services : une liste est attendue, pas ${montrer(demandes)}`,
          );
        }
        if (demandes.length < 1 || demandes.length > limites.services) {
          throw new RangeError(`${QUOI} : ${demandes.length} services, de 1 à ${limites.services}`);
        }
        return { nom, produit, appareils, services: Array.from(demandes, lireService) };
      },
    };
  }

  // globalThis: the page loads this file too, for the modules of kit A (kitA/jacdacDirect.mjs).
  globalThis.steamiBranchements ??= {};
  globalThis.steamiBranchements.jacdac = (outilsDuHarnais) => {
    const { dire, grouper, depart, nom: nomExtension } = outilsDuHarnais;
    const { fonction } = outilsDuHarnais.outils;
    const { limites } = depart;
    // In the order of their last changes: that of rang, and what the program reads last is what the
    // extension has said last.
    const changements = grouper('changer', { max: limites.changements, dernierALaFin: true });
    const descriptions = creerDescriptions(depart);
    const modules = []; // in the order of brancher(): the page knows them by their number, from 1
    let appareilsPris = 0;
    // Of the changes of the extension: what the page says of a register before it has heard the
    // last one is not what the program will read.
    let rang = 0;

    const parNumero = (table, voulu) => {
      for (const paquet of table.values()) if (paquet.numero === voulu) return paquet;
      return null;
    };

    function creerService(module, service, { registres, commandes, evenements }) {
      function registreDe(nom) {
        const registre = trouver(registres, nom, 'registre inconnu');
        if (registre.octets !== null) return registre;
        throw new Error(
          `le registre « ${nom} » est facultatif : le donner dans « valeurs » de ${QUOI}()`,
        );
      }
      return Object.freeze({
        changer(nom, valeur) {
          const registre = registreDe(nom);
          const octets = descriptions.ecrire(registre, valeur, nom);
          if (octets.join() === registre.octets.join()) return;
          rang += 1;
          Object.assign(registre, { octets, rang });
          const { numero } = registre;
          changements.ajouter(`${module} ${service} ${numero}`, {
            ...{ module, service, numero, octets, rang },
          });
        },
        lire(nom) {
          const { format, octets } = registreDe(nom);
          return format.lire(octets);
        },
        // One for each register, and for each command: the last one given.
        surEcriture(nom, fn) {
          const registre = registreDe(nom);
          if (!registre.ecriture) {
            throw new Error(`le programme ne peut pas écrire le registre « ${nom} »`);
          }
          registre.surEcriture = fonction(fn, 'surEcriture');
        },
        surCommande(nom, fn) {
          trouver(commandes, nom, 'commande inconnue').surCommande = fonction(fn, 'surCommande');
        },
        envoyer(nom, ...valeurs) {
          const evenement = trouver(evenements, nom, 'évènement inconnu');
          const valeur = valeurs.length > 1 ? valeurs : valeurs[0];
          const octets = descriptions.ecrire(evenement, valeur, nom);
          dire({ action: 'evenement', module, service, code: evenement.numero, octets });
        },
      });
    }

    const api = {
      brancher(description) {
        const { services, ...lue } = descriptions.lire(description, nomExtension);
        if (appareilsPris + lue.appareils > limites.appareils) {
          throw new RangeError(
            `${QUOI} : ${appareilsPris + lue.appareils} modules, ${limites.appareils} au plus`,
          );
        }
        appareilsPris += lue.appareils;
        const module = modules.length + 1;
        // manque: it was unplugged, and nothing listened.
        const etat = { services, surBranchement: null, manque: false };
        modules.push(etat);
        dire({
          ...{ action: 'brancher', module, ...lue },
          services: services.map(({ classe, registres }) => ({
            classe,
            registres: [...registres.values()]
              .filter(({ octets }) => octets !== null)
              .map(({ numero, octets, ecriture }) => [numero, octets, ecriture]),
          })),
        });
        return Object.freeze({
          services: Object.freeze(services.map((s, i) => creerService(module, i, s))),
          debrancher: () => dire({ action: 'alimenter', module, oui: false }),
          rebrancher: () => dire({ action: 'alimenter', module, oui: true }),
          // fn(true): plugged again, with its first values; fn(false): unplugged, by the pupil too.
          surBranchement(fn) {
            etat.surBranchement = fonction(fn, 'surBranchement');
            if (!etat.manque) return;
            etat.manque = false;
            queueMicrotask(() => etat.surBranchement(false));
          },
        });
      },
    };

    const registreEcrit = ({ module, service, numero }) =>
      parNumero(modules[module - 1].services[service].registres, numero);
    // rangLu: of the last change that the page had when it read these bytes.
    function accorder(registre, lus, rangLu) {
      if ((registre.rang ?? 0) <= rangLu) registre.octets = lus;
    }

    const recevoir = {
      // What the program did, in its order.
      groupe({ faits }) {
        // All that it wrote before any function: it may read the others.
        for (const e of faits)
          if (e.genre === 'ecriture') accorder(registreEcrit(e), e.lus, e.rang);
        for (const { genre, octets, ...e } of faits) {
          if (genre === 'ecriture') {
            const { surEcriture, format } = registreEcrit(e);
            surEcriture?.(format.lire(octets));
            continue;
          }
          const commande = parNumero(modules[e.module - 1].services[e.service].commandes, e.numero);
          commande?.surCommande?.(commande.format.lire(octets));
        }
      },
      branchement({ module, oui, registres, rang: rangLu }) {
        for (const [service, numero, lus] of registres) {
          accorder(registreEcrit({ module, service, numero }), lus, rangLu);
        }
        const etat = modules[module - 1];
        etat.manque = !oui && etat.surBranchement === null;
        etat.surBranchement?.(oui);
      },
    };
    return { api, recevoir: (message) => recevoir[message.type]?.(message) };
  };
})();

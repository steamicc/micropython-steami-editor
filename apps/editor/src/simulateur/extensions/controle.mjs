// What comes out of the room of an extension (piece.js) is not trusted: its code may send
// anything to the page. Here only: each message is read again field by field, its texts, its
// numbers and its sizes are bounded, and an extension that sends too much is refused. What
// passes is plain data, that React shows as text.
//
// A refusal is an error (Refus) whose message is for the author of the extension, in French.
export class Refus extends Error {}

// An extension that sends more than this is stopped: at once for RAFALE messages, then
// PAR_SECONDE.
export const RAFALE = 300;
export const PAR_SECONDE = 100;

export const CODE_MAX = 256 * 1024; // bytes
const NOM_MAX = 40;
const LIBELLE_MAX = 80;
const TEXTE_MAX = 500;
const CONTROLES_MAX = 40;
const PROFONDEUR_MAX = 3;
const UTILES_MAX = 20;
const CHOIX_MAX = 50; // the options of a list
const DONNEES_MAX = 31; // of an advertisement
const VALEUR_MAX = 512; // of a characteristic, as the specification says
const DELAI_MAX_MS = 30_000; // of a connection
const INTERVALLE_MAX_MS = 10_240; // of the specification

// An object is never turned into a text: it may hold a toString() of its own.
function montrer(valeur) {
  if (typeof valeur === 'object' && valeur !== null) return 'un objet';
  const texte = typeof valeur === 'string' ? `« ${valeur} »` : String(valeur);
  return texte.length > 40 ? `${texte.slice(0, 40)}…` : texte;
}
const connu = (table, nom) => typeof nom === 'string' && Object.hasOwn(table, nom);

// A counter that empties with the time. maintenant(): ms. Gives a function that throws
// for one message too many.
export function creerDebit(maintenant = () => performance.now()) {
  let reste = RAFALE;
  let avant = maintenant();
  return () => {
    const t = maintenant();
    reste = Math.min(RAFALE, reste + ((t - avant) * PAR_SECONDE) / 1000);
    avant = t;
    reste -= 1;
    if (reste < 0) {
      throw new Refus(`trop de messages : ${PAR_SECONDE} par seconde au plus`);
    }
  };
}

const absent = (valeur) => valeur === undefined || valeur === null;

function texte(valeur, quoi, max = TEXTE_MAX) {
  if (typeof valeur !== 'string') {
    throw new Refus(`${quoi} : un texte est attendu, pas ${montrer(valeur)}`);
  }
  if (valeur.length > max) {
    throw new Refus(`${quoi} : ${valeur.length} caractères, ${max} au plus`);
  }
  return valeur;
}
const texteOuRien = (valeur, quoi, max) => (absent(valeur) ? null : texte(valeur, quoi, max));

function libelle(valeur, quoi, max = LIBELLE_MAX) {
  if (absent(valeur) || (typeof valeur === 'string' && valeur.trim() === '')) {
    throw new Refus(`${quoi} manque`);
  }
  return texte(valeur, quoi, max).trim();
}

function nombre(valeur, quoi) {
  if (typeof valeur !== 'number' || !Number.isFinite(valeur)) {
    throw new Refus(`${quoi} : un nombre est attendu, pas ${montrer(valeur)}`);
  }
  return valeur;
}

function objet(valeur, quoi) {
  if (typeof valeur !== 'object' || valeur === null || Array.isArray(valeur)) {
    throw new Refus(`${quoi} : un objet est attendu, pas ${montrer(valeur)}`);
  }
  return valeur;
}

function liste(valeur, quoi, max) {
  if (!Array.isArray(valeur)) throw new Refus(`${quoi} : une liste est attendue`);
  if (valeur.length > max) throw new Refus(`${quoi} : ${valeur.length} éléments, ${max} au plus`);
  return valeur;
}

const entier = (valeur) => (Number.isSafeInteger(valeur) && valeur > 0 ? valeur : null);

// Up to max bytes, a copy.
function donnees(valeur, quoi, max = DONNEES_MAX) {
  if (!(valeur instanceof Uint8Array)) throw new Refus(`${quoi} : un Uint8Array est attendu`);
  if (valeur.length > max) {
    throw new Refus(`${quoi} : ${valeur.length} octets, ${max} au plus`);
  }
  return Uint8Array.from(valeur);
}

// min, max, pas and valeur of a number, valeur in between.
function bornes(c, ou) {
  const min = nombre(c.min, `${ou}, min`);
  const max = nombre(c.max, `${ou}, max`);
  if (min >= max) throw new Refus(`${ou} : min doit être plus petit que max`);
  const pas = absent(c.pas) ? 1 : nombre(c.pas, `${ou}, pas`);
  if (pas <= 0) throw new Refus(`${ou}, pas : un nombre positif est attendu`);
  const valeur = absent(c.valeur) ? min : nombre(c.valeur, `${ou}, valeur`);
  return { min, max, pas, valeur: Math.min(max, Math.max(min, valeur)) };
}

const unite = (c, ou) => texteOuRien(c.unite, `${ou}, unite`, 10);
const aide = (c, ou) => texteOuRien(c.aide, `${ou}, aide`);

// The options of a list, [{ valeur, nom }], each valeur once.
function optionsDe(c, ou) {
  const vues = new Set();
  return liste(c.liste ?? [], `${ou}, liste`, CHOIX_MAX).map((element) => {
    const { valeur, nom } = objet(element, `${ou}, liste`);
    const lue = libelle(valeur, `${ou}, liste, valeur`);
    if (vues.has(lue)) throw new Refus(`${ou}, liste : deux fois la valeur « ${lue} »`);
    vues.add(lue);
    return Object.freeze({ valeur: lue, nom: libelle(nom, `${ou}, liste, nom`) });
  });
}

// What each kind of control keeps of its description. dedans(list): the controls inside.
const CONTROLES = {
  champ: (c, ou, dedans) => ({
    nom: libelle(c.nom, `${ou}, nom`),
    valeur: absent(c.valeur) ? '' : texte(c.valeur, `${ou}, valeur`),
    bouton: absent(c.bouton) ? null : libelle(c.bouton, `${ou}, bouton`),
    nomBouton: texteOuRien(c.nomBouton, `${ou}, nomBouton`, LIBELLE_MAX),
    aide: aide(c, ou),
    options: dedans(c.options ?? [], `${ou}, options`),
  }),
  nombre: (c, ou) => ({
    nom: libelle(c.nom, `${ou}, nom`),
    ...bornes(c, ou),
    unite: unite(c, ou),
    aide: aide(c, ou),
  }),
  curseur: (c, ou) => ({
    nom: libelle(c.nom, `${ou}, nom`),
    ...bornes(c, ou),
    unite: unite(c, ou),
  }),
  bouton: (c, ou) => ({ nom: libelle(c.nom, `${ou}, nom`) }),
  // valeur: '' when nothing is chosen, or when what was chosen is no longer in the list.
  choix(c, ou) {
    const options = optionsDe(c, ou);
    const valeur = texteOuRien(c.valeur, `${ou}, valeur`) ?? '';
    return {
      nom: libelle(c.nom, `${ou}, nom`),
      liste: Object.freeze(options),
      valeur: options.some((o) => o.valeur === valeur) ? valeur : '',
    };
  },
  valeur: (c, ou) => ({
    nom: libelle(c.nom, `${ou}, nom`),
    valeur: typeof c.valeur === 'number' ? String(c.valeur) : (texteOuRien(c.valeur, ou) ?? ''),
    unite: unite(c, ou),
  }),
  journal: (c, ou) => ({
    nom: libelle(c.nom, `${ou}, nom`),
    vide: texteOuRien(c.vide, `${ou}, vide`),
  }),
  ligne: (c, ou) => ({ texte: texteOuRien(c.texte, `${ou}, texte`) ?? '' }),
  groupe: (c, ou, dedans) => ({
    nom: libelle(c.nom, `${ou}, nom`),
    valeur: Boolean(c.valeur ?? c.ouvert),
    contenu: dedans(c.contenu ?? [], `${ou}, contenu`),
  }),
};

// What every control has. visible: false hides it, with what it holds.
const commun = (c) => ({ type: c.type, id: c.id, visible: c.visible !== false });

// The controls of a panel, [{ type, id, ... }]: those of CONTROLES, with their defaults. One
// without an id (a line that never changes) gets one that no author can write.
export function lirePanneau(description) {
  const ids = new Set();
  let nombreDeControles = 0;
  const lire = (elements, quoi, profondeur) =>
    liste(elements, quoi, CONTROLES_MAX).map((element) => {
      nombreDeControles += 1;
      if (nombreDeControles > CONTROLES_MAX) {
        throw new Refus(`panneau.decrire : ${CONTROLES_MAX} contrôles au plus`);
      }
      if (profondeur > PROFONDEUR_MAX) throw new Refus('panneau.decrire : trop de groupes');
      const c = objet(element, quoi);
      if (!connu(CONTROLES, c.type)) {
        throw new Refus(
          `type inconnu, ${montrer(c.type)} : ${Object.keys(CONTROLES).join(', ')} sont possibles`,
        );
      }
      if (absent(c.id) && c.type !== 'ligne') throw new Refus(`${c.type} : « id » manque`);
      const id = absent(c.id) ? `_${nombreDeControles}` : c.id;
      if (!absent(c.id) && !(typeof c.id === 'string' && /^[a-z][\w-]{0,39}$/i.test(c.id))) {
        throw new Refus(`id ${montrer(c.id)} : des lettres sans accent et des chiffres`);
      }
      if (ids.has(id)) throw new Refus(`deux contrôles ont l’id « ${id} »`);
      ids.add(id);
      const dedans = (suite, ou) => lire(suite, ou, profondeur + 1);
      return Object.freeze({
        ...commun({ ...c, id }),
        ...CONTROLES[c.type](c, `« ${id} »`, dedans),
      });
    });
  return Object.freeze(lire(description, 'panneau.decrire', 1));
}

// A control with these fields changed, checked as at first. What it holds stays.
export function changerControle(controle, champs) {
  const { contenu, options } = controle;
  const { type, id } = controle;
  const change = { ...controle, ...objet(champs, 'panneau.changer'), type, id };
  const lu = CONTROLES[type](change, `« ${id} »`, () => contenu ?? options);
  return Object.freeze({ ...commun(change), ...lu });
}

function utiles(valeur) {
  if (absent(valeur)) return {};
  const { classes, fonctions, modules } = objet(valeur, 'utile');
  const noms = (l, quoi) => liste(l ?? [], quoi, UTILES_MAX).map((n) => texte(n, quoi, 60));
  return {
    classes: noms(classes, 'utile.classes'),
    fonctions: noms(fonctions, 'utile.fonctions'),
    modules: noms(modules, 'utile.modules'),
  };
}

// The Bluetooth numbers written in 128 bits all end like this.
const COURT = /^0000([\da-f]{4})-0000-1000-8000-00805f9b34fb$/;

// An UUID as text, in one way of the several ones: '181a', else 128 bits with dashes.
export function uuid(valeur, quoi) {
  const lu = typeof valeur === 'string' ? valeur.trim().toLowerCase() : '';
  if (!/^([\da-f]{4}|[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12})$/.test(lu)) {
    throw new Refus(
      `${quoi} : un UUID est attendu, comme '181a' ou '6e400001-b5a3-f393-e0a9-e50e24dcca9e', pas ${montrer(valeur)}`,
    );
  }
  return COURT.exec(lu)?.[1] ?? lu;
}

// Of a connection: lien null is one that does not exist.
const caracteristiqueDe = (m, quoi) => ({
  lien: entier(m.lien),
  service: uuid(m.service, `${quoi}, service`),
  caracteristique: uuid(m.caracteristique, `${quoi}, caracteristique`),
});

const RADIO = {
  annoncer(m) {
    const intervalle = nombre(m.intervalle, 'radio.annoncer, intervalle');
    if (intervalle < 20 || intervalle > INTERVALLE_MAX_MS) {
      throw new Refus(`radio.annoncer, intervalle : de 20 à ${INTERVALLE_MAX_MS} ms`);
    }
    return {
      donnees: donnees(m.donnees, 'radio.annoncer'),
      reponse: absent(m.reponse) ? null : donnees(m.reponse, 'radio.annoncer, reponse'),
      intervalle,
    };
  },
  arreterAnnonce: () => ({}),
  scanner: (m) => ({ reponses: Boolean(m.reponses) }),
  arreterScan: () => ({}),
  connecter(m) {
    const adresse = typeof m.adresse === 'string' ? m.adresse.toLowerCase() : '';
    if (!/^[\da-f]{2}(:[\da-f]{2}){5}$/.test(adresse)) {
      throw new Refus(
        `radio.connecter : une adresse est attendue, comme 'c0:01:02:03:04:05', pas ${montrer(m.adresse)}`,
      );
    }
    const delai = nombre(m.delai, 'radio.connecter, delai');
    if (delai < 100 || delai > DELAI_MAX_MS) {
      throw new Refus(`radio.connecter, delai : de 100 à ${DELAI_MAX_MS} ms`);
    }
    return { adresse, delai };
  },
  lire: (m) => caracteristiqueDe(m, 'lien.lire'),
  ecrire: (m) => ({
    ...caracteristiqueDe(m, 'lien.ecrire'),
    octets: donnees(m.octets, 'lien.ecrire', VALEUR_MAX),
    reponse: typeof m.reponse === 'boolean' ? m.reponse : null,
  }),
  suivre: (m) => caracteristiqueDe(m, 'lien.suivre'),
  fermer: (m) => ({ lien: entier(m.lien) }),
};

const MESSAGES = {
  ouverte: () => ({}),
  vivant: () => ({}),
  pret: (m) => ({ nom: libelle(m.nom, 'nom', NOM_MAX), utile: utiles(m.utile) }),
  erreur: (m) => ({
    message: typeof m.message === 'string' ? m.message.slice(0, TEXTE_MAX) : '',
    syntaxe: m.syntaxe === true,
  }),
  panneau: (m) => ({ controles: lirePanneau(m.controles) }),
  changer: (m) => ({ id: texte(m.id, 'id'), champs: objet(m.champs, 'panneau.changer') }),
  ajouter(m) {
    const { de, texte: contenu, envoye } = objet(m.message, 'panneau.ajouter');
    return {
      id: texte(m.id, 'id'),
      message: {
        de: texteOuRien(de, 'panneau.ajouter, de', LIBELLE_MAX),
        texte: texte(contenu, 'panneau.ajouter, texte'),
        envoye: envoye === true,
      },
    };
  },
  suivre: (m) => ({ nom: libelle(m.nom, 'programme.suivreAppel', LIBELLE_MAX) }),
  reponse: (m) => ({
    n: entier(m.n),
    erreur: texteOuRien(m.erreur, 'la phrase renvoyée par action'),
  }),
  radio(m) {
    if (!connu(RADIO, m.action)) throw new Refus('message inconnu');
    return { action: m.action, n: entier(m.n), ...RADIO[m.action](m) };
  },
};

// The line of the extension that a message comes from, null when it does not say it.
export const ligneDe = (data) => entier(data?.ligne);

// A message of the harness (harnais.js), read again: { type, ... }. Throws a Refus.
export function lireMessage(data) {
  const type = data?.type;
  if (!connu(MESSAGES, type)) throw new Refus('message inconnu');
  return { type, ...MESSAGES[type](data) };
}

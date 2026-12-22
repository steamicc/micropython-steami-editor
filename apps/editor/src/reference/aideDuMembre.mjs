// What to write instead of a name that Pyright does not know after a dot, led.onn, or in an
// import, from steami import Ledd. Over the analysis of portee.mjs. Pure.
//
// aideDuMembre(analyse, api, { nom, de }) -> { aide: 'membre', objet, proposition }, or null:
//   not sure, nothing is to be said. Pyright and the completion have to agree, and the name must
//   exist nowhere: neither in Python, nor on the board, nor in the project.
//   objet: what is written before the dot, null when it is long; proposition: the only close
//   name, or null.
// aideDeLImport(analyse, api, { nom, de }) -> { aide: 'importe', objet, proposition }, or null;
//   objet: the module.
// options: { sure, autres }. sure: the program has just failed there, there is nothing to be
//   careful of; autres: what autresFichiers(fichiers, ouvert) gives, the analyses of the other
//   files of the project: they may give names to the objects of this one.
import { meresDe } from './classes.mjs';
import { membres } from './modele.mjs';
import { analyserTexte, membresSiens, resultatDe } from './portee.mjs';
import { PYTHON } from './python.mjs';
import { typePython } from './types.mjs';
import { aLesMemesLettres, aUneLettre, seul } from './voisins.mjs';

// top is one letter away from pop, and set from get: a short name with another letter is
// another name; not RDE, which has the letters of RED.
const LETTRES_MIN = 3;
const LETTRES_MIN_CHANGEE = 4;
// The module of our library that is described whole (scripts/pyright.mjs).
const COMPLET = 'steami';
const OBJET_COURT = /^[A-Za-z_\u00a1-\uffff][\w.\u00a1-\uffff]{0,19}$/;

const noeudA = ({ arbre }, position) => arbre.resolveInner(position, 1);

function nomProche(nom, noms) {
  const autres = noms.filter((n) => n !== nom);
  const memes = autres.filter((n) => aLesMemesLettres(n, nom));
  if (memes.length > 0) return seul(memes);
  return seul(
    autres.filter((n) => {
      const changee = n.length === nom.length && [...n].sort().join() !== [...nom].sort().join();
      const min = changee ? LETTRES_MIN_CHANGEE : LETTRES_MIN;
      return nom.length >= min && aUneLettre(nom, n);
    }),
  );
}

// The description of this module, and of its classes, has every name. In those of MicroPython,
// some are missing: time.strftime, asyncio.Loop.
const estComplet = (api, module) => module === COMPLET || api.modules[module]?.source === 'projet';

// { noms, complet }: the names after the dot, as the completion gives them; null when it does
// not know. complet: there is no other one.
function nomsApres(analyse, api, avant, prive) {
  const valeur = resultatDe(analyse, api, avant);
  const { genre, module, classe = null } = valeur ?? {};
  if (!genre || genre === 'autre') return null;
  const siens = membresSiens(analyse, api, avant, valeur);
  if (siens) {
    const meres = [...analyse.siennes.values()]
      .filter((s) => s.valeur.estClasse)
      .flatMap(({ noeud }) => meresDe(noeud).map((mere) => resultatDe(analyse, api, mere)));
    // Nobody knows what a class from elsewhere has, nor the private names of the library.
    if (meres.some((mere) => !mere)) return null;
    if (prive && !(analyse.lire(avant) === 'self' && meres.every((m) => m.genre === 'sienne')))
      return null;
    return { noms: siens.map(({ nom }) => nom), complet: true };
  }
  if (prive) return null;
  const type = genre === 'donnee' ? typePython(api, valeur) : null;
  if (genre === 'donnee' ? !type : !module) return null;
  const noms = membres(api, type ? null : module, type ?? classe).map(({ nom }) => nom);
  // A number, bytes: nobody has described them.
  return noms.length > 0 ? { noms, complet: type !== null || estComplet(api, module) } : null;
}

// ---- A name that exists for something else is never reported: nobody can follow all that a
// variable holds, through the other classes and the other files.

// Those that the types of Pyright leave out (it knows the others, see existe in pyright.mjs):
// bluetooth, aioble, and a few.
const NON_DECRITS =
  'gap_advertise gap_scan gap_connect gap_disconnect gap_pair gap_passkey ' +
  'gatts_register_services gatts_read gatts_write gatts_notify gatts_indicate gatts_set_buffer ' +
  'gattc_discover_services gattc_discover_characteristics gattc_discover_descriptors ' +
  'gattc_read gattc_write gattc_exchange_mtu l2cap_listen l2cap_accept l2cap_connect ' +
  'l2cap_disconnect l2cap_send l2cap_recvinto ' +
  'addr addr_hex addr_type adv_data authenticated bonded characteristic characteristics ' +
  'connectable connection descriptor descriptors device disconnect disconnected encrypted ' +
  'exchange_mtu indicate indicated key_size manufacturer mtu notified on_read our_mtu pair ' +
  'peer_mtu properties recvinto resp_data service services uuid written ' +
  'getvalue pend_throw';

const partout = new WeakMap(); // api -> Set: all the names of Python and of the board
function existeAilleurs(api, nom) {
  if (!partout.has(api)) {
    const noms = new Set(NON_DECRITS.split(' '));
    const ajouter = (liste) => liste.forEach((m) => noms.add(m.nom));
    for (const type of Object.keys(PYTHON)) ajouter(membres(api, null, type));
    for (const [module, { classes = {}, instances }] of Object.entries(api.modules)) {
      ajouter(membres(api, module, null));
      for (const c of [...Object.keys(classes), ...Object.keys(instances ?? {})])
        ajouter(membres(api, module, c));
    }
    partout.set(api, noms);
  }
  return partout.get(api).has(nom);
}

// They give names, or read those of an object, without writing them; or the program also runs
// on something else than the board.
const CACHENT =
  /\b(exec|execfile|globals|locals|dir)\s*\(|\bsetattr\b|__(setattr|dict)__|\bimport\s*\*|\bsys\s*\.\s*(implementation|platform|version)/;

const textes = new WeakMap(); // Analyse -> the texts of the program, with those of its f-strings
function textesDe(analyse) {
  if (!textes.has(analyse)) {
    const lus = [];
    analyse.arbre.iterate({
      enter({ name, node }) {
        if (/String$/.test(name)) lus.push(analyse.lire(node));
      },
    });
    textes.set(analyse, lus.join('\n'));
  }
  return textes.get(analyse);
}

// Whether a file of the project gives this name to some object or in some class, or has it in a
// text: hasattr(led, 'bleu'), namedtuple('P', 'largeur hauteur').
function existeDansLeProjet(analyses, nom) {
  const mot = new RegExp(`\\b${nom}\\b`);
  const dansUneClasse = (p) =>
    (p.genre === 'classe' && p.liaisons.has(nom)) || p.dedans.some(dansUneClasse);
  return analyses.some(
    (analyse) =>
      analyse.attributs.has(nom) ||
      CACHENT.test(analyse.texte) ||
      mot.test(textesDe(analyse)) ||
      dansUneClasse(analyse.portees),
  );
}

export function aideDuMembre(analyse, api, { nom, de }, { sure = false, autres = [] } = {}) {
  const noeud = noeudA(analyse, analyse.vers(de)).parent;
  if (noeud?.name !== 'MemberExpression') return null;
  const avant = noeud.firstChild;
  const connus = nomsApres(analyse, api, avant, nom.startsWith('_'));
  const proposition = nomProche(nom, connus?.noms ?? []);
  if (!sure) {
    if (!connus || connus.noms.includes(nom) || (!proposition && !connus.complet)) return null;
    if (existeAilleurs(api, nom) || existeDansLeProjet([analyse, ...autres], nom)) return null;
  }
  const ecrit = analyse.lire(avant);
  return { aide: 'membre', objet: OBJET_COURT.test(ecrit) ? ecrit : null, proposition };
}

export function aideDeLImport(analyse, api, { nom, de }, { autres = [] } = {}) {
  const noeud = noeudA(analyse, analyse.vers(de)).parent;
  if (noeud?.name !== 'ImportStatement') return null;
  const [, module] = /^from\s+([\w.]+)\s+import\b/.exec(analyse.lire(noeud)) ?? [];
  if (!module || nom.startsWith('_')) return null;
  const connus = membres(api, module, null).map((m) => m.nom);
  const proposition = nomProche(nom, connus);
  if (connus.includes(nom) || (!proposition && !estComplet(api, module))) return null;
  if (existeDansLeProjet([analyse, ...autres], nom)) return null;
  return { aide: 'importe', objet: module, proposition };
}

// The analyses of the other files of a project, once for each text.
const analyses = new Map(); // text -> Analyse
const ANALYSES_MAX = 50;
export function autresFichiers(fichiers, ouvert) {
  return fichiers
    .filter(({ nom }) => nom.endsWith('.py') && nom !== ouvert)
    .map(({ contenu }) => {
      if (analyses.size > ANALYSES_MAX) analyses.clear();
      if (!analyses.has(contenu)) analyses.set(contenu, analyserTexte(contenu));
      return analyses.get(contenu);
    });
}

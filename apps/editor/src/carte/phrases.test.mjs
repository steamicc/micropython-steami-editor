import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACTIONS,
  ATTENTES,
  CODES_DITS,
  ECHECS,
  ErreurLecteur,
  REPONSES,
  dire,
  erreurPour,
  pourMicropython,
  texteDe,
} from '@steamicc/board-connection';
import { TEXTES } from '../textes/fr.mjs';
import { phraseDe, phraseDeConnexion, phrasesDeLaCarte } from './phrases.mjs';
import { ID_EDITEUR } from './situation.mjs';
import { texteErreur } from './tache.mjs';

// The data that a code may have, all of them, with a name that looks like a text.
const NOM = "l'eau « x ».py";
const DONNEES = {
  ...{ bibliotheques: ['jacdac'], bibliotheque: 'jacdac', une: 'a', autre: 'b', nom: NOM },
  ...{ statut: 404, taille: 32, brut: "Can't do", octet: 7 },
  ...{ action: 'ecrire', attente: 'invite', quoi: 'octet', etape: 'connexion' },
};
const CLES = { action: ACTIONS, attente: ATTENTES, quoi: REPONSES, etape: Object.keys(ECHECS) };
const SITUATIONS = [null, { type: 'envoi' }].flatMap((tache) =>
  [false, true].map((choisirCarte) => ({ tache, choisirCarte })),
);
const AUTRE = 'The sentence of the package.';

test('each code of the package has its sentence, in the words of the editor', () => {
  for (const code of CODES_DITS) {
    for (const [cle, valeurs] of Object.entries(CLES)) {
      for (const valeur of valeurs) {
        for (const situation of SITUATIONS) {
          const dit = pourMicropython(dire(code, { ...DONNEES, [cle]: valeur }));
          const phrase = phraseDe(dit, AUTRE, situation);
          assert.notEqual(phrase, AUTRE, code);
          assert.match(phrase, /^[A-ZÀÉ].*[.…)]$/, code);
          assert.doesNotMatch(phrase, /undefined|\[object|=>/, `${code} ${valeur}`);
          assert.doesNotMatch(phrase, /Essayer sur la carte|cet exemple|\.bin/, code);
          const sansDonnees = phrase.replaceAll(NOM, '').replaceAll(DONNEES.brut, '');
          assert.doesNotMatch(sansDonnees, /'/, code);
        }
      }
    }
  }
});

test('a name is shown as it is', () => {
  assert.equal(
    phraseDe(dire('nom-refuse', { nom: NOM }), ''),
    `Nom de fichier refusé : « ${NOM} ».`,
  );
  assert.match(
    phraseDe(dire('fichier-absent', { action: 'lire', nom: '/flash/a.py' }), ''),
    /^Impossible de lire \/flash\/a\.py : /,
  );
  assert.match(
    phraseDe(dire('est-un-dossier', { action: 'ecrire', nom: '/flash/a.py' }), ''),
    /^Impossible d’écrire \/flash\/a\.py : /,
  );
});

test('what to do next: the button, or to try again, and « Carte » when it is to be chosen', () => {
  const perdue = (situation) => phraseDe(dire('carte-perdue'), '', situation);
  assert.match(perdue(), /, puis cliquer de nouveau sur « Essayer »\.$/);
  assert.match(perdue({ choisirCarte: true }), /, puis choisir « Carte » et cliquer de nouveau/);
  // Another action than « Essayer », which is not the button to use again.
  for (const choisirCarte of [false, true])
    assert.match(perdue({ tache: { type: 'envoi' }, choisirCarte }), /, puis réessayer\.$/);
  const partie = (situation) => phraseDe(dire('deconnectee'), '', situation);
  assert.match(partie(), /« Essayer » pour le relancer\.$/);
  assert.match(partie({ choisirCarte: true }), /« Essayer » pour le relancer, .* « Carte »\.$/);
});

// « Préparer les cartes »: another screen, with its own button and nothing to run.
test('the connection, for another screen: its button, and nothing about a program', () => {
  const lire = (dit) =>
    phraseDeConnexion({ erreur: texteDe(dit), erreurDite: dit }, { bouton: 'Reconnecter' });
  const codes = [
    ...['aucun-choix', 'usb-interdit', 'acces-refuse', 'deja-utilisee', 'sans-carte'],
    ...['debranchee', 'debranchee-usb', 'transfert', 'flash-en-cours', 'dapjs-introuvable'],
    ...['daplink-decale', 'echec'],
  ];
  for (const code of codes) {
    const phrase = lire(dire(code, code === 'echec' ? { etape: 'connexion', brut: 'x' } : {}));
    assert.doesNotMatch(phrase, /Essayer|\.bin|programme\.$|Arduino|choisir/, code);
  }
  assert.equal(
    lire(dire('debranchee')),
    'La carte a été déconnectée : la rebrancher si besoin, puis cliquer sur « Reconnecter ».',
  );
  assert.match(lire(dire('acces-refuse')), /« Linux : accès à la carte ».*puis réessayer\.$/);
  // In the editor, the program may be run by something else meanwhile.
  assert.match(phraseDe(dire('acces-refuse'), ''), /Thonny ou mpremote peuvent lancer/);
  assert.equal(phraseDeConnexion({ erreur: null, erreurDite: null }, { bouton: 'X' }), null);
});

test('a new code, or a new key: the sentence that came, with our apostrophes', () => {
  const texte = "L'installation n'a pas abouti : 'main.py' reste à l'écran.";
  const attendu = "L’installation n’a pas abouti : 'main.py' reste à l’écran.";
  for (const dit of [
    { code: 'nouveau', donnees: {} },
    { code: 'constructor' },
    { code: 'fichier-absent', donnees: { action: 'nouvelle', nom: 'a' } },
    { code: 'sans-reponse', donnees: { attente: 'nouvelle' } },
    { code: 'reponse-inattendue', donnees: { quoi: 'nouvelle' } },
    { code: 'echec', donnees: { etape: 'nouvelle', brut: 'a' } },
  ])
    assert.equal(phraseDe(dit, texte), attendu, dit.code);
  // Ours: nothing to change, and the names in it are kept.
  for (const dit of [null, undefined]) assert.equal(phraseDe(dit, texte), texte);
  assert.equal(phraseDe(null, null), null);
});

test('texteErreur: an error of the board, in our words, for another action than Essayer', () => {
  const perdue = 'La carte a été déconnectée : la rebrancher si besoin, puis réessayer.';
  assert.equal(texteErreur(erreurPour(dire('sans-carte'), 'sans-carte')), perdue);
  assert.equal(
    texteErreur({ name: 'NotFoundError', message: 'The device was disconnected.' }),
    perdue,
  );
  assert.match(
    texteErreur(new Error("Can't do")),
    /^L’envoi à la carte a échoué : .* \(Can't do\)$/,
  );
  // One of ours, with a name.
  assert.equal(texteErreur(new ErreurLecteur("Déjà là : l'eau.py.")), "Déjà là : l'eau.py.");
});

// What is on screen: the states of the package, with its own sentence beside each code.
const etats = ({ message = null, erreur = null, carte = null, ...session }) => ({
  etatCarte: {
    ...{ progression: null, dernierClic: ID_EDITEUR },
    ...{ erreur: texteDe(carte), erreurDite: carte },
  },
  etatSession: {
    ...{ actif: ID_EDITEUR, etape: 'fini', tache: null },
    ...{ message: texteDe(message), messageDit: message },
    ...{ erreur: texteDe(erreur), erreurDite: erreur },
    ...session,
  },
});
const montrer = (partie, choisirCarte = false) =>
  phrasesDeLaCarte({ ...etats(partie), choisirCarte });
const RELANCER = /cliquer de nouveau sur « Essayer »\.$/;

test('on screen: the message, the error and the one of the connection, in our words', () => {
  assert.match(
    montrer({ message: dire('deconnectee') }).message,
    /sur « Essayer » pour le relancer\.$/,
  );
  assert.equal(montrer({ etape: 'connexion' }).message, 'Connexion à la carte…');
  assert.match(montrer({ erreur: dire('carte-prise') }).erreur, RELANCER);
  assert.match(montrer({ carte: dire('debranchee') }).erreurCarte, RELANCER);
  // The situation of the moment.
  assert.match(montrer({ erreur: dire('carte-perdue') }, true).erreur, /choisir « Carte »/);
  assert.match(montrer({ carte: dire('debranchee') }, true).erreurCarte, /choisir « Carte »/);
  const tache = { type: 'envoi' };
  assert.match(montrer({ tache, erreur: dire('carte-perdue') }).erreur, /puis réessayer\.$/);
  assert.match(montrer({ tache, carte: dire('debranchee') }).erreurCarte, /puis réessayer\.$/);
  assert.deepEqual(montrer({}), {
    ...{ message: null, erreur: null, erreurCarte: null },
    progression: { valeur: null, texte: 'Préparation de la carte…' },
  });
});

test('on screen: the board unplugged once it has its program is not an error', () => {
  const { etatCarte, etatSession } = etats({ carte: dire('debranchee') });
  const partie = { ...etatSession, message: TEXTES.envoiDeconnecte, messageDit: null };
  const vues = phrasesDeLaCarte({ etatCarte, etatSession: partie, choisirCarte: false });
  assert.deepEqual([vues.message, vues.erreurCarte], [TEXTES.envoiDeconnecte, null]);
});

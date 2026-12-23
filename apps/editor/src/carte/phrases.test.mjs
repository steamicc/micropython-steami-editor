import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACTIONS,
  ATTENTES,
  CODES_DITS,
  ECHECS,
  REPONSES,
  dire,
  pourMicropython,
} from '@steamicc/board-connection';
import { phraseDe } from './phrases.mjs';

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

test('without a code, or with a new one: the sentence that came, with our apostrophes', () => {
  const texte = "L'installation n'a pas abouti : 'main.py' reste à l'écran.";
  const attendu = "L’installation n’a pas abouti : 'main.py' reste à l’écran.";
  for (const dit of [null, undefined, { code: 'nouveau', donnees: {} }, { code: 'constructor' }])
    assert.equal(phraseDe(dit, texte), attendu);
  assert.equal(phraseDe(null, null), null);
});

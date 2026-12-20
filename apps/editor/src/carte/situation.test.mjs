import assert from 'node:assert/strict';
import test from 'node:test';
import { SESSION_INITIALE } from '@steamicc/board-connection/deroulement';
import {
  aFinirAvantDeFermer,
  attendLaCarte,
  essaiTourne,
  etatSaisie,
  ligneEnRoute,
  messagesCarte,
  programmeEnMarche,
  programmeTourne,
} from './situation.mjs';

const session = (champs) => ({ ...SESSION_INITIALE, ...champs });
const connectee = { connectee: true, occupee: false };

test('situation: a line typed is on its way while it opens the REPL or is written', () => {
  for (const saisie of ['ouverture', 'ecriture']) assert.equal(ligneEnRoute({ saisie }), true);
  for (const saisie of [null, 'prete', 'commande', 'bloc'])
    assert.equal(ligneEnRoute({ saisie }), false);
});

test('situation: an action waits for the board while it can be stopped, stops or asks', () => {
  for (const etape of ['dependances', 'fichiers', 'programme', 'arret', 'question']) {
    assert.equal(attendLaCarte(session({ etape })), true, etape);
  }
  for (const etape of ['repos', 'fini', 'installation']) {
    assert.equal(attendLaCarte(session({ etape })), false, etape);
  }
});

test('situation: the program of Essayer, of a send, an exchange of the editor', () => {
  const programme = session({ etape: 'programme' });
  const envoi = session({ etape: 'programme', tache: { type: 'envoi', programme: true } });
  const liste = session({ etape: 'programme', tache: { type: 'liste', programme: false } });
  assert.equal(essaiTourne(programme), true);
  assert.equal(essaiTourne(envoi), false);
  assert.deepEqual([programme, envoi, liste].map(programmeTourne), [true, true, false]);
  // While the files of Essayer are on their way, the program is under way (its
  // console is followed, Arrêter stops it) but does not run yet.
  const fichiers = session({ etape: 'fichiers' });
  assert.equal(programmeTourne(fichiers), true);
  assert.equal(programmeEnMarche(fichiers), false);
  assert.equal(programmeEnMarche(programme), true);
  assert.equal(programmeEnMarche(liste), false);
});

test('situation: closing the page is asked during an install or a send only', () => {
  assert.equal(aFinirAvantDeFermer(session({ etape: 'installation' })), true);
  const envoi = { type: 'envoi', programme: false };
  assert.equal(aFinirAvantDeFermer(session({ etape: 'programme', tache: envoi })), true);
  const liste = { type: 'liste', programme: false };
  assert.equal(aFinirAvantDeFermer(session({ etape: 'programme', tache: liste })), false);
  assert.equal(aFinirAvantDeFermer(session({ etape: 'programme' })), false);
});

test('situation: the field of the console', () => {
  const champ = (etatCarte, champs, saisie = true) =>
    etatSaisie({ etatCarte, etatSession: session(champs) }, { saisie });
  assert.equal(champ({ connectee: false }, {}), 'carte');
  assert.equal(champ(connectee, { etape: 'programme' }), 'programme');
  assert.equal(champ(connectee, {}), 'possible');
  assert.equal(champ(connectee, { saisie: 'bloc' }), 'bloc');
  assert.equal(champ(connectee, {}, false), 'occupee');
  // A line on its way keeps the field open for the next one.
  assert.equal(champ(connectee, { saisie: 'ecriture' }, false), 'possible');
});

test('situation: what the messages under the code show', () => {
  const vus = (etatCarte, champs) => messagesCarte({ etatCarte, etatSession: session(champs) });
  assert.deepEqual(vus(connectee, { etape: 'programme' }), {
    dejaDit: true,
    boucle: false,
    installation: false,
  });
  assert.equal(vus(connectee, { etape: 'programme', message: 'm' }).dejaDit, false);
  assert.equal(vus(connectee, { etape: 'fini', boucle: true }).boucle, true);
  assert.equal(vus(connectee, { etape: 'fini', boucle: true, erreur: 'e' }).boucle, false);
  assert.equal(vus(connectee, { etape: 'programme', boucle: true }).boucle, false);
  const flash = { connectee: true, occupee: true };
  assert.equal(vus(flash, { etape: 'installation' }).installation, true);
  assert.equal(vus(connectee, { etape: 'installation' }).installation, false);
});

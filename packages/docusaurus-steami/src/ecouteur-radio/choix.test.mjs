// Tests unitaires de la logique du choix automatique de la sonde (choix.mjs).

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  BOUTONS_CONFIRMATION,
  RAISONS,
  issueEchecMicroPython,
  libellePastille,
  optionsFiltre,
  peutReprendreArduino,
  statutPastille,
  suiteConfirmation,
  texteConfirmationArduino,
} from './choix.mjs';
import { VERSION_MIN_FIRMWARE } from './logique.mjs';
import { ErreurSansMicroPython, ID_ECOUTEUR } from './sonde.mjs';

describe('issue d’un échec de la sonde MicroPython', () => {
  it('propose la sonde Arduino quand MicroPython ne répond pas', () => {
    assert.deepEqual(issueEchecMicroPython(new ErreurSansMicroPython('x')), {
      issue: 'proposer-arduino',
      raison: RAISONS.SANS_MICROPYTHON,
    });
  });

  it('garde le message d’une erreur ordinaire, sans encart (connexion annulée)', () => {
    assert.deepEqual(
      issueEchecMicroPython(new Error('Connexion à la carte annulée ou impossible.')),
      {
        issue: 'erreur',
        message: 'Connexion à la carte annulée ou impossible.',
      },
    );
  });

  it('donne un message par défaut sans erreur exploitable', () => {
    const issue = issueEchecMicroPython(undefined);
    assert.equal(issue.issue, 'erreur');
    assert.ok(issue.message.length > 0);
  });
});

describe('texte et boutons de l’encart de confirmation', () => {
  it('indique la version minimale quand le firmware est trop ancien', () => {
    const texte = texteConfirmationArduino(RAISONS.FIRMWARE_ANCIEN);
    assert.ok(texte.includes(VERSION_MIN_FIRMWARE));
    assert.ok(texte.includes('0.72.0'));
    assert.ok(texte.includes('remplace le programme'));
  });

  it('prévient que la sonde remplace le programme quand MicroPython manque', () => {
    assert.ok(texteConfirmationArduino(RAISONS.SANS_MICROPYTHON).includes('remplace le programme'));
  });

  it('dit dans les deux cas que MicroPython est effacé et à réinstaller', () => {
    for (const raison of Object.values(RAISONS)) {
      const texte = texteConfirmationArduino(raison);
      assert.ok(texte.includes('efface MicroPython'), raison);
      assert.ok(texte.includes('réinstaller'), raison);
    }
    assert.ok(
      texteConfirmationArduino(RAISONS.SANS_MICROPYTHON).startsWith(
        'MicroPython ne répond pas sur cette carte',
      ),
    );
  });

  it('a la forme [valeur, libellé] attendue par Encart, action en premier', () => {
    assert.deepEqual(
      BOUTONS_CONFIRMATION.map((b) => [...b]),
      [
        ['installer', 'Installer la sonde'],
        ['annuler', 'Annuler'],
      ],
    );
  });

  it('installe sur « installer » et revient à l’état prêt sinon', () => {
    assert.equal(suiteConfirmation('installer'), 'installer-arduino');
    assert.equal(suiteConfirmation('annuler'), 'pret');
    assert.equal(suiteConfirmation(undefined), 'pret');
  });
});

describe('libellé de la pastille', () => {
  it('nomme la sonde pendant l’écoute', () => {
    assert.equal(
      libellePastille({ statut: 'connectee', ecoute: true, nomSonde: 'STeaMi-39FA' }),
      'écoute en cours (STeaMi-39FA)',
    );
    assert.equal(libellePastille({ statut: 'connectee', ecoute: true }), 'écoute en cours');
  });

  it('laisse le libellé commun hors écoute', () => {
    assert.equal(libellePastille({ statut: 'deconnectee', ecoute: false }), undefined);
  });
});

describe('options du filtre par groupe', () => {
  it('liste les groupes entendus, triés et distincts', () => {
    assert.deepEqual(optionsFiltre([{ groupe: 3 }, { groupe: 0 }, { groupe: 3 }], 'tous'), [0, 3]);
  });

  it('garde le groupe sélectionné même s’il n’émet plus', () => {
    assert.deepEqual(optionsFiltre([{ groupe: 0 }], 5), [0, 5]);
  });

  it('ne duplique pas le groupe sélectionné déjà présent', () => {
    assert.deepEqual(optionsFiltre([{ groupe: 5 }, { groupe: 1 }], 5), [1, 5]);
  });
});

describe('reprise de la sonde Arduino sans nouveau flash', () => {
  const carteSonde = { connectee: true, programmeActif: ID_ECOUTEUR };
  it('reprend seulement si la dernière sonde est Arduino et tourne encore sur la carte', () => {
    assert.equal(peutReprendreArduino(carteSonde, 'usb-arduino'), true);
    assert.equal(peutReprendreArduino(carteSonde, 'usb-mpy'), false);
    assert.equal(peutReprendreArduino(carteSonde, null), false);
    assert.equal(peutReprendreArduino({ ...carteSonde, connectee: false }, 'usb-arduino'), false);
    assert.equal(
      peutReprendreArduino({ ...carteSonde, programmeActif: 'c04-client' }, 'usb-arduino'),
      false,
    );
  });
});

describe('statut de la pastille', () => {
  const connectee = { connexion: false, connectee: true, occupee: false, programmeActif: null };

  it('est « programme » (vert) pendant l’écoute MicroPython, qui tourne dans le REPL', () => {
    assert.equal(statutPastille(connectee, 'usb-mpy'), 'programme');
  });

  it('est « programme » pendant l’écoute Arduino', () => {
    assert.equal(
      statutPastille({ ...connectee, programmeActif: ID_ECOUTEUR }, 'usb-arduino'),
      'programme',
    );
  });

  it('reste « connectee » hors écoute, même avec la sonde Arduino encore sur la carte', () => {
    assert.equal(statutPastille({ ...connectee, programmeActif: ID_ECOUTEUR }, null), 'connectee');
  });

  it('garde les états de connexion, de téléversement et de déconnexion', () => {
    assert.equal(statutPastille({ ...connectee, connexion: true }, null), 'connexion');
    assert.equal(statutPastille({ ...connectee, occupee: true }, 'usb-mpy'), 'televersement');
    assert.equal(statutPastille({ ...connectee, connectee: false }, 'usb-mpy'), 'deconnectee');
  });
});

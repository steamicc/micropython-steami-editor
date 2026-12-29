// Tests de la logique pure du composant EssayerExemple.
// Lancer : npm run test:js
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONSEIL_REINITIALISATION,
  ErreurLecteur,
  INTERVALLE_ACTIVITE_MS,
  LIBELLES_STATUT,
  TEXTE_PREPARATION,
  LONGUEUR_LIGNE_MAX,
  TamponLignes,
  activiteASignaler,
  telechargerBin,
  affichageProgression,
  ditDe,
  erreurPour,
  etatWebUSB,
  messageErreur,
  messageFrancais,
  messageStatut,
  peutDeconnecter,
  peutLiberer,
  pourcentage,
  progressionChangee,
  raisonErreur,
  statutCarte,
  telechargerFirmware,
  voyantVisible,
} from './carte-logique.mjs';
import { dire, texteDe } from './dits.mjs';

test('TamponLignes : ajouter ne renvoie que les lignes complètes', () => {
  const t = new TamponLignes();
  assert.deepEqual(t.ajouter('a\nb'), ['a']);
  assert.deepEqual(t.ajouter('c\n'), ['bc']);
  assert.deepEqual(t.lignes, ['a', 'bc']);
});

test('TamponLignes : retire les lignes les plus anciennes au-delà de 2000', () => {
  const t = new TamponLignes();
  for (let i = 0; i < 2005; i++) t.ajouter(`ligne ${i}\n`);
  assert.equal(t.lignes.length, 2000);
  assert.equal(t.lignes[0], 'ligne 5');
  assert.equal(t.lignes[1999], 'ligne 2004');
});

test('TamponLignes : vider remet le tampon à zéro', () => {
  const t = new TamponLignes();
  t.ajouter('a\nb');
  t.vider();
  assert.deepEqual(t.lignes, []);
  assert.deepEqual(t.ajouter('c\n'), ['c']);
});

test('TamponLignes : montre la ligne en cours', () => {
  const t = new TamponLignes();
  t.ajouter('21 ');
  t.ajouter('22 ');
  assert.deepEqual(t.lignes, ['21 22 ']);
  t.ajouter('fin\nsuite');
  assert.deepEqual(t.lignes, ['21 22 fin', 'suite']);
});

test('TamponLignes : coupe une ligne trop longue, sans rien perdre', () => {
  const t = new TamponLignes();
  const texte = 'mesure 21 ; '.repeat(1000);
  for (let i = 0; i < texte.length; i += 62) t.ajouter(texte.slice(i, i + 62));
  assert.ok(t.lignes.length > 1);
  assert.ok(t.lignes.every((ligne) => ligne.length <= LONGUEUR_LIGNE_MAX));
  assert.equal(t.lignes.join(''), texte);
});

test('etatWebUSB', () => {
  assert.equal(etatWebUSB({}, true), 'absent');
  assert.equal(etatWebUSB({ usb: {} }, false), 'iframe');
  assert.equal(etatWebUSB({ usb: {} }, true), 'ok');
});

test('messageErreur : messages de Chrome', () => {
  assert.match(
    messageErreur({ name: 'NotFoundError', message: 'No device selected.' }),
    /Aucune carte choisie/,
  );
  assert.match(
    messageErreur({ name: 'NotFoundError', message: 'The device was disconnected.' }),
    /débranchée/,
  );
  assert.match(
    messageErreur({ name: 'SecurityError', message: 'Access denied.' }),
    /Accès à la carte refusé/,
  );
  assert.match(
    messageErreur({ name: 'SecurityError', message: 'Failed ... permissions policy ... usb' }),
    /ouvrir la page dans un onglet/,
  );
  assert.match(
    messageErreur({ name: 'NetworkError', message: 'Unable to claim interface.' }),
    /utilisée par un autre onglet/,
  );
});

test('messageErreur : accès refusé (Linux sans règle udev, carte tenue par un autre programme)', () => {
  const texte = messageErreur({ name: 'SecurityError', message: 'Access denied.' });
  assert.match(texte, /^Accès à la carte refusé/);
  assert.match(texte, /Sous Linux, il manque sans doute la règle udev de la carte/);
  assert.match(texte, /un autre programme ou onglet utilise la carte/);
  // Renvoie à la page des règles udev, dont le lien suit le message.
  assert.match(texte, /« Linux : accès à la carte »/);
  // Le site a déjà l'accès par la fenêtre de choix : pas de réglage du site à changer.
  assert.doesNotMatch(texte, /pour ce site/);
});

test('messageErreur : ton neutre, sans « vous » ni impératif', () => {
  const erreurs = [
    { name: 'NotFoundError', message: 'No device selected.' },
    { name: 'NotFoundError', message: 'The device was disconnected.' },
    { name: 'SecurityError', message: 'Access denied.' },
    { name: 'SecurityError', message: 'Failed ... permissions policy ... usb' },
    { name: 'NetworkError', message: 'Unable to claim interface.' },
    { name: 'NetworkError', message: 'A transfer error has occurred.' },
  ];
  for (const err of erreurs) {
    const texte = messageErreur(err);
    assert.doesNotMatch(texte, /\bvous\b|\bvotre\b|ez\b/i, texte);
  }
});

test('messageErreur : carte débranchée pendant un transfert', () => {
  const message =
    "Failed to execute 'controlTransferOut' on 'USBDevice': A transfer error has occurred.";
  for (const name of ['Error', 'NetworkError']) {
    const texte = messageErreur({ name, message });
    assert.ok(texte.includes('débranchée'), texte);
    assert.ok(!texte.includes('Failed to execute'), texte);
  }
});

test('messageErreur : erreur inconnue', () => {
  assert.match(messageErreur({ name: 'Autre', message: 'quelque chose' }), /quelque chose/);
});

test('messageFrancais : garde la traduction de messageErreur', () => {
  const err = { name: 'NetworkError', message: 'Unable to claim interface.' };
  assert.equal(messageFrancais(err), messageErreur(err));
});

test('messageFrancais : erreur de DAP.js non traduite, en français avec le message brut', () => {
  assert.equal(
    messageFrancais(new Error('Flash error')),
    "Le téléversement a échoué : débrancher le câble USB et, s'il y en a une, la batterie, attendre quelques secondes, puis rebrancher et réessayer. (Flash error)",
  );
  assert.equal(
    messageFrancais(new Error('Transfer response FAULT'), 'televersement'),
    `Le téléversement a échoué : ${CONSEIL_REINITIALISATION} (Transfer response FAULT)`,
  );
  assert.equal(
    messageFrancais(new Error('Bad response for 8 -> 17'), 'connexion'),
    `La connexion à la carte a échoué : ${CONSEIL_REINITIALISATION} (Bad response for 8 -> 17)`,
  );
  assert.match(
    messageFrancais(new Error('Wait timed out'), 'console'),
    /^La lecture de la console/,
  );
  assert.match(messageFrancais('texte brut'), /\(texte brut\)$/);
});

test('messageFrancais : une ErreurLecteur passe telle quelle', () => {
  assert.equal(messageFrancais(new ErreurLecteur('Déjà en français.')), 'Déjà en français.');
});

test('raisonErreur : un code par cause reconnue', () => {
  const raison = (name, message) => raisonErreur(Object.assign(new Error(message), { name }));
  assert.equal(raison('NotFoundError', 'No device selected.'), 'aucun-choix');
  assert.equal(raison('NotFoundError', 'The device was disconnected.'), 'debranchee');
  assert.equal(raison('SecurityError', 'Failed ... permissions policy ... usb'), 'usb-interdit');
  assert.equal(raison('SecurityError', 'Access denied.'), 'acces-refuse');
  assert.equal(raison('NetworkError', 'Unable to claim interface.'), 'deja-utilisee');
  assert.equal(raison('NetworkError', 'A transfer error has occurred.'), 'transfert');
  assert.equal(raison('Error', 'Flash error'), 'autre');
  assert.equal(raisonErreur(undefined), 'autre');
});

test('raisonErreur : celle d’une ErreurLecteur, « autre » sans code', () => {
  assert.equal(raisonErreur(new ErreurLecteur('Texte.', 'flash-pleine')), 'flash-pleine');
  assert.equal(raisonErreur(new ErreurLecteur('Texte.')), 'autre');
  // Erreur d'un hôte, reconnue par son nom.
  assert.equal(raisonErreur({ name: 'ErreurLecteur', message: 'disconnected' }), 'autre');
});

test('telechargerFirmware : renvoie le .bin revalidé, messages propres au firmware', async () => {
  const appels = [];
  const contenu = new ArrayBuffer(4);
  const recuperer = async (href, options) => {
    appels.push([href, options]);
    return { ok: true, arrayBuffer: async () => contenu };
  };
  assert.equal(await telechargerFirmware('/micropython/firmware.bin', recuperer), contenu);
  assert.deepEqual(appels, [['/micropython/firmware.bin', { cache: 'no-cache' }]]);

  const coupe = async () => {
    throw new TypeError('Failed to fetch');
  };
  await assert.rejects(telechargerFirmware('/x.bin', coupe), {
    name: 'ErreurLecteur',
    message:
      'Impossible de télécharger MicroPython : vérifier la connexion à Internet, puis réessayer.',
  });
  const absent = async () => ({ ok: false, status: 404 });
  await assert.rejects(telechargerFirmware('/x.bin', absent), {
    name: 'ErreurLecteur',
    message: /^Firmware MicroPython introuvable sur le site \(erreur 404\) : recharger la page/,
  });
});

test("messageFrancais : échecs d'écriture série et de redémarrage", () => {
  assert.match(
    messageFrancais(new Error('Bad status for 8 -> 255'), 'ecriture'),
    /^L'envoi à la carte a échoué : débrancher .*\(Bad status for 8 -> 255\)$/,
  );
  assert.match(
    messageFrancais(new Error('Bad response for 10 -> 0'), 'redemarrage'),
    /^Le redémarrage de la carte a échoué : débrancher .*\(Bad response for 10 -> 0\)$/,
  );
});

test('peutLiberer : seulement sans composant affiché, carte connectée et libre', () => {
  assert.equal(peutLiberer({ abonnes: 0, occupee: false, connectee: true }), true);
  assert.equal(peutLiberer({ abonnes: 1, occupee: false, connectee: true }), false);
  assert.equal(peutLiberer({ abonnes: 0, occupee: true, connectee: true }), false);
  assert.equal(peutLiberer({ abonnes: 0, occupee: false, connectee: false }), false);
});

test('peutDeconnecter : seulement carte connectée et libre', () => {
  assert.equal(peutDeconnecter({ occupee: false, connectee: true }), true);
  assert.equal(peutDeconnecter({ occupee: true, connectee: true }), false);
  assert.equal(peutDeconnecter({ occupee: false, connectee: false }), false);
  assert.equal(peutDeconnecter({ occupee: true, connectee: false }), false);
});

test("statutCarte : déconnectée tant que la carte n'est pas connectée", () => {
  assert.equal(
    statutCarte({ connectee: false, occupee: false, programmeActif: null }, 'A'),
    'deconnectee',
  );
  // Carte perdue pendant le téléchargement du .bin : réservée, mais pas en connexion.
  assert.equal(
    statutCarte({ connectee: false, occupee: true, programmeActif: null }, 'A'),
    'deconnectee',
  );
  // Carte perdue alors qu'un programme tournait.
  assert.equal(
    statutCarte({ connectee: false, occupee: false, programmeActif: 'A' }, 'A'),
    'deconnectee',
  );
});

test('statutCarte : connexion sous chaque exemple pendant une tentative de connexion', () => {
  const etat = { connexion: true, connectee: false, occupee: true, programmeActif: null };
  assert.equal(statutCarte(etat, 'A'), 'connexion');
  assert.equal(statutCarte(etat, 'B'), 'connexion');
  // DAP.js vient de se connecter, la console démarre : toujours en connexion.
  assert.equal(statutCarte({ ...etat, connectee: true }, 'A'), 'connexion');
  assert.equal(statutCarte({ ...etat, connexion: false, occupee: false }, 'A'), 'deconnectee');
});

test('statutCarte : téléversement sous chaque exemple tant que la carte est réservée', () => {
  const etat = { connectee: true, occupee: true, programmeActif: 'A' };
  assert.equal(statutCarte(etat, 'A'), 'televersement');
  assert.equal(statutCarte(etat, 'B'), 'televersement');
});

test("statutCarte : programme en cours sous l'exemple actif seulement", () => {
  const etat = { connectee: true, occupee: false, programmeActif: 'A' };
  assert.equal(statutCarte(etat, 'A'), 'programme');
  assert.equal(statutCarte(etat, 'B'), 'connectee');
  assert.equal(statutCarte({ ...etat, programmeActif: null }, 'A'), 'connectee');
});

// État de base : carte connectée et libre, dernière action depuis A.
const LIBRE = {
  connexion: false,
  connectee: true,
  occupee: false,
  dernierClic: 'A',
  programmeActif: null,
  erreur: null,
};

test("messageStatut : « Carte connectée. » sous l'exemple qui a connecté la carte seulement", () => {
  assert.equal(messageStatut(LIBRE, 'A'), 'Carte connectée.');
  assert.equal(messageStatut(LIBRE, 'B'), null);
  // Pendant la connexion, rien : l'état « connexion… » est affiché.
  const enConnexion = { ...LIBRE, connexion: true, connectee: false, occupee: true };
  assert.equal(messageStatut(enConnexion, 'A'), null);
  assert.equal(messageStatut({ ...enConnexion, connectee: true }, 'A'), null);
  // Connexion échouée : l'erreur s'annonce seule.
  assert.equal(
    messageStatut({ ...LIBRE, connectee: false, erreur: 'Aucune carte choisie.' }, 'A'),
    null,
  );
});

test('messageStatut : téléversement, programme téléversé, erreur', () => {
  assert.equal(messageStatut({ ...LIBRE, occupee: true }, 'A'), 'Téléversement en cours…');
  assert.equal(messageStatut({ ...LIBRE, occupee: true }, 'B'), null);
  assert.equal(messageStatut({ ...LIBRE, programmeActif: 'A' }, 'A'), 'Programme téléversé.');
  // Le programme de B tourne, la dernière action (téléchargement raté) vient de A.
  assert.equal(messageStatut({ ...LIBRE, programmeActif: 'B', erreur: 'x' }, 'A'), null);
  assert.equal(messageStatut({ ...LIBRE, programmeActif: 'B' }, 'B'), null);
  assert.equal(messageStatut({ ...LIBRE, erreur: 'Flash error' }, 'A'), null);
  assert.equal(messageStatut({ ...LIBRE, connectee: false }, 'A'), null);
});

test("voyantVisible : sous l'exemple dont le programme tourne, sinon sous le dernier cliqué", () => {
  assert.equal(voyantVisible(LIBRE, 'A'), true);
  assert.equal(voyantVisible(LIBRE, 'B'), false);
  const programmeB = { ...LIBRE, programmeActif: 'B' };
  assert.equal(voyantVisible(programmeB, 'B'), true);
  assert.equal(voyantVisible(programmeB, 'A'), false);
  assert.equal(voyantVisible({ ...LIBRE, connectee: false }, 'A'), false);
});

test('statutCarte : chaque statut a un libellé', () => {
  for (const statut of ['connexion', 'deconnectee', 'connectee', 'televersement', 'programme']) {
    assert.ok(LIBELLES_STATUT[statut], statut);
  }
  assert.equal(LIBELLES_STATUT.connexion, 'connexion…');
  assert.equal(LIBELLES_STATUT.programme, 'programme en cours');
});

test('pourcentage : entier arrondi vers le bas, borné, null sans téléversement', () => {
  assert.equal(pourcentage(null), null);
  assert.equal(pourcentage(undefined), null);
  assert.equal(pourcentage(0), 0);
  assert.equal(pourcentage(0.426), 42);
  assert.equal(pourcentage(0.999), 99);
  assert.equal(pourcentage(1), 100);
  assert.equal(pourcentage(1.5), 100);
  assert.equal(pourcentage(-0.1), 0);
  assert.equal(pourcentage(Number.NaN), 0);
});

test('affichageProgression : préparation indéterminée tant que la progression est nulle', () => {
  const preparation = { valeur: null, texte: 'Préparation de la carte…' };
  assert.equal(TEXTE_PREPARATION, 'Préparation de la carte…');
  assert.deepEqual(affichageProgression(null), preparation);
  assert.deepEqual(affichageProgression(undefined), preparation);
  assert.deepEqual(affichageProgression(0), preparation);
  // Moins de 1 % : le pourcentage affiché serait encore 0.
  assert.deepEqual(affichageProgression(0.004), preparation);
});

test('affichageProgression : pourcentage avec espace insécable dès la première progression', () => {
  assert.deepEqual(affichageProgression(0.05), { valeur: 5, texte: '5\u00a0%' });
  assert.deepEqual(affichageProgression(0.5), { valeur: 50, texte: '50\u00a0%' });
  assert.deepEqual(affichageProgression(1), { valeur: 100, texte: '100\u00a0%' });
});

test('progressionChangee : seulement quand le pourcentage affiché change', () => {
  assert.equal(progressionChangee(null, 0), true);
  assert.equal(progressionChangee(0, 0.004), false);
  assert.equal(progressionChangee(0.004, 0.01), true);
  assert.equal(progressionChangee(0.99, 1), true);
  assert.equal(progressionChangee(1, null), true);
  assert.equal(progressionChangee(null, null), false);
});

test('activiteASignaler : au plus un signal par intervalle', () => {
  assert.equal(INTERVALLE_ACTIVITE_MS, 100);
  assert.equal(activiteASignaler(5000, null), true);
  assert.equal(activiteASignaler(5050, 5000), false);
  assert.equal(activiteASignaler(5099, 5000), false);
  assert.equal(activiteASignaler(5100, 5000), true);
  assert.equal(activiteASignaler(30, 0, 20), true);
  // Horloge qui recule : on signale plutôt que de laisser le voyant éteint.
  assert.equal(activiteASignaler(1000, 5000), true);
});

test('telechargerBin : exportée, messages construits avec quoi et introuvable', async () => {
  const contenu = new ArrayBuffer(4);
  const vus = [];
  const ok = async (href, options) => {
    vus.push([href, options]);
    return { ok: true, arrayBuffer: async () => contenu };
  };
  const textes = { quoi: 'le programme', introuvable: 'Programme introuvable' };
  assert.equal(await telechargerBin('/p.bin', ok, textes), contenu);
  assert.deepEqual(vus, [['/p.bin', { cache: 'no-cache' }]]);
  await assert.rejects(
    telechargerBin('/p.bin', async () => ({ ok: false, status: 404 }), textes),
    {
      name: 'ErreurLecteur',
      message:
        'Programme introuvable sur le site (erreur 404) : recharger la page, puis réessayer.',
    },
  );
});

test('ditDe : ce que dit messageFrancais, pour chaque erreur', () => {
  const erreurs = [
    ['aucun-choix', { name: 'NotFoundError', message: 'No device selected.' }],
    ['debranchee-usb', { name: 'NotFoundError', message: 'The device was disconnected.' }],
    ['usb-interdit', { name: 'SecurityError', message: 'Blocked by permissions policy' }],
    ['acces-refuse', { name: 'SecurityError', message: 'Access denied.' }],
    ['deja-utilisee', { name: 'NetworkError', message: 'Unable to claim interface.' }],
    ['transfert', { name: 'NetworkError', message: 'A transfer error has occurred.' }],
    ['echec', new Error('Flash error')],
    ['echec', 'texte brut'],
    ['sans-carte', erreurPour(dire('sans-carte'), 'sans-carte')],
  ];
  for (const [code, err] of erreurs) {
    for (const etape of [undefined, 'connexion', 'console', 'constructor']) {
      const dit = ditDe(err, etape);
      assert.equal(dit.code, code);
      assert.equal(texteDe(dit), messageFrancais(err, etape), code);
    }
  }
  assert.deepEqual(ditDe(new Error('Flash error'), 'console').donnees, {
    etape: 'console',
    brut: 'Flash error',
  });
  // Un hôte a écrit la sienne : on ne sait pas ce qu'elle dit.
  assert.equal(ditDe(new ErreurLecteur('Index illisible.')), null);
});

test('erreurPour : la phrase, la raison et le dit', () => {
  const dit = dire('flash-pleine');
  const err = erreurPour(dit, 'flash-pleine');
  assert.ok(err instanceof ErreurLecteur);
  assert.deepEqual([err.message, err.raison, err.dit], [texteDe(dit), 'flash-pleine', dit]);
  assert.equal(erreurPour(dit).raison, 'autre');
});

test('telechargerFirmware : ce que disent ses deux erreurs', async () => {
  const code = (recuperer) =>
    telechargerFirmware('/a.bin', recuperer).then(assert.fail, (err) => [err.dit, err.message]);
  const [coupe, texte] = await code(async () => {
    throw new Error('offline');
  });
  assert.deepEqual([coupe, texte], [dire('telechargement-micropython'), texteDe(coupe)]);
  const [absent, autre] = await code(async () => ({ ok: false, status: 404 }));
  assert.deepEqual(absent, dire('introuvable-micropython', { statut: 404 }));
  assert.equal(autre, texteDe(absent));
});

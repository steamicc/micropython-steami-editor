// Composant <EcouteurRadio> du kit cybersécurité (disponible sans import dans
// toutes les fiches MDX via src/theme/MDXComponents.ts).
//
// Outil d'observation passive uniquement : aucune émission, aucune interprétation,
// aucun déchiffrement, et tous les autres appareils Bluetooth sont ignorés.
// Un seul bouton « Écouter » : la carte sonde branchée en USB (liaison WebUSB
// partagée `carte.mjs`) lance d'abord la sonde MicroPython en RAM par le REPL
// brut ; sans MicroPython ou avec un firmware trop ancien, un encart propose
// d'installer la sonde Arduino précompilée par DAPLink (choix.mjs). Web
// Bluetooth (`requestLEScan`, expérimental) reste derrière MODE_NAVIGATEUR_ACTIF.

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import BrowserOnly from '@docusaurus/BrowserOnly';
import useBaseUrl from '@docusaurus/useBaseUrl';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import { usePluginData } from '@docusaurus/useGlobalData';
import { ETAT_INITIAL, carte } from '@steamicc/board-connection/carte';
import Encart from '../essayer-exemple/Encart.jsx';
import { EtatCarte } from '../essayer-exemple/index.jsx';
import { telechargerExemple, urlBin } from '../essayer-exemple/logique.mjs';
import { creerRepl } from '@steamicc/board-connection/repl';
import {
  SESSION_INITIALE,
  estOccupee as estOccupeeMpy,
  sessionMicroPython,
} from '@steamicc/board-connection/deroulement';
import {
  ETAT_INITIAL_PILE,
  estOccupee as estOccupeePile,
  relaisPile,
} from '../pile-radio/etat.mjs';
import { Reassembleur, decrireChampsTrame, octetsVersHex } from './decodeur.mjs';
import {
  LIGNES_GRAND_ECRAN,
  LIMITE_MESSAGES,
  URL_DRAPEAU_CHROME,
  URL_MISE_A_JOUR_FIRMWARE,
  URL_PILE_RADIO,
  VERSION_MIN_FIRMWARE,
  ajouterMessages,
  construireCsv,
  construireJson,
  enregistrerFiltreStocke,
  MODE_NAVIGATEUR_ACTIF,
  etatWebBluetooth,
  sondeUsbDisponible,
  filtrerMessages,
  formaterHeure,
  indiceCouleurGroupe,
  lireFiltreStocke,
  texteLigneMessage,
} from './logique.mjs';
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
import { demarrerEcouteNavigateur } from './webbluetooth.mjs';
import {
  demarrerSondeArduino,
  demarrerSondeMicroPython,
  reprendreSondeArduino,
  verifierCarteDisponible,
} from './sonde.mjs';
import { adresseWiki } from '../wiki/adresse.mjs';
import communs from '../essayer-exemple/styles.module.css';
import styles from './styles.module.css';

const nouveauRepl = () =>
  creerRepl({
    ecrire: (octets) => carte.ecrireSerie(octets),
    ecouter: (fn) => carte.ecouterSerie(fn),
  });

function declencherTelechargement(contenu, nomFichier, typeMime) {
  const blob = new Blob([contenu], { type: typeMime });
  const url = URL.createObjectURL(blob);
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = nomFichier;
  document.body.appendChild(lien);
  lien.click();
  document.body.removeChild(lien);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function DetailsTrames({ trames }) {
  return (
    <div className={styles.detailsTrames}>
      {trames.map((trame, idx) => {
        const champs = decrireChampsTrame(trame.octets);
        return (
          <div key={`${trame.index}-${idx}`} className={styles.blocTrame}>
            <div className={styles.enteteTrame}>
              <span>
                Trame {trame.index + 1}/{trame.total}
              </span>
              {trame.rssi !== null && trame.rssi !== undefined && (
                <span className={styles.rssi}>RSSI : {trame.rssi} dBm</span>
              )}
            </div>
            <code className={styles.hexBrut}>{octetsVersHex(trame.octets, ' ')}</code>
            {champs && (
              <dl className={styles.champsTrame}>
                <div>
                  <dt>Marqueur</dt>
                  <dd>
                    <code>0x{champs.marqueurHex}</code>
                  </dd>
                </div>
                <div>
                  <dt>Groupe</dt>
                  <dd>
                    {champs.groupe} (<code>0x{champs.groupeHex}</code>)
                  </dd>
                </div>
                <div>
                  <dt>Expéditeur</dt>
                  <dd>
                    {champs.expediteur} (<code>{champs.expediteurHex}</code>)
                  </dd>
                </div>
                <div>
                  <dt>Numéro</dt>
                  <dd>
                    {champs.numero} (<code>0x{champs.numeroHex}</code>)
                  </dd>
                </div>
                <div>
                  <dt>Morceau</dt>
                  <dd>
                    {champs.index + 1}/{champs.total} (<code>0x{champs.decoupageHex}</code>)
                  </dd>
                </div>
                <div>
                  <dt>Genre</dt>
                  <dd>
                    {champs.libelleGenre} (<code>0x{champs.genreHex}</code>)
                  </dd>
                </div>
                <div>
                  <dt>Octets du corps</dt>
                  <dd>
                    <code>{champs.morceauHex || '(vide)'}</code>
                  </dd>
                </div>
              </dl>
            )}
          </div>
        );
      })}
    </div>
  );
}

function EcouteurInterne() {
  // Les pages d'aide sont sur le wiki STeaMi.
  const site = useDocusaurusContext().siteConfig.url;
  const donneesSonde = usePluginData('wiki-sonde-ecouteur') ?? {
    codeMicroPython: null,
    arduinoDisponible: false,
  };
  const urlDapjs = useBaseUrl('/vendor/dapjs-2.3.0/dap.umd.js');
  const urlBinSonde = useBaseUrl(urlBin('kit-cyber/ecouteur', 'sample'));

  const etatCarte = useSyncExternalStore(
    carte.abonner,
    () => carte.etat,
    () => ETAT_INITIAL,
  );
  useSyncExternalStore(
    sessionMicroPython.abonner,
    () => sessionMicroPython.etat,
    () => SESSION_INITIALE,
  );
  useSyncExternalStore(
    relaisPile.abonner,
    () => relaisPile.etat,
    () => ETAT_INITIAL_PILE,
  );

  // Source active : null | 'navigateur' | 'usb-mpy' | 'usb-arduino'
  const [sourceActive, setSourceActive] = useState(null);
  const [preparation, setPreparation] = useState(false);
  const [confirmationArduino, setConfirmationArduino] = useState(null);
  const [menuOuvert, setMenuOuvert] = useState(false);
  const [nomSonde, setNomSonde] = useState(null);
  const [statutTexte, setStatutTexte] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [alerteSansRadio, setAlerteSansRadio] = useState(false);
  const [aideNavigateur, setAideNavigateur] = useState(false);

  const [messages, setMessages] = useState([]);
  const [tronque, setTronque] = useState(false);
  const [enPause, setEnPause] = useState(false);
  const [affichageFige, setAffichageFige] = useState([]);
  const [grandEcran, setGrandEcran] = useState(false);
  const [deplies, setDeplies] = useState(() => new Set());
  const [filtreGroupe, setFiltreGroupe] = useState(() =>
    lireFiltreStocke(typeof window !== 'undefined' ? window.localStorage : null),
  );

  const controleRef = useRef(null);
  const reassembleurRef = useRef(new Reassembleur());
  const debutEcouteRef = useRef(null);
  const prochainIdRef = useRef(1);
  const enPauseRef = useRef(false);
  enPauseRef.current = enPause;
  const boutonEcouterRef = useRef(null);
  const boutonPlusRef = useRef(null);
  const menuRef = useRef(null);
  const menuOuvertRef = useRef(false);
  menuOuvertRef.current = menuOuvert;
  const arretRef = useRef(null);
  const derniereSondeRef = useRef(null);
  const monteRef = useRef(true);
  const refocaliserRef = useRef(false);

  const etatBt = etatWebBluetooth();
  const usbDisponible = sondeUsbDisponible(
    typeof navigator !== 'undefined' ? navigator : null,
    typeof window !== 'undefined' && window.self === window.top,
  );

  function enregistrerMessages(nouveaux) {
    if (!nouveaux || nouveaux.length === 0) return;
    const numerotes = nouveaux.map((m) => ({
      ...m,
      id: prochainIdRef.current++,
    }));
    setMessages((precedents) => {
      const { messages: suivants, tronque: depasse } = ajouterMessages(
        precedents,
        numerotes,
        LIMITE_MESSAGES,
      );
      if (depasse) setTronque(true);
      if (!enPauseRef.current) {
        setAffichageFige(suivants);
      }
      return suivants;
    });
  }

  function recevoirTrame(octets, rssi) {
    const maintenant = Date.now();
    const complet = reassembleurRef.current.ajouter(octets, {
      rssi,
      maintenantMs: maintenant,
    });
    if (complet) {
      enregistrerMessages([complet]);
    }
  }

  // Vérification périodique des messages incomplets pendant l'écoute.
  useEffect(() => {
    if (!sourceActive) return undefined;
    const id = setInterval(() => {
      const incomplets = reassembleurRef.current.expirer(Date.now());
      if (incomplets.length > 0) {
        enregistrerMessages(incomplets);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [sourceActive]);

  // Sortie du mode grand écran par Échap.
  useEffect(() => {
    if (!grandEcran) return undefined;
    const surTouche = (e) => {
      // Échap ferme d'abord le menu « Plus » ouvert, puis le grand écran.
      if (e.key === 'Escape' && !menuOuvertRef.current) setGrandEcran(false);
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [grandEcran]);

  // Menu « Plus » : fermeture par Échap (le focus revient au bouton) et au
  // clic hors du menu ; le focus passe au premier élément à l'ouverture.
  useEffect(() => {
    if (!menuOuvert) return undefined;
    menuRef.current?.querySelector('button:not([disabled])')?.focus();
    const surTouche = (e) => {
      if (e.key === 'Escape') {
        setMenuOuvert(false);
        boutonPlusRef.current?.focus();
      }
    };
    const surClic = (e) => {
      if (!menuRef.current?.contains(e.target) && !boutonPlusRef.current?.contains(e.target)) {
        setMenuOuvert(false);
      }
    };
    window.addEventListener('keydown', surTouche);
    document.addEventListener('mousedown', surClic);
    return () => {
      window.removeEventListener('keydown', surTouche);
      document.removeEventListener('mousedown', surClic);
    };
  }, [menuOuvert]);

  useEffect(() => {
    monteRef.current = true;
  }, []);

  // Après une préparation (les boutons étaient grisés, le focus est tombé sur
  // la page), le focus revient sur « Écouter » s'il n'est nulle part ailleurs.
  useEffect(() => {
    if (preparation) {
      refocaliserRef.current = true;
    } else if (refocaliserRef.current) {
      refocaliserRef.current = false;
      if (document.activeElement === document.body) {
        boutonEcouterRef.current?.focus({ preventScroll: true });
      }
    }
  }, [preparation]);

  // Arrêt propre à la sortie de la page.
  useEffect(
    () => () => {
      monteRef.current = false;
      void controleRef.current?.arreter?.();
      controleRef.current = null;
    },
    [],
  );

  // Carte débranchée : la sonde Arduino installée n'est plus reprenable.
  useEffect(() => {
    if (!etatCarte.connectee) derniereSondeRef.current = null;
  }, [etatCarte.connectee]);

  // Carte débranchée pendant l'écoute USB.
  useEffect(() => {
    if (
      (sourceActive === 'usb-mpy' || sourceActive === 'usb-arduino') &&
      !etatCarte.connectee &&
      !preparation
    ) {
      void controleRef.current?.arreter?.();
      controleRef.current = null;
      // L'écoute s'arrête avec la carte : un événement extérieur, que l'effet reporte dans l'état.
      /* eslint-disable react-hooks/set-state-in-effect */
      setSourceActive(null);
      setNomSonde(null);
      setStatutTexte('Carte sonde déconnectée.');
      /* eslint-enable react-hooks/set-state-in-effect */
    }
  }, [etatCarte.connectee, sourceActive, preparation]);

  // L'arrêt côté MicroPython dure plusieurs secondes (Ctrl-C, redémarrage du
  // REPL) : les boutons restent grisés pendant ce temps, et un nouveau
  // lancement attend la fin de l'arrêt (arretRef).
  async function arreterEcoute() {
    const ctrl = controleRef.current;
    controleRef.current = null;
    setSourceActive(null);
    setNomSonde(null);
    setStatutTexte(null);
    if (!ctrl?.arreter) return;
    setPreparation(true);
    setStatutTexte('Arrêt de la sonde...');
    const arret = Promise.resolve(ctrl.arreter())
      .catch(() => {})
      .finally(() => {
        if (arretRef.current === arret) arretRef.current = null;
      });
    arretRef.current = arret;
    await arret;
    setStatutTexte(null);
    setPreparation(false);
  }

  // Sonde impossible à proposer : l'encart n'a de sens que si le programme
  // Arduino précompilé existe.
  function proposerArduino(raison) {
    if (donneesSonde.arduinoDisponible) {
      setConfirmationArduino(raison);
    } else if (raison === RAISONS.FIRMWARE_ANCIEN) {
      setErreur(
        `Le firmware MicroPython de cette carte est plus ancien que la version ${VERSION_MIN_FIRMWARE} : le mettre à jour.`,
      );
    } else {
      setErreur(
        'MicroPython ne répond pas sur cette carte, et le programme précompilé de la sonde Arduino ne fait pas encore partie des exemples épinglés du wiki.',
      );
    }
  }

  async function lancerNavigateur() {
    setErreur(null);
    setConfirmationArduino(null);
    setAlerteSansRadio(false);

    if (etatBt !== 'disponible') {
      setAideNavigateur(true);
      return;
    }

    setAideNavigateur(false);
    await arretRef.current;
    await arreterEcoute();
    setPreparation(true);
    setStatutTexte('Ouverture du scan Bluetooth du navigateur...');
    try {
      if (debutEcouteRef.current === null) debutEcouteRef.current = Date.now();
      const ctrl = await demarrerEcouteNavigateur({
        surTrame: recevoirTrame,
      });
      if (!monteRef.current) {
        await ctrl.arreter?.();
        return;
      }
      controleRef.current = ctrl;
      setSourceActive('navigateur');
      setStatutTexte('Écoute active par le navigateur (Web Bluetooth expérimental).');
    } catch (err) {
      if (err?.name === 'NotAllowedError') {
        setErreur(
          'Autorisation Bluetooth refusée ou annulée. Utiliser une carte sonde USB en alternative.',
        );
      } else {
        setErreur(
          `Le scan Bluetooth du navigateur a échoué (${err?.message || 'erreur inconnue'}). Utiliser une carte sonde USB.`,
        );
      }
      setStatutTexte(null);
    } finally {
      setPreparation(false);
    }
  }

  async function lancerSondeMicroPython() {
    setErreur(null);
    setConfirmationArduino(null);
    setAlerteSansRadio(false);
    setAideNavigateur(false);

    const blocage = verifierCarteDisponible({
      etatCarte: carte.etat,
      sessionMpyOccupee: estOccupeeMpy(sessionMicroPython.etat),
      pileOccupee: estOccupeePile(relaisPile.etat),
    });
    if (blocage) {
      setErreur(blocage);
      return;
    }

    await arretRef.current;
    await arreterEcoute();
    if (peutReprendreArduino(carte.etat, derniereSondeRef.current)) {
      await lancerSondeArduino({ reprise: true });
      return;
    }
    derniereSondeRef.current = 'usb-mpy';
    setPreparation(true);
    setStatutTexte('Connexion à la carte sonde MicroPython...');
    try {
      if (debutEcouteRef.current === null) debutEcouteRef.current = Date.now();
      const ctrl = await demarrerSondeMicroPython({
        carte,
        creerRepl: nouveauRepl,
        code: donneesSonde.codeMicroPython,
        urlDapjs,
        surTrame: recevoirTrame,
        surPrete: (nom) => {
          setNomSonde(nom);
          setStatutTexte(`Écoute active par la carte sonde MicroPython (${nom}).`);
        },
        surFirmwareAncien: () => {
          // sonde.mjs arrête déjà la sonde MicroPython ; l'encart propose la suite.
          proposerArduino(RAISONS.FIRMWARE_ANCIEN);
          setSourceActive(null);
          setNomSonde(null);
          setStatutTexte(null);
          controleRef.current = null;
        },
        surSansRadio: () => {
          setAlerteSansRadio(true);
          setSourceActive(null);
          setNomSonde(null);
          setStatutTexte(null);
          controleRef.current = null;
        },
        surErreur: (msg) => {
          setErreur(msg);
          setSourceActive(null);
          setStatutTexte(null);
          controleRef.current = null;
        },
        surFin: () => {
          setSourceActive((actuel) => (actuel === 'usb-mpy' ? null : actuel));
        },
      });
      if (!monteRef.current) {
        await ctrl.arreter();
        return;
      }
      controleRef.current = ctrl;
      setSourceActive('usb-mpy');
      setStatutTexte('Sonde MicroPython lancée en mémoire, en attente des trames...');
    } catch (err) {
      const suite = issueEchecMicroPython(err);
      if (suite.issue === 'proposer-arduino') proposerArduino(suite.raison);
      else setErreur(suite.message);
      setStatutTexte(null);
    } finally {
      setPreparation(false);
    }
  }

  async function lancerSondeArduino({ reprise = false } = {}) {
    setErreur(null);
    setConfirmationArduino(null);
    setAlerteSansRadio(false);
    setAideNavigateur(false);

    if (!reprise && !donneesSonde.arduinoDisponible) {
      setErreur(
        'Le programme précompilé de la sonde Arduino ne fait pas encore partie des exemples épinglés du wiki.',
      );
      return;
    }

    const blocage = verifierCarteDisponible({
      etatCarte: carte.etat,
      sessionMpyOccupee: estOccupeeMpy(sessionMicroPython.etat),
      pileOccupee: estOccupeePile(relaisPile.etat),
    });
    if (blocage) {
      setErreur(blocage);
      return;
    }

    await arretRef.current;
    await arreterEcoute();
    derniereSondeRef.current = 'usb-arduino';
    setPreparation(true);
    setStatutTexte(
      reprise
        ? 'Reprise de la sonde Arduino déjà installée...'
        : 'Installation de la sonde Arduino sur la carte USB...',
    );
    try {
      if (debutEcouteRef.current === null) debutEcouteRef.current = Date.now();
      const lancer = reprise
        ? (options) => reprendreSondeArduino(options)
        : (options) =>
            demarrerSondeArduino({
              ...options,
              urlDapjs,
              urlBin: urlBinSonde,
              telecharger: telechargerExemple,
            });
      const ctrl = await lancer({
        carte,
        surTrame: recevoirTrame,
        surPrete: (nom) => {
          setNomSonde(nom);
          setStatutTexte(`Écoute active par la carte sonde Arduino (${nom}).`);
        },
        surSansRadio: () => {
          setAlerteSansRadio(true);
          setSourceActive(null);
          setNomSonde(null);
          setStatutTexte(null);
          controleRef.current = null;
        },
        surFin: () => {
          setSourceActive((actuel) => (actuel === 'usb-arduino' ? null : actuel));
        },
      });
      if (!monteRef.current) {
        await ctrl.arreter();
        return;
      }
      controleRef.current = ctrl;
      setSourceActive('usb-arduino');
      setStatutTexte('Sonde Arduino prête, en attente des trames...');
    } catch (err) {
      setErreur(err?.message || "Impossible d'installer la sonde Arduino.");
      setStatutTexte(null);
    } finally {
      setPreparation(false);
    }
  }

  function changerFiltre(valeur) {
    setFiltreGroupe(valeur);
    enregistrerFiltreStocke(typeof window !== 'undefined' ? window.localStorage : null, valeur);
  }

  // Réponse de l'encart : « Annuler » laisse la carte connectée, rien n'est
  // installé et l'écouteur revient à l'état prêt.
  function repondreConfirmation(reponse) {
    setConfirmationArduino(null);
    if (suiteConfirmation(reponse) === 'installer-arduino') {
      void lancerSondeArduino();
    } else {
      boutonEcouterRef.current?.focus({ preventScroll: true });
    }
  }

  function dansMenu(action) {
    setMenuOuvert(false);
    boutonPlusRef.current?.focus();
    action();
  }

  function surToucheMenu(e) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...menuRef.current.querySelectorAll('button:not([disabled])')];
    if (items.length === 0) return;
    const i = items.indexOf(document.activeElement);
    const pas = e.key === 'ArrowDown' ? 1 : -1;
    items[(i + pas + items.length) % items.length].focus();
  }

  function basculerPause() {
    setEnPause((prev) => {
      const suivant = !prev;
      if (!suivant) {
        setAffichageFige(messages);
      } else {
        setAffichageFige(messages);
      }
      return suivant;
    });
  }

  function effacerHistorique() {
    reassembleurRef.current.vider();
    setMessages([]);
    setAffichageFige([]);
    setDeplies(new Set());
    setTronque(false);
    debutEcouteRef.current = sourceActive ? Date.now() : null;
  }

  function basculerDeplie(id) {
    setDeplies((prev) => {
      const suivant = new Set(prev);
      if (suivant.has(id)) suivant.delete(id);
      else suivant.add(id);
      return suivant;
    });
  }

  const listeAffichee = enPause ? affichageFige : messages;
  const enAttentePause = enPause ? Math.max(0, messages.length - affichageFige.length) : 0;

  const { visibles, masques } = useMemo(
    () => filtrerMessages(listeAffichee, filtreGroupe),
    [listeAffichee, filtreGroupe],
  );

  const lignesRendues = grandEcran ? visibles.slice(-LIGNES_GRAND_ECRAN) : visibles;

  const optionsGroupes = useMemo(
    () => optionsFiltre(messages, /^\d+$/.test(filtreGroupe) ? Number(filtreGroupe) : filtreGroupe),
    [messages, filtreGroupe],
  );

  // Hors écoute, la carte garde le programme de la sonde (carte.mjs) : la
  // pastille dit « connectée », pas « programme en cours ».
  const statutDeLaPastille = statutPastille(etatCarte, sourceActive);

  return (
    <section
      className={`${styles.conteneur} ${grandEcran ? styles.grandEcran : ''}`}
      aria-label="Écouteur radio du kit cybersécurité"
    >
      <div className={styles.barreOutils}>
        <div className={styles.groupeCommandes}>
          <strong className={styles.titre}>Écouteur radio</strong>
          {MODE_NAVIGATEUR_ACTIF && (
            <button
              type="button"
              className={communs.boutonSecondaire}
              disabled={preparation || sourceActive !== null}
              onClick={lancerNavigateur}
            >
              Écouter avec le navigateur{' '}
              <span className={styles.badgeExperimental}>expérimental</span>
            </button>
          )}
          <button
            ref={boutonEcouterRef}
            type="button"
            className={communs.bouton}
            disabled={preparation || (!usbDisponible && sourceActive === null)}
            onClick={sourceActive ? arreterEcoute : lancerSondeMicroPython}
          >
            {sourceActive ? 'Arrêter' : 'Écouter'}
          </button>
          {etatCarte.connectee && !etatCarte.occupee && !sourceActive && (
            <button
              type="button"
              className={communs.boutonSecondaire}
              onClick={() => carte.deconnecter()}
            >
              Déconnecter la carte
            </button>
          )}
          <EtatCarte
            statut={statutDeLaPastille}
            libelle={libellePastille({
              statut: statutDeLaPastille,
              ecoute: sourceActive !== null,
              nomSonde,
            })}
          />
        </div>

        <div className={styles.groupeCommandes}>
          <label className={styles.filtreLabel}>
            Groupe :{' '}
            <select
              className={styles.selectGroupe}
              value={filtreGroupe}
              onChange={(e) => changerFiltre(e.target.value)}
            >
              <option value="tous">tous</option>
              {optionsGroupes.map((g) => (
                <option key={g} value={String(g)}>
                  groupe {g}
                </option>
              ))}
            </select>
          </label>
          {grandEcran && (
            <button type="button" className={communs.bouton} onClick={() => setGrandEcran(false)}>
              Quitter le grand écran
            </button>
          )}
          <div
            className={styles.menuPlus}
            onBlur={(e) => {
              // Sortie du menu par Tab : relatedTarget est le nouvel élément focalisé.
              if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) {
                setMenuOuvert(false);
              }
            }}
          >
            <button
              ref={boutonPlusRef}
              type="button"
              className={communs.boutonSecondaire}
              aria-haspopup="menu"
              aria-expanded={menuOuvert}
              onClick={() => setMenuOuvert((v) => !v)}
            >
              Plus
            </button>
            {menuOuvert && (
              <div
                ref={menuRef}
                className={styles.menu}
                role="menu"
                aria-label="Plus d'actions"
                onKeyDown={surToucheMenu}
              >
                <button
                  type="button"
                  role="menuitem"
                  className={styles.elementMenu}
                  disabled={messages.length === 0 && !sourceActive}
                  onClick={() => dansMenu(basculerPause)}
                >
                  {enPause ? `Reprendre${enAttentePause ? ` (+${enAttentePause})` : ''}` : 'Pause'}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.elementMenu}
                  disabled={messages.length === 0}
                  onClick={() => dansMenu(effacerHistorique)}
                >
                  Effacer
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.elementMenu}
                  disabled={messages.length === 0}
                  onClick={() =>
                    dansMenu(() =>
                      declencherTelechargement(
                        construireCsv(messages, debutEcouteRef.current),
                        'ecouteur-radio.csv',
                        'text/csv;charset=utf-8',
                      ),
                    )
                  }
                >
                  Télécharger (CSV)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.elementMenu}
                  disabled={messages.length === 0}
                  onClick={() =>
                    dansMenu(() =>
                      declencherTelechargement(
                        construireJson(messages, debutEcouteRef.current),
                        'ecouteur-radio.json',
                        'application/json;charset=utf-8',
                      ),
                    )
                  }
                >
                  Télécharger (JSON)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.elementMenu}
                  onClick={() => dansMenu(() => setGrandEcran((v) => !v))}
                >
                  {grandEcran ? 'Quitter le grand écran' : 'Grand écran'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {!usbDisponible && (
        <p className={styles.avis}>
          La liaison WebUSB avec la carte STeaMi demande Chrome ou Edge (Firefox et Safari ne
          prennent pas en charge WebUSB). Sur un autre navigateur ou sur téléphone, une application
          comme nRF Connect permet d&apos;observer les annonces brutes.
        </p>
      )}

      {confirmationArduino && (
        <Encart
          contenu={
            <>
              <p>{texteConfirmationArduino(confirmationArduino)}</p>
              {confirmationArduino === RAISONS.FIRMWARE_ANCIEN && (
                <p>
                  <a
                    href={adresseWiki(URL_MISE_A_JOUR_FIRMWARE, site)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Mettre à jour le firmware de la carte
                  </a>
                </p>
              )}
            </>
          }
          boutons={BOUTONS_CONFIRMATION}
          surReponse={repondreConfirmation}
          blocRef={boutonEcouterRef}
          ouverture={confirmationArduino}
        />
      )}

      {aideNavigateur && (
        <div className={styles.panneauInfo} role="status">
          {etatBt === 'sans_scan' ? (
            <>
              <p>
                Le scan des annonces Bluetooth du navigateur est une option expérimentale de Chrome,
                désactivée par défaut.
              </p>
              <ol className={styles.listeEtapes}>
                <li>
                  Ouvrir <code>{URL_DRAPEAU_CHROME}</code> dans un onglet Chrome.
                </li>
                <li>Activer « Experimental Web Platform features », puis relancer Chrome.</li>
                <li>Revenir sur cette page et cliquer sur « Écouter avec le navigateur ».</li>
              </ol>
              <p>
                Sans ce réglage, cliquer sur « Écouter » pour utiliser une carte STeaMi branchée en
                USB comme sonde.
              </p>
            </>
          ) : (
            <p>
              Ce navigateur ne prend pas en charge Web Bluetooth (disponible dans Chrome et Edge).
              Utiliser Chrome ou Edge avec une carte sonde USB, ou une application téléphone comme
              nRF Connect.
            </p>
          )}
        </div>
      )}

      {alerteSansRadio && (
        <div className={styles.panneauAlerte} role="alert">
          <p>
            La radio Bluetooth de cette carte n&apos;a pas démarré. Vérifier que la pile radio BLE
            HCI Layer est installée (
            <a href={adresseWiki(URL_PILE_RADIO, site)} target="_blank" rel="noopener noreferrer">
              outil d&apos;installation de la pile radio
            </a>
            ).
          </p>
        </div>
      )}

      {statutTexte && (
        <p className={styles.statut} role="status" aria-live="polite">
          {statutTexte}
          {nomSonde && sourceActive && !statutTexte.includes(nomSonde) ? ` (${nomSonde})` : ''}
        </p>
      )}

      {erreur && (
        <p className={styles.erreur} role="alert">
          {erreur}
        </p>
      )}

      {filtreGroupe !== 'tous' && (
        <p className={styles.bandeauFiltre} role="status">
          Filtre actif sur le groupe {filtreGroupe}.{' '}
          {masques > 0
            ? `${masques} message${masques > 1 ? 's' : ''} d'autres groupes masqué${masques > 1 ? 's' : ''} : `
            : ''}
          le groupe radio ne protège rien, l&apos;écouteur entend aussi les autres groupes.
        </p>
      )}

      {tronque && (
        <p className={styles.bandeauLimite} role="status">
          Historique limité aux {LIMITE_MESSAGES.toLocaleString('fr-FR')} derniers messages : les
          plus anciens sont retirés au fil de l&apos;eau. Télécharger l&apos;historique (CSV ou
          JSON) pour tout conserver.
        </p>
      )}

      <div className={styles.journal} role="region" aria-label="Messages radio reçus" tabIndex={0}>
        {lignesRendues.length === 0 ? (
          <p className={styles.vide}>
            {sourceActive
              ? 'En attente de messages radio du kit. Les autres appareils Bluetooth sont ignorés.'
              : 'Aucun message affiché. Cliquer sur Écouter, avec une carte STeaMi branchée en USB.'}
          </p>
        ) : (
          <ul className={styles.listeMessages}>
            {lignesRendues.map((m) => {
              const ouvert = deplies.has(m.id);
              const couleur = indiceCouleurGroupe(m.groupe);
              const nbTrames = m.trames?.length ?? 0;
              return (
                <li
                  key={m.id}
                  className={`${styles.ligne} ${!m.complet ? styles.ligneIncomplete : ''}`}
                >
                  <div className={styles.resumeLigne}>
                    <span className={styles.heure}>{formaterHeure(m.recuA)}</span>
                    <span
                      className={styles.badgeGroupe}
                      data-couleur={filtreGroupe === 'tous' ? String(couleur) : 'neutre'}
                    >
                      groupe {m.groupe}
                    </span>
                    <span className={styles.expediteur}>{m.nomRadio}</span>
                    <span className={styles.contenu}>{texteLigneMessage(m)}</span>
                    <button
                      type="button"
                      className={styles.boutonTrames}
                      aria-expanded={ouvert}
                      onClick={() => basculerDeplie(m.id)}
                    >
                      {ouvert ? '▾' : '▸'} {nbTrames} trame{nbTrames > 1 ? 's' : ''}
                    </button>
                  </div>
                  {ouvert && <DetailsTrames trames={m.trames ?? []} />}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <p className={styles.pied}>
        Observation passive uniquement : aucune émission radio, aucun déchiffrement, seuls les
        messages du kit STeaMi sont affichés. Rien n&apos;est envoyé hors de cette page.
      </p>
    </section>
  );
}

export default function EcouteurRadio() {
  return (
    <BrowserOnly
      fallback={
        <div className={styles.conteneur}>
          <p className={styles.vide}>Chargement de l&apos;écouteur radio...</p>
        </div>
      }
    >
      {() => <EcouteurInterne />}
    </BrowserOnly>
  );
}

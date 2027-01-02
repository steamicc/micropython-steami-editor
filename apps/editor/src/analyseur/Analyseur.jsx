import { useContext, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './analyseur.css';
import {
  allerAuFront,
  changeEntre,
  csvDeCapture,
  deplacer,
  etatA,
  marches,
  mesurer,
  niveauA,
  nomDuCsvCapture,
  zoomer,
} from './chronogrammes.mjs';
import { BROCHES_PORT_A, ECHANTILLONS, FREQUENCES } from './script.mjs';
import {
  formaterFrequence,
  formaterInstant,
  formaterMesure,
  formaterTemps,
  graduations,
  pourcent,
} from './unites.mjs';
import { OutilsOnglet } from '../disposition/PanneauBas.jsx';
import { BoutonIcone, Icone } from '../interface/Icone.jsx';
import { BOUTON_DE, BROCHES_SIMULEES } from '../simulateur/analyseur.mjs';
import { telechargerOctets } from '@steamicc/board-connection/telechargement';
import { TEXTES } from '../textes/fr.mjs';

// One colour per channel, in the order of the pins (tokens.css).
export const COULEURS_VOIES = [
  'var(--voie-1, #1d4ed8)',
  'var(--voie-2, #c2410c)',
  'var(--voie-3, #0f766e)',
  'var(--voie-4, #7c3aed)',
];
const COULEUR_A = COULEURS_VOIES[0];
const COULEUR_B = COULEURS_VOIES[1];
const MAX_BROCHES = 4;
const NOTES = Object.fromEntries(BROCHES_PORT_A.map((b) => [b.nom, b.note ?? '']));

// Maj with these keys goes to the next edge (1) or to the previous one (-1).
const SENS_FRONT = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 };

const valeurDeclenchement = (d) => (d ? `${d.broche}:${d.niveau}` : '');

function lireDeclenchement(valeur) {
  if (!valeur) return null;
  const [broche, niveau] = valeur.split(':');
  return { broche, niveau: Number(niveau) };
}

// Capturer, then what it does. onAnnuler: null while the capture cannot be stopped.
// idNote: the note that says why it waits.
function Capturer({
  reglages: { broches, declenchement },
  possible,
  programme,
  enCours,
  onCapturer,
  onAnnuler,
  idNote,
}) {
  return (
    <>
      <button
        type="button"
        className="bouton bouton-principal analyseur-capturer"
        disabled={!possible || enCours || broches.length === 0}
        aria-describedby={programme ? idNote : undefined}
        onClick={onCapturer}
      >
        {TEXTES.analyseurCapturer}
      </button>
      {enCours && (
        <button
          type="button"
          className="bouton bouton-bordure"
          disabled={!onAnnuler}
          onClick={() => onAnnuler()}
        >
          {TEXTES.analyseurAnnuler}
        </button>
      )}
      <span role="status" className="analyseur-en-cours">
        {enCours
          ? declenchement
            ? TEXTES.analyseurAttenteFront(declenchement.broche, declenchement.niveau)
            : TEXTES.analyseurEnCours
          : ''}
      </span>
    </>
  );
}

const resume = ({ broches, frequence, echantillons, declenchement }) =>
  [
    broches.join(', '),
    formaterFrequence(frequence),
    formaterTemps(echantillons / frequence),
    declenchement && TEXTES.analyseurFront(declenchement.broche, declenchement.niveau),
  ]
    .filter(Boolean)
    .join(' · ');

// The pins, the frequency, the duration and the trigger. enLigne: on one row above
// the timing diagrams, rather than the column of the empty tab. children: at the end.
function Reglages({ reglages, onReglages, simule, enLigne, children }) {
  const { broches, frequence, echantillons, declenchement } = reglages;

  function basculer(nom) {
    const cochees = BROCHES_PORT_A.map((b) => b.nom).filter((n) =>
      n === nom ? !broches.includes(n) : broches.includes(n),
    );
    // The trigger is on one of the pins observed.
    const garde = declenchement && cochees.includes(declenchement.broche);
    onReglages({ ...reglages, broches: cochees, declenchement: garde ? declenchement : null });
  }

  return (
    <div className={enLigne ? 'analyseur-reglages analyseur-reglages-ligne' : 'analyseur-reglages'}>
      <fieldset className="analyseur-broches">
        <legend>{simule ? TEXTES.analyseurSimuleBroches : TEXTES.analyseurBroches}</legend>
        <div className="analyseur-cases">
          {BROCHES_PORT_A.map(({ nom }) => {
            const coche = broches.includes(nom);
            const absente = simule && !BROCHES_SIMULEES.includes(nom);
            return (
              <label key={nom} className="analyseur-case" data-absente={absente || undefined}>
                <input
                  type="checkbox"
                  checked={coche}
                  disabled={absente || (!coche && broches.length >= MAX_BROCHES)}
                  onChange={() => basculer(nom)}
                />
                <span className="analyseur-broche">{nom}</span>
                {NOTES[nom] && <span className="analyseur-note">{NOTES[nom]}</span>}
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="analyseur-choix">
        <label className="analyseur-champ">
          {TEXTES.analyseurFrequence}
          <select
            value={frequence}
            onChange={(e) => onReglages({ ...reglages, frequence: Number(e.target.value) })}
          >
            {FREQUENCES.map((f) => (
              <option key={f} value={f}>
                {formaterFrequence(f)}
              </option>
            ))}
          </select>
        </label>
        <label className="analyseur-champ">
          {TEXTES.analyseurDuree}
          <select
            value={echantillons}
            onChange={(e) => onReglages({ ...reglages, echantillons: Number(e.target.value) })}
          >
            {ECHANTILLONS.map((n) => (
              <option key={n} value={n}>
                {formaterTemps(n / frequence)}
              </option>
            ))}
          </select>
        </label>
        <label className="analyseur-champ">
          {TEXTES.analyseurDeclenchement}
          <select
            value={valeurDeclenchement(declenchement)}
            onChange={(e) =>
              onReglages({ ...reglages, declenchement: lireDeclenchement(e.target.value) })
            }
          >
            <option value="">{TEXTES.analyseurToutDeSuite}</option>
            {broches.flatMap((broche) =>
              [0, 1].map((niveau) => (
                <option key={`${broche}:${niveau}`} value={`${broche}:${niveau}`}>
                  {TEXTES.analyseurFront(broche, niveau)}
                </option>
              )),
            )}
          </select>
        </label>
        {children}
      </div>
    </div>
  );
}

// What to know before « Capturer »: a program runs, or the simulated board is hidden.
const Notes = ({ id, programme, simule, carteCachee, onMontrerSimulateur }) => (
  <>
    {programme && (
      <p className="fichier-carte-note" id={id}>
        {simule ? TEXTES.analyseurSimuleProgramme : TEXTES.analyseurProgrammeTourne}
      </p>
    )}
    {carteCachee && (
      <p className="fichier-carte-note analyseur-note-action">
        <span>{TEXTES.analyseurSimuleCachee}</span>
        {onMontrerSimulateur && (
          <button
            type="button"
            className="bouton bouton-bordure bouton-petit"
            onClick={onMontrerSimulateur}
          >
            {TEXTES.afficherSimulateur}
          </button>
        )}
      </p>
    )}
  </>
);

// Always there: a live region added with its text is not announced.
const Erreur = ({ texte }) => (
  <div role="alert">
    {texte && <p className="message-carte message-carte-erreur analyseur-erreur">{texte}</p>}
  </div>
);

function Vide(props) {
  const { simule, carteCachee, reglages, onMontrerSimulateur } = props;
  const bouton = BOUTON_DE[reglages.declenchement?.broche] ?? null;
  const montrer = simule && carteCachee && onMontrerSimulateur;
  return (
    <div className="analyseur-vide">
      <div className="analyseur-vide-contenu">
        <h2>{TEXTES.analyseurVideTitre}</h2>
        <p className="analyseur-vide-texte">
          {simule ? TEXTES.analyseurSimuleVideTexte : TEXTES.analyseurVideTexte}
        </p>
        <p className="analyseur-tension">
          {simule ? TEXTES.analyseurSimuleConsigne(bouton, carteCachee) : TEXTES.analyseurTension}
        </p>
        <Reglages {...props}>
          <Capturer {...props} />
          {montrer && (
            <button type="button" className="bouton bouton-bordure" onClick={onMontrerSimulateur}>
              {TEXTES.afficherSimulateur}
            </button>
          )}
        </Reglages>
        <Notes {...props} id={props.idNote} carteCachee={false} />
        <Erreur texte={props.erreur} />
        {!simule && <p>{TEXTES.analyseurProgramme}</p>}
      </div>
    </div>
  );
}

// One row per channel: the pin, then its levels over the window. A tap, click or
// drag places the active cursor (A or B); Maj+click places B directly.
function Voie({ capture, voie, vue, repereActif, onPlacer }) {
  const broche = capture.broches[voie];
  const glisse = useRef(null);
  const points = useMemo(
    () => marches(capture.echantillons, voie, { de: vue.de, a: vue.a }),
    [capture, voie, vue.de, vue.a],
  );
  const x = (i) => ((i - vue.de) / (vue.a - vue.de)) * 1000;
  const visible = (i) => i !== null && i >= vue.de && i <= vue.a;
  const niveau = vue.A === null ? null : niveauA(capture, voie, vue.A);

  function indiceDe(e) {
    const boite = e.currentTarget.getBoundingClientRect();
    const fraction = (e.clientX - boite.left) / boite.width;
    const n = capture.echantillons.length;
    // mesurer() does not clamp: the cursor stays within the capture.
    return Math.min(n, Math.max(0, Math.round(vue.de + fraction * (vue.a - vue.de))));
  }

  function surAppui(e) {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const repere = e.shiftKey ? 'B' : repereActif;
    glisse.current = { id: e.pointerId, repere };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    onPlacer(repere, indiceDe(e));
  }

  function surDeplacement(e) {
    if (glisse.current?.id !== e.pointerId) return;
    onPlacer(glisse.current.repere, indiceDe(e));
  }

  function arreterGlisse(e) {
    if (glisse.current?.id !== e.pointerId) return;
    glisse.current = null;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }

  return (
    <div className="analyseur-voie">
      <div className="analyseur-voie-nom">
        <span className="analyseur-puce" style={{ background: COULEURS_VOIES[voie] }} />
        <span className="analyseur-broche">{broche}</span>
        <span className="analyseur-note">{NOTES[broche]}</span>
        {niveau !== null && (
          <span className="analyseur-niveau">
            {TEXTES.analyseurNiveau(TEXTES.analyseurRepereA, niveau)}
          </span>
        )}
      </div>
      <svg
        className="analyseur-svg"
        viewBox="0 0 1000 24"
        preserveAspectRatio="none"
        role="img"
        aria-label={TEXTES.analyseurChronogramme(broche)}
        // A double click or Maj+click selects the text around otherwise.
        onMouseDown={(e) => e.preventDefault()}
        onPointerDown={surAppui}
        onPointerMove={surDeplacement}
        onPointerUp={arreterGlisse}
        onPointerCancel={arreterGlisse}
        onLostPointerCapture={() => {
          glisse.current = null;
        }}
      >
        <polyline
          points={points}
          fill="none"
          stroke={COULEURS_VOIES[voie]}
          strokeWidth="2"
          strokeLinejoin="miter"
          vectorEffect="non-scaling-stroke"
        />
        {[
          [vue.A, COULEUR_A],
          [vue.B, COULEUR_B],
        ].map(
          ([i, couleur], k) =>
            visible(i) && (
              <line
                key={k}
                x1={x(i)}
                x2={x(i)}
                y1="0"
                y2="24"
                stroke={couleur}
                strokeWidth="2"
                strokeDasharray="4 3"
                vectorEffect="non-scaling-stroke"
              />
            ),
        )}
      </svg>
    </div>
  );
}

// What a cursor tells: its time, the edges or the levels there, then the time to the
// other cursor.
function annonceDe(position, autre, capture) {
  const phrases = [
    formaterInstant(position, capture.frequence, capture.front),
    ...etatA(capture, position).map(({ broche, niveau, change }) =>
      change
        ? TEXTES.analyseurRepereChange(broche, niveau)
        : TEXTES.analyseurRepereNiveau(broche, niveau),
    ),
  ];
  if (autre.position !== null && autre.position !== position) {
    const duree = Math.abs(position - autre.position) / capture.frequence;
    phrases.push(TEXTES.analyseurRepereEcart(autre.nom, formaterMesure(duree)));
  }
  return phrases.join(', ');
}

// A cursor and its time, moved with the keyboard or stepped with buttons, and
// clicked/tapped to choose which cursor a tap on the diagram places.
function Repere({ nom, couleur, position, autre, capture, actif, onChoisir, onTouche }) {
  const temps =
    position === null ? null : formaterInstant(position, capture.frequence, capture.front);
  return (
    <span className="analyseur-repere-groupe" data-actif={actif || undefined}>
      <span
        role="slider"
        tabIndex={0}
        className="analyseur-repere"
        aria-label={TEXTES.analyseurRepere(nom)}
        aria-valuemin={0}
        aria-valuemax={capture.echantillons.length}
        aria-valuenow={position ?? 0}
        aria-valuetext={
          position === null ? TEXTES.analyseurRepereAbsent : annonceDe(position, autre, capture)
        }
        onClick={onChoisir}
        onKeyDown={(e) => {
          if (e.ctrlKey || e.altKey || e.metaKey) return;
          if (onTouche(e.key, e.shiftKey)) e.preventDefault();
        }}
      >
        <strong style={{ color: couleur }}>{nom}</strong> {temps ?? '–'}
      </span>
      <BoutonIcone
        icone="precedent"
        nom={TEXTES.analyseurReperePrecedent(nom)}
        className="analyseur-pas"
        onClick={() => {
          onChoisir();
          onTouche('ArrowLeft', false);
        }}
      />
      <BoutonIcone
        icone="suivant"
        nom={TEXTES.analyseurRepereSuivant(nom)}
        className="analyseur-pas"
        onClick={() => {
          onChoisir();
          onTouche('ArrowRight', false);
        }}
      />
    </span>
  );
}

function Mesures({ capture, vue, repereActif, onChoisir, onTouche }) {
  const { A, B } = vue;
  const mesures =
    A !== null && B !== null && A !== B
      ? capture.broches.map((_, voie) => mesurer(capture, { a: A, b: B, voie }))
      : null;
  return (
    <div className="analyseur-mesures">
      <Repere
        nom={TEXTES.analyseurRepereA}
        couleur={COULEUR_A}
        position={A}
        autre={{ nom: TEXTES.analyseurRepereB, position: B }}
        capture={capture}
        actif={repereActif === 'A'}
        onChoisir={() => onChoisir('A')}
        onTouche={(touche, maj) => onTouche('A', touche, maj)}
      />
      <Repere
        nom={TEXTES.analyseurRepereB}
        couleur={COULEUR_B}
        position={B}
        autre={{ nom: TEXTES.analyseurRepereA, position: A }}
        capture={capture}
        actif={repereActif === 'B'}
        onChoisir={() => onChoisir('B')}
        onTouche={(touche, maj) => onTouche('B', touche, maj)}
      />
      {mesures && (
        <>
          <span className="analyseur-mesure">
            {TEXTES.analyseurMesure(
              formaterMesure(mesures[0].duree),
              changeEntre(capture, A, B)
                ? formaterFrequence(mesures[0].frequence, { zeros: true })
                : null,
            )}
          </span>
          {mesures.map((m, voie) => (
            <span key={capture.broches[voie]}>
              {TEXTES.analyseurRapport(capture.broches[voie], pourcent(m.rapportCyclique))}
            </span>
          ))}
        </>
      )}
      {!mesures && <span className="analyseur-aide">{TEXTES.analyseurAide}</span>}
    </div>
  );
}

// The logic analyser: the settings ({ broches, frequence, echantillons,
// declenchement }) are kept by the caller and the capture by useCarte, so both
// outlive this tab, unmounted when another one is shown or the panel hidden.
// possible: the board can run a capture now; programme: a program runs on it,
// which is why it cannot. Its errors are shown by
// MessagesCarte, as those of every board task.
// simule: it observes the simulated board, whose errors are shown here and where a
// capture stops the program. carteCachee: that board does not show.
export function Analyseur({
  analyseur,
  onAnnuler,
  possible,
  programme,
  reglages,
  onReglages,
  nomProjet,
  simule = false,
  carteCachee = false,
  onMontrerSimulateur = null,
}) {
  const { capture, enCours, ancienne, erreur } = analyseur;
  const n = capture?.echantillons.length ?? 0;
  const toutVoir = { capture, de: 0, a: n, A: null, B: null };
  // The window and the cursors, back to the whole capture when another comes.
  const [vue, setVue] = useState(toutVoir);
  const [repereActif, setRepereActif] = useState('A');
  if (vue.capture !== capture) {
    setVue(toutVoir);
    if (repereActif !== 'A') setRepereActif('A');
  }
  const outils = useContext(OutilsOnglet);
  // Folded, the settings are in short on their button: the room goes to the diagrams.
  const [deplies, setDeplies] = useState(false);
  const idNote = useId();
  const idReglages = useId();

  const proprietes = {
    reglages,
    onReglages,
    possible,
    programme,
    enCours,
    onCapturer: () => analyseur.capturer(reglages),
    onAnnuler,
    idNote,
    simule,
    carteCachee,
    onMontrerSimulateur,
    erreur,
  };
  if (!capture) return <Vide {...proprietes} />;

  const entiere = vue.de === 0 && vue.a === n;
  const centre = vue.A !== null && vue.A >= vue.de && vue.A <= vue.a ? vue.A : (vue.de + vue.a) / 2;
  // Zooming in stops at the narrowest window zoomer() allows.
  const avant = zoomer(vue, 0.5, centre, n);
  const largeurMin = avant.a - avant.de === vue.a - vue.de;

  // Moves the cursor; false for a key that does nothing.
  function deplacerRepere(repere, touche, maj) {
    const sens = maj ? SENS_FRONT[touche] : undefined;
    const suite = sens
      ? allerAuFront(capture, vue, vue[repere], sens)
      : deplacer(vue, vue[repere], touche, n);
    // Without an edge on that side the cursor stays, but the key is still its own.
    if (!suite) return Boolean(sens);
    setVue({ ...vue, de: suite.de, a: suite.a, [repere]: suite.i });
    return true;
  }

  function telecharger() {
    telechargerOctets({
      nom: nomDuCsvCapture(nomProjet),
      octets: csvDeCapture(capture),
      type: 'text/csv;charset=utf-8',
    });
  }

  // On the row of the tabs (PanneauBas), as the tools of the console: the timing
  // diagrams keep the height.
  const barre = (
    <div className="analyseur-outils">
      <button
        type="button"
        className="bouton bouton-bordure analyseur-resume"
        aria-label={`${TEXTES.analyseurReglages} : ${resume(reglages)}`}
        aria-expanded={deplies}
        aria-controls={idReglages}
        data-bulle={TEXTES.analyseurReglagesBulle}
        onClick={() => setDeplies(!deplies)}
      >
        <Icone nom="reglages" />
        <span>{resume(reglages)}</span>
      </button>
      <Capturer {...proprietes} />
      <div role="group" aria-label={TEXTES.analyseurZoom} className="analyseur-zoom">
        <BoutonIcone
          icone="zoomArriere"
          nom={TEXTES.analyseurZoomArriere}
          disabled={entiere}
          onClick={() => setVue({ ...vue, ...zoomer(vue, 2, centre, n) })}
        />
        <BoutonIcone
          icone="zoomAvant"
          nom={TEXTES.analyseurZoomAvant}
          disabled={largeurMin}
          onClick={() => setVue({ ...vue, ...avant })}
        />
        <BoutonIcone
          icone="toutVoir"
          nom={TEXTES.analyseurToutVoir}
          disabled={entiere}
          onClick={() => setVue({ ...vue, de: 0, a: n })}
        />
      </div>
      <BoutonIcone icone="enregistrer" nom={TEXTES.analyseurTelecharger} onClick={telecharger} />
    </div>
  );

  return (
    <div className="analyseur">
      {outils ? createPortal(barre, outils) : barre}
      <div id={idReglages} hidden={!deplies}>
        {deplies && <Reglages {...proprietes} enLigne />}
      </div>
      <Notes {...proprietes} id={idNote} />
      <Erreur texte={erreur} />
      <div className={enCours ? 'analyseur-trace analyseur-trace-ancienne' : 'analyseur-trace'}>
        <div className="analyseur-graduation" aria-hidden="true">
          {graduations(vue, capture.frequence, capture.front).map((t, k) => (
            <span key={k}>{t}</span>
          ))}
        </div>
        <div className="analyseur-voies">
          {capture.broches.map((broche, voie) => (
            <Voie
              key={broche}
              capture={capture}
              voie={voie}
              vue={vue}
              repereActif={repereActif}
              onPlacer={(repere, i) => setVue((v) => ({ ...v, [repere]: i }))}
            />
          ))}
        </div>
        <Mesures
          capture={capture}
          vue={vue}
          repereActif={repereActif}
          onChoisir={setRepereActif}
          onTouche={deplacerRepere}
        />
        <div className="analyseur-bandeau">
          <span>
            {(enCours || ancienne) && <strong>{TEXTES.analyseurAncienne} </strong>}
            {TEXTES.analyseurBilan(
              n.toLocaleString('fr-FR'),
              formaterFrequence(capture.frequence),
              formaterTemps(n / capture.frequence),
            )}
            {capture.declenchement &&
              ` ${TEXTES.analyseurDepart(capture.declenchement.broche, capture.declenchement.niveau)}`}
            {capture.frontIncertain && ` ${TEXTES.analyseurFrontIncertain}`}
          </span>
          <span className="analyseur-tension-breve">
            {simule ? TEXTES.analyseurSimuleNiveauxBref : TEXTES.analyseurTensionBreve}
          </span>
        </div>
      </div>
    </div>
  );
}

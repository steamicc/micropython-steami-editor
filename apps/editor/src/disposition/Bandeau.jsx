import { memo } from 'react';
import { Icone } from '../interface/Icone.jsx';
import { TEXTES } from '../textes/fr.mjs';
import { NomProjet } from './NomProjet.jsx';

// The board's outline (croco pads, Jacdac, round screen): the favicon keeps the screen alone.
const LOGO = `${import.meta.env.BASE_URL}logo.svg`;

const CADRE = (
  <rect
    x="1"
    y="1"
    width="18"
    height="14"
    rx="2"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
  />
);

// One icon per panel: a frame whose area is filled when the panel is visible.
const ICONES = {
  gauche: (visible) => (
    <svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true">
      {CADRE}
      <rect
        x="1.75"
        y="1.75"
        width="5.5"
        height="12.5"
        rx="1"
        fill={visible ? 'currentColor' : 'none'}
      />
      <line x1="7.5" y1="1" x2="7.5" y2="15" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  bas: (visible) => (
    <svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true">
      {CADRE}
      <rect
        x="1.75"
        y="9.75"
        width="16.5"
        height="4.5"
        rx="1"
        fill={visible ? 'currentColor' : 'none'}
      />
      <line x1="1" y1="9.5" x2="19" y2="9.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  droite: (visible) => (
    <svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true">
      {CADRE}
      <rect
        x="12.75"
        y="1.75"
        width="5.5"
        height="12.5"
        rx="1"
        fill={visible ? 'currentColor' : 'none'}
      />
      <line x1="12.5" y1="1" x2="12.5" y2="15" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
};

// The presentation mode: a projection screen on its stand, filled while presenting.
const iconePresentation = (actif) => (
  <svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true">
    <line x1="1" y1="1.75" x2="19" y2="1.75" stroke="currentColor" strokeWidth="1.5" />
    <rect
      x="2.75"
      y="1.75"
      width="14.5"
      height="8.5"
      rx="0.5"
      fill={actif ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.5"
    />
    <path
      d="M10 10.25v2.5M6.5 15l3.5-2.5 3.5 2.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const BOUTONS = [
  { panneau: 'gauche', label: TEXTES.panneauGauche, titre: TEXTES.titreGauche },
  { panneau: 'bas', label: TEXTES.panneauBas, titre: TEXTES.titreBas },
  { panneau: 'droite', label: TEXTES.panneauSimulateur, titre: TEXTES.panneauSimulateur },
];

// The mark next to the name of the project, and what it says.
const NOTES = {
  enregistre: { icone: 'enregistre', texte: TEXTES.enregistreNavigateur },
  enAttente: { icone: 'enAttente', texte: TEXTES.enregistrementEnCours },
};

// The button of a panel: the focus comes back to it when the panel closes.
export const idBascule = (panneau) => `bascule-${panneau}`;

// The only bar above the panels: the project, the program, the board, the layout.
// visibles: { gauche, bas, droite }, what is on screen, whatever the preferences.
// avecDroite: the simulator has its place on the right; a tab at the bottom otherwise.
// presentation: usePresentation(). programme: Essayer, Arrêter, Envoyer, or null;
// carte, aide: the boxes that open.
export const Bandeau = memo(function Bandeau({
  presentation,
  visibles,
  avecDroite,
  onBasculer,
  projet,
  lectureSeule,
  etatEnregistrement,
  onRenommer,
  actions,
  programme,
  carte,
  aide,
}) {
  const note = lectureSeule ? null : NOTES[etatEnregistrement];
  return (
    <header className="bandeau bandeau-editeur">
      <h1 className="sr-seul">{TEXTES.titrePage}</h1>
      <img className="marque-logo" src={LOGO} alt={`${TEXTES.marque} ${TEXTES.marqueSuite}`} />
      <div className="projet">
        {projet && (
          <NomProjet nom={projet.nom} modifiable={!lectureSeule} onRenommer={onRenommer} />
        )}
        <span className="projet-note" data-bulle={note?.texte} aria-hidden="true">
          {note && <Icone nom={note.icone} />}
        </span>
        {/* Announced to screen readers only when the saved state first appears,
            not at every pause of typing; errors use the alert banner. */}
        <span className="sr-seul" role="status">
          {note ? TEXTES.enregistreNavigateur : ''}
        </span>
      </div>
      {actions}
      {programme}
      <div className="bandeau-espace" />
      {carte}
      {aide}
      <div className="presentation-boutons">
        {/* At a bound, A− or A+ stays focusable (aria-disabled, not disabled): the
            focus does not fall to the page when the last step is reached. */}
        {presentation.actif && (
          <>
            <button
              type="button"
              className="bouton-ico bouton-texte"
              aria-label={TEXTES.texteMoins}
              data-bulle={TEXTES.texteMoins}
              aria-disabled={presentation.min}
              onClick={presentation.min ? undefined : presentation.moins}
            >
              <span aria-hidden="true">A−</span>
            </button>
            <button
              type="button"
              className="bouton-ico bouton-texte"
              aria-label={TEXTES.textePlus}
              data-bulle={TEXTES.textePlus}
              aria-disabled={presentation.max}
              onClick={presentation.max ? undefined : presentation.plus}
            >
              <span aria-hidden="true">A+</span>
            </button>
          </>
        )}
      </div>
      <div className="disposition-boutons" role="group" aria-label={TEXTES.disposition}>
        {BOUTONS.filter((b) => avecDroite || b.panneau !== 'droite').map(
          ({ panneau, label, titre }) => (
            <button
              key={panneau}
              id={idBascule(panneau)}
              type="button"
              className="bouton-ico bouton-disposition"
              aria-pressed={visibles[panneau]}
              aria-label={label}
              data-bulle={titre}
              onClick={() => onBasculer(panneau)}
            >
              {ICONES[panneau](visibles[panneau])}
            </button>
          ),
        )}
        {/* What the page shows, as the panels: for the teacher, an icon at their end. */}
        <button
          type="button"
          className="bouton-ico bouton-presentation"
          aria-pressed={presentation.actif}
          aria-label={TEXTES.presentation}
          data-bulle={TEXTES.presentationTitre}
          onClick={presentation.basculer}
        >
          {iconePresentation(presentation.actif)}
        </button>
      </div>
    </header>
  );
});

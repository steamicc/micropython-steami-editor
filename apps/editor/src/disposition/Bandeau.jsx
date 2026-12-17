import { TEXTES } from '../textes/fr.mjs';
import { NomProjet } from './NomProjet.jsx';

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

const BOUTONS = [
  { panneau: 'gauche', label: TEXTES.panneauGauche, titre: TEXTES.titreGauche },
  { panneau: 'bas', label: TEXTES.panneauBas, titre: TEXTES.titreBas },
  { panneau: 'droite', label: TEXTES.panneauDroite, titre: TEXTES.titreDroite },
];

const NOTES = {
  enregistre: TEXTES.enregistreNavigateur,
  enAttente: TEXTES.enregistrementEnCours,
};

export function Bandeau({
  prefs,
  onBasculer,
  projet,
  lectureSeule,
  etatEnregistrement,
  onRenommer,
}) {
  return (
    <header className="bandeau">
      <div className="marque">
        <span className="marque-logo" aria-hidden="true">
          <span className="marque-logo-centre" />
        </span>
        <span className="marque-nom">{TEXTES.marque}</span>
        <span className="marque-suite">{TEXTES.marqueSuite}</span>
      </div>
      <div className="projet">
        {projet && (
          <NomProjet nom={projet.nom} modifiable={!lectureSeule} onRenommer={onRenommer} />
        )}
        <span className="projet-note" aria-hidden="true">
          {lectureSeule ? '' : (NOTES[etatEnregistrement] ?? '')}
        </span>
        {/* Announced to screen readers only when the saved state first appears,
            not at every pause of typing; errors use the alert banner. */}
        <span className="sr-seul" role="status">
          {!lectureSeule && ['enregistre', 'enAttente'].includes(etatEnregistrement)
            ? TEXTES.enregistreNavigateur
            : ''}
        </span>
      </div>
      <nav className="projet-actions" aria-label={TEXTES.projetActions}>
        <button type="button" className="bouton bouton-discret" disabled>
          {TEXTES.nouveau}
        </button>
        <button type="button" className="bouton bouton-discret" disabled>
          {TEXTES.ouvrir}
        </button>
        <button type="button" className="bouton bouton-discret" disabled>
          {TEXTES.enregistrer}
        </button>
        <button type="button" className="bouton bouton-bordure" disabled>
          {TEXTES.partagerLien}
        </button>
      </nav>
      <div className="bandeau-espace" />
      <div className="etat-carte">
        <span className="etat-carte-point" aria-hidden="true" />
        {TEXTES.carteDeconnectee}
      </div>
      <div className="disposition-boutons" role="group" aria-label={TEXTES.disposition}>
        {BOUTONS.map(({ panneau, label, titre }) => (
          <button
            key={panneau}
            type="button"
            className="bouton-disposition"
            aria-pressed={prefs[panneau]}
            aria-label={label}
            title={titre}
            onClick={() => onBasculer(panneau)}
          >
            {ICONES[panneau](prefs[panneau])}
          </button>
        ))}
      </div>
    </header>
  );
}

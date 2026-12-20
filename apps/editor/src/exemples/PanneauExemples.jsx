import { useEffect, useId, useMemo, useRef } from 'react';
import { TEXTES } from '../textes/fr.mjs';
import { chercher } from './catalogue.mjs';
import { ErreurExemples } from './ErreurExemples.jsx';
import { basculerGroupe, groupeOuvert } from './groupes.mjs';

function Groupe({ groupe: { cle, nom, exemples }, ouvert, choisi, onBasculer, onChoisir }) {
  // Not from the key of an example: it may show in two groups.
  const id = useId();
  return (
    <section data-groupe={cle}>
      <h2 className="exemples-titre">
        <button
          type="button"
          id={id}
          className="exemples-groupe"
          aria-expanded={ouvert}
          onClick={onBasculer}
        >
          <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
            <path d="M3 1l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          <span className="exemples-nom">{nom}</span>
          <span className="exemples-nombre">{exemples.length}</span>
        </button>
      </h2>
      {ouvert && (
        <ul className="exemples-liste" aria-labelledby={id}>
          {exemples.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                className="exemple"
                aria-current={e.id === choisi ? 'true' : undefined}
                onClick={() => onChoisir(e.id)}
              >
                <span className="exemple-titre">{e.titre}</span>
                {e.revisions && (
                  <span className="exemple-revisions">{TEXTES.exempleRevisions(e.revisions)}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// "Exemples" tab of the left panel: the search, then the groups. Its state is in
// useExemples. index: null while it is loaded; ouverts: see groupes.mjs; aMontrer: the
// id of an example to bring into view once (onMontre), or null.
export function PanneauExemples({
  index,
  erreur,
  choisi,
  recherche,
  onRecherche,
  ouverts,
  onOuverts,
  onChoisir,
  aMontrer,
  onMontre,
  onReessayer,
}) {
  const racine = useRef(null);
  const liste = useRef(null);
  const idChamp = useId();
  const groupes = useMemo(() => (index ? chercher(index, recherche) : []), [index, recherche]);
  const cherche = recherche.trim();
  const enRecherche = cherche !== '';

  let bilan = TEXTES.exemplesChargement;
  if (index) {
    const total = index.exemples.length;
    // No example is in two groups during a search.
    const trouves = groupes.reduce((n, g) => n + g.exemples.length, 0);
    bilan = enRecherche ? TEXTES.exemplesTrouves(trouves, total) : TEXTES.exemplesTotal(total);
  }

  // In its own group, which useExemples opened. Only the list scrolls, and the focus
  // stays where it is.
  const groupe = index?.exemples.find((e) => e.id === aMontrer)?.groupe;
  useEffect(() => {
    if (!groupe) return;
    const entree = liste.current?.querySelector(`[data-groupe="${groupe}"] [aria-current]`);
    if (entree) {
      const cadre = liste.current.getBoundingClientRect();
      const { top, height } = entree.getBoundingClientRect();
      liste.current.scrollTop += top - cadre.top - (cadre.height - height) / 2;
    }
    onMontre();
  }, [groupe, onMontre]);

  // The button goes with the message: the focus stays in the panel.
  function reessayer() {
    racine.current?.focus();
    onReessayer();
  }

  return (
    <div className="exemples" ref={racine} tabIndex={-1}>
      {erreur ? (
        <div className="exemples-erreur">
          <ErreurExemples erreur={erreur} onReessayer={reessayer} />
        </div>
      ) : (
        <>
          <div className="exemples-recherche">
            <label htmlFor={idChamp}>{TEXTES.exemplesChercher}</label>
            {/* Not "value": when the list comes during an "input" event, React would
                write the old search back before it reads the new one (WebKit). */}
            <input
              id={idChamp}
              type="search"
              autoComplete="off"
              spellCheck={false}
              placeholder={TEXTES.exemplesIndication}
              defaultValue={recherche}
              onChange={(e) => onRecherche(e.target.value)}
            />
            <span role="status">{bilan}</span>
          </div>
          <div className="exemples-groupes" ref={liste}>
            {groupes.map((g) => (
              <Groupe
                key={g.cle}
                groupe={g}
                ouvert={groupeOuvert(ouverts, g.cle, enRecherche)}
                choisi={choisi}
                onBasculer={() => onOuverts(basculerGroupe(ouverts, g.cle, enRecherche))}
                onChoisir={onChoisir}
              />
            ))}
            {index && groupes.length === 0 && (
              <p className="exemples-aucun">{TEXTES.exemplesAucun(cherche)}</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

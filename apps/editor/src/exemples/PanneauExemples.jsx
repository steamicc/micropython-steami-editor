import { useEffect, useId, useMemo, useRef } from 'react';
import { TEXTES } from '../textes/fr.mjs';
import { chercher, enRecherche } from './catalogue.mjs';
import { ErreurExemples } from './ErreurExemples.jsx';
import { basculerGroupe, groupeOuvert } from './groupes.mjs';

// A title that opens what is under it. niveau: 2 for an entry, 3 for one of its groups.
function Titre({ id, niveau, nom, nombre, ouvert, onBasculer }) {
  const Balise = `h${niveau}`;
  return (
    <Balise className="exemples-titre">
      <button
        type="button"
        id={id}
        className={niveau === 2 ? 'exemples-groupe exemples-entree' : 'exemples-groupe'}
        aria-expanded={ouvert}
        onClick={onBasculer}
      >
        <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
          <path d="M3 1l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
        <span className="exemples-nom">{nom}</span>
        <span className="exemples-nombre">{nombre}</span>
      </button>
    </Balise>
  );
}

function Groupe({ groupe: { cle, nom, exemples }, ouvert, choisi, onBasculer, onChoisir }) {
  const id = useId();
  return (
    <section data-groupe={cle}>
      <Titre
        id={id}
        niveau={3}
        nom={nom}
        nombre={exemples.length}
        ouvert={ouvert}
        onBasculer={onBasculer}
      />
      {ouvert && (
        <ul className="exemples-liste" aria-labelledby={id}>
          {exemples.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                className="exemple"
                data-exemple={e.id}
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

const compter = (groupes) => groupes.reduce((n, g) => n + g.exemples.length, 0);

// "Exemples" tab of the left panel: the search, its filters, then the entries, each with
// its groups. Its state is in useExemples. index: null while it is loaded; filtres: see
// chercher(); ouverts: see groupes.mjs; aMontrer: the
// id of an example to bring into view once (onMontre), or null.
export function PanneauExemples({
  index,
  erreur,
  choisi,
  recherche,
  onRecherche,
  filtres,
  onFiltres,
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
  const idComposant = useId();
  const entrees = useMemo(
    () => (index ? chercher(index, recherche, filtres) : []),
    [index, recherche, filtres],
  );
  const cherche = recherche.trim();
  const actif = enRecherche(recherche, filtres);

  let bilan = TEXTES.exemplesChargement;
  if (index) {
    // The variants are in no list: they do not count, except those that a search finds.
    const total = index.exemples.filter((e) => !e.varianteDe).length;
    const trouves = entrees.reduce((n, e) => n + compter(e.groupes), 0);
    bilan = actif ? TEXTES.exemplesTrouves(trouves, total) : TEXTES.exemplesTotal(total);
  }

  // In its own group, which useExemples opened. Only the list scrolls, and the focus
  // stays where it is.
  // A variant is in no list: the example that it is close to stands for it.
  const montre = index?.exemples.find((e) => e.id === aMontrer);
  const groupe = montre?.groupe;
  const rangee = montre?.varianteDe ?? montre?.id;
  useEffect(() => {
    if (!groupe) return;
    const entree = liste.current?.querySelector(`[data-exemple="${rangee}"]`);
    if (entree) {
      const cadre = liste.current.getBoundingClientRect();
      const { top, height } = entree.getBoundingClientRect();
      liste.current.scrollTop += top - cadre.top - (cadre.height - height) / 2;
    }
    onMontre();
  }, [groupe, rangee, onMontre]);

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
            <div className="exemples-filtres">
              <label htmlFor={idComposant}>{TEXTES.exemplesComposant}</label>
              <select
                id={idComposant}
                value={filtres.composant ?? ''}
                disabled={!index}
                onChange={(e) => onFiltres({ composant: e.target.value || null })}
              >
                <option value="">{TEXTES.exemplesTousComposants}</option>
                {index?.composants.map(({ cle, nom }) => (
                  <option key={cle} value={cle}>
                    {nom}
                  </option>
                ))}
              </select>
            </div>
            <label className="exemples-case">
              <input
                type="checkbox"
                checked={filtres.sansAjout}
                disabled={!index}
                onChange={(e) => onFiltres({ sansAjout: e.target.checked })}
              />
              {TEXTES.exemplesSansAjout}
            </label>
            <span role="status">{bilan}</span>
          </div>
          <div className="exemples-groupes" ref={liste}>
            {entrees.map((entree) => {
              const ouvert = groupeOuvert(ouverts, entree.cle, actif);
              const basculer = (cle) => onOuverts(basculerGroupe(ouverts, cle, actif));
              return (
                <section key={entree.cle} data-entree={entree.cle}>
                  <Titre
                    niveau={2}
                    nom={entree.nom}
                    nombre={compter(entree.groupes)}
                    ouvert={ouvert}
                    onBasculer={() => basculer(entree.cle)}
                  />
                  {ouvert && (
                    <div className="exemples-rubriques">
                      {entree.groupes.map((g) => (
                        <Groupe
                          key={g.cle}
                          groupe={g}
                          ouvert={groupeOuvert(ouverts, g.cle, actif)}
                          choisi={choisi}
                          onBasculer={() => basculer(g.cle)}
                          onChoisir={onChoisir}
                        />
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
            {index && entrees.length === 0 && (
              <p className="exemples-aucun">
                {cherche ? TEXTES.exemplesAucun(cherche) : TEXTES.exemplesAucunFiltre}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

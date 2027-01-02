import { useEffect, useId, useMemo, useRef } from 'react';
import { ErreurExemples } from '../exemples/ErreurExemples.jsx';
import { TEXTES } from '../textes/fr.mjs';

const CHEVRON = { droite: 'M3 1l4 4-4 4', gauche: 'M7 1L3 5l4 4' };
const Chevron = ({ sens }) => (
  <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
    <path d={CHEVRON[sens]} fill="none" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

// Read by screen readers only: many buttons have the same words.
const Precision = ({ children }) => <span className="sr-seul"> : {children}</span>;

const cleDe = (fiche, fonction) => `${fiche}/${fonction}`;

// One function: what to write, what it does, « Insérer ». For the basics of Python, a
// title and the code. lieu: what shows above it. raison: the id of the reason why
// nothing can be inserted, or null.
function Fonction({ fiche, fonction, membre, lieu, raison, onInserer }) {
  const { nom, phrase, detail, extrait } = fonction;
  return (
    <li className="reference-fonction" data-fonction={cleDe(fiche.id, nom)} tabIndex={-1}>
      {lieu}
      <div className="reference-entete">
        {fiche.module ? (
          <code className="reference-signature">{membre?.appel ?? nom}</code>
        ) : (
          <h3 className="reference-nom">{nom}</h3>
        )}
        <button
          type="button"
          className="bouton bouton-bordure"
          aria-label={TEXTES.referenceInsererNom(nom, fiche.nom)}
          aria-describedby={raison ?? undefined}
          aria-disabled={raison ? 'true' : undefined}
          onClick={() => !raison && onInserer(fiche, fonction)}
        >
          {TEXTES.referenceInserer}
        </button>
      </div>
      <p>{phrase}</p>
      {!fiche.module && <pre className="reference-extrait">{extrait}</pre>}
      {detail && (
        <details>
          <summary>
            {TEXTES.referenceSavoirPlus}
            <Precision>{nom}</Precision>
          </summary>
          <p>{detail}</p>
        </details>
      )}
    </li>
  );
}

function Raison({ id, children }) {
  return (
    <p id={id} className="reference-raison">
      {children}
    </p>
  );
}

function Liste({ donnees, recherche, defilement, vise, onVise, onOuvrir, raison, onInserer }) {
  const { FICHES, chercher, membreDe } = donnees;
  const liste = useRef(null);
  const id = useId();
  const cherche = recherche.trim();
  const trouves = useMemo(() => chercher(recherche, FICHES), [chercher, recherche, FICHES]);

  // Back from a card: the list where it was, the focus on what opened the card.
  useEffect(() => {
    if (!vise?.retour) return;
    const zone = liste.current;
    if (defilement.current !== null) zone.scrollTop = defilement.current;
    const boutons = [...zone.querySelectorAll('[data-ouvre]')];
    const de = (cle) => boutons.find((b) => b.dataset.ouvre === cle);
    const bouton = de(cleDe(vise.fiche, vise.fonction)) ?? de(cleDe(vise.fiche, ''));
    (bouton ?? boutons[0])?.focus({ preventScroll: defilement.current !== null });
    onVise();
  }, [vise, onVise, defilement]);

  const ouvrir = (e, fiche, fonction = null) => {
    const { scrollTop } = e.currentTarget.closest('.exemples-groupes');
    onOuvrir({ fiche: fiche.id, fonction: fonction?.nom ?? null }, scrollTop);
  };

  const groupes = [];
  for (const fiche of FICHES) {
    if (groupes.at(-1)?.nom !== fiche.groupe) groupes.push({ nom: fiche.groupe, fiches: [] });
    groupes.at(-1).fiches.push(fiche);
  }

  return (
    <div className="exemples-groupes" ref={liste}>
      {cherche === '' ? (
        groupes.map((g, i) => (
          <section key={g.nom}>
            <h2 className="reference-groupe" id={`${id}-${i}`}>
              {g.nom}
            </h2>
            <ul className="exemples-liste" aria-labelledby={`${id}-${i}`}>
              {g.fiches.map((fiche) => (
                <li key={fiche.id}>
                  <button
                    type="button"
                    className="exemple reference-rangee"
                    data-ouvre={cleDe(fiche.id, '')}
                    onClick={(e) => ouvrir(e, fiche)}
                  >
                    <span className="reference-rangee-nom">{fiche.nom}</span>
                    {fiche.anciennes && (
                      <span className="exemple-revisions">{TEXTES.referenceAnciennes}</span>
                    )}
                    <Chevron sens="droite" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))
      ) : trouves.length === 0 ? (
        <p className="exemples-aucun">{TEXTES.referenceAucun(cherche)}</p>
      ) : (
        <>
          {raison && <Raison id={id}>{raison}</Raison>}
          <ul className="reference-fonctions">
            {trouves.map(({ fiche, fonction }) => (
              <Fonction
                key={cleDe(fiche.id, fonction.nom)}
                fiche={fiche}
                fonction={fonction}
                membre={membreDe(fiche, fonction)}
                lieu={
                  <button
                    type="button"
                    className="reference-lieu"
                    data-ouvre={cleDe(fiche.id, fonction.nom)}
                    onClick={(e) => ouvrir(e, fiche, fonction)}
                  >
                    {fiche.nom}
                    <Precision>{fonction.nom}</Precision>
                    {fiche.anciennes && ` (${TEXTES.referenceAnciennes})`}
                  </button>
                }
                raison={raison && id}
                onInserer={onInserer}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Fiche({ donnees, fiche, enRecherche, vise, onVise, onRetour, raison, onInserer }) {
  const zone = useRef(null);
  const titre = useRef(null);
  const id = useId();
  // What the list goes back to: the result that was opened.
  const venue = useRef(null);

  // The focus follows: on the title, or on the function asked for.
  useEffect(() => {
    if (!vise || vise.retour) return;
    venue.current = vise.fonction;
    const fonction =
      vise.fonction &&
      [...zone.current.querySelectorAll('[data-fonction]')].find(
        (f) => f.dataset.fonction === cleDe(fiche.id, vise.fonction),
      );
    if (fonction) {
      const repli = fonction.closest('.reference-autres');
      if (repli) repli.open = true;
      fonction.focus({ preventScroll: true });
      fonction.scrollIntoView({ block: 'nearest' });
    } else titre.current.focus();
    onVise();
  }, [vise, onVise, fiche]);

  const liste = (fonctions) => (
    <ul className="reference-fonctions">
      {fonctions.map((f) => (
        <Fonction
          key={f.nom}
          fiche={fiche}
          fonction={f}
          membre={donnees.membreDe(fiche, f)}
          raison={raison && id}
          onInserer={onInserer}
        />
      ))}
    </ul>
  );
  const autres = fiche.fonctions.filter((f) => f.avancee);

  return (
    <div className="reference-fiche" ref={zone}>
      <button
        type="button"
        className="reference-retour"
        onClick={() => onRetour({ fiche: fiche.id, fonction: venue.current })}
      >
        <Chevron sens="gauche" />
        {enRecherche ? TEXTES.referenceRetourRecherche : TEXTES.referenceRetour}
      </button>
      <h2 className="reference-titre" ref={titre} tabIndex={-1}>
        {fiche.nom}
      </h2>
      <p>{fiche.phrase}</p>
      {fiche.anciennes && <p className="reference-absent">{TEXTES.referenceAbsent}</p>}
      {raison && <Raison id={id}>{raison}</Raison>}
      {liste(fiche.fonctions.filter((f) => !f.avancee))}
      {autres.length > 0 && (
        <details className="reference-autres">
          <summary>{TEXTES.referenceAutres}</summary>
          {liste(autres)}
        </details>
      )}
      {fiche.page && (
        <p className="reference-lien">
          {TEXTES.exempleLien}{' '}
          <a href={fiche.page} target="_blank" rel="noopener noreferrer">
            {fiche.titrePage}
            <span className="sr-seul"> {TEXTES.nouvelOnglet}</span>
          </a>
          {TEXTES.exempleSite(TEXTES.referenceSite)}
        </p>
      )}
    </div>
  );
}

// The « Référence » tab of the left panel: the list of the cards, what a search finds, or
// one card. Its state is in useReference.
export function PanneauReference({
  donnees,
  erreur,
  onReessayer,
  recherche,
  onRecherche,
  ouverte,
  onOuvrir,
  onRetour,
  vise,
  onVise,
  defilement,
  raison,
  onInserer,
}) {
  const racine = useRef(null);
  const idChamp = useId();
  // The functions as the API writes them: is_near(threshold_mm=100).
  const pretes = useMemo(() => {
    if (!donnees) return null;
    const connus = new Map();
    const membreDe = ({ module, classe }, { nom }) => {
      if (!module) return null;
      const cle = `${module}.${classe}`;
      if (!connus.has(cle)) connus.set(cle, donnees.membres(donnees.api, module, classe));
      return connus.get(cle).find((m) => m.nom === nom) ?? null;
    };
    return { ...donnees, membreDe };
  }, [donnees]);

  // The button goes with the message: the focus stays in the panel.
  function reessayer() {
    racine.current?.focus();
    onReessayer();
  }

  const fiche = pretes?.FICHES.find((f) => f.id === ouverte);
  const enRecherche = recherche.trim() !== '';
  const communs = { donnees: pretes, vise, onVise, raison, onInserer };
  let bilan = TEXTES.referenceChargement;
  if (pretes) {
    const trouves = enRecherche ? pretes.chercher(recherche, pretes.FICHES).length : 0;
    bilan = enRecherche ? TEXTES.referenceTrouves(trouves) : '';
  }

  return (
    <div className="exemples reference" ref={racine} tabIndex={-1}>
      {erreur ? (
        <div className="exemples-erreur">
          <ErreurExemples erreur={erreur} onReessayer={reessayer} />
        </div>
      ) : fiche ? (
        <Fiche
          key={fiche.id}
          {...communs}
          fiche={fiche}
          enRecherche={enRecherche}
          onRetour={onRetour}
        />
      ) : (
        <>
          <div className="exemples-recherche">
            <label htmlFor={idChamp}>{TEXTES.referenceChercher}</label>
            {/* Not "value": when the list comes during an "input" event, React would
                write the old search back before it reads the new one (WebKit). */}
            <input
              id={idChamp}
              type="search"
              autoComplete="off"
              spellCheck={false}
              placeholder={TEXTES.referenceIndication}
              defaultValue={recherche}
              onChange={(e) => onRecherche(e.target.value)}
            />
            <span role="status">{bilan}</span>
          </div>
          {pretes && (
            <Liste {...communs} recherche={recherche} defilement={defilement} onOuvrir={onOuvrir} />
          )}
        </>
      )}
    </div>
  );
}

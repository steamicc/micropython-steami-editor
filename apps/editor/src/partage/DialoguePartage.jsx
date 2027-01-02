// Sharing a project by a short link to an encrypted copy: the dialog « Partager »,
// and what the deletion of a shared project adds to the list of the projects.
// Only used when the service is open (`partage` is null otherwise).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Modale } from '../code/Dialogues.jsx';
import { decoderPartage, encoderPartage, LIMITE_LIEN } from '../projet/partage.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { ouvrirCopies } from '@steamicc/partage/copies';
import { adresseDeCopie } from '@steamicc/partage/lien';
import { creerPartage } from './operations.mjs';
import { creerClient } from '@steamicc/partage/service';

const T = TEXTES.partage;

export const partage = __PARTAGE__
  ? creerPartage({
      client: creerClient({ adresse: __PARTAGE__.adresse }),
      ouvrir: () => ouvrirCopies(),
    })
  : null;

const jour = new Intl.DateTimeFormat('fr', { dateStyle: 'long' });
const deuxChiffres = { hour: '2-digit', minute: '2-digit' };
const heure = new Intl.DateTimeFormat('fr', deuxChiffres);
const heureEntiere = new Intl.DateTimeFormat('fr', { ...deuxChiffres, second: '2-digit' });

// The dates of the copies, all distinct: seconds only where the minute is not
// enough, then a number.
function datesDe(copies) {
  const dates = copies.map(({ creeLe }) => `${jour.format(creeLe)}, ${heure.format(creeLe)}`);
  const seule = (l, d) => l.indexOf(d) === l.lastIndexOf(d);
  const precises = copies.map(({ creeLe }, i) =>
    seule(dates, dates[i]) ? dates[i] : `${jour.format(creeLe)}, ${heureEntiere.format(creeLe)}`,
  );
  return precises.map((d, i) =>
    seule(precises, d) ? d : `${d} (${precises.slice(0, i + 1).filter((p) => p === d).length})`,
  );
}

const arrondi = (n) => String(Math.ceil(n / 100) * 100).replace(/\B(?=(\d{3})+$)/, '\u00a0');

// The address that holds the whole project, or null when it is too long.
async function lienLongDe(projet) {
  try {
    const fragment = await encoderPartage(projet);
    if (fragment.length > LIMITE_LIEN) return null;
    // Never a link that could not be opened.
    await decoderPartage(fragment);
    return `${window.location.origin}${window.location.pathname}#${fragment}`;
  } catch {
    return null;
  }
}

function LienInformation() {
  return (
    <a
      className="partage-information"
      href="partage-et-donnees.html"
      target="_blank"
      rel="noopener noreferrer"
    >
      {T.information}
      <span className="sr-seul"> {TEXTES.nouvelOnglet}</span>
    </a>
  );
}

function ChampLien({ etiquette, valeur, description, ref, children }) {
  return (
    <>
      <label className="dialogue-etiquette" htmlFor="partage-lien">
        {etiquette}
      </label>
      <div className="partage-lien">
        <input
          id="partage-lien"
          ref={ref}
          className="dialogue-champ"
          readOnly
          aria-describedby={description}
          value={valeur}
          onFocus={(e) => e.target.select()}
        />
        {children}
      </div>
    </>
  );
}

function ListeCopies({ copies, occupe, onCopier, onReessayer, onSupprimer }) {
  const dates = datesDe(copies);
  return (
    <>
      <h3 className="dialogue-sous-titre partage-sous-titre">{T.copies}</h3>
      <ul className="projets-liste partage-copies">
        {copies.map((c, i) => {
          const date = dates[i];
          const enLigne = c.etat === 'en-ligne';
          const premier = enLigne ? T.copierLien : TEXTES.reessayer;
          const action = enLigne ? onCopier : onReessayer;
          return (
            <li key={c.id} className="projet-ligne partage-copie">
              <span className="partage-copie-date">
                {date}
                <span className="projet-ouvrir-date">
                  {enLigne ? (c.enPage ? T.copieEnPage : T.copieFigee) : T.copieEnAttente}
                  {!enLigne && c.enPage && `. ${T.attenteEnPage}`}
                </span>
              </span>
              <button
                type="button"
                className="bouton bouton-bordure"
                aria-label={T.boutonDeCopie(premier, date)}
                aria-disabled={occupe || undefined}
                onClick={() => !occupe && action(c)}
              >
                {premier}
              </button>
              <button
                type="button"
                className="bouton bouton-bordure"
                aria-label={T.boutonDeCopie(TEXTES.supprimer, date)}
                aria-disabled={occupe || undefined}
                onClick={() => !occupe && onSupprimer(c)}
              >
                {TEXTES.supprimer}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

// vue: 'depart' (before the sending, with the copies already made), 'lien' (the
// link of one copy) or 'echec'. Nothing is sent before « Créer le lien ».
export function DialoguePartage({ projet, onEnregistrer, onFermer }) {
  const [vue, setVue] = useState({ type: 'depart' });
  const [copies, setCopies] = useState([]);
  // What is under way, 'envoi' or 'suppression': one thing at a time.
  // Closed during a sending, then opened again: the same sending goes on.
  const [trouve] = useState(() => partage.enCours(projet.id));
  const [travail, setTravail] = useState(trouve ? 'envoi' : null);
  const occupe = useRef(travail !== null);
  const [message, setMessage] = useState(null); // { texte, erreur? }
  const etat = useRef(null);
  const champ = useRef(null);
  const reessayer = useRef(null);
  // Where the focus goes once the next view is there: its button is gone.
  const [focus, setFocus] = useState(null); // { cible }
  useEffect(() => {
    const cibles = { etat, champ, reessayer };
    if (focus) (cibles[focus.cible].current ?? etat.current)?.focus();
  }, [focus]);

  const { id } = projet;
  useEffect(() => {
    let actif = true;
    partage.duProjet(id).then((l) => actif && setCopies(l));
    return () => {
      actif = false;
    };
  }, [id]);

  const montrerSuite = useCallback(
    async (envoi) => {
      const r = await envoi;
      const suite = r.copie
        ? { type: 'lien', ...r }
        : { type: 'echec', ...r, long: await lienLongDe(projet) };
      occupe.current = false;
      setTravail(null);
      setVue(suite);
      setFocus({ cible: r.copie ? 'champ' : 'reessayer' });
      setCopies(await partage.duProjet(projet.id));
    },
    [projet],
  );

  const repris = useRef(false);
  useEffect(() => {
    if (!trouve || repris.current) return;
    repris.current = true;
    montrerSuite(trouve);
  }, [trouve, montrerSuite]);

  function creer(reprise) {
    // Not the state: a second click may come before the next render.
    if (occupe.current) return;
    occupe.current = true;
    setTravail('envoi');
    setMessage(null);
    montrerSuite(partage.creer(projet, reprise));
  }

  async function supprimer(copie) {
    if (occupe.current) return;
    occupe.current = true;
    setTravail('suppression');
    setMessage(null);
    try {
      await partage.supprimer(copie);
      setVue({ type: 'depart' });
      setMessage({ texte: T.supprimee });
    } catch {
      setMessage({ texte: T.nonSupprimee, erreur: true });
    }
    setCopies(await partage.duProjet(projet.id));
    occupe.current = false;
    setTravail(null);
    setFocus({ cible: 'etat' });
  }

  async function copier(adresse, siRefus) {
    setMessage(null);
    try {
      await navigator.clipboard.writeText(adresse);
      setMessage({ texte: TEXTES.lienCopie });
    } catch {
      // Refused or missing permission: the link is shown, selected.
      siRefus?.();
      setMessage({ texte: TEXTES.lienACopier });
      setFocus({ cible: 'champ' });
    }
  }

  const desactive = travail ? true : undefined;
  const fermer = (libelle) => (
    <button
      type="button"
      className="bouton bouton-bordure"
      data-focus-initial
      onClick={() => onFermer(false)}
    >
      {libelle}
    </button>
  );
  // Nothing to cancel once something is done here: a copy deleted, a link copied...
  const annuler = fermer(travail || message ? TEXTES.fermer : TEXTES.annuler);
  const suivi =
    travail === 'envoi'
      ? { texte: T.envoi }
      : travail === 'suppression'
        ? { texte: T.suppression }
        : message;

  return (
    <Modale
      titre={T.titre(projet.nom)}
      onFermer={onFermer}
      enfants={
        <div className="partage">
          {vue.type === 'depart' && (
            <>
              <p>{T.principe}</p>
              <p>{T.precaution}</p>
              <p>
                {T.duree} <LienInformation />
              </p>
              {copies.length > 0 && (
                <ListeCopies
                  copies={copies}
                  occupe={Boolean(travail)}
                  onCopier={(c) =>
                    copier(adresseDeCopie(c.slug), () =>
                      setVue({ type: 'lien', copie: c, gardee: !c.enPage }),
                    )
                  }
                  onReessayer={(c) => creer({ remplacee: c })}
                  onSupprimer={supprimer}
                />
              )}
            </>
          )}
          {vue.type === 'lien' && (
            <>
              <ChampLien
                etiquette={T.lien}
                valeur={adresseDeCopie(vue.copie.slug)}
                description="partage-figee partage-garde"
                ref={champ}
              >
                <button
                  type="button"
                  className="bouton bouton-principal"
                  onClick={() => copier(adresseDeCopie(vue.copie.slug))}
                >
                  {T.copier}
                </button>
              </ChampLien>
              <p id="partage-figee">{T.figee}</p>
              <p>
                <span id="partage-garde">{vue.gardee ? T.pourSupprimer : T.nonGardee}</span>{' '}
                <LienInformation />
              </p>
            </>
          )}
          {vue.type === 'echec' && (
            <>
              {/* Gone during a new try: the same failure again is announced. */}
              {!travail && (
                <p className="partage-echec" role="alert">
                  {T.echecs[vue.code] ?? T.echecs.panne}
                </p>
              )}
              {vue.long && <p>{T.lienLong(arrondi(vue.long.length))}</p>}
              {!vue.long && vue.code !== 'trop-grand' && <p>{T.sansLienLong}</p>}
              {vue.longMontre && (
                <ChampLien etiquette={TEXTES.lienChamp} valeur={vue.long} ref={champ} />
              )}
            </>
          )}
          <p
            ref={etat}
            tabIndex={-1}
            role="status"
            className={suivi?.erreur ? 'partage-etat partage-echec' : 'partage-etat'}
          >
            {suivi?.texte}
          </p>
          {vue.type === 'depart' && (
            <div className="dialogue-actions">
              {annuler}
              <button
                type="button"
                className="bouton bouton-principal"
                aria-disabled={desactive}
                onClick={() => creer()}
              >
                {T.creer}
              </button>
            </div>
          )}
          {vue.type === 'lien' && (
            <div className="dialogue-actions partage-actions-ecartees">
              <button
                type="button"
                className="bouton bouton-bordure"
                aria-disabled={desactive}
                onClick={() => supprimer(vue.copie)}
              >
                {T.supprimerCopie}
              </button>
              {fermer(TEXTES.fermer)}
            </div>
          )}
          {vue.type === 'echec' && (
            <div className="dialogue-actions">
              {annuler}
              {vue.long ? (
                <button
                  type="button"
                  className="bouton bouton-bordure"
                  onClick={() => copier(vue.long, () => setVue({ ...vue, longMontre: true }))}
                >
                  {T.copierLienLong}
                </button>
              ) : (
                <button type="button" className="bouton bouton-bordure" onClick={onEnregistrer}>
                  {TEXTES.enregistrer}
                </button>
              )}
              {vue.code !== 'trop-grand' && (
                <button
                  type="button"
                  ref={reessayer}
                  className="bouton bouton-principal"
                  aria-disabled={desactive}
                  onClick={() => creer(vue.reprise)}
                >
                  {vue.code === 'supprimee' ? T.creer : TEXTES.reessayer}
                </button>
              )}
            </div>
          )}
        </div>
      }
    />
  );
}

// What the deletion of a project does to its copies. `restes` goes to
// CopiesRestantes, shown under the list of the projects: the project itself is no
// longer there to offer another try.
export function useCopiesSupprimees() {
  const [restes, setRestes] = useState({ n: 0 });
  useEffect(() => {
    let actif = true;
    partage?.restantes().then((n) => actif && setRestes((r) => (r.phase ? r : { n })));
    return () => {
      actif = false;
    };
  }, []);

  async function executer(supprimer) {
    setRestes((r) => ({ ...r, phase: 'cours' }));
    const { restantes, oubliees = true } = await supprimer();
    // Those of other projects count too.
    const n = Math.max(restantes, await partage.restantes());
    const enPage = await partage.restantesEnPage();
    setRestes({ n, enPage, phase: !oubliees ? 'oubli' : restantes > 0 ? 'echec' : 'fait' });
  }

  return {
    restes,
    // { enLigne, attente }, or null when nothing has to be asked.
    async bilan(id) {
      const copies = (await partage?.duProjet(id)) ?? [];
      if (copies.length === 0) return null;
      const enLigne = copies.filter((c) => c.etat === 'en-ligne').length;
      return { enLigne, attente: copies.length - enLigne };
    },
    async apres(id, avecCopies) {
      if (!partage) return;
      if (avecCopies) await executer(() => partage.projetSupprime(id, true));
      // Only forgotten: nothing to say, unless the browser could not.
      else if (!(await partage.projetSupprime(id, false)).oubliees) {
        setRestes((r) => ({ ...r, phase: 'oubli' }));
      }
    },
    reessayer: () => executer(() => partage.supprimerRestantes()),
  };
}

export function CopiesRestantes({ restes: { n, phase, enPage }, onReessayer }) {
  const etat = useRef(null);
  if (!partage) return null;
  const texte =
    phase === 'cours'
      ? T.suppressionCopies
      : phase === 'oubli'
        ? T.copiesNonOubliees
        : phase === 'fait' && n === 0
          ? T.copiesSupprimees
          : n === 0
            ? null
            : phase === 'echec'
              ? T.copiesRestantesEchec(n, enPage)
              : T.copiesRestantes(n);
  return (
    <div className="partage-restes">
      <p
        ref={etat}
        tabIndex={-1}
        role="status"
        className={
          phase === 'echec' || phase === 'oubli' ? 'partage-etat partage-echec' : 'partage-etat'
        }
      >
        {texte}
      </p>
      {n > 0 && phase !== 'cours' && (
        <button
          type="button"
          className="bouton bouton-bordure"
          onClick={() => {
            // The button goes away during the work.
            etat.current?.focus();
            onReessayer();
          }}
        >
          {T.reessayerSuppression}
        </button>
      )}
    </div>
  );
}

// Asks before the deletion of a project that has copies.
export function DialogueSuppression({ nom, bilan, onSupprimer, onFermer }) {
  const [avecCopies, setAvecCopies] = useState(false);
  return (
    // Shown over the list: Escape here must not close the list too (React
    // carries the event up to it).
    <div onCancel={(e) => e.stopPropagation()}>
      <Modale
        titre={T.supprimerTitre(nom)}
        onFermer={onFermer}
        enfants={
          <div className="partage">
            <p>{T.supprimerMessage(bilan.enLigne, bilan.attente)}</p>
            <label className="partage-case">
              <input
                type="checkbox"
                checked={avecCopies}
                aria-describedby="partage-case-aide"
                onChange={(e) => setAvecCopies(e.target.checked)}
              />
              <span>
                {T.supprimerAussi}
                <span id="partage-case-aide" className="projet-ouvrir-date">
                  {T.supprimerAussiAide}
                </span>
              </span>
            </label>
            <div className="dialogue-actions">
              <button
                type="button"
                className="bouton bouton-bordure"
                data-focus-initial
                onClick={() => onFermer(false)}
              >
                {TEXTES.annuler}
              </button>
              <button
                type="button"
                className="bouton bouton-danger"
                onClick={() => onSupprimer(avecCopies)}
              >
                {TEXTES.supprimer}
              </button>
            </div>
          </div>
        }
      />
    </div>
  );
}

// The board being prepared: its serial number, its lines (DAPLink, radio
// stack, MicroPython, revision code), the question or the DAPLink steps, and its outcome.
import { useEffect, useRef } from 'react';
import { TEXTES } from '../textes/fr.mjs';
import { EtapesDaplink } from './EtapesDaplink.jsx';
import { libelle } from './recapitulatif.mjs';
import { ETAPES } from './serie.mjs';

function Ligne({ nom, ligne, attendue }) {
  const { etat, version } = ligne;
  const vers =
    (etat === 'a-mettre-a-jour' || etat === 'a-installer') && attendue ? ` → ${attendue}` : '';
  return (
    <li className={`ligne-preparation ligne-preparation-${etat}`} data-ligne={nom}>
      <span className="ligne-preparation-nom">{TEXTES.lignesPreparation[nom]}</span>
      <span className="ligne-preparation-etat">
        {TEXTES.etatsPreparation[etat]}
        {version || vers ? (
          <span className="ligne-preparation-version">
            {' '}
            ({version ?? TEXTES.versionInconnue}
            {vers})
          </span>
        ) : null}
      </span>
    </li>
  );
}

function QuestionDejaPreparee({ question }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div ref={ref} className="question-preparation" role="group" tabIndex={-1}>
      <p>{TEXTES.dejaPreparee(question.donnees.numeroSerie)}</p>
      <div className="alerte-actions">
        <button
          type="button"
          className="bouton bouton-principal"
          onClick={() => question.repondre('recommencer')}
        >
          {TEXTES.recommencer}
        </button>
        <button
          type="button"
          className="bouton bouton-bordure"
          onClick={() => question.repondre('garder')}
        >
          {TEXTES.laisserTelleQuelle}
        </button>
      </div>
    </div>
  );
}

// vue: preparation.mjs (vueInitiale); attendues: the pinned versions, by line.
export function CarteEnCours({
  vue,
  attendues,
  question,
  decompte,
  onReconnecter,
  reconnexionPossible,
}) {
  const fin = vue.etape === 'fini' && vue.resultat;
  return (
    <section className="carte-preparee" aria-labelledby="carte-preparee-titre">
      <h2 id="carte-preparee-titre" className="preparer-titre-section">
        {TEXTES.carteEnCours(vue.numeroSerie ?? TEXTES.versionInconnue)}
      </h2>
      {vue.deja && <p className="preparer-note">{TEXTES.dejaDansRecap(libelle(vue.deja))}</p>}
      {vue.resultat !== 'refusee' && (
        <ul className="lignes-preparation">
          {ETAPES.map((nom) => (
            <Ligne key={nom} nom={nom} ligne={vue.lignes[nom]} attendue={attendues[nom]} />
          ))}
        </ul>
      )}
      {vue.installation && (
        <p className="ne-pas-debrancher" role="alert">
          {TEXTES.nePasDebrancher}
          {decompte ? ` ${TEXTES.decompteInstallation(decompte)}` : ''}
        </p>
      )}
      {question?.type === 'deja-preparee' && <QuestionDejaPreparee question={question} />}
      {question?.type === 'daplink' && (
        <EtapesDaplink
          release={question.donnees.release}
          onReconnecter={onReconnecter}
          reconnexionPossible={reconnexionPossible}
        />
      )}
      <div role="status" className="resultat-preparation">
        {fin && (
          <p className={`resultat resultat-${vue.resultat}`}>
            {TEXTES.resultatsPreparation[vue.resultat]}
            {vue.raison && vue.resultat !== 'refusee'
              ? ` ${vue.raison[0].toUpperCase()}${vue.raison.slice(1)}`
              : ''}
          </p>
        )}
      </div>
      {fin && <p>{TEXTES.carteSuivante}</p>}
    </section>
  );
}

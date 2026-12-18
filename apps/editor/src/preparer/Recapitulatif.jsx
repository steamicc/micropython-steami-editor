// The summary of the series: one row per board, then « Copier », « Télécharger
// en CSV » and « Nouvelle série » (confirmed).
import { useState } from 'react';
import { DialogueConfirmation } from '../code/Dialogues.jsx';
import { telechargerOctets } from '../telechargement.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { libelle, versCsv, versTexte } from './recapitulatif.mjs';

const COLONNES_VERSIONS = ['daplink', 'pile', 'micropython'];

function avantApres(carte, cle) {
  const avant = carte.avant?.[cle] ?? TEXTES.versionInconnue;
  const apres = carte.apres?.[cle];
  return apres && apres !== carte.avant?.[cle] ? `${avant} → ${apres}` : avant;
}

export function Recapitulatif({ cartes, bloque, onNouvelleSerie }) {
  const [avis, setAvis] = useState(null);
  const [confirmation, setConfirmation] = useState(false);
  const pretes = cartes.filter((c) => c.resultat === 'prete').length;

  async function copier() {
    try {
      await navigator.clipboard.writeText(versTexte(cartes));
      setAvis(TEXTES.recapCopie);
    } catch {
      setAvis(TEXTES.copieImpossible);
    }
  }

  function telecharger() {
    // A BOM so that spreadsheets read the accents as UTF-8.
    const octets = new TextEncoder().encode(`\uFEFF${versCsv(cartes)}`);
    telechargerOctets({ nom: TEXTES.nomCsv, octets, type: 'text/csv;charset=utf-8' });
  }

  return (
    <section className="recapitulatif" aria-labelledby="recapitulatif-titre">
      <div className="recapitulatif-entete">
        <h2 id="recapitulatif-titre" className="preparer-titre-section">
          {TEXTES.recapitulatif}
        </h2>
        <span className="compteur" data-compteur>
          {TEXTES.compteurCartes(cartes.length)} · {TEXTES.compteurPretes(pretes)}
        </span>
      </div>
      {cartes.length === 0 ? (
        <p>{TEXTES.recapVide}</p>
      ) : (
        <div className="recapitulatif-defilement">
          <table>
            <thead>
              <tr>
                <th scope="col">{TEXTES.recapColonnes.numero}</th>
                {COLONNES_VERSIONS.map((c) => (
                  <th key={c} scope="col">
                    {TEXTES.recapColonnes[c]}
                  </th>
                ))}
                <th scope="col">{TEXTES.recapColonnes.resultat}</th>
              </tr>
            </thead>
            <tbody>
              {cartes.map((c) => (
                <tr key={c.numeroSerie} data-carte={c.numeroSerie}>
                  <th scope="row">{c.numeroSerie}</th>
                  {COLONNES_VERSIONS.map((cle) => (
                    <td key={cle}>{avantApres(c, cle)}</td>
                  ))}
                  <td className={`resultat-${c.resultat ?? 'en-cours'}`}>{libelle(c)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="recapitulatif-actions">
        <button
          type="button"
          className="bouton bouton-bordure"
          onClick={copier}
          disabled={!cartes.length}
        >
          {TEXTES.copierRecap}
        </button>
        <button
          type="button"
          className="bouton bouton-bordure"
          onClick={telecharger}
          disabled={!cartes.length}
        >
          {TEXTES.telechargerCsv}
        </button>
        <button
          type="button"
          className="bouton bouton-bordure"
          onClick={() => setConfirmation(true)}
          disabled={bloque}
        >
          {TEXTES.nouvelleSerie}
        </button>
        <span role="status" className="recapitulatif-avis">
          {avis}
        </span>
      </div>
      {confirmation && (
        <DialogueConfirmation
          titre={TEXTES.nouvelleSerie}
          message={TEXTES.nouvelleSerieConfirmer}
          confirmer={TEXTES.effacerSerie}
          onConfirmer={onNouvelleSerie}
          onFermer={() => setConfirmation(false)}
        />
      )}
    </section>
  );
}

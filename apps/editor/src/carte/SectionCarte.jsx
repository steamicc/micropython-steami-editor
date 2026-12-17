import { useEffect, useRef, useState } from 'react';
import { DialogueConfirmation } from '../code/Dialogues.jsx';
import { NomCourt } from '../code/NomCourt.jsx';
import { TEXTES } from '../textes/fr.mjs';
import { BoutonCarte } from './BoutonsCarte.jsx';
import { extensionTexte, tailleLisible } from './fichiersCarte.mjs';
import { estDeTravail, lisible } from './sauvegarde.mjs';

function Ligne({
  fichier: { nom, taille, dossier },
  inactif,
  onOuvrir,
  onTelecharger,
  onSupprimer,
}) {
  const actions = [
    ['ouvrir', TEXTES.ouvrir, onOuvrir, !extensionTexte(nom)],
    ['telecharger', TEXTES.telecharger, onTelecharger, false],
    ['supprimer', TEXTES.supprimer, onSupprimer, false],
  ];
  return (
    <li className="fichier-carte">
      <span className="fichier-carte-nom">
        <NomCourt nom={nom} />
        <span className="fichier-carte-taille">
          {dossier ? TEXTES.carteDossier : tailleLisible(taille)}
        </span>
      </span>
      {!dossier && !lisible(nom) && (
        <span className="fichier-carte-note">
          {estDeTravail(nom) ? TEXTES.carteSauvegarde : TEXTES.carteNomRefuse}
        </span>
      )}
      {!dossier && lisible(nom) && (
        <span className="fichier-carte-actions">
          {actions.map(([cle, libelle, agir, refuse]) => (
            <BoutonCarte
              key={cle}
              className="fichier-action"
              inactif={inactif || refuse}
              aria-label={TEXTES.carteNom[cle](nom)}
              title={refuse ? TEXTES.carteBinaire : undefined}
              onClick={() => agir(nom)}
            >
              {libelle}
            </BoutonCarte>
          ))}
        </span>
      )}
    </li>
  );
}

// "Sur la carte · /flash": the files of the board. flash: { liste, aJour } or
// null when they were not read. It is only read when asked for: that stops the
// program of the board. possible: no other action nor program runs; echange:
// files are on their way.
export function SectionCarte({
  flash,
  possible,
  programme,
  echange,
  onLire,
  onOuvrir,
  onTelecharger,
  onToutTelecharger,
  onSupprimer,
}) {
  const [aSupprimer, setASupprimer] = useState(null);
  // The question goes with the file or the board: the next board could be
  // another one, with a file of that name too.
  if (aSupprimer && !flash?.liste.some((f) => f.nom === aSupprimer)) setASupprimer(null);
  const titre = useRef(null);
  // A row that goes (deleted, board unplugged) takes the focus with it: it goes
  // to the title, inside the container that listens to the shortcuts.
  const focusDedans = useRef(false);
  useEffect(() => {
    if (focusDedans.current && document.activeElement === document.body) titre.current?.focus();
  }, [flash]);

  return (
    <section
      className="section-carte"
      aria-label={TEXTES.sectionCarte}
      onFocus={() => {
        focusDedans.current = true;
      }}
      onBlur={(e) => {
        // No relatedTarget: the element that had the focus may just be gone.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) {
          focusDedans.current = false;
        }
      }}
    >
      <div className="fichiers-entete">
        <h2 className="section-titre" tabIndex={-1} ref={titre}>
          {TEXTES.sectionCarte}
        </h2>
        <BoutonCarte
          className="bouton-bordure bouton-petit"
          inactif={!possible}
          title={programme ? TEXTES.carteProgramme : undefined}
          onClick={onLire}
        >
          {flash ? TEXTES.carteActualiser : TEXTES.carteLire}
        </BoutonCarte>
      </div>
      {!flash && <p className="fichier-carte-note">{TEXTES.carteNonLue}</p>}
      {flash && !flash.aJour && (
        <p className="fichier-carte-note">
          {echange
            ? TEXTES.carteEchange
            : programme
              ? TEXTES.cartePerimeeProgramme
              : TEXTES.cartePerimee}
        </p>
      )}
      {flash?.liste.length === 0 && <p className="fichier-carte-note">{TEXTES.carteVide}</p>}
      {flash?.liste.length > 0 && (
        <>
          <ul className="fichiers-liste">
            {flash.liste.map((fichier) => (
              <Ligne
                key={fichier.nom}
                fichier={fichier}
                inactif={!possible}
                onOuvrir={onOuvrir}
                onTelecharger={onTelecharger}
                onSupprimer={setASupprimer}
              />
            ))}
          </ul>
          <BoutonCarte
            className="bouton-bordure bouton-petit"
            inactif={!possible}
            onClick={onToutTelecharger}
          >
            {TEXTES.carteTelechargerTout}
          </BoutonCarte>
        </>
      )}
      {aSupprimer && (
        <DialogueConfirmation
          titre={TEXTES.carteConfirmerTitre}
          message={TEXTES.carteConfirmer(aSupprimer)}
          confirmer={TEXTES.supprimer}
          onConfirmer={() => {
            onSupprimer(aSupprimer);
          }}
          onFermer={() => setASupprimer(null)}
        />
      )}
    </section>
  );
}

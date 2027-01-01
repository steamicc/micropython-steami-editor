import { useEffect, useId, useRef } from 'react';
import { MenuActions } from '../code/MenuActions.jsx';
import { NomCourt } from '../code/NomCourt.jsx';
import { Icone } from '../interface/Icone.jsx';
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
  const aOuvrir = extensionTexte(nom);
  return (
    <li className="fichier-carte">
      <span className="fichier-carte-nom">
        {!dossier && lisible(nom) ? (
          // The name opens the file, as in the section of the project.
          <BoutonCarte
            className="fichier-nom"
            inactif={inactif || !aOuvrir}
            aria-label={TEXTES.carteNom.ouvrir(nom)}
            data-bulle={aOuvrir ? undefined : TEXTES.carteBinaire}
            onClick={() => onOuvrir(nom)}
          >
            <NomCourt nom={nom} />
          </BoutonCarte>
        ) : (
          <NomCourt nom={nom} />
        )}
        <span className="fichier-carte-taille">
          {dossier ? TEXTES.carteDossier : tailleLisible(taille)}
        </span>
        {!dossier && lisible(nom) && (
          <MenuActions
            nom={TEXTES.carteNom.actions(nom)}
            inactif={inactif}
            actions={[
              ['telecharger', onTelecharger],
              ['supprimer', onSupprimer],
            ].map(([cle, agir]) => ({
              cle,
              libelle: TEXTES[cle],
              nom: TEXTES.carteNom[cle](nom),
              agir: () => agir(nom),
            }))}
          />
        )}
      </span>
      {!dossier && !lisible(nom) && (
        <span className="fichier-carte-note">
          {estDeTravail(nom) ? TEXTES.carteSauvegarde : TEXTES.carteNomRefuse}
        </span>
      )}
    </li>
  );
}

// "Sur la carte · /flash": the files of the board. flash: { liste, aJour } or
// null when they were not read. It is only read when asked for: that stops the
// program of the board. possible: no other action nor program runs; programme: a
// program is followed, never stopped by a reading (fichiersPossibles); commande:
// a line of the console runs. The note says why the buttons do nothing then.
// onSupprimer(nom): asks before it deletes (DialoguesFichiers.jsx).
export function SectionCarte({
  flash,
  possible,
  programme,
  commande,
  onLire,
  onOuvrir,
  onTelecharger,
  onToutTelecharger,
  onRestaurer,
  onSupprimer,
}) {
  const titre = useRef(null);
  const champRestauration = useRef(null);
  const idNote = useId();
  let note = null;
  if (programme) {
    if (!flash) note = TEXTES.carteProgramme;
    else if (!flash.aJour) note = TEXTES.cartePerimeeProgramme;
  } else if (commande) note = TEXTES.carteCommande;
  else if (!flash?.aJour) {
    if (!possible) note = TEXTES.carteEchange;
    else note = flash ? TEXTES.cartePerimee : TEXTES.carteNonLue;
  }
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
        // No relatedTarget: the element that had the focus may just be gone. A dialog
        // gives the focus back when it closes.
        const vers = e.relatedTarget;
        if (vers && !e.currentTarget.contains(vers) && !vers.closest('dialog')) {
          focusDedans.current = false;
        }
      }}
    >
      <div className="fichiers-entete">
        <h2 className="section-titre" tabIndex={-1} ref={titre}>
          {TEXTES.sectionCarte}
        </h2>
        {/* In words until it was used: the board is read only when asked for. */}
        <BoutonCarte
          className={flash ? 'bouton-ico' : 'bouton-bordure bouton-petit'}
          inactif={!possible}
          aria-label={flash ? TEXTES.carteActualiser : undefined}
          title={programme && !flash ? TEXTES.carteProgramme : undefined}
          data-bulle={flash ? TEXTES.carteActualiser : undefined}
          aria-describedby={note ? idNote : undefined}
          onClick={onLire}
        >
          {flash ? <Icone nom="actualiser" /> : TEXTES.carteLire}
        </BoutonCarte>
      </div>
      {note && (
        <p className="fichier-carte-note" id={idNote}>
          {note}
        </p>
      )}
      {flash?.liste.length === 0 && <p className="fichier-carte-note">{TEXTES.carteVide}</p>}
      {flash?.liste.length > 0 && (
        <ul className="fichiers-liste">
          {flash.liste.map((fichier) => (
            <Ligne
              key={fichier.nom}
              fichier={fichier}
              inactif={!possible}
              onOuvrir={onOuvrir}
              onTelecharger={onTelecharger}
              onSupprimer={onSupprimer}
            />
          ))}
        </ul>
      )}
      {flash && (
        <div className="dialogue-actions">
          {flash.liste.length > 0 && (
            <BoutonCarte
              className="bouton-bordure bouton-petit"
              inactif={!possible}
              onClick={onToutTelecharger}
            >
              {TEXTES.carteTelechargerTout}
            </BoutonCarte>
          )}
          {onRestaurer && (
            <>
              <BoutonCarte
                className="bouton-bordure bouton-petit"
                inactif={!possible}
                onClick={() => champRestauration.current?.click()}
              >
                {TEXTES.carteRestaurer}
              </BoutonCarte>
              <input
                ref={champRestauration}
                type="file"
                accept=".zip"
                hidden
                aria-label={TEXTES.carteRestaurer}
                onChange={(e) => {
                  const fichier = e.target.files?.[0];
                  e.target.value = '';
                  if (fichier) onRestaurer(fichier);
                }}
              />
            </>
          )}
        </div>
      )}
    </section>
  );
}

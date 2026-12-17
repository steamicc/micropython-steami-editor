import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bandeau } from './disposition/Bandeau.jsx';
import { Disposition } from './disposition/Disposition.jsx';
import { basculer, ecrirePreferences, lirePreferences } from './disposition/preferences.mjs';
import { Editeur } from './code/Editeur.jsx';
import { ID_VOLET_CODE, Onglets, idOnglet } from './code/Onglets.jsx';
import { PanneauFichiers } from './code/PanneauFichiers.jsx';
import { conseilDejaVu, marquerConseilVu } from './projet/conseil.mjs';
import { FICHIER_PRINCIPAL } from './projet/projet.mjs';
import { useProjet } from './projet/useProjet.js';
import { TEXTES } from './textes/fr.mjs';

// Shortcuts of the layout, matched on the physical key (e.code) so they work
// whatever the keyboard layout.
function panneauDuRaccourci(e) {
  // Cmd on macOS, Ctrl elsewhere.
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey) return null;
  if (e.code === 'KeyB') return e.altKey ? 'droite' : 'gauche';
  if (e.code === 'KeyJ' && !e.altKey) return 'bas';
  return null;
}

export function App() {
  const [prefs, setPrefs] = useState(() => lirePreferences());
  const racine = useRef(null);
  // The project lives here, above the layout: a hidden panel is unmounted.
  const {
    projet,
    lectureSeule,
    etatEnregistrement,
    modifierFichier,
    ajouterFichier,
    renommerFichier,
    supprimerFichier,
    renommerProjet,
    recharger,
    garderCopie,
  } = useProjet();
  // The file shown is kept here too: hiding a panel must not change it.
  const [fichierChoisi, setFichierChoisi] = useState(FICHIER_PRINCIPAL);
  // Nothing typed would be saved when the project is read-only or in conflict.
  const figee = lectureSeule || etatEnregistrement === 'conflit';
  const noms = projet ? projet.fichiers.map((f) => f.nom) : [];
  const nomActif = noms.includes(fichierChoisi) ? fichierChoisi : FICHIER_PRINCIPAL;
  const fichierActif = projet?.fichiers.find((f) => f.nom === nomActif);
  const [conseilVisible, setConseilVisible] = useState(() => !conseilDejaVu());

  // Before the first paint: a key pressed as soon as the page shows must reach
  // the container that listens to the shortcuts, not <body>.
  useLayoutEffect(() => {
    racine.current?.focus();
  }, []);

  // Hiding the panel that holds the focus drops it on <body>, outside the
  // container that listens to the shortcuts: take it back.
  useEffect(() => {
    const racineEl = racine.current;
    if (racineEl && !racineEl.contains(document.activeElement)) {
      racineEl.focus();
    }
  }, [prefs]);

  function changer(suivantes) {
    setPrefs(suivantes);
    ecrirePreferences(suivantes);
  }

  function fermerConseil() {
    marquerConseilVu();
    setConseilVisible(false);
    racine.current?.focus();
  }

  function ajouter(nom) {
    ajouterFichier(nom);
    setFichierChoisi(nom);
  }

  function renommer(ancien, nouveau) {
    renommerFichier(ancien, nouveau);
    if (ancien === nomActif) setFichierChoisi(nouveau);
  }

  function surTouche(e) {
    const panneau = panneauDuRaccourci(e);
    if (!panneau) return;
    e.preventDefault();
    changer(basculer(prefs, panneau));
  }

  return (
    <div className="application" ref={racine} tabIndex={-1} onKeyDown={surTouche}>
      <Bandeau
        prefs={prefs}
        onBasculer={(p) => changer(basculer(prefs, p))}
        projet={projet}
        lectureSeule={lectureSeule}
        etatEnregistrement={etatEnregistrement}
        onRenommer={renommerProjet}
      />
      <p className="preliminaire">{TEXTES.versionPreliminaire}</p>
      {lectureSeule && <p className="lecture-seule">{TEXTES.projetOuvertAilleurs}</p>}
      {etatEnregistrement === 'erreur' && (
        <p className="alerte" role="alert">
          {TEXTES.erreurStockage}
        </p>
      )}
      {etatEnregistrement === 'conflit' && (
        <div className="alerte" role="alert">
          <p>{TEXTES.conflitEnregistrement}</p>
          <div className="alerte-actions">
            <button type="button" className="bouton bouton-bordure" onClick={recharger}>
              {TEXTES.rechargerProjet}
            </button>
            <button type="button" className="bouton bouton-bordure" onClick={garderCopie}>
              {TEXTES.garderCopie}
            </button>
          </div>
        </div>
      )}
      {conseilVisible && (
        <div className="conseil" role="note">
          <p>{TEXTES.conseilPremierLancement}</p>
          <button type="button" className="bouton bouton-bordure" onClick={fermerConseil}>
            {TEXTES.conseilFermer}
          </button>
        </div>
      )}
      <div className="corps">
        <Disposition
          prefs={prefs}
          onTailles={(tailles) => changer({ ...prefs, tailles })}
          gauche={
            <aside className="colonne colonne-gauche">
              <div role="tablist" aria-label={TEXTES.panneaux} className="onglets">
                <button
                  type="button"
                  role="tab"
                  id="onglet-fichiers"
                  aria-selected="true"
                  aria-controls="volet-fichiers"
                  className="onglet"
                >
                  {TEXTES.ongletFichiers}
                </button>
              </div>
              <div
                role="tabpanel"
                id="volet-fichiers"
                aria-labelledby="onglet-fichiers"
                className="volet"
              >
                {projet && (
                  <PanneauFichiers
                    noms={noms}
                    actif={nomActif}
                    lectureSeule={figee}
                    onChoisir={setFichierChoisi}
                    onAjouter={ajouter}
                    onRenommer={renommer}
                    onSupprimer={supprimerFichier}
                  />
                )}
              </div>
            </aside>
          }
          centre={
            <main className="editeur" aria-label={TEXTES.editeur}>
              {fichierActif && (
                <>
                  <Onglets noms={noms} actif={nomActif} onChoisir={setFichierChoisi} />
                  <div
                    role="tabpanel"
                    id={ID_VOLET_CODE}
                    aria-labelledby={idOnglet(nomActif)}
                    className="volet-code"
                  >
                    <Editeur
                      key={projet.id}
                      fichier={fichierActif}
                      lectureSeule={figee}
                      surModification={(contenu) => modifierFichier(nomActif, contenu)}
                      ligneEnErreur={null}
                    />
                  </div>
                </>
              )}
            </main>
          }
          bas={
            <section className="console" aria-label={TEXTES.console}>
              <div className="console-entete">
                <span className="console-titre">{TEXTES.console}</span>
              </div>
              <div className="console-sortie" />
            </section>
          }
          droite={<section className="colonne colonne-droite" aria-label={TEXTES.carte} />}
        />
      </div>
      <footer className="pied">
        {TEXTES.pied} · {TEXTES.versionEditeur} {__VERSION_EDITEUR__}
      </footer>
    </div>
  );
}

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { TEXTES } from '../textes/fr.mjs';

// Native modal <dialog>, kept inside the application container. The shortcuts
// of the layout do not apply while it is open.
export function Modale({ titre, onFermer, enfants }) {
  const ref = useRef(null);
  // Two dialogs can be open at once: a question of the board may come over one.
  const idTitre = useId();
  // A layout effect: its cleanup runs while the dialog is still in the page. Once
  // removed, close() gives the focus back to nobody.
  useLayoutEffect(() => {
    const d = ref.current;
    if (d && !d.open) {
      d.showModal();
      // React writes no autofocus attribute, and focuses an autoFocus element
      // before the dialog opens, for nothing.
      d.querySelector('[data-focus-initial]')?.focus();
    }
    // Closing before React removes it hands the focus back to the button that
    // opened the dialog (when it still exists).
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="dialogue"
      aria-labelledby={idTitre}
      onCancel={(e) => {
        e.preventDefault();
        onFermer(false);
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <h2 id={idTitre} className="dialogue-titre">
        {titre}
      </h2>
      {enfants}
    </dialog>
  );
}

// Asks for a file name. `valider(nom)` throws an Error whose message is shown
// under the field; it returns when the name was accepted.
export function DialogueNom({ titre, initial = '', valider, onFermer }) {
  const [nom, setNom] = useState(initial);
  const [erreur, setErreur] = useState(null);

  function envoyer(e) {
    e.preventDefault();
    try {
      valider(nom);
      onFermer(true);
    } catch (err) {
      setErreur(err.message);
    }
  }

  return (
    <Modale
      titre={titre}
      onFermer={onFermer}
      enfants={
        <form onSubmit={envoyer}>
          <label className="dialogue-etiquette" htmlFor="dialogue-nom">
            {TEXTES.nomDuFichier}
          </label>
          <input
            id="dialogue-nom"
            className="dialogue-champ"
            data-focus-initial
            spellCheck={false}
            autoComplete="off"
            value={nom}
            aria-invalid={erreur ? 'true' : undefined}
            aria-describedby={erreur ? 'dialogue-erreur' : undefined}
            onChange={(e) => {
              setNom(e.target.value);
              setErreur(null);
            }}
          />
          {erreur && (
            <p id="dialogue-erreur" className="dialogue-erreur" role="alert">
              {erreur}
            </p>
          )}
          <div className="dialogue-actions">
            <button type="button" className="bouton bouton-bordure" onClick={() => onFermer(false)}>
              {TEXTES.annuler}
            </button>
            <button type="submit" className="bouton bouton-principal">
              {TEXTES.valider}
            </button>
          </div>
        </form>
      }
    />
  );
}

export function DialogueConfirmation({ titre, message, confirmer, onConfirmer, onFermer }) {
  const [erreur, setErreur] = useState(null);
  function valider() {
    try {
      onConfirmer();
      onFermer(true);
    } catch (err) {
      setErreur(err.message);
    }
  }
  return (
    <Modale
      titre={titre}
      onFermer={onFermer}
      enfants={
        <>
          <p className="dialogue-message">{message}</p>
          {erreur && (
            <p className="dialogue-erreur" role="alert">
              {erreur}
            </p>
          )}
          <div className="dialogue-actions">
            <button
              type="button"
              className="bouton bouton-bordure"
              data-focus-initial
              onClick={() => onFermer(false)}
            >
              {TEXTES.annuler}
            </button>
            <button type="button" className="bouton bouton-danger" onClick={valider}>
              {confirmer}
            </button>
          </div>
        </>
      }
    />
  );
}

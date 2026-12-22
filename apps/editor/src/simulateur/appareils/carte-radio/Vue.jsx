import { useEffect, useId, useRef, useState } from 'react';
import { TEXTES } from '../../../textes/fr.mjs';
import { estGroupe } from './groupe.mjs';

const T = TEXTES.simulateurCarteRadio;

// The group: that of the device, until the pupil writes one.
function Groupe({ appareil }) {
  const id = useId();
  const [saisi, setSaisi] = useState(null);
  const faux = saisi !== null && !(saisi !== '' && estGroupe(Number(saisi)));
  const changer = (texte) => {
    setSaisi(texte);
    if (texte !== '') appareil.choisirGroupe(Number(texte));
  };
  return (
    <>
      <div className="radio-ligne radio-groupe">
        <label htmlFor={id}>{T.groupe}</label>
        <input
          id={id}
          className="radio-champ"
          type="number"
          min={0}
          max={255}
          step={1}
          value={saisi ?? appareil.groupe}
          aria-invalid={faux}
          aria-describedby={faux ? `${id}-erreur` : undefined}
          onChange={(e) => changer(e.target.value)}
          onBlur={() => setSaisi(null)}
        />
      </div>
      {faux && (
        <p id={`${id}-erreur`} className="radio-erreur" role="alert">
          {T.groupeFaux}
        </p>
      )}
    </>
  );
}

// A text, or a value when it has a name: the field of the name is folded until asked for.
function Envoi({ appareil }) {
  const id = useId();
  const champ = useRef(null);
  const [texte, setTexte] = useState('');
  const [nom, setNom] = useState('');
  const [valeur, setValeur] = useState(false);
  const [erreur, setErreur] = useState(null);
  const envoyer = (e) => {
    e.preventDefault();
    const octets = texte === '' ? 0 : appareil.envoyer(valeur ? nom : '', texte);
    if (octets === null) setTexte('');
    setErreur(octets === null ? null : octets === 0 ? T.vide : T.tropLong(octets));
    champ.current.focus();
  };
  // The error is of the text sent, not of the one being written.
  const ecrire = (changer) => (e) => {
    changer(e.target.value);
    setErreur(null);
  };
  return (
    <form className="radio-envoi" onSubmit={envoyer}>
      <label htmlFor={id}>{T.message}</label>
      <div className="radio-ligne">
        <input
          id={id}
          ref={champ}
          className="radio-champ"
          type="text"
          autoComplete="off"
          value={texte}
          aria-invalid={erreur !== null}
          aria-describedby={erreur ? `${id}-erreur` : undefined}
          onChange={ecrire(setTexte)}
        />
        <button type="submit" className="simu-action" aria-label={T.envoyer.nom}>
          {T.envoyer.texte}
        </button>
      </div>
      {erreur && (
        <p id={`${id}-erreur`} className="radio-erreur" role="alert">
          {erreur}
        </p>
      )}
      <button
        type="button"
        className="simu-deplier radio-deplier"
        aria-expanded={valeur}
        aria-controls={`${id}-valeur`}
        onClick={() => setValeur(!valeur)}
      >
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M3 1l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
        {T.envoyerValeur}
      </button>
      <div id={`${id}-valeur`} hidden={!valeur}>
        <div className="radio-ligne">
          <label htmlFor={`${id}-nom`}>{T.nomValeur}</label>
          <input
            id={`${id}-nom`}
            className="radio-champ"
            type="text"
            autoComplete="off"
            value={nom}
            aria-describedby={`${id}-aide`}
            onChange={ecrire(setNom)}
          />
        </div>
        <p id={`${id}-aide`} className="radio-aide">
          {T.aideNom}
        </p>
      </div>
    </form>
  );
}

// The messages sent and heard, the newest at the bottom, always in view.
function Messages({ messages }) {
  const id = useId();
  const liste = useRef(null);
  useEffect(() => {
    liste.current.scrollTop = liste.current.scrollHeight;
  }, [messages]);
  return (
    <>
      <p id={id} className="radio-titre">
        {T.messages}
      </p>
      <div
        ref={liste}
        className="radio-messages"
        role="log"
        aria-live="polite"
        aria-labelledby={id}
        tabIndex={0}
      >
        {messages.length === 0 && <p>{T.aucunMessage}</p>}
        {messages.map(({ cle, de, nom, texte }) => (
          <p key={cle} className={de ? undefined : 'radio-envoye'}>
            <span className="radio-de">{de ?? T.envoye}</span>{' '}
            {nom === null ? texte : T.valeur(nom, texte)}
          </p>
        ))}
      </div>
    </>
  );
}

export function Vue({ appareil }) {
  const { ailleurs } = appareil;
  return (
    <>
      <Envoi appareil={appareil} />
      <Messages messages={appareil.messages} />
      <Groupe appareil={appareil} />
      {/* Always there: a screen reader tells what comes in it. */}
      <p className="radio-ailleurs" aria-live="polite">
        {ailleurs && T.ailleurs(ailleurs.de, ailleurs.groupe)}
      </p>
    </>
  );
}

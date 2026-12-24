import { Avis } from '../code/Avis.jsx';
import { TEXTES } from '../textes/fr.mjs';

// The message under the header. message: the one of premierMessage(), or null; cache: it keeps its
// room, hidden (« Insérer » speaks above the code). onFermer(): closes it; conflit: { recharger,
// garderCopie }, the two ways out of a save conflict.
export function Messages({ message, cache, onFermer, conflit }) {
  return (
    <div className={cache ? 'messages messages-caches' : 'messages'}>
      {/* Another message is another element: it is announced, and it has no focus. */}
      <Contenu
        key={message?.avis ? 'avis' : message?.cle}
        message={message}
        onFermer={onFermer}
        conflit={conflit}
      />
    </div>
  );
}

function Bouton({ onClick, children }) {
  return (
    <button type="button" className="bouton bouton-bordure" onClick={onClick}>
      {children}
    </button>
  );
}

function Contenu({ message, onFermer, conflit }) {
  const fermer = <Bouton onClick={onFermer}>{TEXTES.fermerMessage}</Bouton>;
  if (message?.avis) return <Avis avis={message.avis} onFermer={onFermer} />;
  switch (message?.cle) {
    case 'conflit':
      return (
        <div className="alerte" role="alert">
          <p>{TEXTES.conflitEnregistrement}</p>
          <div className="alerte-actions">
            <Bouton onClick={conflit.recharger}>{TEXTES.rechargerProjet}</Bouton>
            <Bouton onClick={conflit.garderCopie}>{TEXTES.garderCopie}</Bouton>
          </div>
        </div>
      );
    case 'erreur':
      return (
        <div className="alerte" role="alert">
          <p>{TEXTES.erreurStockage}</p>
          {fermer}
        </div>
      );
    case 'lectureSeule':
      return (
        <div className="lecture-seule" role="status">
          <p>{TEXTES.projetOuvertAilleurs}</p>
          {fermer}
        </div>
      );
    case 'conseil':
      return (
        <div className="conseil" role="note">
          <p>{TEXTES.conseilPremierLancement}</p>
          <Bouton onClick={onFermer}>{TEXTES.conseilFermer}</Bouton>
        </div>
      );
    default:
      return null;
  }
}

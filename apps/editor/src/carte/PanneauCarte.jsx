import { useId } from 'react';
import { TEXTES } from '../textes/fr.mjs';
import { BoutonCarte } from './BoutonsCarte.jsx';

// Without WebUSB: what still works, and how to install MicroPython by hand.
export function SansWebusb({ navigateur, urlFirmware }) {
  return (
    <div className="carte-bloc">
      <p>{TEXTES.carteInaccessible[navigateur]}</p>
      {navigateur === 'absent' && (
        <>
          <p>{TEXTES.firmwareSansWebusb}</p>
          <p>
            <a className="lien-firmware" href={urlFirmware} download>
              {TEXTES.telechargerFirmware}
            </a>
          </p>
        </>
      )}
    </div>
  );
}

// aide: whether the help on Essayer is unfolded; onAide(unfolded).
export function PanneauCarte({
  navigateur,
  statut,
  boutons,
  urlFirmware,
  aide,
  onAide,
  onConnecter,
  onDeconnecter,
}) {
  const idAide = useId();
  const connectee = !['deconnectee', 'connexion'].includes(statut);
  return (
    <section className="colonne colonne-droite" aria-label={TEXTES.carte}>
      {navigateur === 'ok' ? (
        <div className="carte-bloc">
          <h2 className="carte-titre">{TEXTES.titreCarte}</h2>
          {/* That a program runs is told in the header and above the console. */}
          <p>{TEXTES.etatsCarte[statut === 'programme' ? 'connectee' : statut]}</p>
          {!connectee && <p className="carte-aide">{TEXTES.carteAide}</p>}
          {/* One button for both: it keeps the focus when its role changes. */}
          <BoutonCarte
            key="liaison"
            className="bouton-bordure"
            inactif={connectee ? !boutons.deconnecter : !boutons.connecter}
            onClick={connectee ? onDeconnecter : onConnecter}
          >
            {connectee ? TEXTES.deconnecter : TEXTES.connecter}
          </BoutonCarte>
        </div>
      ) : (
        <SansWebusb navigateur={navigateur} urlFirmware={urlFirmware} />
      )}
      <div className="carte-bloc">
        <h2 className="carte-titre carte-titre-bouton">
          <button
            type="button"
            aria-expanded={aide}
            aria-controls={idAide}
            onClick={() => onAide(!aide)}
          >
            {TEXTES.aideEssayerTitre}
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>
        </h2>
        <div id={idAide} className="carte-aide-essayer" hidden={!aide}>
          <p>{TEXTES.aideEssayer}</p>
          <p>{TEXTES.aideEssayerDonnees}</p>
        </div>
      </div>
    </section>
  );
}

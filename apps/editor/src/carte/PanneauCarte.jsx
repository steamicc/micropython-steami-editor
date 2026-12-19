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

export function PanneauCarte({
  navigateur,
  statut,
  boutons,
  urlFirmware,
  onConnecter,
  onDeconnecter,
}) {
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
        <h2 className="carte-titre">{TEXTES.aideEssayerTitre}</h2>
        <p>{TEXTES.aideEssayer}</p>
        <p>{TEXTES.aideEssayerDonnees}</p>
      </div>
    </section>
  );
}

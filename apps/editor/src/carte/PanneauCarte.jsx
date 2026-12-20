import { Deroulant } from '../interface/Deroulant.jsx';
import { Icone } from '../interface/Icone.jsx';
import { TEXTES } from '../textes/fr.mjs';
import { BoutonCarte } from './BoutonsCarte.jsx';

// Without WebUSB: what still works (raison), and how to install MicroPython by hand.
export function SansWebusb({ navigateur, raison, urlFirmware }) {
  return (
    <>
      <p>{raison}</p>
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
    </>
  );
}

export const ID_CARTE = 'boite-carte';

// The state of the board, in the bar, and the box it opens: the connection, or why
// it is out of reach.
export function PastilleCarte({
  navigateur,
  absent,
  statut,
  boutons,
  urlFirmware,
  avertissement,
  onConnecter,
  onDeconnecter,
}) {
  const connectee = !['deconnectee', 'connexion'].includes(statut);
  return (
    <Deroulant
      id={ID_CARTE}
      nom={TEXTES.titreCarte}
      bouton={{
        className: `etat-carte etat-carte-${statut}`,
        'data-bulle': TEXTES.carteBulle,
        contenu: (
          <>
            <span className="etat-carte-point" aria-hidden="true" />
            <span className="etat-carte-texte">{TEXTES.etatsCarte[statut]}</span>
          </>
        ),
      }}
    >
      <h2>{TEXTES.titreCarte}</h2>
      {navigateur === 'ok' ? (
        <>
          {/* That a program runs is told in the bar. */}
          <p>{TEXTES.etatsCarte[statut === 'programme' ? 'connectee' : statut]}</p>
          {avertissement && <p className="deroulant-alerte">{avertissement}</p>}
          {!connectee && <p className="deroulant-aide">{TEXTES.carteAide}</p>}
          {/* One button for both: it keeps the focus when its role changes. */}
          <BoutonCarte
            key="liaison"
            className="bouton-bordure"
            inactif={connectee ? !boutons.deconnecter : !boutons.connecter}
            onClick={connectee ? onDeconnecter : onConnecter}
          >
            {connectee ? TEXTES.deconnecter : TEXTES.connecter}
          </BoutonCarte>
        </>
      ) : (
        <SansWebusb navigateur={navigateur} raison={absent} urlFirmware={urlFirmware} />
      )}
    </Deroulant>
  );
}

// « ? » : what Essayer does, and the version of the editor.
export function Aide() {
  return (
    <Deroulant
      id="boite-aide"
      nom={TEXTES.aide}
      bouton={{
        className: 'bouton-ico',
        'aria-label': TEXTES.aide,
        'data-bulle': TEXTES.aide,
        contenu: <Icone nom="aide" />,
      }}
    >
      <h2>{TEXTES.aideEssayerTitre}</h2>
      <p>{TEXTES.aideEssayerSimulateur}</p>
      <p>{TEXTES.aideEssayer}</p>
      <p>{TEXTES.aideEssayerDonnees}</p>
      <p className="deroulant-pied">
        {TEXTES.pied} · {TEXTES.versionEditeur} {__VERSION_EDITEUR__} · {TEXTES.versionPreliminaire}
      </p>
    </Deroulant>
  );
}

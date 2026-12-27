// What the drawing of a Jacdac exchange (Signal.jsx) has of its own: its single line, the boxes of
// its frames and what a chosen one says.
import { dire } from '../bus/phrases.mjs';
import { TEXTES_BUS } from '../textes/bus.fr.mjs';
import { OctetsEnBits, rangsDesOctets, valeursDesBits } from './OctetsEnBits.jsx';
import { formaterMesure } from './unites.mjs';

const T = TEXTES_BUS.jacdac;
const S = T.signal;
const U = TEXTES_BUS.serie.signal;

// The bytes of a value that are drawn and told bit by bit: 8 colours, those of the ring of the kit.
// A frame may carry 236 of them, and none of the bytes before them is ever left out. Of a frame
// that is wrong or cut, that nothing tells apart, as many bytes.
const OCTETS_DE_LA_VALEUR = 24;
// Above, the bytes of a box are too many to be written under its value.
const OCTETS_ECRITS = 4;

// The content of the box: what it is, then what it holds. A value also has its bytes, when its text
// is not them already.
function Case({ boite }) {
  const { genre, nom, texte, octets } = boite;
  const ecrits = genre === 'valeur' && octets.length <= OCTETS_ECRITS ? dire(octets) : texte;
  return (
    <>
      <span className="signal-nom">{nom}</span> <span className="signal-case-texte">{texte}</span>
      {ecrits !== texte && <span className="signal-envoye"> {ecrits}</span>}
    </>
  );
}

function Explication({ boite, court, choix, onChoisir }) {
  if (!boite) return <p className="signal-aide">{S.choisir}</p>;
  const { genre } = boite;
  const depasse = genre === 'octet' && !court.coupe && !court.douteux;
  return (
    <div className="signal-explication">
      <p>{S.dit[depasse ? 'depasse' : genre]}</p>
      <OctetsEnBits boite={boite} choix={choix} onChoisir={onChoisir} />
      <p>{U.cadre}</p>
      <p>{S.ordre}</p>
      <p>{S.accord}</p>
    </div>
  );
}

// What to say of the bytes left out of the drawing and of the boxes, one sentence for each box that
// has some. A measured line is drawn whole.
const direOmis = (boites, { parties, origine }) =>
  boites
    .filter(({ omis }) => omis)
    .map(({ genre, omis, octets, partie }) => {
      const total = genre === 'valeur' ? octets.length : parties[partie].octets.length;
      return S.omis(omis, total, genre === 'valeur', origine === 'mesure');
    });

export const BUS_JACDAC = {
  voies: [{ nom: S.data, masque: 1, haut: 24, bas: 56 }],
  // Between the two levels.
  yValeurs: 44,
  octets: S.octets,
  traceMesure: S.traceMesure,
  traceSchema: S.traceSchema,
  mesure: (duree, { genre, delai }) =>
    S.mesure(duree, { genre, delai: delai === undefined ? null : formaterMesure(delai / 1e6) }),
  nomDeCase: () => undefined,
  max: OCTETS_DE_LA_VALEUR,
  omis: direOmis,
  // The name of each frame: the boxes are in as many rows, and the lines have as many colours.
  trames: ({ genre, parties }) => S.trames[genre].slice(0, parties.length),
  rangs: rangsDesOctets,
  valeurs: valeursDesBits,
  Case,
  Explication,
  legende: <p className="signal-aide">{S.legende}</p>,
};

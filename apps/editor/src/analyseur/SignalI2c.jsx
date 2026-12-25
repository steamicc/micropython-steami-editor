// An exchange bit by bit: its boxes, the chosen byte in bits, and its two lines, measured on the
// board or drawn (bus/bits.mjs). The box or bit chosen stands out everywhere.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { borner, cases, fenetre, schema } from '../bus/bits.mjs';
import { hexa } from '../bus/phrases.mjs';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { COULEURS_VOIES } from './Analyseur.jsx';
import { formaterMesure } from './unites.mjs';

const S = T.signal;

// The data bytes drawn of an exchange: a transfer may carry thousands of them.
const OCTETS_DESSINES = 64;
// Pixels of a byte on the lines, and the most of a whole drawing.
const LARGEUR_OCTET = 150;
const LARGEUR_MAX = 20000;
// The height of each line on the drawing, high and low level; the two names are placed by
// style.css (.signal-noms).
const HAUTEURS = [
  { nom: 'SCL', masque: 1, haut: 16, bas: 28 },
  { nom: 'SDA', masque: 2, haut: 47, bas: 59 },
];
const HAUTEUR = 62;

function Case({ id, boite, choisie, onChoisir }) {
  const { genre, texte, bits, fin } = boite;
  const octet = bits && bits.slice(0, 8).reduce((n, bit) => n * 2 + bit, 0);
  return (
    <li
      role="option"
      id={id}
      aria-selected={choisie}
      aria-label={bits ? undefined : genre === 'debut' ? S.debut : S.arret}
      className="signal-case"
      data-genre={genre}
      onClick={onChoisir}
    >
      <span className="signal-case-texte">{texte}</span>
      {/* A sign, not a colour alone. The last byte read is not acknowledged: nothing wrong. */}
      {bits && !fin && (
        <span className="signal-accuse" data-refus={bits[8] === 1 ? true : undefined}>
          <span aria-hidden="true">{bits[8] ? '✗' : '✓'}</span>
          <span className="sr-seul">{bits[8] ? T.nonAcquitte : S.acquitte}</span>
        </span>
      )}
      {genre === 'adresse' && <span className="signal-envoye">{S.envoye(hexa(octet))}</span>}
    </li>
  );
}

// The chosen box told in words: for a byte, its eight bits and the acknowledge.
function Explication({ boite, adresse, bit, onBit }) {
  if (!boite) return <p className="signal-aide">{S.choisir}</p>;
  const { genre, bits } = boite;
  if (!bits) {
    return <p className="signal-explication">{genre === 'debut' ? S.debutDit : S.arretDit}</p>;
  }
  const octet = hexa(bits.slice(0, 8).reduce((n, b) => n * 2 + b, 0));
  let accuse = S.accuseDonne;
  if (bits[8]) accuse = boite.fin ? S.accuseFin : S.accuseAbsent;
  return (
    <div className="signal-explication">
      {genre === 'adresse' && (
        <p className="signal-calcul">{S.calcul(hexa(adresse), bits[7], octet)}</p>
      )}
      <p>{S.enBits(octet)}</p>
      <div className="signal-bits">
        {bits.map((valeur, i) => (
          <span key={i} className="signal-bit" data-accuse={i === 8 ? true : undefined}>
            <span aria-hidden="true">{i === 8 ? S.accuse : 7 - i}</span>
            <button
              type="button"
              aria-pressed={bit === i}
              aria-label={i === 8 ? S.accusant(valeur) : S.bit(7 - i, valeur)}
              onClick={() => onBit(bit === i ? null : i)}
            >
              {valeur}
            </button>
          </span>
        ))}
      </div>
      <p>{accuse}</p>
      <p className="signal-aide">{S.lu}</p>
    </div>
  );
}

// The two lines. reperes: those of bits.mjs; choisi: the key of the byte or bit that stands
// out, or null; octets: the boxes that have a place on the lines.
function Traces({ suites, reperes, octets, choisi, nom, onChoisir }) {
  const total = suites.reduce((somme, [, n]) => somme + n, 0);
  const premier = octets.length ? reperes[`${octets[0].partie}:${octets[0].rang}`] : null;
  const echelle = Math.min(
    premier ? LARGEUR_OCTET / (premier[1] - premier[0]) : 600 / total,
    LARGEUR_MAX / total,
  );
  const x = (point) => Math.round(point * echelle * 10) / 10;
  const courbes = useMemo(
    () =>
      HAUTEURS.map(({ masque, haut, bas }) => {
        let point = 0;
        return suites
          .map(([niveau, n]) => {
            const y = niveau & masque ? haut : bas;
            const de = Math.round(point * echelle * 10) / 10;
            point += n;
            return `${de},${y} ${Math.round(point * echelle * 10) / 10},${y}`;
          })
          .join(' ');
      }),
    [suites, echelle],
  );

  const defile = useRef(null);
  const place = choisi ? reperes[choisi] : null;
  // The byte chosen comes into view: along the lines, and with them in the detail, whose panel
  // is often short. Not scrollIntoView, which would also move what is around the panel.
  const [de, a] = place ? [x(place[0]), x(place[1])] : [null, null];
  useEffect(() => {
    const boite = defile.current;
    if (de === null) return;
    const detail = boite.closest('.echanges-detail');
    const haut = detail.getBoundingClientRect().top;
    const manque = boite.getBoundingClientRect().bottom - detail.getBoundingClientRect().bottom;
    // Never so far that the row of boxes, where the choice was made, leaves by the top.
    const rangee = boite.closest('.signal').querySelector('.signal-cases');
    const marge = rangee ? rangee.getBoundingClientRect().top - haut : manque;
    if (manque > 0) detail.scrollTop += Math.max(0, Math.min(manque, marge));
    if (de < boite.scrollLeft || a > boite.scrollLeft + boite.clientWidth) {
      boite.scrollLeft = Math.max(0, (de + a - boite.clientWidth) / 2);
    }
  }, [de, a]);

  // The bits of the chosen byte, written over SDA.
  const octetChoisi = choisi?.split(':').slice(0, 2).join(':');
  const boite = octets.find((c) => `${c.partie}:${c.rang}` === octetChoisi);

  return (
    <div className="signal-traces">
      <div className="signal-noms">
        <span style={{ color: COULEURS_VOIES[0] }}>{S.scl}</span>
        <span style={{ color: COULEURS_VOIES[1] }}>{S.sda}</span>
      </div>
      <div ref={defile} className="signal-defile" tabIndex={0} role="group" aria-label={nom}>
        <svg role="img" aria-label={nom} width={x(total) + 1} height={HAUTEUR}>
          {place &&
            HAUTEURS.map(({ nom, haut }) => (
              <rect
                key={nom}
                className="signal-choix"
                x={x(place[0])}
                y={haut - 3}
                width={x(place[1]) - x(place[0])}
                height={18}
              />
            ))}
          {courbes.map((points, i) => (
            <polyline
              key={i}
              points={points}
              fill="none"
              stroke={COULEURS_VOIES[i]}
              strokeWidth="1.5"
            />
          ))}
          {octets.map(({ partie, rang, texte }) => {
            const cle = `${partie}:${rang}`;
            const [de, a] = reperes[cle];
            return (
              <g key={cle}>
                <text x={x((de + a) / 2)} y="10" textAnchor="middle">
                  {texte}
                </text>
                <rect
                  data-octet={cle}
                  className="signal-zone"
                  x={x(de)}
                  y="0"
                  width={x(a) - x(de)}
                  height={HAUTEUR}
                  onClick={() => onChoisir({ partie, rang, bit: null })}
                />
              </g>
            );
          })}
          {boite?.bits.slice(0, 8).map((valeur, i) => {
            const [de, a] = reperes[`${octetChoisi}:${i}`];
            return (
              <text
                key={i}
                className="signal-valeur"
                x={x((de + a) / 2)}
                y="41"
                textAnchor="middle"
              >
                {valeur}
              </text>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

// What the lines are, and how long a measured exchange lasted. Without its stop, or doubtful,
// its end was not seen: it would count the idle time until the end of the capture.
function direSignal({ origine, coupe, douteux, debut, fin }) {
  if (origine !== 'mesure') return S.schema;
  return coupe || douteux ? S.mesureSans : S.mesure(formaterMesure((fin - debut) / 1e6));
}

// echange: as bus/phrases.mjs reads it; capture: that from which decoderI2c found a measured
// one.
export function SignalI2c({ echange, capture }) {
  const { court, total } = useMemo(() => borner(echange, OCTETS_DESSINES), [echange]);
  const boites = useMemo(() => cases(court), [court]);
  const mesure = echange.origine === 'mesure';
  const trace = useMemo(() => {
    if (echange.balayage) return null;
    if (!mesure) return schema(court);
    return capture ? fenetre(capture, court) : null;
  }, [echange, court, capture, mesure]);
  // { partie, rang, bit } of the box chosen, or null. It holds for the capture it was chosen
  // in: another passage has other bytes.
  const [retenu, setRetenu] = useState(null);
  const choix = retenu && retenu.capture === capture ? retenu : null;
  const setChoix = (suivant) => setRetenu(suivant && { ...suivant, capture });
  const id = useId();
  const rangee = useRef(null);

  const rang = boites.findIndex((c) => c.partie === choix?.partie && c.rang === choix.rang);
  const boite = boites[rang];
  const idCase = (c) => `${id}-${c.partie}-${c.rang}`;
  const choisir = ({ partie, rang }) => setChoix({ partie, rang, bit: null });
  const octets = boites.filter((c) => c.bits && trace?.reperes[`${c.partie}:${c.rang}`]);
  let choisi = null;
  if (boite?.bits) {
    choisi = `${boite.partie}:${boite.rang}`;
    if (choix.bit !== null) choisi += `:${choix.bit}`;
  }

  // The chosen box comes into view in its row, whether it was chosen there or on the lines.
  // Along the row only.
  useEffect(() => {
    const liste = rangee.current;
    if (rang < 0) return;
    const { offsetLeft, offsetWidth } = liste.children[rang];
    if (offsetLeft < liste.scrollLeft) liste.scrollLeft = offsetLeft - 4;
    const depasse = offsetLeft + offsetWidth - liste.scrollLeft - liste.clientWidth;
    if (depasse > 0) liste.scrollLeft += depasse + 4;
  }, [rang]);

  function surTouche(e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'Escape') return setChoix(null);
    const vers = {
      ArrowLeft: Math.max(0, rang - 1),
      ArrowRight: Math.min(boites.length - 1, rang + 1),
      Home: 0,
      End: boites.length - 1,
    }[e.key];
    if (vers === undefined) return;
    e.preventDefault();
    choisir(boites[vers]);
  }

  return (
    <div className="signal">
      {boites.length > 0 && (
        <ul
          ref={rangee}
          className="signal-cases"
          role="listbox"
          aria-label={S.octets}
          aria-orientation="horizontal"
          aria-activedescendant={boite ? idCase(boite) : undefined}
          tabIndex={0}
          onKeyDown={surTouche}
        >
          {boites.map((c) => (
            <Case
              key={idCase(c)}
              id={idCase(c)}
              boite={c}
              choisie={c === boite}
              onChoisir={() => choisir(c)}
            />
          ))}
        </ul>
      )}
      {total !== null && <p className="signal-aide">{S.tronque(OCTETS_DESSINES, total)}</p>}
      {trace && (
        <>
          <Traces
            suites={trace.suites}
            reperes={trace.reperes}
            octets={octets}
            choisi={choisi}
            nom={mesure ? S.traceMesure : S.traceSchema}
            onChoisir={setChoix}
          />
          <p className="signal-aide">{direSignal(echange)}</p>
        </>
      )}
      {boites.length > 0 && (
        <Explication
          boite={boite}
          adresse={boite && court.parties[boite.partie]?.adresse}
          bit={choix?.bit ?? null}
          onBit={(bit) => setChoix({ ...choix, bit })}
        />
      )}
      {boites.length > 0 && (
        <p className="signal-aide">
          {S.legende}
          <br />
          {S.legendeAdresse}
        </p>
      )}
    </div>
  );
}

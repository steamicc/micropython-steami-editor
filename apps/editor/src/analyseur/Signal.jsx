// An exchange or a serial message bit by bit: its boxes, the chosen byte in bits, and its lines,
// measured on the board or drawn (bus/bits.mjs). The box or bit chosen stands out everywhere.
// What differs from one bus to the other: BusI2c.jsx and BusSerie.jsx.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { borner, cases, fenetre, schema } from '../bus/bits.mjs';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { COULEURS_VOIES } from './Analyseur.jsx';
import { I2C } from './BusI2c.jsx';
import { SERIE } from './BusSerie.jsx';
import { formaterMesure } from './unites.mjs';

const S = T.signal;

// The data bytes drawn of an exchange: a transfer may carry thousands of them.
const OCTETS_DESSINES = 64;
// Pixels of a byte on the lines, and the most of a whole drawing.
const LARGEUR_OCTET = 150;
const LARGEUR_MAX = 20000;
const HAUTEUR = 62;
// Pixels left before the start of a chosen byte too wide to be seen whole.
const MARGE_DU_CHOIX = 4;

// The lines of bus (BusI2c.jsx, BusSerie.jsx). reperes: those of bits.mjs; place: the two points
// of what stands out, or null; valeurs: [[key of reperes, bit]], written on the lines; zones:
// the boxes that have a place on them, { cle, choix, texte, de, a }.
function Traces({ bus, suites, reperes, place, valeurs, zones, nom, onChoisir }) {
  const total = suites.reduce((somme, [, n]) => somme + n, 0);
  const premier = zones.length ? reperes[zones[0].cle] : null;
  const echelle = Math.min(
    premier ? LARGEUR_OCTET / (premier[1] - premier[0]) : 600 / total,
    LARGEUR_MAX / total,
  );
  const x = (point) => Math.round(point * echelle * 10) / 10;
  const courbes = useMemo(
    () =>
      bus.voies.map(({ masque, haut, bas }) => {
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
    [bus, suites, echelle],
  );

  const defile = useRef(null);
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
      // Wider than what is seen, its start: centred, its start bit would be out of view.
      const large = a - de > boite.clientWidth;
      boite.scrollLeft = Math.max(
        0,
        large ? de - MARGE_DU_CHOIX : (de + a - boite.clientWidth) / 2,
      );
    }
  }, [de, a]);

  return (
    <div className="signal-traces">
      <div className="signal-noms" data-voies={bus.voies.length}>
        {bus.voies.map(({ nom }, i) => (
          <span key={nom} style={{ color: COULEURS_VOIES[i] }}>
            {nom}
          </span>
        ))}
      </div>
      <div ref={defile} className="signal-defile" tabIndex={0} role="group" aria-label={nom}>
        <svg role="img" aria-label={nom} width={x(total) + 1} height={HAUTEUR}>
          {place &&
            bus.voies.map(({ nom, haut, bas }) => (
              <rect
                key={nom}
                className="signal-choix"
                x={x(place[0])}
                y={haut - 3}
                width={x(place[1]) - x(place[0])}
                height={bas - haut + 6}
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
          {zones.map(({ cle, choix, texte, de, a }) => (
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
                onClick={() => onChoisir(choix)}
              />
            </g>
          ))}
          {valeurs.map(([cle, valeur]) => {
            const [de, a] = reperes[cle];
            return (
              <text
                key={cle}
                className="signal-valeur"
                x={x((de + a) / 2)}
                y={bus.yValeurs}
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
function direSignal(bus, { origine, coupe, douteux, debut, fin }) {
  if (origine !== 'mesure') return S.schema;
  return coupe || douteux ? S.mesureSans : bus.mesure(formaterMesure((fin - debut) / 1e6));
}

// echange: as bus/phrases.mjs reads it; capture: that from which decoderI2c or decoderSerie
// found a measured one.
export function Signal({ echange, capture }) {
  const bus = echange.bus === 'SERIE' ? SERIE : I2C;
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

  const contient = (c) => {
    const n = c.octets?.length ?? 1;
    return c.partie === choix?.partie && choix.rang >= c.rang && choix.rang < c.rang + n;
  };
  const rang = boites.findIndex(contient);
  const boite = boites[rang];
  const idCase = (c) => `${id}-${c.partie}-${c.rang}`;
  const choisir = ({ partie, rang }) => setChoix({ partie, rang, bit: null });
  // The first and last byte of a box on the lines, those that have their marks.
  const bornes = (c) => {
    const [de, a] = [bus.rangs(c)[0], bus.rangs(c).at(-1)].map(
      (n) => trace?.reperes[`${c.partie}:${n}`],
    );
    return de && a ? [de[0], a[1]] : null;
  };
  const zones = boites.flatMap((c) => {
    const places = bornes(c);
    if (!places) return [];
    const [de, a] = places;
    const choisie = { partie: c.partie, rang: c.rang, bit: null };
    return [{ cle: `${c.partie}:${c.rang}`, choix: choisie, texte: c.texte, de, a }];
  });
  let place = null;
  if (boite) {
    place =
      choix.bit === null
        ? bornes(boite)
        : (trace?.reperes[`${choix.partie}:${choix.rang}:${choix.bit}`] ?? null);
  }
  const valeurs = boite ? bus.valeurs(boite).filter(([cle]) => trace?.reperes[cle]) : [];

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
          aria-label={bus.octets}
          aria-orientation="horizontal"
          aria-activedescendant={boite ? idCase(boite) : undefined}
          tabIndex={0}
          onKeyDown={surTouche}
        >
          {boites.map((c) => (
            <li
              key={idCase(c)}
              id={idCase(c)}
              role="option"
              aria-selected={c === boite}
              aria-label={bus.nomDeCase(c)}
              className="signal-case"
              data-genre={c.genre}
              onClick={() => choisir(c)}
            >
              <bus.Case boite={c} />
            </li>
          ))}
        </ul>
      )}
      {total !== null && (
        <p className="signal-aide">
          {S.tronque(
            court.parties.reduce((n, p) => n + p.octets.length, 0),
            total,
          )}
        </p>
      )}
      {trace && (
        <>
          <Traces
            bus={bus}
            suites={trace.suites}
            reperes={trace.reperes}
            place={place}
            valeurs={valeurs}
            zones={zones}
            nom={mesure ? bus.traceMesure : bus.traceSchema}
            onChoisir={setChoix}
          />
          <p className="signal-aide">{direSignal(bus, echange)}</p>
        </>
      )}
      {boites.length > 0 && (
        <bus.Explication boite={boite} court={court} choix={choix} onChoisir={setChoix} />
      )}
      {boites.length > 0 && bus.legende}
    </div>
  );
}

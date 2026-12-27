// An exchange or a serial message bit by bit: its boxes, the chosen byte in bits, and its lines,
// measured on the board or drawn (bus/bits.mjs). The box or bit chosen stands out everywhere.
// What differs from one bus to the other: BusI2c.jsx, BusSerie.jsx, BusJacdac.jsx and BusSpi.jsx.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { borner, cases, decouper, fenetre, schema } from '../bus/bits.mjs';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { COULEURS_VOIES } from './Analyseur.jsx';
import { I2C } from './BusI2c.jsx';
import { BUS_JACDAC } from './BusJacdac.jsx';
import { SERIE } from './BusSerie.jsx';
import { BUS_SPI } from './BusSpi.jsx';
import { formaterMesure } from './unites.mjs';

const S = T.signal;

const BUS = { SERIE, JACDAC: BUS_JACDAC, SPIEXT: BUS_SPI };

// The data bytes drawn of an exchange: a transfer may carry thousands of them.
const OCTETS_DESSINES = 64;
// Pixels of a byte on the lines, and the most of a whole drawing.
const LARGEUR_OCTET = 150;
const LARGEUR_MAX = 20000;
const HAUTEUR = 62;
// Pixels left before the start of a chosen byte too wide to be seen whole.
const MARGE_DU_CHOIX = 4;
// Pixels between the name of a frame and its first byte.
const ECART_DU_NOM = 12;

// The points of a line, those of its levels from the point debut: "x,y x,y...".
function tracer(suites, debut, { masque, haut, bas }, x) {
  let point = debut;
  return suites
    .map(([niveau, n]) => {
      const y = niveau & masque ? haut : bas;
      const de = x(point);
      point += n;
      return `${de},${y} ${x(point)},${y}`;
    })
    .join(' ');
}

// The frames that share a single line, [{ nom, de, a, debut }]: the part of the line that each one
// has, up to the middle of the silence before the next one, and where its first byte is.
function morceler(noms, zones, total) {
  const vues = noms.flatMap((nom, partie) => {
    const siennes = zones.filter(({ choix }) => choix.partie === partie);
    return siennes.length ? [{ nom, debut: siennes[0].de, fin: siennes.at(-1).a }] : [];
  });
  const entre = (k) => Math.round((vues[k - 1].fin + vues[k].debut) / 2);
  return vues.map(({ nom, debut }, k) => ({
    ...{ nom, debut },
    de: k ? entre(k) : 0,
    a: k + 1 < vues.length ? entre(k + 1) : total,
  }));
}

// The lines of bus (BusI2c.jsx, BusSerie.jsx, BusJacdac.jsx, BusSpi.jsx). reperes: those of bits.mjs; place:
// the two points of what stands out, or null; valeurs: [[key of reperes, bit, y?]], written on
// the lines, at bus.yValeurs without y; zones: the boxes that have a place on them, { cle, choix, texte, de, a }; trames: the
// names of the frames, for a bus that has several ones on its single line, each in its colour, or
// null.
function Traces({ bus, suites, reperes, place, valeurs, zones, trames, nom, choix, onChoisir }) {
  const total = suites.reduce((somme, [, n]) => somme + n, 0);
  const premier = zones.length ? reperes[zones[0].cle] : null;
  // Without bytes, a long signal of a bus with a clock is not squeezed into one solid band: its
  // drawing is wider, and scrolls.
  const echelle =
    !premier && bus.parPoint
      ? Math.max(600 / total, bus.parPoint)
      : Math.min(
          premier ? LARGEUR_OCTET / (premier[1] - premier[0]) : 600 / total,
          LARGEUR_MAX / total,
        );
  const x = useCallback((point) => Math.round(point * echelle * 10) / 10, [echelle]);
  const morceaux = trames && morceler(trames, zones, total);
  // Of each frame, or of each line: their colour is that of their rank.
  const cles = morceaux?.map(({ de, a }) => `${de}:${a}`).join(' ');
  const courbes = useMemo(() => {
    if (!cles) return bus.voies.map((voie) => tracer(suites, 0, voie, x));
    return cles.split(' ').map((cle) => {
      const [de, a] = cle.split(':').map(Number);
      return tracer(decouper(suites, de, a), de, bus.voies[0], x);
    });
  }, [bus, suites, x, cles]);

  const hauteur = bus.hauteur ?? HAUTEUR;
  const defile = useRef(null);
  // The byte chosen comes into view: along the lines, and with them in the detail, whose panel
  // is often short. Not scrollIntoView, which would also move what is around the panel. Also when
  // the same one is chosen again: choix is then another object.
  const [de, a] = place ? [x(place[0]), x(place[1])] : [null, null];
  useEffect(() => {
    const boite = defile.current;
    if (de === null) return;
    const detail = boite.closest('.echanges-detail');
    const haut = detail.getBoundingClientRect().top;
    const manque = boite.getBoundingClientRect().bottom - detail.getBoundingClientRect().bottom;
    // Never so far that the row of boxes, where the choice was made, leaves by the top.
    const rangee = boite.closest('.signal').querySelector('[aria-selected="true"]')?.parentElement;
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
  }, [de, a, choix]);

  // The first byte of a bus that may wait a long time before it (else its first pulse of the
  // clock) is in view when the drawing opens.
  const depart = bus.depart ? (zones[0]?.de ?? bus.depart(suites)) : null;
  useEffect(() => {
    const boite = defile.current;
    if (depart !== null && x(depart) >= boite.clientWidth) {
      boite.scrollLeft = x(depart) - boite.clientWidth / 4;
    }
  }, [depart, x]);

  return (
    <div className="signal-traces">
      <div className="signal-noms" data-voies={bus.voies.length}>
        {bus.voies.map(({ nom }, i) => (
          // The colours are those of the frames, when there are some.
          <span key={nom} style={morceaux ? undefined : { color: COULEURS_VOIES[i] }}>
            {nom}
          </span>
        ))}
      </div>
      <div ref={defile} className="signal-defile" tabIndex={0} role="group" aria-label={nom}>
        <svg role="img" aria-label={nom} width={x(total) + 1} height={hauteur}>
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
          {/* The colour alone would not say which frame it is. */}
          {morceaux?.map(({ nom, debut }, i) => (
            <text
              key={nom}
              className="signal-trame"
              x={x(debut) - ECART_DU_NOM}
              y="10"
              textAnchor="end"
              style={{ fill: COULEURS_VOIES[i] }}
            >
              {nom}
            </text>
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
                height={hauteur}
                onClick={() => onChoisir(choix)}
              />
            </g>
          ))}
          {valeurs.map(([cle, valeur, y = bus.yValeurs]) => {
            const [de, a] = reperes[cle];
            return (
              <text
                key={`${cle}:${y}`}
                className="signal-valeur"
                x={x((de + a) / 2)}
                y={y}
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
function direSignal(bus, echange) {
  const { origine, coupe, douteux, debut, fin } = echange;
  if (origine !== 'mesure') return S.schema;
  return coupe || douteux ? S.mesureSans : bus.mesure(formaterMesure((fin - debut) / 1e6), echange);
}

// echange: as bus/phrases.mjs reads it; capture: that from which decoderI2c or decoderSerie
// found a measured one.
export function Signal({ echange, capture }) {
  const bus = BUS[echange.bus] ?? I2C;
  const { court, total } = useMemo(() => borner(echange, OCTETS_DESSINES), [echange]);
  const boites = useMemo(() => cases(court, bus.max), [court, bus]);
  const mesure = echange.origine === 'mesure';
  const trace = useMemo(() => {
    if (echange.balayage) return null;
    if (!mesure) return schema(court, bus.max);
    return capture ? fenetre(capture, court) : null;
  }, [echange, court, capture, mesure, bus]);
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
    const places = bus.rangs(c).flatMap((n) => {
      const place = trace?.reperes[`${c.partie}:${n}`];
      return place ? [place] : [];
    });
    return places.length ? [places[0][0], places.at(-1)[1]] : null;
  };
  const zones = boites.flatMap((c) => {
    const places = bornes(c);
    if (!places) return [];
    const [de, a] = places;
    const choisie = { partie: c.partie, rang: c.rang, bit: null };
    const texte = bus.zonesSansTexte ? null : c.texte;
    return [{ cle: `${c.partie}:${c.rang}`, choix: choisie, texte, de, a }];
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
  // Along the row only. Also when the same one is chosen again (retenu).
  useEffect(() => {
    const choisie = rang < 0 ? null : rangee.current.querySelector('[aria-selected="true"]');
    if (!choisie) return;
    const { offsetLeft, offsetWidth, parentElement: liste } = choisie;
    if (offsetLeft < liste.scrollLeft) liste.scrollLeft = offsetLeft - 4;
    const depasse = offsetLeft + offsetWidth - liste.scrollLeft - liste.clientWidth;
    if (depasse > 0) liste.scrollLeft += depasse + 4;
  }, [rang, retenu]);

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

  // Of a bus that has several frames: a row of boxes for each.
  const noms = bus.trames?.(echange) ?? null;
  const option = (c) => (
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
  );

  const liste = boites.length > 0 && (
    <ul
      ref={rangee}
      className={noms ? 'signal-trames' : 'signal-cases'}
      role="listbox"
      aria-label={bus.octets}
      aria-orientation="horizontal"
      aria-activedescendant={boite ? idCase(boite) : undefined}
      tabIndex={0}
      onKeyDown={surTouche}
    >
      {noms
        ? noms.map((nom, partie) => (
            <li key={nom} role="presentation" className="signal-trame">
              <span aria-hidden="true" style={{ color: COULEURS_VOIES[partie] }}>
                {nom}
              </span>
              {/* No stop of the keyboard, that a browser makes of what scrolls. */}
              <ul
                role="group"
                aria-label={nom}
                className="signal-cases"
                tabIndex={-1}
                onFocus={() => rangee.current.focus({ preventScroll: true })}
              >
                {boites.filter((c) => c.partie === partie).map(option)}
              </ul>
            </li>
          ))
        : boites.map(option)}
    </ul>
  );

  return (
    <div className="signal">
      {liste && bus.entetes ? (
        // The names of the rows stay while the columns scroll.
        <div className="signal-colonnes">
          <div className="signal-entetes" aria-hidden="true">
            {bus.entetes.map((entete) => (
              <span key={entete}>{entete}</span>
            ))}
          </div>
          {liste}
        </div>
      ) : (
        liste
      )}
      {total !== null && (
        <p className="signal-aide">
          {S.tronque(
            court.parties.reduce((n, p) => n + (p.octets ?? p.envoyes).length, 0),
            total,
          )}
        </p>
      )}
      {bus.omis?.(boites, court).map((phrase, i) => (
        <p key={i} className="signal-aide">
          {phrase}
        </p>
      ))}
      {trace && (
        <>
          <Traces
            bus={bus}
            suites={trace.suites}
            reperes={trace.reperes}
            place={place}
            valeurs={valeurs}
            zones={zones}
            trames={noms}
            nom={mesure ? bus.traceMesure : bus.traceSchema}
            choix={choix}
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

// Un dessin par type de module, qui suit sa valeur. Décor : la valeur est toujours écrite à côté.
// Les couleurs qui changent avec le thème sont des variables (styles.module.css) ; ce qui bouge
// passe par « style », pour glisser d'une valeur à la suivante.
import React, { useId } from 'react';
import { bulleDe, partDe, repartir } from './mesures.mjs';
import styles from './styles.module.css';

const JAUNE = 'var(--dessin-jaune)';
const JAUNE_OMBRE = 'var(--dessin-jaune-ombre)';
const SOMBRE = 'var(--dessin-sombre)';
const SOMBRE_OMBRE = 'var(--dessin-sombre-ombre)';
const GRIS = 'var(--dessin-gris)';
const GRIS_OMBRE = 'var(--dessin-gris-ombre)';
const BLANC = 'var(--dessin-blanc)';
const ROUGE = '#f0383c';
const ROUGE_OMBRE = '#d42428';
const BLEU = '#20b2ff';
const BLEU_OMBRE = '#0a93ee';

const trait = (couleur, epaisseur = 4) => ({
  fill: 'none',
  stroke: couleur,
  strokeWidth: epaisseur,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
});
const surCercle = (x, y, rayon, angle) =>
  [x + rayon * Math.cos(angle), y + rayon * Math.sin(angle)].map((n) => n.toFixed(2)).join(' ');
const rayons = (x, y, de, a, angles) =>
  angles.map((angle) => `M${surCercle(x, y, de, angle)}L${surCercle(x, y, a, angle)}`).join('');
const suite = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));

const Onde = ({ x, y, sens = 1, rayon, couleur }) => (
  <path
    d={`M${x + sens * rayon * 0.55} ${y - rayon}Q${x + sens * rayon * 1.35} ${y} ${x + sens * rayon * 0.55} ${y + rayon}`}
    {...trait(couleur, 3.5)}
  />
);

const ETEINTE = 'rgb(0, 0, 0)';
function Led({ mesure }) {
  const couleurs = mesure?.length ? mesure : suite(8, () => ETEINTE);
  const n = couleurs.length;
  const rayon = Math.min(9.5, 95 / n);
  return (
    <>
      <circle cx="60" cy="48" r="33" {...trait(SOMBRE, 8)} />
      {couleurs.map((couleur, i) => {
        const [x, y] = surCercle(60, 48, 33, (2 * Math.PI * i) / n - Math.PI / 2).split(' ');
        const eteinte = couleur === ETEINTE;
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            {!eteinte && <circle r={rayon * 1.5} fill={couleur} opacity="0.22" />}
            <circle r={rayon} fill={eteinte ? GRIS_OMBRE : couleur} />
            <ellipse
              cx={-0.3 * rayon}
              cy={-0.42 * rayon}
              rx={0.36 * rayon}
              ry={0.23 * rayon}
              fill="#fff"
              opacity="0.6"
            />
          </g>
        );
      })}
    </>
  );
}

// Sans mesure, un programme lumineux dont on ne connaît pas les couleurs, ou aucun : LED éteintes.
const Ruban = ({ mesure }) => (
  <>
    <rect x="6" y="36" width="108" height="24" rx="12" fill={SOMBRE} />
    {repartir(mesure, 8).map((couleur, i, { length }) => {
      const eteinte = couleur === ETEINTE;
      return (
        <g key={i} transform={`translate(${60 + 12.4 * (i - (length - 1) / 2)} 48)`}>
          {!eteinte && <circle r="10" fill={couleur} opacity="0.28" />}
          <rect x="-5.5" y="-7" width="11" height="14" rx="3" fill={BLANC} />
          <circle r="4.6" fill={eteinte ? GRIS_OMBRE : couleur} />
        </g>
      );
    })}
  </>
);

function Curseur({ mesure }) {
  const id = useId();
  return (
    <>
      <clipPath id={id}>
        <rect x="12" y="39" width="96" height="18" rx="9" />
      </clipPath>
      <rect x="12" y="39" width="96" height="18" rx="9" fill={SOMBRE} />
      <g clipPath={`url(#${id})`}>
        <rect
          x="12"
          y="39"
          width="96"
          height="18"
          fill={JAUNE_OMBRE}
          style={{
            transform: `scaleX(${(10 + 0.76 * mesure) / 96})`,
            transformOrigin: '12px 48px',
          }}
        />
      </g>
      <g style={{ transform: `translate(${22 + 0.76 * mesure}px, 0)` }}>
        <rect x="-13" y="29" width="26" height="38" rx="8" fill={JAUNE} />
        <path d="M4 29h1a8 8 0 0 1 8 8v22a8 8 0 0 1-8 8H4z" fill={JAUNE_OMBRE} />
        <path d="M-2 40V56" {...trait(BLANC, 3)} />
      </g>
    </>
  );
}

const GRADUATIONS = suite(9, (i) => Math.PI * (1 + i / 8));
const Rotatif = ({ mesure }) => (
  <>
    <circle cx="60" cy="48" r="42" fill={SOMBRE} />
    <path d={rayons(60, 48, 33, 38, GRADUATIONS)} {...trait(GRIS, 3)} />
    <circle cx="60" cy="48" r="26" fill={JAUNE} />
    <path d="M79 30A26 26 0 0 1 41 66A30 30 0 0 0 79 30Z" fill={JAUNE_OMBRE} />
    <path
      d="M60 27V38"
      {...trait(BLANC, 5)}
      style={{ transform: `rotate(${18 * mesure}deg)`, transformOrigin: '60px 48px' }}
    />
  </>
);

function Temperature({ mesure }) {
  const haut = 58 - 36 * partDe(mesure, { min: -10, max: 50 });
  return (
    <>
      <rect x="43" y="4" width="34" height="64" rx="17" fill={GRIS} />
      <circle cx="60" cy="70" r="23" fill={GRIS} />
      <rect x="50" y="11" width="20" height="60" rx="10" fill={BLANC} />
      <circle cx="60" cy="70" r="16" fill={BLANC} />
      <path d={`M60 66V${haut}`} {...trait(ROUGE, 8)} />
      <circle cx="60" cy="70" r="12" fill={ROUGE} />
      <path d="M69 62A12 12 0 0 1 52 79A14 14 0 0 0 69 62Z" fill={ROUGE_OMBRE} />
      <path d="M71 20H77M71 30H77M71 40H77" {...trait(SOMBRE, 3)} />
    </>
  );
}

function Humidite({ mesure }) {
  const id = useId();
  return (
    <>
      <clipPath id={id}>
        <path d="M60 6C72 25 88 40 88 60A28 28 0 0 1 32 60C32 40 48 25 60 6Z" />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <rect width="120" height="96" fill={GRIS} />
        <g style={{ transform: `translate(0, ${88 - 0.82 * mesure}px)` }}>
          <rect width="120" height="96" fill={BLEU} />
          <rect x="77" width="43" height="96" fill={BLEU_OMBRE} />
        </g>
      </g>
      <path d="M45 47Q47 40 51 35" {...trait(BLANC, 5)} opacity="0.85" />
    </>
  );
}

const Bouton = ({ mesure }) => (
  <>
    {mesure > 50 && <path d="M22 26L14 19M98 26L106 19M60 14V6" {...trait(JAUNE_OMBRE)} />}
    <g style={{ transform: `translate(0, ${0.13 * mesure}px)` }}>
      <rect x="30" y="24" width="60" height="42" rx="9" fill={JAUNE} />
      <path d="M74 24h7a9 9 0 0 1 9 9v33H74z" fill={JAUNE_OMBRE} />
    </g>
    <rect x="16" y="58" width="88" height="26" rx="9" fill={SOMBRE} />
    <path d="M16 72H104V75A9 9 0 0 1 95 84H25A9 9 0 0 1 16 75Z" fill={SOMBRE_OMBRE} />
  </>
);

const HUIT = suite(8, (i) => (i * Math.PI) / 4);
function Lumiere({ mesure }) {
  const part = mesure / 100;
  return (
    <>
      <circle cx="60" cy="48" r="22" fill={GRIS} />
      <g opacity={0.12 + 0.88 * part}>
        <circle cx="60" cy="48" r="22" fill={JAUNE} />
        <path d="M77 34A22 22 0 0 1 45 64A25 25 0 0 0 77 34Z" fill={JAUNE_OMBRE} />
      </g>
      <path
        d={rayons(60, 48, 30, 31 + 11 * part, HUIT)}
        {...trait(JAUNE, 6)}
        opacity={0.25 + 0.75 * part}
      />
    </>
  );
}

const Ligne = ({ mesure }) => (
  <>
    <path d="M10 86H110" {...trait(GRIS_OMBRE, 6)} />
    <path d="M42 86H78" {...trait(SOMBRE, 6)} />
    <path d="M44 52L34 82H54ZM76 52L66 82H86Z" fill={ROUGE} opacity={0.12 + (0.6 * mesure) / 100} />
    <rect x="24" y="8" width="72" height="36" rx="8" fill={JAUNE} />
    <path d="M24 34H96V36A8 8 0 0 1 88 44H32A8 8 0 0 1 24 36Z" fill={JAUNE_OMBRE} />
    <rect x="32" y="40" width="56" height="14" rx="6" fill={SOMBRE} />
    <circle cx="44" cy="48" r="4.5" fill={BLANC} />
    <circle cx="76" cy="48" r="4.5" fill={BLANC} />
  </>
);

const CADRAN = suite(5, (i) => Math.PI * (1 + (i + 1) / 6));
// mesure : son angle depuis le bout de sa course.
const Servo = ({ mesure }) => (
  <>
    <path d="M18 46A42 42 0 0 1 102 46Z" fill={GRIS} />
    <path d={rayons(60, 46, 33, 38, CADRAN)} {...trait(SOMBRE, 3)} />
    <rect x="14" y="56" width="92" height="14" rx="7" fill={SOMBRE} />
    <circle cx="21" cy="63" r="3" fill={BLANC} />
    <circle cx="99" cy="63" r="3" fill={BLANC} />
    <rect x="28" y="46" width="64" height="44" rx="7" fill={SOMBRE} />
    <path d="M28 80H92V83A7 7 0 0 1 85 90H35A7 7 0 0 1 28 83Z" fill={SOMBRE_OMBRE} />
    <circle cx="60" cy="46" r="13" fill={SOMBRE_OMBRE} />
    <g style={{ transform: `rotate(${mesure - 90}deg)`, transformOrigin: '60px 46px' }}>
      <rect x="52" y="8" width="16" height="46" rx="8" fill={JAUNE} />
      <path d="M62 8a8 8 0 0 1 6 8v30a8 8 0 0 1-6 8z" fill={JAUNE_OMBRE} />
      <circle cx="60" cy="16" r="3" fill={BLANC} />
    </g>
    <circle cx="60" cy="46" r="4" fill={BLANC} />
  </>
);

function Accelerometre({ mesure }) {
  const [x, y] = bulleDe(mesure);
  return (
    <>
      <circle cx="60" cy="48" r="43" fill={SOMBRE} />
      <path d="M96 24A43 43 0 0 1 28 77A48 48 0 0 0 96 24Z" fill={SOMBRE_OMBRE} />
      <circle cx="60" cy="48" r="34" fill="#c3e01f" />
      <circle cx="60" cy="48" r="15" {...trait('#8fae0c', 3)} />
      <g style={{ transform: `translate(${60 + 21 * x}px, ${48 + 21 * y}px)` }}>
        <circle r="11" fill="#e9f98e" />
        <ellipse cx="-3" cy="-4" rx="4" ry="2.6" fill="#fff" />
      </g>
    </>
  );
}

const Relais = ({ mesure }) => (
  <>
    <rect x="24" y="6" width="72" height="50" rx="8" fill={GRIS} opacity="0.75" />
    <rect x="10" y="58" width="100" height="14" rx="7" fill={SOMBRE} />
    <circle cx="17" cy="65" r="3" fill={BLANC} />
    <circle cx="103" cy="65" r="3" fill={BLANC} />
    <rect x="24" y="50" width="72" height="40" rx="7" fill={SOMBRE} />
    <path d="M24 80H96V83A7 7 0 0 1 89 90H31A7 7 0 0 1 24 83Z" fill={SOMBRE_OMBRE} />
    <rect x="32" y="42" width="18" height="10" rx="3" fill={JAUNE_OMBRE} />
    <rect x="70" y="42" width="18" height="10" rx="3" fill={JAUNE_OMBRE} />
    <path d="M41 42V32M79 42V32" {...trait(JAUNE_OMBRE, 5)} />
    <circle cx="79" cy="31" r="4" fill={JAUNE} />
    <path
      d="M41 32H79"
      {...trait(JAUNE, 6)}
      style={{ transform: `rotate(${mesure ? 0 : -27}deg)`, transformOrigin: '41px 32px' }}
    />
    <circle cx="41" cy="32" r="5" fill={JAUNE} />
    <path
      d="M44 73v-3a4 4 0 0 1 8 0v3m0-3a4 4 0 0 1 8 0v3m0-3a4 4 0 0 1 8 0v3m0-3a4 4 0 0 1 8 0v3"
      {...trait(mesure ? JAUNE : GRIS_OMBRE, 2.6)}
    />
  </>
);

const ECLAIR = { 1: JAUNE, 2: ROUGE };
const Alimentation = ({ mesure }) => (
  <>
    <rect x="30" y="8" width="18" height="14" rx="4" fill={JAUNE_OMBRE} />
    <rect x="72" y="8" width="18" height="14" rx="4" fill={JAUNE_OMBRE} />
    <rect x="18" y="16" width="84" height="72" rx="9" fill={SOMBRE} />
    <path d="M18 32V25A9 9 0 0 1 27 16H93A9 9 0 0 1 102 25V32Z" fill={JAUNE} />
    <path d="M84 16h9a9 9 0 0 1 9 9v7H84z" fill={JAUNE_OMBRE} />
    <path d="M84 32h18v47a9 9 0 0 1-9 9h-9z" fill={SOMBRE_OMBRE} />
    <path d="M64 40L44 63H57L53 82L75 57H61Z" fill={ECLAIR[mesure] ?? GRIS_OMBRE} />
  </>
);

// texte : une autre vibration, et ses ondes repartent.
const Vibreur = ({ mesure, texte }) => (
  <>
    <rect x="52" y="72" width="5" height="18" rx="2.5" fill={ROUGE} />
    <rect x="63" y="72" width="5" height="18" rx="2.5" fill={BLEU_OMBRE} />
    <path d="M34 46V56A26 24 0 0 0 86 56V46Z" fill={SOMBRE_OMBRE} />
    <ellipse cx="60" cy="46" rx="26" ry="24" fill={GRIS_OMBRE} />
    <circle cx="60" cy="46" r="6" fill={BLANC} />
    {mesure > 0 && (
      <g key={texte} className={styles.ondes}>
        {[1, -1].map((sens) => (
          <React.Fragment key={sens}>
            <Onde x={60 + 24 * sens} y={46} sens={sens} rayon={11} couleur={JAUNE_OMBRE} />
            <Onde x={60 + 32 * sens} y={46} sens={sens} rayon={17} couleur={JAUNE_OMBRE} />
          </React.Fragment>
        ))}
      </g>
    )}
  </>
);

function Aimant({ mesure }) {
  const force = Math.abs(mesure) / 100;
  return (
    <>
      <path d="M30 74V42A30 30 0 0 1 90 42V74H70V43A10 10 0 0 0 50 43V74Z" fill={JAUNE} />
      <path d="M76 17A30 30 0 0 1 90 42V74H81V42Q81 27 76 17Z" fill={JAUNE_OMBRE} />
      <rect x="30" y="58" width="20" height="18" rx="2" fill={ROUGE} />
      <rect x="70" y="58" width="20" height="18" rx="2" fill={ROUGE} />
      <path d="M43 58h7v16a2 2 0 0 1-2 2h-5zM83 58h7v16a2 2 0 0 1-2 2h-5z" fill={ROUGE_OMBRE} />
      {[0, 1].map((i) => (
        <path
          key={i}
          d={[40, 80]
            .map((x) => `M${x - 8 - 4 * i} ${81 + 6 * i}q${8 + 4 * i} 6 ${16 + 8 * i} 0`)
            .join('')}
          {...trait(GRIS_OMBRE, 3)}
          opacity={Math.min(1, Math.max(0, 2.4 * force - 0.9 * i))}
        />
      ))}
    </>
  );
}

// La plante a soif : elle se penche et ses feuilles tombent.
function Sol({ mesure }) {
  const soif = 30 * (1 - mesure / 100);
  const tourner = (angle, x, y) => ({
    transform: `rotate(${angle}deg)`,
    transformOrigin: `${x}px ${y}px`,
  });
  return (
    <>
      <g style={tourner(-0.4 * soif, 54, 44)}>
        <path d="M54 46Q55 32 53 24" {...trait('#5a9e2f')} />
        <path d="M53 25Q34 26 29 10Q50 6 53 25Z" fill="#6fbf3a" style={tourner(-soif, 53, 25)} />
        <path d="M53 25Q54 6 74 6Q74 25 53 25Z" fill="#5fae30" style={tourner(soif, 53, 25)} />
      </g>
      <rect x="74" y="14" width="14" height="22" rx="4" fill={SOMBRE} />
      <path d="M78 36V48M84 36V48" {...trait(GRIS)} />
      <ellipse cx="60" cy="47" rx="34" ry="7" fill={mesure > 50 ? '#6b4024' : '#a9784f'} />
      <rect x="22" y="46" width="76" height="13" rx="5" fill={JAUNE} />
      <path d="M28 59H92L86 86A6 6 0 0 1 80 91H40A6 6 0 0 1 34 86Z" fill={JAUNE} />
      <path d="M76 59H92L86 86A6 6 0 0 1 80 91H72Z" fill={JAUNE_OMBRE} />
    </>
  );
}

function Distance({ mesure }) {
  const mur = 66 + 42 * partDe(mesure, { min: 0, max: 200 });
  return (
    <>
      <rect x="4" y="30" width="46" height="34" rx="7" fill={SOMBRE} />
      <circle cx="17" cy="47" r="8" {...trait(BLANC)} />
      <circle cx="37" cy="47" r="8" {...trait(BLANC)} />
      {suite(Math.ceil((mur - 59) / 8), (i) => (
        <Onde key={i} x={50 + 8 * i} y={47} rayon={7 + 2 * Math.min(i, 3)} couleur={BLEU_OMBRE} />
      ))}
      <g style={{ transform: `translate(${mur}px, 0)` }}>
        <rect y="16" width="10" height="62" rx="2" fill={GRIS} />
        <path d="M2 32L8 24M2 48L8 40M2 64L8 56" {...trait(GRIS_OMBRE, 3)} />
      </g>
    </>
  );
}

const TEINTES_PH = [
  [1.5, '#f0383c'],
  [5, '#ffd91a'],
  [7, '#6fbf3a'],
  [10, '#1f9bd8'],
  [13, '#7a3bc0'],
];
function Ph({ mesure }) {
  const ecart = ([ph]) => Math.abs(ph - mesure);
  const proche = TEINTES_PH.reduce((a, b) => (ecart(b) < ecart(a) ? b : a));
  return (
    <>
      <path d="M38 8H72V74A17 17 0 0 1 38 74Z" fill={GRIS} />
      <rect x="33" y="4" width="44" height="9" rx="4.5" fill={GRIS_OMBRE} />
      <path d="M42 34H68V74A13 13 0 0 1 42 74Z" fill={proche[1]} />
      <circle cx="51" cy="48" r="3.5" fill="#fff" opacity="0.6" />
      <circle cx="60" cy="62" r="4.5" fill="#fff" opacity="0.5" />
      <circle cx="52" cy="73" r="2.5" fill="#fff" opacity="0.5" />
      {TEINTES_PH.map((teinte, i) => (
        <rect
          key={teinte[0]}
          x="86"
          y={14 + 15 * i}
          width={teinte === proche ? 24 : 16}
          height="11"
          rx="3"
          fill={teinte[1]}
        />
      ))}
    </>
  );
}

// Un module dont le service n'est pas connu : une petite carte et sa puce.
const Inconnu = () => (
  <>
    <rect x="24" y="16" width="72" height="64" rx="9" fill={JAUNE} />
    <path d="M82 16h5a9 9 0 0 1 9 9v46a9 9 0 0 1-9 9h-5z" fill={JAUNE_OMBRE} />
    <path d="M48 32v-6M60 32v-6M72 32v-6M48 64v6M60 64v6M72 64v6" {...trait(GRIS_OMBRE)} />
    <rect x="42" y="32" width="36" height="32" rx="5" fill={SOMBRE} />
    <circle cx="50" cy="40" r="3" fill={BLANC} />
  </>
);

// repos : ce que montre un module dont la valeur n'est pas connue.
const DESSINS = {
  led: { Forme: Led, repos: [] },
  ruban: { Forme: Ruban, repos: suite(8, () => ETEINTE) },
  curseur: { Forme: Curseur, repos: 50 },
  rotatif: { Forme: Rotatif, repos: 0 },
  temperature: { Forme: Temperature, repos: 20 },
  humidite: { Forme: Humidite, repos: 50 },
  bouton: { Forme: Bouton, repos: 0 },
  lumiere: { Forme: Lumiere, repos: 50 },
  ligne: { Forme: Ligne, repos: 50 },
  servo: { Forme: Servo, repos: 90 },
  accelerometre: { Forme: Accelerometre, repos: [0, 0, 0] },
  relais: { Forme: Relais, repos: 0 },
  alimentation: { Forme: Alimentation, repos: 0 },
  vibreur: { Forme: Vibreur, repos: 0 },
  aimant: { Forme: Aimant, repos: 60 },
  sol: { Forme: Sol, repos: 100 },
  distance: { Forme: Distance, repos: 100 },
  ph: { Forme: Ph, repos: 7 },
  inconnu: { Forme: Inconnu, repos: 0 },
};

/** genre, mesure : de mesures.mjs. gris : le programme n'utilise pas ce module. */
export default function Dessin({ genre, mesure = null, texte, gris = false, className }) {
  const { Forme, repos } = DESSINS[genre];
  return (
    <svg className={className} viewBox="0 0 120 96" aria-hidden="true" focusable="false">
      <g className={gris ? `${styles.trace} ${styles.gris}` : styles.trace}>
        <Forme mesure={mesure ?? repos} texte={texte} />
      </g>
    </svg>
  );
}

import { useContext, useMemo, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { csvDesCourbes, nomDeColonne, nomDuCsv } from './csv.mjs';
import { DUREES, echelle, fenetre, polylignes } from './trace.mjs';
import { telechargerOctets } from '../telechargement.mjs';
import { OutilsOnglet } from '../disposition/PanneauBas.jsx';
import { BoutonIcone } from '../interface/Icone.jsx';
import { TEXTES } from '../textes/fr.mjs';

// One colour per curve of a figure, in this order.
export const COULEURS = ['#1d4ed8', '#c2410c', '#15171c', '#0f766e', '#7c3aed', '#916700'];

const virgule = (n) => String(n).replace('.', ',');

// A bound of the scale, with as many decimals as the gap between both needs.
function borne(n, ecart) {
  const decimales = Math.min(6, Math.max(0, Math.ceil(-Math.log10(ecart)) + 1));
  return virgule(Number(n.toFixed(decimales)));
}

function secondes(ms) {
  const s = ms / 1000;
  return virgule(s >= 10 ? Math.round(s) : Math.round(s * 10) / 10);
}

// The last finite value received up to a (NaN is a gap, not a value).
function derniere({ t, v }, a) {
  for (let i = t.length - 1; i >= 0; i--) {
    if (t[i] <= a && Number.isFinite(v[i])) return v[i];
  }
  return null;
}

// What the figures show of the window { de, a }. Series and graphs that only
// have values after a (arrived during a pause) are left out.
function dessiner(etat, { de, a }) {
  const figures = [];
  for (const g of etat.graphiques) {
    const series = g.series.filter((s) => s.t.length > 0 && s.t[0] <= a);
    if (series.length === 0) continue;
    const bornes = echelle(series, { de, a });
    figures.push({
      nom: g.nom,
      bornes: bornes && {
        min: borne(bornes.min, bornes.max - bornes.min),
        max: borne(bornes.max, bornes.max - bornes.min),
      },
      series: series.map((s, i) => ({
        nom: s.nom,
        colonne: nomDeColonne({ graphique: g.nom, serie: s.nom }),
        couleur: COULEURS[i % COULEURS.length],
        derniere: derniere(s, a),
        morceaux: bornes ? polylignes(s, { de, a, ...bornes }) : [],
      })),
    });
  }
  return figures;
}

// The name of a single series is left out when it repeats the figure's name
// (print("temp:", t)): the caption already says it.
function nomRepete(figure) {
  return figure.series.length === 1 && figure.series[0].nom === figure.nom;
}

function Figure({ figure, duree }) {
  const repete = nomRepete(figure);
  const nom = figure.nom || TEXTES.courbesSansNom;
  // The caption holds the name and the legend, on the left of the plot; aria-label keeps the figure named by its name alone.
  return (
    <figure className="courbes-figure" aria-label={nom}>
      <figcaption className="courbes-entete">
        <span className="courbes-nom">{nom}</span>
        <ul className="courbes-legende">
          {figure.series.map((s) => (
            <li key={s.nom}>
              <span className="courbes-puce" style={{ background: s.couleur }} />
              {!repete && <span className="courbes-serie-nom">{s.nom}</span>}
              <span className="courbes-serie-valeur">
                {s.derniere === null ? '' : virgule(s.derniere)}
              </span>
            </li>
          ))}
        </ul>
      </figcaption>
      <div className="courbes-bornes" aria-hidden="true">
        <span>{figure.bornes?.max}</span>
        <span>{figure.bornes?.min}</span>
      </div>
      <svg
        className="courbes-svg"
        viewBox="0 0 1000 100"
        preserveAspectRatio="none"
        role="img"
        aria-label={TEXTES.courbesDescription(figure.series.map((s) => s.colonne))}
      >
        <line
          x1="0"
          y1="50"
          x2="1000"
          y2="50"
          className="courbes-repere"
          vectorEffect="non-scaling-stroke"
        />
        {figure.series.map((s) =>
          s.morceaux.map((points, i) => (
            <polyline
              key={`${s.nom}-${i}`}
              points={points}
              fill="none"
              stroke={s.couleur}
              strokeWidth="2"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          )),
        )}
      </svg>
      <div className="courbes-temps" aria-hidden="true">
        {duree > 0 && (
          <>
            <span>{TEXTES.courbesIlYa(secondes(duree))}</span>
            <span>{TEXTES.courbesIlYa(secondes(duree / 2))}</span>
          </>
        )}
        <span className="courbes-temps-fin">{TEXTES.courbesFin}</span>
      </div>
    </figure>
  );
}

// The values the program printed, one figure per graph. The window ends at the
// last value received (no clock runs on its own), and stays where it was during
// a pause while the store goes on receiving. The duration and the pause
// ({ debut, fin }: the view frozen, or null) are kept by the caller: they
// outlive this tab, unmounted when the console is shown or the panel hidden.
export function Courbes({ courbes, nomProjet, duree, onDuree, pause, onPause }) {
  const version = useSyncExternalStore(courbes.abonner, () => courbes.version);
  const { etat } = courbes;
  const outils = useContext(OutilsOnglet);
  const derniereLigne = etat.lignes.at(-1);
  const vide = !derniereLigne;
  // Emptied since (Effacer, Essayer): the pause ends with what it froze.
  const enPause = !vide && pause !== null && pause.debut === etat.debut;
  const fin = enPause ? pause.fin : derniereLigne?.t;
  const vue = vide ? null : fenetre({ debut: etat.debut, fin, duree });
  // The store changes in place: its version stands for its content, frozen
  // during a pause.
  const cle = enPause ? null : version;
  const figures = useMemo(
    () => (vue ? dessiner(etat, vue) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [etat, cle, vue?.de, vue?.a],
  );

  function basculerPause() {
    onPause(enPause ? null : { debut: etat.debut, fin: derniereLigne.t });
  }

  function telecharger() {
    telechargerOctets({
      nom: nomDuCsv(nomProjet),
      octets: csvDesCourbes(etat),
      type: 'text/csv;charset=utf-8',
    });
  }

  function effacer() {
    onPause(null);
    courbes.vider();
  }

  // On the row of the tabs (PanneauBas): the plots keep the height.
  const barre = (
    <div className="courbes-barre">
      {!vide && (
        <div role="group" aria-label={TEXTES.courbesDuree} className="courbes-durees">
          {DUREES.map(({ id }) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === duree}
              className="courbes-duree"
              onClick={() => onDuree(id)}
            >
              {TEXTES.courbesDurees[id]}
            </button>
          ))}
        </div>
      )}
      <BoutonIcone
        icone={enPause ? 'reprendre' : 'pause'}
        nom={enPause ? TEXTES.courbesReprendre : TEXTES.courbesPause}
        disabled={vide}
        onClick={basculerPause}
      />
      <BoutonIcone
        icone="enregistrer"
        nom={TEXTES.courbesTelecharger}
        disabled={vide}
        onClick={telecharger}
      />
      {!vide && <BoutonIcone icone="effacer" nom={TEXTES.courbesEffacer} onClick={effacer} />}
    </div>
  );

  return (
    <div className="courbes">
      {outils ? createPortal(barre, outils) : barre}
      {enPause && <p className="courbes-note">{TEXTES.courbesNotePause}</p>}
      {etat.ignores && <p className="courbes-ignores">{TEXTES.courbesIgnores}</p>}
      {vide ? (
        <div className="courbes-vide">
          <div className="courbes-vide-contenu">
            <h2>{TEXTES.courbesVideTitre}</h2>
            <p>{TEXTES.courbesVideTexte}</p>
            <ul className="courbes-exemples">
              {TEXTES.courbesExemples.map(({ code, texte }) => (
                <li key={code}>
                  <code>{code}</code>
                  <span>{texte}</span>
                </li>
              ))}
            </ul>
            <p className="courbes-vide-autres">{TEXTES.courbesVideAutres}</p>
          </div>
        </div>
      ) : (
        <div className="courbes-figures">
          {figures.map((f) => (
            <Figure key={f.nom} figure={f} duree={vue.a - vue.de} />
          ))}
        </div>
      )}
      {!vide && !enPause && <p className="courbes-note">{TEXTES.courbesNote}</p>}
    </div>
  );
}

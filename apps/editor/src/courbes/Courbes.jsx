import { useContext, useMemo, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import './courbes.css';
import { csvDesCourbes } from '@steamicc/board-connection/courbes-csv';
import { figuresDesCourbes } from '@steamicc/board-connection/courbes-figures';
import { DUREES, fenetre } from '@steamicc/board-connection/courbes-trace';
import Figure from '@steamicc/docusaurus-steami/courbes/figure';
import { nomDeTelechargement } from '../projet/archive.mjs';
import { telechargerOctets } from '@steamicc/board-connection/telechargement';
import { OutilsOnglet } from '../disposition/PanneauBas.jsx';
import { BoutonIcone } from '../interface/Icone.jsx';
import { TEXTES } from '../textes/fr.mjs';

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
    () => (vue ? figuresDesCourbes(etat, vue) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [etat, cle, vue?.de, vue?.a],
  );

  function basculerPause() {
    onPause(enPause ? null : { debut: etat.debut, fin: derniereLigne.t });
  }

  function telecharger() {
    telechargerOctets({
      nom: nomDeTelechargement(`${nomProjet}-courbes`, 'csv'),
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
            <Figure key={f.nom} figure={f} />
          ))}
        </div>
      )}
      {!vide && !enPause && <p className="courbes-note">{TEXTES.courbesNote}</p>}
    </div>
  );
}

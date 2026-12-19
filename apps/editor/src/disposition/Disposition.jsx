import { useState, useSyncExternalStore } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { TAILLE_MAX, TAILLE_MIN } from './preferences.mjs';
import { TEXTES } from '../textes/fr.mjs';

const MIN = `${TAILLE_MIN}%`;
const MAX = `${TAILLE_MAX}%`;
// In pixels: the actions of the files next to their names, whole.
const GAUCHE = 260;

// In pixels: lines of text, whatever the screen. 3 lines of output, with a field
// of 6; or 8 with a field of one.
const CONSOLE = 276;
// 5 lines of code, with the buttons above and two messages below. Too much for a
// low window (as in style.css): 2 lines, and a message.
const EDITEUR = 286;
const EDITEUR_BAS = 201;
// Between wide side panels, the buttons go under the tabs: 2 lines of code and a
// message. 64 % is as much in a window 620px high, and leaves the console its
// field in a lower one.
const ETROIT = 560;
const EDITEUR_ETROIT = 290;
const EDITEUR_ETROIT_BAS = '64%';
const ASSEZ_HAUT = '(min-height: 700px)';
const abonner = (fn) => {
  const requete = window.matchMedia(ASSEZ_HAUT);
  requete.addEventListener('change', fn);
  return () => requete.removeEventListener('change', fn);
};
const assezHaut = () => window.matchMedia(ASSEZ_HAUT).matches;
const tailleConsole = () =>
  assezHaut() ? Math.max(CONSOLE, Math.round(window.innerHeight / 4)) : '45%';

function Poignee({ orientation }) {
  return (
    <Separator className={`poignee poignee-${orientation}`} aria-label={TEXTES.redimensionner} />
  );
}

// Panels remembered by size: only a drag or a key press on a separator counts,
// not the rescaling that follows hiding or showing a neighbour.
function memoriser(prefs, onTailles, ids) {
  return (layout, meta) => {
    if (!meta.isUserInteraction) return;
    const tailles = {};
    for (const id of ids) {
      if (id in layout) tailles[id] = Math.round(layout[id] * 10) / 10;
    }
    onTailles({ ...prefs.tailles, ...tailles });
  };
}

// A panel without room (places.mjs), over the code and under the header, whose
// buttons still work. A click beside it closes it. messages: what the board says,
// under the code otherwise.
function ParDessus({ panneau, contenu, messages, onFermer, ref }) {
  return (
    <div className="par-dessus">
      <div className="par-dessus-voile" onClick={onFermer} />
      <div className={`par-dessus-panneau par-dessus-${panneau}`} ref={ref} tabIndex={-1}>
        <div className="par-dessus-contenu">{contenu}</div>
        {messages}
      </div>
    </div>
  );
}

// places: see placer. refDessus: the panel over the code. agrandi: the bottom panel
// takes the room of the code and of the side panels. They are hidden by style.css, not
// unmounted: their sizes, and the history of the code, are there when they come back.
export function Disposition({
  prefs,
  places,
  agrandi,
  onTailles,
  onFermerDessus,
  refDessus,
  messages,
  gauche,
  centre,
  bas,
  droite,
}) {
  const haut = useSyncExternalStore(abonner, assezHaut);
  const [etroit, setEtroit] = useState(false);
  const minEditeur = etroit
    ? haut
      ? EDITEUR_ETROIT
      : EDITEUR_ETROIT_BAS
    : haut
      ? EDITEUR
      : EDITEUR_BAS;
  // A hidden side panel leaves a margin with a border instead: the centre must
  // not seem to run out of the window.
  const classes = ['disposition'];
  const aCote = { gauche: places.gauche === 'cote', droite: places.droite === 'cote' };
  if (!aCote.gauche) classes.push('sans-gauche');
  if (!aCote.droite) classes.push('sans-droite');
  if (agrandi) classes.push('bas-agrandi');
  const contenus = { gauche, droite };
  const dessus = Object.keys(contenus).find((panneau) => places[panneau] === 'dessus');
  return (
    <>
      {dessus && (
        <ParDessus
          key={dessus}
          panneau={dessus}
          contenu={contenus[dessus]}
          messages={messages}
          onFermer={onFermerDessus}
          ref={refDessus}
        />
      )}
      <Group
        orientation="horizontal"
        className={classes.join(' ')}
        inert={Boolean(dessus)}
        onLayoutChanged={memoriser(prefs, onTailles, ['gauche', 'droite'])}
      >
        {aCote.gauche && (
          <>
            <Panel
              id="gauche"
              className="panneau"
              defaultSize={`${prefs.tailles.gauche}%`}
              minSize={GAUCHE}
              maxSize={MAX}
            >
              {gauche}
            </Panel>
            <Poignee orientation="verticale" />
          </>
        )}
        <Panel
          id="centre"
          className="panneau panneau-centre"
          minSize="20%"
          onResize={({ inPixels }) => setEtroit(inPixels < ETROIT)}
        >
          <Group orientation="vertical" onLayoutChanged={memoriser(prefs, onTailles, ['bas'])}>
            <Panel
              id="editeur"
              className={etroit ? 'panneau panneau-etroit' : 'panneau'}
              minSize={minEditeur}
            >
              {centre}
            </Panel>
            {prefs.bas && (
              <>
                <Poignee orientation="horizontale" />
                <Panel
                  id="bas"
                  className="panneau"
                  defaultSize={
                    prefs.tailles.bas === null ? tailleConsole() : `${prefs.tailles.bas}%`
                  }
                  minSize={MIN}
                  maxSize={MAX}
                >
                  {bas}
                </Panel>
              </>
            )}
          </Group>
        </Panel>
        {aCote.droite && (
          <>
            <Poignee orientation="verticale" />
            <Panel
              id="droite"
              className="panneau"
              defaultSize={`${prefs.tailles.droite}%`}
              minSize={MIN}
              maxSize={MAX}
            >
              {droite}
            </Panel>
          </>
        )}
      </Group>
    </>
  );
}

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Group, Panel, Separator, usePanelRef } from 'react-resizable-panels';
import { TAILLE_MAX, TAILLE_MIN } from './preferences.mjs';
import { TEXTES } from '../textes/fr.mjs';

const MIN = `${TAILLE_MIN}%`;
const MAX = `${TAILLE_MAX}%`;
// In pixels: the names of its three tabs, whole.
const GAUCHE = 232;

// In pixels: lines of text, whatever the screen. 3 lines of output, with a field
// of 6; or 9 with a field of one.
const CONSOLE = 250;
// 5 lines of code, with the tabs above and two messages below. Too much for a
// low window (as in style.css): 2 lines, and a message.
const EDITEUR = 256;
const EDITEUR_BAS = 170;
const ASSEZ_HAUT = '(min-height: 700px)';
const abonner = (fn) => {
  const requete = window.matchMedia(ASSEZ_HAUT);
  requete.addEventListener('change', fn);
  return () => requete.removeEventListener('change', fn);
};
const assezHaut = () => window.matchMedia(ASSEZ_HAUT).matches;
const tailleConsole = () =>
  assezHaut() ? Math.max(CONSOLE, Math.round(window.innerHeight / 4)) : '45%';
// In presentation mode: what is around the lines of the output (the tabs, the input
// line), then 4 lines at the scale of the text.
const CONSOLE_PRESENTATION = 120;
const tailleConsolePresentation = (echelle) => Math.round(CONSOLE_PRESENTATION + 4 * 18 * echelle);
// The simulated board and its buttons, large enough for a finger.
const tailleSimulateur = () => (assezHaut() ? '52%' : '50%');
// The simulator on the right: the names of the sensors with their values.
const DROITE = 260;
// In presentation mode the simulator takes at most this share (in %): the code keeps 55 %.
const MAX_DROITE_PRESENTATION = 45;

function Poignee({ orientation }) {
  return (
    <Separator className={`poignee poignee-${orientation}`} aria-label={TEXTES.redimensionner} />
  );
}

// Panels remembered by size: only a drag or a key press on a separator counts,
// not the rescaling that follows hiding or showing a neighbour.
// noms: { id of the panel: its name in prefs.tailles }.
function memoriser(prefs, onTailles, noms) {
  return (layout, meta) => {
    if (!meta.isUserInteraction) return;
    const tailles = {};
    for (const [id, nom] of Object.entries(noms)) {
      if (id in layout) tailles[nom] = Math.round(layout[id] * 10) / 10;
    }
    onTailles({ ...prefs.tailles, ...tailles });
  };
}

// The left panel without room (places.mjs), over the code and under the header, whose
// buttons still work. A click beside it closes it. messages: what the board says,
// under the code otherwise.
function ParDessus({ contenu, messages, onFermer, ref }) {
  return (
    <div className="par-dessus">
      <div className="par-dessus-voile" onClick={onFermer} />
      <div className="par-dessus-panneau" ref={ref} tabIndex={-1}>
        <div className="par-dessus-contenu">{contenu}</div>
        {messages}
      </div>
    </div>
  );
}

// places: see placer. refDessus: the panel over the code. agrandi: the bottom panel
// takes the room of the code and of the side panels. They are hidden by style.css, not
// unmounted: their sizes, and the history of the code, are there when they come back.
// presentation, echelle: the presentation mode and its scale. droite: the simulator. ongletBas: the tab at the
// bottom: the simulator has a height of its own there.
export function Disposition({
  presentation,
  echelle,
  prefs,
  places,
  ongletBas,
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
  const classes = ['disposition'];
  const aCote = { gauche: places.gauche === 'cote', droite: places.droite === 'cote' };
  if (agrandi) classes.push('bas-agrandi');
  const dessus = places.gauche === 'dessus';
  const nomBas = ongletBas === 'simulateur' ? 'simulateur' : 'bas';
  const choisie = prefs.tailles[nomBas];
  const parDefaut =
    nomBas === 'simulateur'
      ? tailleSimulateur
      : presentation
        ? () => tailleConsolePresentation(echelle)
        : tailleConsole;
  const hauteurBas = choisie === null ? parDefaut() : `${choisie}%`;
  // defaultSize counts only when the panel comes.
  const panneauBas = usePanelRef();
  // A new mode also gives it its height back: a percentage kept across the taller or
  // shorter header would not be the same height.
  const nomVu = useRef({ nomBas, presentation, echelle });
  useEffect(() => {
    const vu = nomVu.current;
    if (vu.nomBas === nomBas && vu.presentation === presentation && vu.echelle === echelle) return;
    nomVu.current = { nomBas, presentation, echelle };
    panneauBas.current?.resize(hauteurBas);
  }, [nomBas, presentation, echelle, hauteurBas, panneauBas]);
  return (
    <>
      {dessus && (
        <ParDessus contenu={gauche} messages={messages} onFermer={onFermerDessus} ref={refDessus} />
      )}
      <Group
        orientation="horizontal"
        className={classes.join(' ')}
        inert={dessus}
        onLayoutChanged={memoriser(prefs, onTailles, { gauche: 'gauche', droite: 'droite' })}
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
        <Panel id="centre" className="panneau" minSize="20%">
          <Group
            orientation="vertical"
            onLayoutChanged={memoriser(prefs, onTailles, { bas: nomBas })}
          >
            <Panel id="editeur" className="panneau" minSize={haut ? EDITEUR : EDITEUR_BAS}>
              {centre}
            </Panel>
            {prefs.bas && (
              <>
                <Poignee orientation="horizontale" />
                <Panel
                  id="bas"
                  className="panneau"
                  panelRef={panneauBas}
                  defaultSize={hauteurBas}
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
              minSize={DROITE}
              maxSize={presentation ? `${MAX_DROITE_PRESENTATION}%` : MAX}
            >
              {droite}
            </Panel>
          </>
        )}
      </Group>
    </>
  );
}

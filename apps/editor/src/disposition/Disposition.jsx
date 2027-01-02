import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Group, Panel, Separator, useGroupRef, usePanelRef } from 'react-resizable-panels';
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
// In presentation mode: what does not grow with the text (the tabs, 1.5 times larger at
// every scale, the paddings and the borders), then 5 lines at the scale of the text:
// 4 of output and the input line.
const CONSOLE_PRESENTATION = 84;
const tailleConsolePresentation = (echelle) => Math.round(CONSOLE_PRESENTATION + 5 * 18 * echelle);
// The simulated board and its buttons, large enough for a finger.
const tailleSimulateur = () => (assezHaut() ? '52%' : '50%');
// The simulator on the right: the names of the sensors with their values.
const DROITE = 260;
// In presentation mode the simulator takes at most this share (in %): the code keeps 55 %.
const MAX_DROITE_PRESENTATION = 45;
// Meet WCAG 2.5.8 (24 px minimum) on fine pointers and 32 px on touchscreens
// while keeping a crisp 1 px divider visually.
const CIBLE_POIGNEE = { coarse: 32, fine: 24 };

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
// presentation, echelle: the presentation mode and its scale. droite: the simulator.
// ongletBas: the tab at the bottom: the simulator has a height of its own there.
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
  // shorter header would not be the same height. A mode seen before in this visit gets
  // the share it had when it was left (the header is the same again): its default in
  // pixels became a share once the page was drawn, and the page may have changed height
  // since (the notice closed), so the default would not be the height of before.
  const nomVu = useRef({ nomBas, presentation, echelle });
  const basDesModes = useRef(new Map());
  useEffect(() => {
    const vu = nomVu.current;
    if (vu.nomBas === nomBas && vu.presentation === presentation && vu.echelle === echelle) return;
    nomVu.current = { nomBas, presentation, echelle };
    const panneau = panneauBas.current;
    if (!panneau) return;
    let hauteur = hauteurBas;
    if (vu.presentation !== presentation) {
      // Not resized yet: still the share of the mode left.
      basDesModes.current.set(`${vu.presentation} ${vu.nomBas}`, panneau.getSize().asPercentage);
      const avant = basDesModes.current.get(`${presentation} ${nomBas}`);
      if (avant !== undefined) hauteur = `${avant}%`;
    }
    panneau.resize(hauteur);
  }, [nomBas, presentation, echelle, hauteurBas, panneauBas]);

  // The default height is in pixels, but the group keeps it as a share of its height
  // from its first layout. The fonts of the page (Inter, font-display: swap) may come
  // after it: the header, drawn until then with a fallback font, changes height, and so
  // does the group (252 px instead of 250 in CI). Once they are there, and the group has
  // measured itself again (two frames), a console still at its default gets it back.
  const defaut = useRef(null);
  useEffect(() => {
    defaut.current = choisie === null ? hauteurBas : null;
  });
  useEffect(() => {
    let fini = false;
    document.fonts?.ready.then(() =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!fini && defaut.current !== null) panneauBas.current?.resize(defaut.current);
        }),
      ),
    );
    return () => {
      fini = true;
    };
  }, [panneauBas]);

  // The widths of the mode entered. The group keeps one layout per set of panels, whatever
  // the mode, and gives it back over defaultSize: without this, the panels shown in one
  // mode would come back with the widths of the other.
  const groupe = useGroupRef();
  const largeurs = { centre: 100 };
  for (const id of ['gauche', 'droite']) {
    if (!aCote[id]) continue;
    largeurs[id] = prefs.tailles[id];
    largeurs.centre -= prefs.tailles[id];
  }
  const aImposer = useRef(null);
  // Once the group has the panels of the mode (it may count them a render later).
  const imposer = () => {
    const voulues = aImposer.current;
    const actuelles = groupe.current?.getLayout();
    if (!voulues || !actuelles) return;
    const ids = (layout) => Object.keys(layout).sort().join();
    if (ids(actuelles) !== ids(voulues)) return;
    aImposer.current = null;
    groupe.current.setLayout(voulues);
  };
  const modeVu = useRef(presentation);
  useEffect(() => {
    if (modeVu.current === presentation) return;
    modeVu.current = presentation;
    aImposer.current = largeurs;
    imposer();
  });
  return (
    <>
      {dessus && (
        <ParDessus contenu={gauche} messages={messages} onFermer={onFermerDessus} ref={refDessus} />
      )}
      <Group
        orientation="horizontal"
        className={classes.join(' ')}
        inert={dessus}
        groupRef={groupe}
        resizeTargetMinimumSize={CIBLE_POIGNEE}
        // After the group has done with its layout.
        onLayoutChange={() => queueMicrotask(imposer)}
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
            resizeTargetMinimumSize={CIBLE_POIGNEE}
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

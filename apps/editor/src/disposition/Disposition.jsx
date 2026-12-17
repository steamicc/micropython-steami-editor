import { Group, Panel, Separator } from 'react-resizable-panels';
import { TAILLE_MAX, TAILLE_MIN } from './preferences.mjs';
import { TEXTES } from '../textes/fr.mjs';

const MIN = `${TAILLE_MIN}%`;
const MAX = `${TAILLE_MAX}%`;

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
      if (id in layout) tailles[id] = Math.round(layout[id]);
    }
    onTailles({ ...prefs.tailles, ...tailles });
  };
}

export function Disposition({ prefs, onTailles, gauche, centre, bas, droite }) {
  return (
    <Group
      orientation="horizontal"
      className="disposition"
      onLayoutChanged={memoriser(prefs, onTailles, ['gauche', 'droite'])}
    >
      {prefs.gauche && (
        <>
          <Panel
            id="gauche"
            className="panneau"
            defaultSize={`${prefs.tailles.gauche}%`}
            minSize={MIN}
            maxSize={MAX}
          >
            {gauche}
          </Panel>
          <Poignee orientation="verticale" />
        </>
      )}
      <Panel id="centre" className="panneau" minSize="20%">
        <Group orientation="vertical" onLayoutChanged={memoriser(prefs, onTailles, ['bas'])}>
          <Panel id="editeur" className="panneau" minSize="20%">
            {centre}
          </Panel>
          {prefs.bas && (
            <>
              <Poignee orientation="horizontale" />
              <Panel
                id="bas"
                className="panneau"
                defaultSize={`${prefs.tailles.bas}%`}
                minSize={MIN}
                maxSize={MAX}
              >
                {bas}
              </Panel>
            </>
          )}
        </Group>
      </Panel>
      {prefs.droite && (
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
  );
}

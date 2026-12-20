// The motion of the simulated board, from the settings of the panel: its attitude (tangage,
// roulis, in degrees), a shake and a fall, each for DUREE_ACTION_MS after its button.
//
// Board frame: R to the right of the screen, T to its top edge (the USB connector), U out
// of the screen. Tangage > 0: the top edge goes down; roulis > 0: the right edge goes down.
// The frame of the ISM330DL is X = -T, Y = -R, Z = -U (steami/accelerometer.py): flat,
// screen up, it reads (0, 0, -1) g; screen down, (0, 0, 1) g.

export const DUREE_ACTION_MS = 1000;
// A shake: ±3 g along X and Y, its sign changing every PERIODE_SECOUSSE_MS.
const SECOUSSE_G = 3 / Math.SQRT2;
const PERIODE_SECOUSSE_MS = 50;
const SECOUSSE_DPS = 200;
// Without a change of the attitude for so long, the board does not turn any more.
const FENETRE_ROTATION_MS = 150;
// Two reads closer than this give no rate: those of the acceleration then of the rotation.
const ECART_MIN_MS = 10;

const RADIANS = Math.PI / 180;

// The acceleration, in g in the frame of the chip, of a board at rest with this attitude.
export function gravite(tangage, roulis) {
  const t = tangage * RADIANS;
  const r = roulis * RADIANS;
  return [Math.sin(t), Math.cos(t) * Math.sin(r), -Math.cos(t) * Math.cos(r)];
}

// reglage(nom): 'tangage', 'roulis', and 'secousse' and 'chute', the time of their last
// button; maintenant(): the time of the board, on the same clock as these buttons.
// mesurer() gives { acceleration: [x, y, z] in g, rotation: [x, y, z] in dps }, in the frame
// of the chip.
export function creerMouvement({ reglage, maintenant }) {
  let dernier = null; // { temps, tangage, roulis }: the last attitude seen
  let changement = -Infinity; // when it last changed
  let rotation = [0, 0, 0];

  function suivreRotation(temps, tangage, roulis) {
    if (!dernier) {
      dernier = { temps, tangage, roulis };
      return;
    }
    const dt = temps - dernier.temps;
    if (tangage !== dernier.tangage || roulis !== dernier.roulis) {
      if (dt < ECART_MIN_MS) return;
      const vitesse = (avant, apres) => ((apres - avant) * 1000) / dt;
      // Turning about R (tangage) or about T (roulis), seen on the axes of the chip.
      rotation = [-vitesse(dernier.roulis, roulis), vitesse(dernier.tangage, tangage), 0];
      dernier = { temps, tangage, roulis };
      changement = temps;
    } else if (temps - changement > FENETRE_ROTATION_MS) {
      rotation = [0, 0, 0];
      dernier = { temps, tangage, roulis };
    }
  }

  return {
    mesurer() {
      const temps = maintenant();
      const tangage = reglage('tangage');
      const roulis = reglage('roulis');
      suivreRotation(temps, tangage, roulis);
      const depuis = (action) => temps - reglage(action);
      const enCours = (action) => depuis(action) >= 0 && depuis(action) < DUREE_ACTION_MS;
      if (enCours('chute')) return { acceleration: [0, 0, 0], rotation: [0, 0, 0] };
      const acceleration = gravite(tangage, roulis);
      if (!enCours('secousse')) return { acceleration, rotation: [...rotation] };
      const signe = Math.floor(depuis('secousse') / PERIODE_SECOUSSE_MS) % 2 ? -1 : 1;
      return {
        acceleration: [
          acceleration[0] + signe * SECOUSSE_G,
          acceleration[1] + signe * SECOUSSE_G,
          acceleration[2],
        ],
        rotation: [rotation[0], rotation[1], signe * SECOUSSE_DPS],
      };
    },
  };
}

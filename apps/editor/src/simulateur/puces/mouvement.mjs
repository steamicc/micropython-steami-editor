// The motion of the simulated board, from the settings of the panel: its attitude (cap,
// tangage, roulis, in degrees), a magnet above its screen (aimant, µT), and actions that
// last a while after their button: a shake, a fall, and turning in every direction (for
// the calibrations of the compass).
//
// Board frame: R to the right of the screen, T to its top edge (the USB connector), U out
// of the screen. Cap: where T points, clockwise from the north, the board flat. Tangage > 0:
// the top edge goes down; roulis > 0: the right edge goes down. They apply in this order.
// - ISM330DL: X = -T, Y = -R, Z = -U (steami/accelerometer.py): flat, screen up, it reads
//   (0, 0, -1) g; screen down, (0, 0, 1) g.
// - LIS2MDL: x = R, y = T, z = -U (lis2mdl/device.py): flat, the top to the north, it reads
//   (0, H, V) with the field of the Earth, H to the north and V down.

export const DUREE_ACTION_MS = 1000;
export const DUREE_ROTATION_MS = 25000;
// The field of the Earth in France, in µT: horizontal to the north, and down.
export const CHAMP_TERRE = { horizontal: 20, vertical: 43 };
// A shake: ±3 g along X and Y, its sign changing every PERIODE_SECOUSSE_MS.
const SECOUSSE_G = 3 / Math.SQRT2;
const PERIODE_SECOUSSE_MS = 50;
const SECOUSSE_DPS = 200;
// Turning in every direction: one turn of cap in TOUR_CAP_MS, the screen down and up again
// in TOUR_TANGAGE_MS, a tilt to the sides in TOUR_ROULIS_MS.
const TOUR_CAP_MS = 4000;
const TOUR_TANGAGE_MS = 3000;
const TOUR_ROULIS_MS = 2300;
// Without a change of the attitude for so long, the board does not turn any more.
const FENETRE_ROTATION_MS = 150;
// Two reads closer than this give no rate: those of the acceleration then of the rotation.
const ECART_MIN_MS = 10;

const RADIANS = Math.PI / 180;
const ANGLES = ['cap', 'tangage', 'roulis'];

// The axes of the board, R, T and U, in the frame of the place: north, east, up.
export function axes({ cap, tangage, roulis }) {
  const [c, t, r] = [cap, tangage, roulis].map((a) => a * RADIANS);
  const T0 = [Math.cos(c), Math.sin(c), 0];
  const R0 = [-Math.sin(c), Math.cos(c), 0];
  const U0 = [0, 0, 1];
  const fois = (v, k) => v.map((x) => x * k);
  const plus = (a, b) => a.map((x, i) => x + b[i]);
  // The top edge goes down: about R.
  const T = plus(fois(T0, Math.cos(t)), fois(U0, -Math.sin(t)));
  const U1 = plus(fois(U0, Math.cos(t)), fois(T0, Math.sin(t)));
  // The right edge goes down: about T.
  const R = plus(fois(R0, Math.cos(r)), fois(U1, -Math.sin(r)));
  const U = plus(fois(U1, Math.cos(r)), fois(R0, Math.sin(r)));
  return { R, T, U };
}

const scalaire = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// The acceleration, in g in the frame of the ISM330DL, of a board at rest with this attitude.
export function gravite(attitude) {
  const { R, T, U } = axes(attitude);
  const haut = [0, 0, 1];
  return [-scalaire(T, haut), -scalaire(R, haut), -scalaire(U, haut)].map((v) => v + 0);
}

// The magnetic field, in µT in the frame of the LIS2MDL, with a magnet above the screen.
export function champ(attitude, aimant = 0) {
  const { R, T, U } = axes(attitude);
  const terre = [CHAMP_TERRE.horizontal, 0, -CHAMP_TERRE.vertical];
  return [scalaire(R, terre), scalaire(T, terre), aimant - scalaire(U, terre)].map((v) => v + 0);
}

// reglage(nom): cap, tangage, roulis, aimant, and secousse, chute and tourner, the time of
// their last button; maintenant(): the time of the board, on the same clock as these buttons.
export function creerMouvement({ reglage, maintenant }) {
  let dernier = null; // { temps, attitude }: the last attitude seen
  let changement = -Infinity; // when it last changed
  let rotation = [0, 0, 0];

  const depuis = (temps, action) => temps - reglage(action);
  const enCours = (temps, action, duree = DUREE_ACTION_MS) =>
    depuis(temps, action) >= 0 && depuis(temps, action) < duree;

  function attitudeA(temps) {
    if (!enCours(temps, 'tourner', DUREE_ROTATION_MS)) {
      return Object.fromEntries(ANGLES.map((a) => [a, reglage(a)]));
    }
    const t = depuis(temps, 'tourner');
    const onde = (periode) => Math.sin((2 * Math.PI * t) / periode);
    return {
      cap: (reglage('cap') + (360 * t) / TOUR_CAP_MS) % 360,
      tangage: 180 * onde(TOUR_TANGAGE_MS),
      roulis: 80 * onde(TOUR_ROULIS_MS),
    };
  }

  // The rates, in dps in the frame of the ISM330DL, from the changes of the attitude.
  function suivreRotation(temps, attitude) {
    if (!dernier) {
      dernier = { temps, attitude };
      return;
    }
    const dt = temps - dernier.temps;
    if (ANGLES.some((a) => attitude[a] !== dernier.attitude[a])) {
      if (dt < ECART_MIN_MS) return;
      const vitesse = (a) => {
        let ecart = attitude[a] - dernier.attitude[a];
        if (a === 'cap') ecart = ((ecart + 540) % 360) - 180;
        return (ecart * 1000) / dt;
      };
      // Turning about R (tangage), about T (roulis), clockwise seen from above (cap).
      rotation = [-vitesse('roulis'), vitesse('tangage'), vitesse('cap')].map((v) => v + 0);
      dernier = { temps, attitude };
      changement = temps;
    } else if (temps - changement > FENETRE_ROTATION_MS) {
      rotation = [0, 0, 0];
      dernier = { temps, attitude };
    }
  }

  return {
    // What the ISM330DL measures now: { acceleration: [x, y, z] in g, rotation: in dps }.
    mesurer() {
      const temps = maintenant();
      const attitude = attitudeA(temps);
      suivreRotation(temps, attitude);
      if (enCours(temps, 'chute')) return { acceleration: [0, 0, 0], rotation: [0, 0, 0] };
      const acceleration = gravite(attitude);
      if (!enCours(temps, 'secousse')) return { acceleration, rotation: [...rotation] };
      const signe = Math.floor(depuis(temps, 'secousse') / PERIODE_SECOUSSE_MS) % 2 ? -1 : 1;
      return {
        acceleration: [
          acceleration[0] + signe * SECOUSSE_G,
          acceleration[1] + signe * SECOUSSE_G,
          acceleration[2],
        ],
        rotation: [rotation[0], rotation[1], rotation[2] + signe * SECOUSSE_DPS],
      };
    },
    // What the LIS2MDL measures now: [x, y, z] in µT.
    champ: () => champ(attitudeA(maintenant()), reglage('aimant')),
  };
}

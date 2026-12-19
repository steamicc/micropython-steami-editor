// A small API file for the tests, in the format of steami-api-<version>.json.
const classe = (reste) => ({ init: [], methodes: {}, proprietes: [], constantes: [], ...reste });
const module = (reste) => ({
  source: 'lib',
  classes: {},
  instances: {},
  fonctions: {},
  constantes: [],
  ...reste,
});

export const fausseApi = (version = 'v0.0.0') => ({
  format: 1,
  version,
  modules: {
    steami: module({
      classes: {
        Distance: classe({ methodes: { begin: [], read: [], cm: [], set_mode: [['mode', null]] } }),
        Led: classe({
          methodes: { on: [['color', null]], off: [['color', 'None']] },
          constantes: ['RED', 'GREEN', 'BLUE'],
        }),
        Pad: classe({ init: [['pad', null]], methodes: { read: [] } }),
        Screen: classe({
          methodes: {
            title: [
              ['text', null],
              ['color', 'GRAY'],
            ],
            subtitle: [
              ['*lines', null],
              ['color', 'DARK', true],
            ],
            show: [],
          },
          proprietes: ['width'],
        }),
      },
      instances: {
        Steami: {
          init: null,
          methodes: { begin: [['release', 'None']] },
          proprietes: [],
          constantes: [],
        },
      },
      fonctions: {
        tone: [
          ['frequency', null],
          ['duration_ms', '0'],
        ],
      },
      constantes: ['PAD_P24'],
    }),
    steami_screen: module({ constantes: ['RED', 'WHITE'] }),
    random: module({
      source: 'micropython',
      fonctions: {
        randint: [
          ['a', null],
          ['b', null],
        ],
      },
    }),
  },
});

// With everything that types.mjs names.
export function fausseApiTypee() {
  const api = fausseApi();
  const { steami, steami_screen: ecran } = api.modules;
  const couleur = ['color', 'WHITE'];
  Object.assign(steami.classes.Screen.methodes, {
    text: [['text', null], ['at', "'CENTER'"], couleur],
    value: [['val', null], ['unit', 'None'], ['at', "'CENTER'"], couleur],
    face: [['expression', null], ['compact', 'False'], couleur],
    rect: [['x', null], couleur, ['fill', 'False']],
  });
  const nom = [['name', null]];
  const calibrer = { calibrate: [['save', 'False']] };
  Object.assign(steami.classes.Led.methodes, { toggle: [['color', null]] });
  Object.assign(steami.classes.Pad.methodes, { set_input: [['pullup', 'True']] });
  Object.assign(steami.classes, {
    Buttons: classe({
      methodes: { is_pressed: nom, was_pressed: nom, was_released: nom, get_presses: nom },
    }),
    Gesture: classe({
      methodes: { read: [], name: [['direction', null]] },
      constantes: ['DOWN', 'FAR', 'LEFT', 'NEAR', 'NONE', 'RIGHT', 'UP'],
    }),
    Compass: classe({ methodes: calibrer }),
    Magnetometer: classe({ methodes: calibrer }),
    Radio: classe({ methodes: { listen: [['on', 'True']] } }),
  });
  steami.constantes = ['PAD_P24', 'PAD_P25', 'PAD_P28', 'PAD_P29'];
  ecran.classes.Screen = steami.classes.Screen;
  ecran.constantes = 'BLACK BLUE DARK GRAY GREEN LIGHT RED WHITE YELLOW'.split(' ');
  return api;
}

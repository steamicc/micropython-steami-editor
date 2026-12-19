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

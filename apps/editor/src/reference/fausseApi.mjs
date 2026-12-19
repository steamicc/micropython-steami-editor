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

const textes = (noms) => noms.split(' ').map((nom) => [`'${nom}'`, null]);
const constantes = (module, noms) => noms.split(' ').map((nom) => [nom, module]);
const type = (valeurs, autres = []) => ({ valeurs, autres });
const PLACES = textes('CENTER N S E W NE NW SE SW');
const ecrire = (parametres, retour = ['None']) => ({ parametres, retour });
const donner = (...retour) => ({ retour });

// With the types, as the library gives them.
export function fausseApiTypee() {
  const api = fausseApi();
  const { steami, steami_screen: ecran, random } = api.modules;
  api.types = {
    ScreenColor: type(
      constantes('steami_screen', 'RED GREEN BLUE YELLOW WHITE LIGHT GRAY DARK BLACK'),
      ['tuple[int, int, int]', 'int'],
    ),
    LedColor: type(constantes('steami', 'Led.RED Led.GREEN Led.BLUE')),
    PadNumber: type(constantes('steami', 'PAD_P24 PAD_P25 PAD_P28 PAD_P29')),
    Position: type(PLACES, ['tuple[int, int]']),
    CardinalPosition: type(PLACES),
    Face: type(textes('happy sad surprised sleeping angry love skull'), ['bytes']),
    ButtonName: type(textes('A B MENU UP DOWN LEFT RIGHT')),
    GestureName: type(
      constantes(
        'steami',
        'Gesture.LEFT Gesture.RIGHT Gesture.UP Gesture.DOWN Gesture.NEAR Gesture.FAR Gesture.NONE',
      ),
    ),
    CompassDirection: type([["''", null], ...textes('N NE E SE S SW W NW')]),
    BoardOrientation: type([
      ...textes(
        'SCREEN_DOWN SCREEN_UP TOP_EDGE_DOWN BOTTOM_EDGE_DOWN RIGHT_EDGE_DOWN LEFT_EDGE_DOWN',
      ),
      ...textes('MOVING'),
      ["''", null],
    ]),
    Gain: type([], ['int']),
    Cercle: type([], ['Cercle', 'Gain']),
  };
  const couleur = ['color', 'WHITE'];
  const enCouleur = ecrire({ color: ['ScreenColor'] });
  Object.assign(steami.classes.Screen.methodes, {
    text: [['text', null], ['at', "'CENTER'"], couleur],
    value: [['val', null], ['unit', 'None'], ['at', "'CENTER'"], couleur],
    face: [['expression', null], ['compact', 'False'], couleur],
    rect: [['x', null], couleur, ['fill', 'False']],
  });
  steami.classes.Screen.proprietes = ['center', 'width'];
  steami.classes.Screen.types = {
    title: enCouleur,
    subtitle: enCouleur,
    text: ecrire({ text: ['str'], at: ['Position'], color: ['ScreenColor'] }),
    value: ecrire({ at: ['CardinalPosition'], color: ['ScreenColor'] }),
    face: ecrire({ expression: ['Face'], compact: ['bool'], color: ['ScreenColor'] }),
    rect: ecrire({ x: ['int'], color: ['ScreenColor'], fill: ['bool'] }),
    show: donner('None'),
    center: donner('tuple[int, int]'),
    width: donner('int'),
  };
  const nom = [['name', null]];
  const bouton = ecrire({ name: ['ButtonName'] }, ['bool']);
  const led = ecrire({ color: ['LedColor'] });
  Object.assign(steami.classes.Led.methodes, { toggle: [['color', null]] });
  steami.classes.Led.types = {
    on: led,
    off: ecrire({ color: ['LedColor', 'None'] }),
    toggle: led,
  };
  Object.assign(steami.classes.Pad.methodes, { set_input: [['pullup', 'True']] });
  steami.classes.Pad.types = {
    __init__: { parametres: { pad: ['PadNumber'] } },
    set_input: ecrire({ pullup: ['bool'] }),
    read: donner('int'),
  };
  steami.classes.Distance.types = { read: donner('int'), cm: donner('float') };
  Object.assign(steami.classes, {
    Accelerometer: classe({
      methodes: { read: [], orientation: [] },
      types: { read: donner('steami.Vector'), orientation: donner('BoardOrientation') },
    }),
    Buttons: classe({
      methodes: {
        is_pressed: nom,
        was_pressed: nom,
        was_released: nom,
        get_presses: nom,
        wait_for_press: [['timeout_ms', 'None']],
      },
      types: {
        is_pressed: bouton,
        was_pressed: bouton,
        was_released: bouton,
        get_presses: ecrire({ name: ['ButtonName'] }, ['int']),
        wait_for_press: ecrire({ timeout_ms: ['float', 'None'] }, ['ButtonName', 'None']),
      },
    }),
    Color: classe({ methodes: { rgb: [] }, types: { rgb: donner('tuple[int, int, int]') } }),
    Compass: classe({
      methodes: { calibrate: [['save', 'False']], direction: [] },
      types: { calibrate: ecrire({ save: ['bool'] }), direction: donner('CompassDirection') },
    }),
    Gesture: classe({
      methodes: { read: [], name: [['direction', null]] },
      constantes: ['DOWN', 'FAR', 'LEFT', 'NEAR', 'NONE', 'RIGHT', 'UP'],
      types: {
        read: donner('GestureName'),
        name: ecrire({ direction: ['GestureName'] }, ['str']),
      },
    }),
    Radio: classe({
      methodes: {
        listen: [['on', 'True']],
        devices: [],
        value: nom,
        gain: [],
        flou: [],
        rond: [],
        vue: [],
        liste: [],
        bouton: [],
        plusieurs: [],
        rien: [],
      },
      types: {
        listen: ecrire({ on: ['bool'] }),
        devices: donner('list[str]'),
        value: donner('int', 'str', 'None'),
        gain: donner('Gain'),
        flou: donner('Inconnu'),
        rond: donner('Cercle'),
        liste: donner('list[str]'),
        bouton: donner('ButtonName', 'None'),
        plusieurs: donner('int', 'str'),
        rien: donner('None'),
        vue: donner('steami.Vector', 'None'),
      },
    }),
    Vector: classe({
      proprietes: ['x', 'y', 'z'],
      types: { x: donner('float'), y: donner('float'), z: donner('float') },
    }),
  });
  steami.constantes = ['PAD_P24', 'PAD_P25', 'PAD_P28', 'PAD_P29'];
  steami.types = { tone: ecrire({ frequency: ['float'], duration_ms: ['int'] }) };
  ecran.classes.Screen = steami.classes.Screen;
  ecran.constantes = 'BLACK BLUE DARK GRAY GREEN LIGHT RED WHITE YELLOW'.split(' ');
  random.fonctions.choice = [['sequence', null]];
  return api;
}

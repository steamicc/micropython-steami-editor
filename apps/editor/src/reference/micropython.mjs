// The modules of MicroPython that the API file does not describe, in its format, with
// sentences in French: { phrases: { name: sentence } } next to the names that they describe.
//
// completerApi(api) -> api with them. One that the file describes is taken from the file.
//
// Read in the sources of the firmware of the board: extmod/asyncio and extmod/modbluetooth.c,
// and aioble of micropython-lib at the commit that the firmware pins. Left out: the streams of
// asyncio (no network on the board), and the pairing, L2CAP and HCI of bluetooth.
//
// parModule: its names are only offered after the dot, asyncio.sleep(), as the examples write
//   them: scan or stop alone say nothing.
// interne: what a function gives, not a module to import.
const BORNE = ['timeout_ms', 'None'];
const uuid = (delai) => [
  ['uuid', null],
  ['timeout_ms', delai],
];
const donner = (...retour) => ({ retour });
const classe = (reste) => ({ init: [], methodes: {}, proprietes: [], constantes: [], ...reste });
const module = (reste) => ({
  source: 'micropython',
  parModule: true,
  classes: {},
  instances: {},
  fonctions: {},
  constantes: [],
  ...reste,
});

const COROUTINE = [['coro', null]];

const asyncio = module({
  // The exceptions are never called: except asyncio.TimeoutError.
  constantes: ['TimeoutError', 'CancelledError'],
  fonctions: {
    run: COROUTINE,
    create_task: COROUTINE,
    sleep: [['t', null]],
    sleep_ms: [['t', null]],
    gather: [
      ['*aws', null],
      ['return_exceptions', 'False', true],
    ],
    wait_for: [
      ['aw', null],
      ['timeout', null],
    ],
    wait_for_ms: [
      ['aw', null],
      ['timeout', null],
    ],
    current_task: [],
    get_event_loop: [],
    new_event_loop: [],
  },
  classes: {
    Event: classe({
      methodes: { set: [], clear: [], is_set: [], wait: [] },
      types: { is_set: donner('bool') },
      phrases: {
        set: 'Signale l’événement : réveille les tâches qui l’attendent.',
        clear: 'Efface le signal.',
        is_set: 'Dit si l’événement est signalé.',
        wait: 'À écrire après await : attend le signal.',
      },
    }),
    Lock: classe({
      methodes: { acquire: [], release: [], locked: [] },
      types: { locked: donner('bool') },
      phrases: {
        acquire: 'À écrire après await : attend son tour, et prend le verrou.',
        release: 'Rend le verrou.',
        locked: 'Dit si le verrou est pris.',
      },
    }),
    ThreadSafeFlag: classe({ methodes: { set: [], clear: [], wait: [] } }),
  },
  types: {
    create_task: donner('asyncio.core.Task'),
    current_task: donner('asyncio.core.Task'),
    get_event_loop: donner('asyncio.core.Loop'),
    new_event_loop: donner('asyncio.core.Loop'),
    sleep: donner('None'),
    sleep_ms: donner('None'),
  },
  phrases: {
    run: 'Lance la tâche principale, et attend sa fin.',
    create_task: 'Lance une tâche en plus, sans attendre sa fin.',
    sleep: 'À écrire après await : attend des secondes, et laisse tourner les autres tâches.',
    sleep_ms:
      'À écrire après await : attend des millisecondes, et laisse tourner les autres tâches.',
    gather: 'À écrire après await : lance plusieurs tâches, et attend la fin de toutes.',
    wait_for: 'À écrire après await : attend une tâche, pas plus qu’un nombre de secondes.',
    wait_for_ms: 'À écrire après await : attend une tâche, pas plus qu’un nombre de millisecondes.',
    Event: 'Un signal qu’une tâche donne aux autres.',
    Lock: 'Un verrou : une seule tâche à la fois.',
    TimeoutError: 'L’erreur d’une attente trop longue.',
    CancelledError: 'L’erreur reçue par une tâche que l’on arrête.',
  },
});

const tache = module({
  interne: true,
  classes: {
    Task: classe({
      methodes: { cancel: [], done: [] },
      types: { done: donner('bool') },
      phrases: { cancel: 'Arrête la tâche.', done: 'Dit si la tâche est finie.' },
    }),
    Loop: classe({
      methodes: {
        create_task: COROUTINE,
        run_forever: [],
        run_until_complete: [['aw', null]],
        stop: [],
        close: [],
      },
      types: { create_task: donner('asyncio.core.Task') },
    }),
  },
});

const CARACTERISTIQUE = {
  read: [],
  write: [
    ['data', null],
    ['send_update', 'False'],
  ],
  written: [BORNE],
  notify: [
    ['connection', null],
    ['data', 'None'],
  ],
  indicate: [
    ['connection', null],
    ['data', 'None'],
    ['timeout_ms', '1000'],
  ],
};
const PHRASES_CARACTERISTIQUE = {
  read: 'Donne la valeur : des octets.',
  write: 'Change la valeur. send_update=True prévient les appareils abonnés.',
  written: 'À écrire après await : attend qu’un appareil écrive une valeur.',
  notify: 'Envoie la valeur à un appareil connecté.',
};

const aioble = module({
  constantes: ['ADDR_PUBLIC', 'ADDR_RANDOM', 'GattError', 'DeviceDisconnectedError'],
  fonctions: {
    scan: [
      ['duration_ms', null],
      ['interval_us', 'None'],
      ['window_us', 'None'],
      ['active', 'False'],
    ],
    advertise: [
      ['interval_us', null],
      ['adv_data', 'None'],
      ['resp_data', 'None'],
      ['connectable', 'True'],
      ['limited_disc', 'False'],
      ['br_edr', 'False'],
      ['name', 'None'],
      ['services', 'None'],
      ['appearance', '0'],
      ['manufacturer', 'None'],
      BORNE,
    ],
    register_services: [['*services', null]],
    config: [['*args', null]],
    stop: [],
  },
  classes: {
    Device: classe({
      init: [
        ['addr_type', null],
        ['addr', null],
      ],
      methodes: {
        connect: [
          ['timeout_ms', '10000'],
          ['scan_duration_ms', 'None'],
          ['min_conn_interval_us', 'None'],
          ['max_conn_interval_us', 'None'],
        ],
        addr_hex: [],
      },
      proprietes: ['addr', 'addr_type'],
      types: {
        connect: donner('aioble.device.DeviceConnection'),
        addr_hex: donner('str'),
        addr: donner('bytes'),
        addr_type: donner('int'),
      },
      phrases: {
        connect: 'À écrire après await : se connecte à l’appareil.',
        addr_hex: 'Donne l’adresse de l’appareil, en texte.',
      },
    }),
    Service: classe({ init: [['uuid', null]], proprietes: ['uuid', 'characteristics'] }),
    Characteristic: classe({
      init: [
        ['service', null],
        ['uuid', null],
        ['read', 'False'],
        ['write', 'False'],
        ['write_no_response', 'False'],
        ['notify', 'False'],
        ['indicate', 'False'],
        ['initial', 'None'],
        ['capture', 'False'],
      ],
      methodes: CARACTERISTIQUE,
      proprietes: ['uuid'],
      types: { read: donner('bytes') },
      phrases: PHRASES_CARACTERISTIQUE,
    }),
    BufferedCharacteristic: classe({
      init: [
        ['*args', null],
        ['max_len', '20', true],
        ['append', 'False', true],
      ],
      methodes: CARACTERISTIQUE,
      proprietes: ['uuid'],
      types: { read: donner('bytes') },
      phrases: PHRASES_CARACTERISTIQUE,
    }),
    Descriptor: classe({
      init: [
        ['characteristic', null],
        ['uuid', null],
        ['read', 'False'],
        ['write', 'False'],
        ['initial', 'None'],
      ],
      methodes: { read: [], write: CARACTERISTIQUE.write, written: [BORNE] },
      proprietes: ['uuid'],
    }),
  },
  types: {
    // Read by: async with aioble.scan(…) as scanner, then async for … in scanner.
    scan: donner('iter[aioble.central.ScanResult]'),
    advertise: donner('aioble.device.DeviceConnection'),
    register_services: donner('None'),
    stop: donner('None'),
  },
  phrases: {
    scan: 'Cherche les appareils autour. À écrire après async with.',
    advertise: 'À écrire après await : annonce la carte, et attend une connexion.',
    register_services: 'Met en service ce que la carte propose aux autres.',
    stop: 'Arrête le Bluetooth.',
    Device: 'Un appareil dont on connaît l’adresse.',
    Service: 'Un service Bluetooth proposé par la carte.',
    Characteristic: 'Une valeur d’un service, que les autres appareils lisent ou écrivent.',
    GattError: 'L’erreur d’une lecture ou d’une écriture refusée.',
    DeviceDisconnectedError: 'L’erreur d’un appareil déconnecté.',
  },
});

const resultats = module({
  interne: true,
  classes: {
    ScanResult: classe({
      methodes: { name: [], services: [], manufacturer: [['filter', 'None']] },
      proprietes: ['rssi', 'device', 'connectable', 'adv_data', 'resp_data'],
      types: {
        name: donner('str', 'None'),
        services: donner('iter[bluetooth.UUID]'),
        manufacturer: donner('iter[tuple[int, bytes]]'),
        rssi: donner('int'),
        device: donner('aioble.Device'),
        connectable: donner('bool'),
        adv_data: donner('bytes', 'None'),
        resp_data: donner('bytes', 'None'),
      },
      phrases: {
        name: 'Donne le nom que l’appareil annonce, ou None.',
        services: 'Donne les services que l’appareil annonce.',
        rssi: 'Force du signal reçu, en dBm : plus proche de 0, plus fort.',
        device: 'L’appareil : son adresse, et de quoi s’y connecter.',
      },
    }),
  },
});

const connexions = module({
  interne: true,
  classes: {
    DeviceConnection: classe({
      methodes: {
        service: uuid('2000'),
        services: [['uuid', 'None'], BORNE],
        disconnect: [['timeout_ms', '2000']],
        disconnected: [BORNE],
        is_connected: [],
        exchange_mtu: [
          ['mtu', 'None'],
          ['timeout_ms', '1000'],
        ],
        timeout: [['timeout_ms', null]],
      },
      proprietes: ['device', 'mtu'],
      types: {
        service: donner('aioble.client.ClientService', 'None'),
        services: donner('iter[aioble.client.ClientService]'),
        is_connected: donner('bool'),
        device: donner('aioble.Device'),
      },
      phrases: {
        service: 'À écrire après await : cherche un service de l’appareil, ou None.',
        disconnect: 'À écrire après await : coupe la connexion.',
        disconnected: 'À écrire après await : attend la fin de la connexion.',
        is_connected: 'Dit si l’appareil est toujours connecté.',
        device: 'L’appareil connecté.',
      },
    }),
  },
});

const clients = module({
  interne: true,
  classes: {
    ClientService: classe({
      methodes: { characteristic: uuid('2000'), characteristics: [['uuid', 'None'], BORNE] },
      proprietes: ['uuid', 'connection'],
      types: {
        characteristic: donner('aioble.client.ClientCharacteristic', 'None'),
        characteristics: donner('iter[aioble.client.ClientCharacteristic]'),
        connection: donner('aioble.device.DeviceConnection'),
      },
      phrases: {
        characteristic: 'À écrire après await : cherche une valeur du service, ou None.',
      },
    }),
    ClientCharacteristic: classe({
      methodes: {
        read: [['timeout_ms', '1000']],
        write: [
          ['data', null],
          ['response', 'None'],
          ['timeout_ms', '1000'],
        ],
        subscribe: [
          ['notify', 'True'],
          ['indicate', 'False'],
        ],
        notified: [BORNE],
        indicated: [BORNE],
      },
      proprietes: ['uuid', 'service', 'properties'],
      types: {
        read: donner('bytes'),
        notified: donner('bytes'),
        indicated: donner('bytes'),
        service: donner('aioble.client.ClientService'),
      },
      phrases: {
        read: 'À écrire après await : lit la valeur sur l’appareil. Donne des octets.',
        write: 'À écrire après await : écrit la valeur sur l’appareil.',
        subscribe: 'À écrire après await : demande à recevoir chaque nouvelle valeur.',
        notified: 'À écrire après await : attend une nouvelle valeur. Donne des octets.',
      },
    }),
  },
});

const bluetooth = module({
  constantes: ['FLAG_READ', 'FLAG_WRITE', 'FLAG_NOTIFY', 'FLAG_INDICATE', 'FLAG_WRITE_NO_RESPONSE'],
  classes: {
    UUID: classe({ init: [['value', null]] }),
    BLE: classe({
      methodes: {
        active: [['active', '...']],
        config: [['*param', null]],
        irq: [['handler', null]],
        gap_advertise: [
          ['interval_us', null],
          ['adv_data', 'None'],
          ['resp_data', 'None', true],
          ['connectable', 'True', true],
        ],
        gap_scan: [
          ['duration_ms', null],
          ['interval_us', '1280000'],
          ['window_us', '11250'],
          ['active', 'False'],
        ],
        gap_connect: [
          ['addr_type', null],
          ['addr', null],
          ['scan_duration_ms', '2000'],
        ],
        gap_disconnect: [['conn_handle', null]],
        gatts_register_services: [['services_definition', null]],
        gatts_read: [['value_handle', null]],
        gatts_write: [
          ['value_handle', null],
          ['data', null],
          ['send_update', 'False'],
        ],
        gatts_notify: [
          ['conn_handle', null],
          ['value_handle', null],
          ['data', 'None'],
        ],
        gatts_set_buffer: [
          ['value_handle', null],
          ['len', null],
          ['append', 'False'],
        ],
      },
      types: { active: donner('bool'), gatts_read: donner('bytes') },
      phrases: {
        active: 'Allume le Bluetooth avec True, l’éteint avec False.',
        config: 'Lit un réglage, par exemple l’adresse : config("mac").',
        irq: 'Choisit la fonction appelée à chaque événement Bluetooth.',
        gap_advertise: 'Annonce la carte aux appareils autour.',
        gap_scan: 'Cherche les appareils autour.',
      },
    }),
  },
  phrases: {
    BLE: 'Le Bluetooth de la carte, sans asyncio.',
    UUID: 'Le numéro d’un service ou d’une de ses valeurs.',
  },
});

const MODULES_EN_PLUS = {
  asyncio,
  'asyncio.core': tache,
  aioble,
  'aioble.central': resultats,
  'aioble.device': connexions,
  'aioble.client': clients,
  bluetooth,
};

export const completerApi = (api) => ({
  ...api,
  modules: { ...MODULES_EN_PLUS, ...api.modules },
});

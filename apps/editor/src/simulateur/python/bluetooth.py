# The bluetooth module of the simulated board, as that of the firmware (extmod/modbluetooth.c
# with NimBLE): advertising and scanning, between the boards of the tabs of the browser
# (puces/ble.mjs, air.mjs). The connections are not simulated yet: their functions raise.
from micropython import const
from uctypes import addressof

import steami_sim
from _carte import rappels, synchroniser

FLAG_BROADCAST = const(0x0001)
FLAG_READ = const(0x0002)
FLAG_WRITE_NO_RESPONSE = const(0x0004)
FLAG_WRITE = const(0x0008)
FLAG_NOTIFY = const(0x0010)
FLAG_INDICATE = const(0x0020)
FLAG_AUTHENTICATED_SIGNED_WRITE = const(0x0040)
FLAG_AUX_WRITE = const(0x0100)
FLAG_READ_ENCRYPTED = const(0x0200)
FLAG_READ_AUTHENTICATED = const(0x0400)
FLAG_READ_AUTHORIZED = const(0x0800)
FLAG_WRITE_ENCRYPTED = const(0x1000)
FLAG_WRITE_AUTHENTICATED = const(0x2000)
FLAG_WRITE_AUTHORIZED = const(0x4000)

# The number of the callback of the radio (NUMERO_RADIO of carte.mjs).
_NUMERO = const(999)
# An event: address type, address (6), advertising type, RSSI, length, data (31 at most).
_EVENEMENT = const(41)
_SCAN_RESULT = const(5)
_DEFAULT_GAP_NAME = b"MPY NIMBLE"
_MTU = const(23)
_RXBUF = const(128)


def _erreur(numero):
    if numero:
        raise OSError(numero)


class UUID:
    def __init__(self, valeur):
        if isinstance(valeur, UUID):
            self._octets = valeur._octets
        elif isinstance(valeur, int):
            if not 0 <= valeur <= 0xFFFFFFFF:
                raise ValueError("invalid UUID")
            self._octets = valeur.to_bytes(2 if valeur <= 0xFFFF else 4, "little")
        elif isinstance(valeur, str):
            chiffres = valeur.replace("-", "")
            if len(chiffres) != 32:
                raise ValueError("invalid UUID")
            self._octets = bytes(reversed(bytes.fromhex(chiffres)))
        else:
            octets = bytes(memoryview(valeur))
            if len(octets) not in (2, 4, 16):
                raise ValueError("invalid UUID")
            self._octets = octets

    def __bytes__(self):
        return self._octets

    def __len__(self):
        return len(self._octets)

    def __getitem__(self, i):
        return self._octets[i]

    def __eq__(self, autre):
        return isinstance(autre, UUID) and autre._octets == self._octets

    def __hash__(self):
        return hash(self._octets)

    def __repr__(self):
        if len(self._octets) == 16:
            h = bytes(reversed(self._octets)).hex()
            return "UUID('{}-{}-{}-{}-{}')".format(h[:8], h[8:12], h[12:16], h[16:20], h[20:])
        return "UUID({})".format(hex(int.from_bytes(self._octets, "little")))


def _connexion(nom):
    def non_simule(self, *args, **kwargs):
        from steami._simulateur import non_simule

        raise non_simule(nom)

    return non_simule


class BLE:
    # One radio: BLE() always gives the same object.
    _radio = None

    def __new__(cls, *args):
        if BLE._radio is None:
            BLE._radio = object.__new__(cls)
            BLE._radio._irq = None
            BLE._radio._adv = None
            BLE._radio._resp = None
            BLE._radio._nom = _DEFAULT_GAP_NAME
        return BLE._radio

    def __init__(self, *args):
        pass

    def active(self, *args):
        if args:
            steami_sim.ble_activer(bool(args[0]))
        return steami_sim.ble_actif()

    def config(self, *args, **kwargs):
        if not kwargs:
            if len(args) != 1:
                raise TypeError("must query one param")
            nom = args[0]
            if nom == "mac":
                adresse = bytearray(6)
                steami_sim.ble_adresse(addressof(adresse))
                return (1, bytes(adresse))
            if nom == "gap_name":
                return self._nom
            if nom == "mtu":
                return _MTU
            if nom == "rxbuf":
                return _RXBUF
            raise ValueError("unknown config param")
        if args:
            raise TypeError("can't specify pos and kw args")
        for nom, valeur in kwargs.items():
            if nom == "gap_name":
                self._nom = bytes(memoryview(valeur if not isinstance(valeur, str) else valeur.encode()))
            elif nom not in ("mtu", "rxbuf", "addr_mode", "bond", "mitm", "io", "le_secure"):
                raise ValueError("unknown config param")

    def irq(self, handler):
        if handler is not None and not callable(handler):
            raise ValueError("invalid handler")
        self._irq = handler
        if handler is None:
            rappels.pop(_NUMERO, None)
        else:
            rappels[_NUMERO] = self._evenement
        steami_sim.ble_irq(handler is not None)

    def _evenement(self):
        tampon = bytearray(_EVENEMENT)
        evenement = steami_sim.ble_lire(addressof(tampon))
        handler = self._irq
        if evenement < 0 or handler is None:
            return
        if evenement == _SCAN_RESULT:
            rssi = tampon[8] - 256 if tampon[8] > 127 else tampon[8]
            donnees = (
                tampon[0],
                memoryview(bytes(tampon[1:7])),
                tampon[7],
                rssi,
                memoryview(bytes(tampon[10 : 10 + tampon[9]])),
            )
        else:
            donnees = ()
        handler(evenement, donnees)

    def gap_advertise(self, interval_us=500000, adv_data=None, *, resp_data=None, connectable=True):
        synchroniser()
        if interval_us is None:
            _erreur(steami_sim.ble_annoncer(0, 0, -1, 0, -1, False))
            return
        intervalle = int(interval_us)
        # None keeps the data of the previous call.
        if adv_data is not None:
            self._adv = bytes(memoryview(adv_data))
        if resp_data is not None:
            self._resp = bytes(memoryview(resp_data))
        adv = self._adv or b""
        resp = self._resp
        a = bytearray(adv) if adv else bytearray(1)
        r = bytearray(resp) if resp else bytearray(1)
        _erreur(
            steami_sim.ble_annoncer(
                intervalle,
                addressof(a),
                len(adv),
                addressof(r),
                -1 if resp is None else len(resp),
                bool(connectable),
            )
        )

    def gap_scan(self, *args):
        synchroniser()
        if args and args[0] is None:
            _erreur(steami_sim.ble_arreter_scan())
            return
        duree, intervalle, fenetre, actif = 0, 1280000, 11250, False
        if len(args) > 0:
            duree = int(args[0])
        if len(args) > 1:
            intervalle = int(args[1])
        if len(args) > 2:
            fenetre = int(args[2])
        if len(args) > 3:
            actif = bool(args[3])
        if len(args) > 4:
            raise TypeError("function expected at most 5 arguments, got {}".format(len(args) + 1))
        _erreur(steami_sim.ble_scanner(duree, intervalle, fenetre, actif))


def _connexions():
    # The connections, in the list of src/simulateur/nonSimules.mjs: step 8b.
    from steami._simulateur import CONNEXIONS

    for nom in CONNEXIONS:
        setattr(BLE, nom, _connexion(nom))


_connexions()

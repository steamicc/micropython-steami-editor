# The bluetooth module of the simulated board, as that of the firmware (extmod/modbluetooth.c
# with NimBLE), between the boards of the tabs of the browser: advertising, scanning, and the
# connections (puces/ble.mjs, puces/gatt.mjs, air.mjs). Pairing and L2CAP are not simulated:
# their functions raise.
import struct

from micropython import const
from uctypes import addressof

import steami_sim
from _carte import dans_un_rappel, rappels, synchroniser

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
# An event, as ble_lire() of moteur.mjs writes it: 5 numbers, how many they are, the kind of
# its bytes, their length.
_FORMAT = "<5iBBH"
_TAILLE = const(24)
_UUID = const(2)
_SCAN_RESULT = const(5)
_READ_REQUEST = const(4)
_DEFAULT_GAP_NAME = b"MPY NIMBLE"
_NOM_MAX = const(31)
_SANS_CONNEXION = const(0xFFFF)
_ENODEV = const(19)
_EINVAL = const(22)
_SCAN_CONNEXION_MS = const(2000)


def _erreur(numero):
    if numero:
        raise OSError(numero)


def _octets(valeur):
    return bytes(memoryview(valeur.encode() if isinstance(valeur, str) else valeur))


def _place(octets):
    # The address of these bytes: a copy that has one even when it is empty, to keep during
    # the call.
    copie = bytearray(octets) if octets else bytearray(1)
    return copie, addressof(copie)


def _uuid(valeur, quoi):
    if not isinstance(valeur, UUID):
        raise ValueError("invalid {} UUID".format(quoi))
    return valeur._octets


def _filtre(uuid):
    # An UUID to look for, or None: (its bytes, its length), -1 without one.
    if uuid is None:
        return b"", -1
    if not isinstance(uuid, UUID):
        raise TypeError("UUID")
    return uuid._octets, len(uuid._octets)


def _lus(taille):
    # The bytes that the last call left (ble_octets() of moteur.mjs).
    tampon, adresse = _place(bytes(taille))
    steami_sim.ble_octets(adresse)
    return bytes(tampon) if taille else b""


def _entier(resultat):
    # What a handler returns, as the stack reads it: 0 for None.
    return int(resultat) if isinstance(resultat, (int, bool)) else 0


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
            self._nommer()
        return steami_sim.ble_actif()

    def config(self, *args, **kwargs):
        if not kwargs:
            if len(args) != 1:
                raise TypeError("must query one param")
            nom = args[0]
            if nom in ("mac", "mtu") and not steami_sim.ble_actif():
                raise OSError(_ENODEV)
            if nom == "mac":
                adresse = bytearray(6)
                steami_sim.ble_adresse(addressof(adresse))
                return (1, bytes(adresse))
            if nom == "gap_name":
                return self._nom
            if nom == "mtu":
                return steami_sim.ble_mtu()
            raise ValueError("unknown config param")
        if args:
            raise TypeError("can't specify pos and kw args")
        for nom, valeur in kwargs.items():
            if nom == "gap_name":
                octets = _octets(valeur)
                if len(octets) > _NOM_MAX:
                    raise OSError(_EINVAL)
                self._nom = octets
                self._nommer()
            elif nom == "mtu":
                if not steami_sim.ble_actif():
                    raise OSError(_ENODEV)
                _erreur(steami_sim.ble_regler_mtu(int(valeur)))
            elif nom not in ("addr_mode", "bond", "mitm", "io", "le_secure"):
                raise ValueError("unknown config param")

    def _nommer(self):
        copie, adresse = _place(self._nom)
        steami_sim.ble_nommer(adresse, len(self._nom))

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
        tampon = bytearray(_TAILLE)
        evenement = steami_sim.ble_lire(addressof(tampon))
        if evenement < 0:
            return
        *nombres, combien, genre, taille = struct.unpack(_FORMAT, tampon)
        contenu = _lus(taille)
        if evenement == _SCAN_RESULT:
            type_adresse, type_annonce, rssi = nombres[:3]
            donnees = (
                type_adresse,
                memoryview(contenu[:6]),
                type_annonce,
                rssi,
                memoryview(contenu[6:]),
            )
        else:
            donnees = tuple(nombres[:combien])
            if genre == _UUID:
                donnees += (UUID(contenu),)
            elif genre:
                donnees += (memoryview(contenu),)
        steami_sim.ble_repondre(self._appeler(evenement, donnees))

    def _appeler(self, evenement, donnees):
        # The handler, inside the stack: what it raises is printed, and it is not called again.
        if self._irq is None:
            return 0
        dans_un_rappel[0] += 1
        try:
            return _entier(self._irq(evenement, donnees))
        except BaseException as erreur:
            import sys

            print("Unhandled exception in IRQ callback handler")
            sys.print_exception(erreur)
            self.irq(None)
            return 0
        finally:
            dans_un_rappel[0] -= 1

    def _lire_pour(self, handle):
        # The stack reads a value to send it: it asks the handler too, for no connection.
        if not steami_sim.ble_demandee(handle):
            return 0
        return self._appeler(_READ_REQUEST, (_SANS_CONNEXION, handle))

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
            self._finir_scan()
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

    def _finir_scan(self):
        # The end of a scan that the program stops is told in the call itself.
        while steami_sim.ble_scan_fini():
            self._evenement()

    # --- The connections --------------------------------------------------------------

    def gap_connect(self, *args):
        synchroniser()
        if len(args) == 1:
            if args[0] is not None:
                raise TypeError("invalid addr")
            _erreur(steami_sim.ble_annuler_connexion())
            return
        if not 2 <= len(args) <= 5:
            raise TypeError("function expected 2 to 6 arguments, got {}".format(len(args) + 1))
        type_adresse = int(args[0])
        adresse = _octets(args[1])
        if len(adresse) != 6:
            raise ValueError("invalid addr")
        duree = _SCAN_CONNEXION_MS
        if len(args) > 2 and args[2] is not None:
            duree = int(args[2])
        # The interval of the connection (args 3 and 4) changes nothing here.
        copie, ou = _place(adresse)
        numero = steami_sim.ble_connecter(type_adresse, ou, duree)
        self._finir_scan()  # a connect stops the scan that runs
        _erreur(numero)

    def gap_disconnect(self, conn_handle):
        self._activee()
        numero = steami_sim.ble_deconnecter(int(conn_handle))
        if numero == 107:  # ENOTCONN
            return False
        _erreur(numero)
        return True

    def _activee(self):
        # The board looks at the radio at each call: a loop without a wait goes on too.
        synchroniser()
        if not steami_sim.ble_actif():
            raise OSError(_ENODEV)

    # --- The server -------------------------------------------------------------------

    def gatts_register_services(self, services):
        # Every check first: the board makes them as it goes, but nothing stays of a failure.
        definitions = []
        for service in services:
            uuid, caracteristiques = service
            uuid = _uuid(uuid, "service")
            suite = []
            for caracteristique in caracteristiques:
                if not 2 <= len(caracteristique) <= 3:
                    raise ValueError("invalid characteristic tuple")
                descripteurs = caracteristique[2] if len(caracteristique) == 3 else ()
                suite.append(
                    (
                        _uuid(caracteristique[0], "characteristic"),
                        int(caracteristique[1]),
                        [(_uuid(d, "descriptor"), int(droits)) for d, droits in descripteurs],
                    )
                )
            definitions.append((uuid, suite))
        synchroniser()
        _erreur(steami_sim.ble_inscrire())
        poignees = []
        for uuid, caracteristiques in definitions:
            copie, ou = _place(uuid)
            _erreur(steami_sim.ble_service(ou, len(uuid)))
            siennes = []
            for uuid, droits, descripteurs in caracteristiques:
                copie, ou = _place(uuid)
                siennes.append(steami_sim.ble_caracteristique(ou, len(uuid), droits))
                for uuid, droits in descripteurs:
                    copie, ou = _place(uuid)
                    siennes.append(steami_sim.ble_descripteur(ou, len(uuid), droits))
            poignees.append(tuple(siennes))
        return tuple(poignees)

    def gatts_read(self, value_handle):
        synchroniser()
        if not steami_sim.ble_actif():
            return b""
        return _lus(steami_sim.ble_lire_valeur(int(value_handle)))

    def gatts_write(self, value_handle, data, send_update=False):
        octets = _octets(data)
        handle = int(value_handle)
        self._activee()
        copie, ou = _place(octets)
        _erreur(steami_sim.ble_ecrire_valeur(handle, ou, len(octets)))
        if send_update:
            steami_sim.ble_changer(handle)
            while steami_sim.ble_a_prevenir(handle):
                steami_sim.ble_prevenir(handle, self._lire_pour(handle) != 0)
        return len(octets)

    def _notifier(self, conn_handle, value_handle, data, indiquer):
        conn, handle = int(conn_handle), int(value_handle)
        octets = None if data is None else _octets(data)
        self._activee()
        if octets is None and self._lire_pour(handle):
            raise OSError(-9)  # BLE_HS_EAPP: the handler refused
        copie, ou = _place(octets)
        taille = -1 if octets is None else len(octets)
        _erreur(steami_sim.ble_notifier(conn, handle, ou, taille, indiquer))

    def gatts_notify(self, conn_handle, value_handle, data=None):
        self._notifier(conn_handle, value_handle, data, False)

    def gatts_indicate(self, conn_handle, value_handle, data=None):
        self._notifier(conn_handle, value_handle, data, True)

    def gatts_set_buffer(self, value_handle, len, append=False):
        self._activee()
        _erreur(steami_sim.ble_regler_tampon(int(value_handle), int(len), bool(append)))

    # --- The client -------------------------------------------------------------------

    def gattc_discover_services(self, conn_handle, uuid=None):
        octets, taille = _filtre(uuid)
        self._activee()
        copie, ou = _place(octets)
        _erreur(steami_sim.ble_chercher_services(int(conn_handle), ou, taille))

    def gattc_discover_characteristics(self, conn_handle, start_handle, end_handle, uuid=None):
        octets, taille = _filtre(uuid)
        self._activee()
        copie, ou = _place(octets)
        _erreur(
            steami_sim.ble_chercher_caracteristiques(
                int(conn_handle), int(start_handle), int(end_handle), ou, taille
            )
        )

    def gattc_discover_descriptors(self, conn_handle, start_handle, end_handle):
        self._activee()
        _erreur(
            steami_sim.ble_chercher_descripteurs(
                int(conn_handle), int(start_handle), int(end_handle)
            )
        )

    def gattc_read(self, conn_handle, value_handle):
        self._activee()
        _erreur(steami_sim.ble_lire_distant(int(conn_handle), int(value_handle)))

    def gattc_write(self, conn_handle, value_handle, data, mode=0):
        octets = _octets(data)
        self._activee()
        copie, ou = _place(octets)
        _erreur(
            steami_sim.ble_ecrire_distant(
                int(conn_handle), int(value_handle), ou, len(octets), int(mode)
            )
        )

    def gattc_exchange_mtu(self, conn_handle):
        self._activee()
        _erreur(steami_sim.ble_echanger_mtu(int(conn_handle)))


def _connexions():
    # What is not simulated, in the list of src/simulateur/nonSimules.mjs.
    from steami._simulateur import CONNEXIONS

    for nom in CONNEXIONS:
        setattr(BLE, nom, _connexion(nom))


_connexions()

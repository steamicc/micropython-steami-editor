# The machine module of the simulated board, as that of the firmware (stm32).
import steami_sim
from uctypes import addressof

from _carte import attendre, entier, rappels, synchroniser

_ENODEV = 19

# --- Not simulated yet ---


class _NonSimule:
    def __init__(self, nom):
        self._nom = nom

    def __call__(self, *args, **kwargs):
        from steami._simulateur import non_simule

        raise non_simule(self._nom)

    def __getitem__(self, i):
        self()

    def __setitem__(self, i, v):
        self()


PWM = _NonSimule("PWM")
ADC = _NonSimule("ADC")
UART = _NonSimule("UART")
RTC = _NonSimule("RTC")
WDT = _NonSimule("WDT")
I2S = _NonSimule("I2S")
I2CTarget = _NonSimule("I2CTarget")
bitstream = _NonSimule("bitstream")
dht_readinto = _NonSimule("dht_readinto")
mem8 = _NonSimule("mem8")
mem16 = _NonSimule("mem16")
mem32 = _NonSimule("mem32")

# --- Arguments: the errors of the board ---


def _au_plus(attendus, recus):
    if recus > attendus:
        raise TypeError("function expected at most {} arguments, got {}".format(attendus, recus))


def _octets(buf):
    # bytes(5) and bytes([1]) would be accepted.
    memoryview(buf)
    return bytes(buf)


# --- Pins ---


class _Noms:
    # Pin.board.P0, Pin.cpu.A7
    def __getattr__(self, nom):
        return Pin(nom)


class Pin:
    IN = 0
    OUT = 1
    OPEN_DRAIN = 17
    ALT = 2
    ALT_OPEN_DRAIN = 18
    ANALOG = 3
    OUT_PP = 1
    OUT_OD = 17
    AF_PP = 2
    AF_OD = 18
    PULL_NONE = 0
    PULL_UP = 1
    PULL_DOWN = 2
    IRQ_RISING = 0x10110000
    IRQ_FALLING = 0x10210000

    board = _Noms()
    cpu = _Noms()

    _toutes = {}

    def __new__(cls, id, *args, **kwargs):
        # One object for each pin, whatever its name.
        if isinstance(id, Pin):
            return id
        numero = steami_sim.broche(id) if isinstance(id, str) else -1
        if numero < 0:
            raise ValueError("Pin({}) doesn't exist".format(id))
        pin = cls._toutes.get(numero)
        if pin is None:
            pin = cls._toutes[numero] = object.__new__(cls)
            pin._numero = numero
        return pin

    def __init__(self, id, mode=None, pull=None, af=-1, *, value=None, alt=-1):
        if mode is not None:
            self.init(mode, pull, value=value)

    def init(self, mode, pull=None, af=-1, *, value=None, alt=-1):
        if entier(mode) not in (0, 1, 2, 3, 17, 18):
            raise ValueError("invalid pin mode: {}".format(mode))
        pull = 0 if pull is None else entier(pull)
        if pull not in (0, 1, 2):
            raise ValueError("invalid pin pull: {}".format(pull))
        if value is not None:
            steami_sim.ecrire_broche(self._numero, bool(value))
        steami_sim.configurer(self._numero, mode, pull)

    def value(self, *args):
        _au_plus(2, 1 + len(args))
        synchroniser()
        if not args:
            return steami_sim.lire_broche(self._numero)
        steami_sim.ecrire_broche(self._numero, bool(args[0]))

    def __call__(self, *args):
        _au_plus(1, len(args))
        return self.value(*args)

    def on(self):
        self.value(1)

    def off(self):
        self.value(0)

    high = on
    low = off

    def irq(self, handler=None, trigger=IRQ_FALLING | IRQ_RISING, hard=False):
        synchroniser()  # what came before does not call the new handler
        fronts = 0
        if handler is not None:
            fronts = (trigger >> 20 & 1) | (trigger >> 21 & 1) << 1
        ligne = steami_sim.ecouter(self._numero, fronts)
        if ligne < 0:
            prise = steami_sim.nom_broche(-1 - ligne)
            raise OSError("IRQ resource already taken by Pin('{}')".format(prise))

        def appeler():
            try:
                handler(self)
            except BaseException as erreur:
                import sys

                # A hard handler that fails is not called again.
                if hard:
                    print("uncaught exception in ExtInt interrupt handler line", ligne)
                    self.irq(None)
                sys.print_exception(erreur)

        rappels[ligne] = appeler

    def name(self):
        return steami_sim.nom_broche(self._numero)

    def mode(self):
        return steami_sim.mode_broche(self._numero)

    def pull(self):
        return steami_sim.tirage_broche(self._numero)

    def __repr__(self):
        modes = {0: "IN", 1: "OUT", 2: "ALT", 3: "ANALOG", 17: "OPEN_DRAIN", 18: "ALT_OPEN_DRAIN"}
        pull = ("", ", pull=Pin.PULL_UP", ", pull=Pin.PULL_DOWN")[self.pull()]
        return "Pin(Pin.cpu.{}, mode=Pin.{}{})".format(self.name(), modes[self.mode()], pull)


class Signal:
    def __init__(self, pin, *args, invert=False, **kwargs):
        self._pin = pin if isinstance(pin, Pin) else Pin(pin, *args, **kwargs)
        self._inverse = bool(invert)

    def value(self, *args):
        if not args:
            return self._pin.value() ^ self._inverse
        self._pin.value(bool(args[0]) ^ self._inverse)

    def __call__(self, *args):
        return self.value(*args)

    def on(self):
        self.value(1)

    def off(self):
        self.value(0)


# --- Buses ---


def _port(genre, id, ports):
    if id not in ports:
        raise ValueError("{}({}) doesn't exist".format(genre, id))
    return ports[id]


class I2C:
    def __init__(self, id, **kwargs):
        self._bus = _port(
            "I2C", id, {1: "I2CINT", "I2CINT": "I2CINT", 3: "I2CEXT", "I2CEXT": "I2CEXT"}
        )

    def init(self, **kwargs):
        pass

    def deinit(self):
        pass

    def scan(self):
        synchroniser()
        return [a for a in range(0x08, 0x78) if steami_sim.i2c_repond(self._bus, a)]

    def writeto(self, addr, buf, stop=True):
        buf = _octets(buf)
        synchroniser()
        if not steami_sim.i2c_ecrire(self._bus, entier(addr), addressof(buf), len(buf)):
            raise OSError(_ENODEV)
        return len(buf)

    def writevto(self, addr, vector, stop=True):
        return self.writeto(addr, b"".join(vector))

    def readfrom_into(self, addr, buf, stop=True):
        synchroniser()
        if not steami_sim.i2c_lire(self._bus, entier(addr), addressof(buf), len(_octets(buf))):
            raise OSError(_ENODEV)

    def readfrom(self, addr, nbytes, stop=True):
        buf = bytearray(nbytes)
        self.readfrom_into(addr, buf)
        return bytes(buf)

    def writeto_mem(self, addr, memaddr, buf, *, addrsize=8):
        self.writeto(addr, memaddr.to_bytes(addrsize // 8, "big") + _octets(buf))

    def readfrom_mem_into(self, addr, memaddr, buf, *, addrsize=8):
        self.writeto(addr, memaddr.to_bytes(addrsize // 8, "big"))
        self.readfrom_into(addr, buf)

    def readfrom_mem(self, addr, memaddr, nbytes, *, addrsize=8):
        buf = bytearray(nbytes)
        self.readfrom_mem_into(addr, memaddr, buf, addrsize=addrsize)
        return bytes(buf)


class SoftI2C(I2C):
    # On any pins: nothing is wired to them, except those of the internal bus.
    def __init__(self, scl, sda, *, freq=400000, timeout=50000):
        interne = scl is Pin("I2C_INT_SCL") and sda is Pin("I2C_INT_SDA")
        I2C.__init__(self, "I2CINT" if interne else "I2CEXT")


class SPI:
    # The screen does not go through the bus (show_rows() of its driver), and nothing
    # else is wired: what is written is lost, and zeros are read.
    MASTER = CONTROLLER = 0
    MSB = 0
    LSB = 128

    def __init__(self, id, *args, **kwargs):
        _port("SPI", id, {1: 1, "SPIINT": 1, 2: 2, "SPIEXT": 2})

    def init(self, *args, **kwargs):
        pass

    def deinit(self):
        pass

    def write(self, buf):
        len(buf)

    def read(self, nbytes, write=0):
        return bytes(nbytes)

    def readinto(self, buf, write=0):
        for i in range(len(buf)):
            buf[i] = 0

    def write_readinto(self, write_buf, read_buf):
        self.readinto(read_buf)


class SoftSPI(SPI):
    def __init__(self, *args, **kwargs):
        pass


# --- Timers ---


class Timer:
    ONE_SHOT = 1
    PERIODIC = 2

    _dernier = 1000

    def __init__(self, id=-1, **kwargs):
        if id != -1:
            raise ValueError("Timer doesn't exist")
        Timer._dernier += 1
        self._numero = Timer._dernier
        self._mode = Timer.PERIODIC
        self._periode = 1000
        self._rappel = None
        if kwargs:
            self.init(**kwargs)

    def init(
        self, *, mode=PERIODIC, callback=False, period=-1, tick_hz=1000, freq=None, hard=False
    ):
        self.deinit()
        self._mode = mode
        if freq is not None:
            self._periode = int(1000 / freq)
        elif period != -1:
            self._periode = entier(period) * 1000 // entier(tick_hz)
        self._periode = max(1, self._periode)
        if self._periode >= 0x40000000:
            raise ValueError("period too large")
        if callback is not False:
            self._rappel = callback
        self._dur = hard
        if self._rappel is not None:
            rappels[self._numero] = self._appeler
            steami_sim.armer(self._numero, self._periode, mode == Timer.ONE_SHOT)

    def deinit(self):
        steami_sim.desarmer(self._numero)
        rappels.pop(self._numero, None)

    def _appeler(self):
        if self._mode == Timer.ONE_SHOT:
            rappels.pop(self._numero, None)
        try:
            self._rappel(self)
        except BaseException as erreur:
            import sys

            # A hard callback that fails is not called again.
            if self._dur:
                print("Uncaught exception in IRQ callback handler")
                self.deinit()
            sys.print_exception(erreur)

    def __repr__(self):
        mode = "ONE_SHOT" if self._mode == Timer.ONE_SHOT else "PERIODIC"
        return "Timer(mode={}, period={})".format(mode, self._periode)


# --- The board ---

SOFT_RESET = 0
PWRON_RESET = 1
HARD_RESET = 2
WDT_RESET = 3
DEEPSLEEP_RESET = 4


def reset():
    steami_sim.redemarrer()


def soft_reset():
    raise SystemExit


def reset_cause():
    return SOFT_RESET


def unique_id():
    return b"STeaMi-simul"


def freq(*args):
    return None if args else (64000000, 64000000, 64000000, 64000000)


def disable_irq():
    # What came before the call is handled first.
    synchroniser()
    return not steami_sim.masquer(True)


def enable_irq(state=True):
    steami_sim.masquer(not state)
    synchroniser()


def _evenement(fin):
    synchroniser()
    encore = steami_sim.dormir(fin)
    synchroniser()
    return encore


def idle():
    _evenement(steami_sim.maintenant() + 1)


def lightsleep(time_ms=None):
    if time_ms is None:
        # Until something happens; the page also ends a wait for its own needs.
        avant = steami_sim.evenements()
        while steami_sim.evenements() == avant:
            _evenement(float("inf"))
    else:
        attendre(time_ms)


sleep = lightsleep


def deepsleep(time_ms=None):
    lightsleep(time_ms)
    reset()


def time_pulse_us(pin, pulse_level, timeout_us=1000000):
    from time import ticks_diff, ticks_us

    def jusqu_a(niveau):
        fin = steami_sim.maintenant() + timeout_us / 1000
        while pin.value() != niveau:
            if not steami_sim.dormir(fin):
                return False
        return True

    if not jusqu_a(pulse_level):
        return -2
    debut = ticks_us()
    if not jusqu_a(1 - pulse_level):
        return -1
    return ticks_diff(ticks_us(), debut)

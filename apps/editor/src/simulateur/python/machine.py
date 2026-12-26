# The machine module of the simulated board, as that of the firmware (stm32).
import steami_sim
from uctypes import addressof, bytearray_at

from _carte import attendre, entier, rappels, synchroniser

_EBUSY = 16
_EIO = 5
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


class _Memoire32(_NonSimule):
    # What the jacdac library uses: the flag TC of USART1_ISR, read after a frame, which the
    # simulated line sends at once, and GPIOB_MODER, by which it turns PB6 (TX) into a low
    # output and back, a few µs that no simulated module sees.
    _moder = 0

    def __getitem__(self, adresse):
        if adresse == 0x4001381C:
            return 0x40
        if adresse == 0x48000400:
            return self._moder
        self()

    def __setitem__(self, adresse, valeur):
        if adresse != 0x48000400 or (valeur ^ self._moder) & ~0x3000:
            self()
        self._moder = valeur


RTC = _NonSimule("RTC")
WDT = _NonSimule("WDT")
I2S = _NonSimule("I2S")
I2CTarget = _NonSimule("I2CTarget")
bitstream = _NonSimule("bitstream")
dht_readinto = _NonSimule("dht_readinto")
mem8 = _NonSimule("mem8")
mem16 = _NonSimule("mem16")
mem32 = _Memoire32("mem32")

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
    AF7_USART1 = 7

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


# --- PWM and ADC, as ports/stm32 (machine_pwm.c, machine_adc.c) ---

SOURCE_HZ = 64000000  # the clock of the timers
_TIMERS_32 = (2,)  # TIM2 counts on 32 bits, TIM1, TIM16 and TIM17 on 16
_registres = {}  # timer -> [PSC + 1, ARR + 1], ARR + 1 = 0 until a frequency is set


def _broche(dest):
    return dest if isinstance(dest, Pin) else Pin(dest)


class PWM:
    # One object for each TIMx_CHy, whatever the pin that names it.
    _canaux = {}

    def __new__(cls, dest, *args, **kwargs):
        pin = _broche(dest)
        canal = steami_sim.canal_pwm(pin._numero)
        if canal < 0:
            raise ValueError("Pin({}) doesn't have PWM capabilities".format(pin.name()))
        pwm = cls._canaux.get(canal)
        if pwm is None:
            pwm = cls._canaux[canal] = object.__new__(cls)
            pwm._tim = canal >> 4
            pwm._voie = canal & 15
            pwm._rapport = None  # ("u16" or "ns", value) once it is set
            pwm._inverse = False
            pwm._actif = False
            pwm._pin = None
        if pwm._pin is not None and pwm._pin is not pin:
            pwm._publier(0)
        pwm._pin = pin
        _registres.setdefault(pwm._tim, [1, 0])
        return pwm

    def __init__(self, dest, *args, **kwargs):
        if args or kwargs:
            self._rapport = None
            self._inverse = False
        self.init(*args, **kwargs)
        steami_sim.configurer(self._pin._numero, Pin.ALT, 0)

    def init(self, freq=-1, *, duty_u16=-1, duty_ns=-1, invert=-1):
        if invert != -1:
            self._inverse = bool(invert)
        if freq != -1:
            self.freq(freq)
        if duty_u16 != -1:
            self.duty_u16(duty_u16)
        if duty_ns != -1:
            self.duty_ns(duty_ns)
        if self._valide():
            self._demarrer()

    def deinit(self):
        self._actif = False
        self._publier(0)

    def _valide(self):
        return _registres[self._tim][1] > 1

    def _haut(self):
        # The number of ticks at the high level, from 0 to ARR + 1.
        prescaler, top = _registres[self._tim]
        genre, valeur = self._rapport
        if genre == "u16":
            cc = (valeur * top + 65535 // 2) // 65535
        else:
            cc = (valeur * (SOURCE_HZ // prescaler) + 500000000) // 1000000000
        return min(cc, top)

    def _publier(self, frequence=None):
        if frequence is None:
            prescaler, top = _registres[self._tim]
            frequence = SOURCE_HZ / (prescaler * top)
            rapport = self._haut() / top
            steami_sim.pwm(self._pin._numero, frequence, 1 - rapport if self._inverse else rapport)
        else:
            steami_sim.pwm(self._pin._numero, 0, 0)

    def _demarrer(self):
        if self._rapport is not None:
            self._actif = True
            self._publier()

    def freq(self, value=None):
        registres = _registres[self._tim]
        if value is None:
            if not self._valide():
                return 0
            return SOURCE_HZ // (registres[0] * registres[1])
        value = entier(value)
        if value <= 0:
            raise ValueError("freq too small")
        prescaler = 1
        periode = (SOURCE_HZ + value // 2) // value
        if self._tim not in _TIMERS_32:
            while periode > 0xFFFF:
                if periode % 5 == 0:
                    prescaler *= 5
                    periode //= 5
                elif periode % 3 == 0:
                    prescaler *= 3
                    periode //= 3
                else:
                    prescaler <<= 1
                    periode >>= 1
        if periode <= 1:
            raise ValueError("freq too large")
        registres[:] = [prescaler, periode]
        # Every channel of the timer with a duty cycle starts again with it, as on the board.
        for autre in PWM._canaux.values():
            if autre._tim == self._tim:
                autre._demarrer()

    def duty_u16(self, value=None):
        if value is None:
            if self._rapport is None or not self._valide():
                return 0
            top = _registres[self._tim][1]
            return (self._haut() * 65535 + top // 2) // top
        self._rapport = ("u16", entier(value))
        if self._valide():
            self._demarrer()

    def duty_ns(self, value=None):
        if value is None:
            if self._rapport is None or not self._valide():
                return 0
            hz = SOURCE_HZ // _registres[self._tim][0]
            return (self._haut() * 1000000000 + hz // 2) // hz
        self._rapport = ("ns", entier(value))
        if self._valide():
            self._demarrer()

    def __repr__(self):
        return "<PWM TIM{}_CH{}>".format(self._tim, self._voie)


def _lire_12_bits(pin):
    synchroniser()
    return steami_sim.lire_analogique(pin._numero)


class ADC:
    def __init__(self, source):
        if isinstance(source, int):
            # The channels inside the MCU: temperature, references.
            from steami._simulateur import non_simule

            raise non_simule("ADC")
        pin = _broche(source)
        if not steami_sim.adc_possible(pin._numero):
            raise ValueError("Pin({}) does not have ADC capabilities".format(pin.name()))
        steami_sim.configurer(pin._numero, Pin.ANALOG, 0)
        self._pin = pin
        _lire_12_bits(pin)  # the panel shows its setting now

    def read_u16(self):
        brut = _lire_12_bits(self._pin)
        return brut << 4 | brut >> 8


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
        bits = bytearray(16)  # one bit for each address
        steami_sim.i2c_balayer(self._bus, addressof(bits))
        return [a for a in range(0x08, 0x78) if bits[a >> 3] & 1 << (a & 7)]

    # stop: False when the next transfer goes on the same exchange (a repeated start).
    def _ecrire(self, addr, buf, stop):
        ou = addressof(buf)
        if not steami_sim.i2c_ecrire(self._bus, entier(addr), ou, len(buf), bool(stop)):
            raise OSError(_ENODEV)

    def _lire(self, addr, buf, stop):
        n = len(_octets(buf))
        if not steami_sim.i2c_lire(self._bus, entier(addr), addressof(buf), n, bool(stop)):
            raise OSError(_ENODEV)

    def writeto(self, addr, buf, stop=True):
        buf = _octets(buf)
        synchroniser()
        self._ecrire(addr, buf, stop)
        return len(buf)

    def writevto(self, addr, vector, stop=True):
        return self.writeto(addr, b"".join(vector), stop)

    def readfrom_into(self, addr, buf, stop=True):
        synchroniser()
        self._lire(addr, buf, stop)

    def readfrom(self, addr, nbytes, stop=True):
        buf = bytearray(nbytes)
        self.readfrom_into(addr, buf, stop)
        return bytes(buf)

    def writeto_mem(self, addr, memaddr, buf, *, addrsize=8):
        self.writeto(addr, memaddr.to_bytes(addrsize // 8, "big") + _octets(buf))

    def readfrom_mem_into(self, addr, memaddr, buf, *, addrsize=8):
        # One transfer on the board: no callback between the register and its data.
        synchroniser()
        self._ecrire(addr, memaddr.to_bytes(addrsize // 8, "big"), False)
        self._lire(addr, buf, True)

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
    # The screen does not go through SPI(1) (show_rows() of its driver): what is written
    # there is lost, and zeros are read. SPI(2) is the bus of the edge connector: its transfers
    # go to the journal, and with a wire between P14 and P15, what is sent comes back.
    MASTER = CONTROLLER = 0
    MSB = 0
    LSB = 128

    _externe = False
    # SPI(2) after deinit(): one peripheral, whatever the object.
    _ferme = False

    def __init__(self, id, *args, **kwargs):
        self._externe = _port("SPI", id, {1: 1, "SPIINT": 1, 2: 2, "SPIEXT": 2}) == 2
        self.init()

    def init(self, *args, **kwargs):
        if self._externe:
            SPI._ferme = False

    def deinit(self):
        if self._externe:
            SPI._ferme = True

    def _transferer(self, octets):
        # The bytes of octets leave, and those read take their place.
        if SPI._ferme:
            raise OSError(_EBUSY)  # as on the board
        if not octets:
            raise OSError(_EIO)  # as on the board: nothing to transfer
        synchroniser()
        steami_sim.spi_transferer(addressof(octets), len(octets))

    def write(self, buf):
        if self._externe:
            # Its bytes, also those of a str.
            self._transferer(bytearray(memoryview(buf)))
        else:
            len(buf)

    def read(self, nbytes, write=0):
        if not self._externe:
            return bytes(nbytes)
        buf = bytearray(nbytes)
        self.readinto(buf, write)
        return bytes(buf)

    def readinto(self, buf, write=0):
        if not self._externe:
            for i in range(len(buf)):
                buf[i] = 0
            return
        if len(buf):
            buf[0] = buf[0]  # TypeError for bytes, as on the board
        n = len(bytearray(memoryview(buf)))  # in bytes, whatever its items
        octets = bytearray(bytes((entier(write) & 0xFF,)) * n)
        self._transferer(octets)
        bytearray_at(addressof(buf), n)[:] = octets

    def write_readinto(self, write_buf, read_buf):
        envoi = bytearray(memoryview(write_buf))
        if len(envoi) != len(bytearray(memoryview(read_buf))):
            raise ValueError("buffers must be the same length")
        if not self._externe:
            self.readinto(read_buf)
            return
        if envoi:
            read_buf[0] = read_buf[0]  # TypeError for bytes, before anything leaves
        self._transferer(envoi)
        bytearray_at(addressof(read_buf), len(envoi))[:] = envoi


class SoftSPI(SPI):
    def __init__(self, *args, **kwargs):
        pass


class UART:
    # USART1 only, the line of the Jacdac connector (puces/jacdac.mjs): TX and RX share its
    # data wire, so the board reads back what it writes, and the Jacdac modules answer.
    def __init__(self, id, *args, **kwargs):
        if id != 1:
            from steami._simulateur import non_simule

            raise non_simule("UART")
        self.init(*args, **kwargs)

    def init(
        self,
        baudrate=9600,
        bits=8,
        parity=None,
        stop=1,
        *,
        timeout=0,
        timeout_char=2,
        rxbuf=64,
        **kwargs
    ):
        self._debit = entier(baudrate)
        if self._debit <= 0:
            raise ValueError("baudrate too small")
        self._timeout = entier(timeout)
        # At least the time of a character, as the stm32 port.
        self._timeout_char = max(entier(timeout_char), 13000 // self._debit + 1)
        steami_sim.uart_ouvrir(self._debit, max(1, entier(rxbuf)))

    def deinit(self):
        steami_sim.uart_fermer()

    def any(self):
        synchroniser()
        return steami_sim.uart_disponibles()

    def _attendre(self, ms):
        # Whether a byte is there within ms; the processor rests meanwhile.
        fin = steami_sim.maintenant() + ms
        while not self.any():
            reste = fin - steami_sim.maintenant()
            if reste <= 0:
                return False
            attendre(min(1, reste))
        return True

    def read(self, nbytes=None):
        n = None if nbytes is None else entier(nbytes)
        if n == 0:
            return b""
        if not self._attendre(self._timeout):
            return None
        recus = bytearray()
        while n is None or len(recus) < n:
            k = self.any()
            if n is not None:
                k = min(k, n - len(recus))
            if k:
                buf = bytearray(k)
                steami_sim.uart_lire(addressof(buf), k)
                recus.extend(buf)
            elif not self._attendre(self._timeout_char):
                break
        return bytes(recus)

    def readinto(self, buf, nbytes=None):
        lus = self.read(len(buf) if nbytes is None else min(entier(nbytes), len(buf)))
        if lus is None:
            return None
        buf[: len(lus)] = lus
        return len(lus)

    def readline(self):
        if not self._attendre(self._timeout):
            return None
        ligne = bytearray()
        while not ligne.endswith(b"\n"):
            if not self.any() and not self._attendre(self._timeout_char):
                break
            buf = bytearray(1)
            steami_sim.uart_lire(addressof(buf), 1)
            ligne.extend(buf)
        return bytes(ligne)

    def write(self, buf):
        buf = buf.encode() if isinstance(buf, str) else _octets(buf)
        synchroniser()
        if buf:
            steami_sim.uart_ecrire(addressof(buf), len(buf))
        # write() returns once the bytes are sent, as on the stm32 port.
        duree_us = len(buf) * 10 * 1000000 // self._debit
        if duree_us >= 1000:
            attendre(duree_us / 1000)
        elif duree_us:
            steami_sim.patienter_us(duree_us)
        return len(buf)

    def sendbreak(self):
        # The break of a Jacdac frame gives no byte here.
        synchroniser()

    def txdone(self):
        return True

    def flush(self):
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

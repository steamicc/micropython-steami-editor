# The pyb module of the firmware (ports/stm32), for what the examples use: Pin, Timer
# and its channels, ADC, LED and the delays. Another name raises the error of what is
# not simulated.
import steami_sim
import machine
import time
from machine import SOURCE_HZ, Pin

from _carte import rappels

# --- The board ---

freq = machine.freq
unique_id = machine.unique_id
disable_irq = machine.disable_irq
enable_irq = machine.enable_irq
wfi = machine.idle
hard_reset = machine.reset


def delay(ms):
    time.sleep_ms(ms)


def udelay(us):
    time.sleep_us(us)


def millis():
    return time.ticks_ms()


def micros():
    return time.ticks_us()


def elapsed_millis(start):
    return time.ticks_diff(time.ticks_ms(), start)


def elapsed_micros(start):
    return time.ticks_diff(time.ticks_us(), start)


def __getattr__(nom):
    from steami._simulateur import non_simule

    raise non_simule(nom)


# --- LED and ADC ---


class LED:
    _BROCHES = {1: "LED_RED", 2: "LED_GREEN", 3: "LED_BLUE", 4: "LED_BLE"}

    def __init__(self, id):
        if id not in LED._BROCHES:
            raise ValueError("LED({}) doesn't exist".format(id))
        self._pin = Pin(LED._BROCHES[id], Pin.OUT)

    def on(self):
        self._pin.value(1)

    def off(self):
        self._pin.value(0)

    def toggle(self):
        self._pin.value(not self._pin.value())

    def intensity(self, value=None):
        if value is None:
            return 255 if self._pin.value() else 0
        self._pin.value(value > 0)


class ADC:
    def __init__(self, pin):
        self._adc = machine.ADC(pin)

    def read(self):
        return self._adc.read_u16() >> 4


# --- Timers, as timer.c ---

_TIMERS = (1, 2, 16, 17)
_TIMERS_32 = (2,)
_PRESCALER_MAX = 0xFFFF


def _numero():
    # Shared with machine.Timer: the board knows the timers by these numbers.
    machine.Timer._dernier += 1
    return machine.Timer._dernier


def _diviser(tim, periode, prescaler=1):
    # compute_prescaler_period_from_freq(): [PSC, ARR].
    masque = 0xFFFFFFFF if tim in _TIMERS_32 else 0xFFFF
    periode = max(1, periode)
    while periode > masque:
        if periode % 5 == 0 and prescaler * 5 <= _PRESCALER_MAX:
            prescaler *= 5
            periode //= 5
        elif periode % 3 == 0 and prescaler * 3 <= _PRESCALER_MAX:
            prescaler *= 3
            periode //= 3
        elif prescaler * 2 <= _PRESCALER_MAX:
            prescaler <<= 1
            periode >>= 1
        else:
            periode = periode * prescaler // _PRESCALER_MAX
            prescaler = _PRESCALER_MAX
            periode = min(periode, masque)
    return [prescaler - 1, periode - 1]


class TimerChannel:
    def __init__(self, timer, canal, mode, pin):
        self._timer = timer
        self._canal = canal
        self._mode = mode
        self._pin = pin
        self._compare = 0
        self._rappel = None
        self._numero = _numero()
        rappels[self._numero] = self._appeler

    def callback(self, fun):
        self._rappel = fun
        self._timer._armer()

    def compare(self, value=None):
        if value is None:
            return self._compare
        self._compare = value
        self._publier()

    capture = compare
    pulse_width = compare

    def pulse_width_percent(self, value=None):
        top = self._timer._arr + 1
        if value is None:
            return self._compare * 100 / top
        self._compare = int(value * top / 100)
        self._publier()

    # A pin in PWM mode: its signal, for the panel.
    def _publier(self):
        if self._pin is None or self._mode not in (Timer.PWM, Timer.PWM_INVERTED):
            return
        top = self._timer._arr + 1
        rapport = min(1, self._compare / top)
        if self._mode == Timer.PWM_INVERTED:
            rapport = 1 - rapport
        steami_sim.pwm(self._pin._numero, self._timer._hz(), rapport)

    def _arreter(self):
        steami_sim.desarmer(self._numero)
        if self._pin is not None and self._mode in (Timer.PWM, Timer.PWM_INVERTED):
            steami_sim.pwm(self._pin._numero, 0, 0)

    # The compare event, in each period of the timer.
    def _armer(self):
        if self._rappel is not None and self._compare <= self._timer._arr:
            # From the start of the period: the update event that calls this.
            steami_sim.armer(self._numero, self._compare * self._timer._tick_ms(), True, True)

    def _appeler(self):
        try:
            self._rappel(self._timer)
        except BaseException as erreur:
            import sys

            print(
                "uncaught exception in Timer({}) channel {} interrupt handler".format(
                    self._timer._id, self._canal
                )
            )
            sys.print_exception(erreur)
            self._rappel = None


class Timer:
    UP = 0
    DOWN = 0x10
    CENTER = 0x20
    PWM = 0
    PWM_INVERTED = 1
    OC_TIMING = 2
    OC_ACTIVE = 3
    OC_INACTIVE = 4
    OC_TOGGLE = 5
    OC_FORCED_ACTIVE = 6
    OC_FORCED_INACTIVE = 7
    IC = 8
    ENC_A = 9
    ENC_B = 10
    ENC_AB = 11
    HIGH = 0
    LOW = 2
    RISING = 0
    FALLING = 2
    BOTH = 10
    BRK_OFF = 0
    BRK_LOW = 1
    BRK_HIGH = 2

    _tous = {}

    def __new__(cls, id, *args, **kwargs):
        if id not in _TIMERS:
            raise ValueError("Timer({}) doesn't exist".format(id))
        timer = cls._tous.get(id)
        if timer is None:
            timer = cls._tous[id] = object.__new__(cls)
            timer._id = id
            timer._psc = 0
            timer._arr = 0xFFFFFFFF if id in _TIMERS_32 else 0xFFFF
            timer._rappel = None
            timer._canaux = {}
            timer._numero = _numero()
            rappels[timer._numero] = timer._mettre_a_jour
        return timer

    def __init__(self, id, *args, **kwargs):
        if args or kwargs:
            self.init(*args, **kwargs)

    def init(
        self,
        *,
        freq=None,
        prescaler=None,
        period=None,
        tick_hz=1000,
        mode=UP,
        div=1,
        callback=None,
        deadtime=0,
        brk=0,
    ):
        if freq is not None:
            if freq <= 0:
                raise ValueError("must have positive freq")
            if isinstance(freq, float):
                prescaler = 1
                while freq < 1 and prescaler < 6553:
                    prescaler *= 10
                    freq *= 10
                self._psc, self._arr = _diviser(self._id, int(SOURCE_HZ / freq), prescaler)
            else:
                self._psc, self._arr = _diviser(self._id, SOURCE_HZ // freq)
        elif prescaler is not None and period is not None:
            self._psc, self._arr = prescaler, period
        elif period is not None:
            ticks = SOURCE_HZ * period // tick_hz
            self._psc, self._arr = _diviser(self._id, ticks)
        else:
            raise TypeError("must specify either freq, period, or prescaler and period")
        self.callback(callback)
        self._publier()

    def deinit(self):
        self._rappel = None
        for canal in self._canaux.values():
            canal._arreter()
        self._canaux = {}
        self._armer()

    def _publier(self):
        for canal in self._canaux.values():
            canal._publier()

    def _tick_ms(self):
        return (self._psc + 1) * 1000 / SOURCE_HZ

    def _hz(self):
        return SOURCE_HZ / ((self._psc + 1) * (self._arr + 1))

    # The update event, at each period, when a callback waits for it or for a channel.
    def _armer(self):
        if self._rappel is None and all(c._rappel is None for c in self._canaux.values()):
            steami_sim.desarmer(self._numero)
        else:
            steami_sim.armer(self._numero, (self._arr + 1) * self._tick_ms(), False)

    def _mettre_a_jour(self):
        if self._rappel is not None:
            try:
                self._rappel(self)
            except BaseException as erreur:
                import sys

                print("uncaught exception in Timer({}) interrupt handler".format(self._id))
                sys.print_exception(erreur)
                self._rappel = None
        for canal in self._canaux.values():
            canal._armer()

    def callback(self, fun):
        self._rappel = fun
        self._armer()

    def channel(
        self,
        channel,
        mode=None,
        pin=None,
        *,
        pulse_width=None,
        pulse_width_percent=None,
        compare=None,
        polarity=None,
        callback=None,
    ):
        if not 1 <= channel <= 4:
            raise ValueError("invalid channel ({})".format(channel))
        if mode is None:
            return self._canaux.get(channel)
        if pin is not None:
            pin = pin if isinstance(pin, Pin) else Pin(pin)
            if steami_sim.canal_pwm(pin._numero) != 16 * self._id + channel:
                raise ValueError(
                    "Pin({}) doesn't have an alt for Timer({})".format(pin.name(), self._id)
                )
            steami_sim.configurer(pin._numero, Pin.ALT, 0)
        ancien = self._canaux.get(channel)
        if ancien is not None:
            ancien._arreter()
        canal = self._canaux[channel] = TimerChannel(self, channel, mode, pin)
        if pulse_width_percent is not None:
            canal.pulse_width_percent(pulse_width_percent)
        else:
            canal.compare(pulse_width if pulse_width is not None else compare or 0)
        canal.callback(callback)
        return canal

    def counter(self, value=None):
        return 0 if value is None else None

    def source_freq(self):
        return SOURCE_HZ

    def freq(self, value=None):
        if value is None:
            return self._hz()
        self.init(freq=value, callback=self._rappel)

    def period(self, value=None):
        if value is None:
            return self._arr
        self._arr = value
        self._armer()
        self._publier()

    def prescaler(self, value=None):
        if value is None:
            return self._psc
        self._psc = value
        self._armer()
        self._publier()

    def __repr__(self):
        return "Timer({}, freq={}, prescaler={}, period={}, mode=UP, div=1)".format(
            self._id, int(self._hz()), self._psc, self._arr
        )

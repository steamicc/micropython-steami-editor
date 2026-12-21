// MicroPython script of the logic analyser: TIM1 update events trigger DMA2
// channel 7, which copies GPIOA_IDR into a 16-bit sample buffer. The DMA part
// repeats the capture validated on the V1c board (registers, order of the
// writes, wait on CNDTR, reset), see steamicc/micropython-steami-editor#80.

export const BROCHES_PORT_A = [
  { nom: 'P1', bit: 5 },
  { nom: 'P3', bit: 2 },
  { nom: 'P4', bit: 4 },
  { nom: 'P5', bit: 7, note: 'bouton A' },
  { nom: 'P7', bit: 9 },
  { nom: 'P8', bit: 15 },
  { nom: 'P10', bit: 6 },
  { nom: 'P11', bit: 8, note: 'bouton B' },
];
const BOUTONS = ['P5', 'P11'];
export const FREQUENCES = [1000, 10000, 100000, 1000000];
export const FREQUENCE_DEFAUT = 100000;
export const ECHANTILLONS = [2000, 5000, 10000, 20000];
export const ECHANTILLONS_DEFAUT = 10000;
export const ATTENTE_FRONT_S = 10;

// Reads of GPIOA_IDR per call of the viper wait, after which Python sees a
// pending Ctrl-C and checks the ATTENTE_FRONT_S limit. Measured on a V1c at
// 64 MHz: 0.595 us per read (119 ms for 200000), so about 60 ms per call.
const LECTURES_PAR_APPEL = 100000;
// Bytes of packed samples per base64 line.
const OCTETS_PAR_LIGNE = 3072;

function bitDe(nom) {
  return BROCHES_PORT_A.find((b) => b.nom === nom)?.bit;
}

function verifier({ broches, frequence, echantillons, declenchement }) {
  if (!Array.isArray(broches) || broches.length < 1 || broches.length > 4) {
    throw new RangeError('choose 1 to 4 pins');
  }
  for (const nom of broches) {
    if (bitDe(nom) === undefined) throw new RangeError(`pin ${nom} is not on port A`);
  }
  if (new Set(broches).size !== broches.length) throw new RangeError('duplicate pin');
  if (!FREQUENCES.includes(frequence)) throw new RangeError(`frequency ${frequence}`);
  if (!ECHANTILLONS.includes(echantillons)) throw new RangeError(`samples ${echantillons}`);
  if (declenchement !== null) {
    if (
      typeof declenchement !== 'object' ||
      !broches.includes(declenchement.broche) ||
      (declenchement.niveau !== 0 && declenchement.niveau !== 1)
    ) {
      throw new RangeError('invalid trigger');
    }
  }
}

function fonctionAttente(bit, niveau) {
  return `@micropython.viper
def _la_wait(armed: int, rounds: int) -> int:
    # Poll GPIOA_IDR bit ${bit} for at most \`rounds\` reads. The edge is the bit
    # reaching ${niveau} after it was ${1 - niveau} (armed). On the edge, start TIM1 here
    # rather than in Python to keep the latency short. Returns 2 on the edge,
    # otherwise the armed state, to pass back on the next call.
    idr = ptr32(0x48000010)
    cr1 = ptr32(0x40012C00)
    i = 0
    while i < rounds:
        if ((idr[0] >> ${bit}) & 1) == ${niveau}:
            if armed:
                cr1[0] = 1
                return 2
        else:
            armed = 1
        i += 1
    return armed


`;
}

function fonctionEmpaquetage(bits) {
  const quartet = bits
    .map((bit, k) => (k === 0 ? `((s >> ${bit}) & 1)` : `(((s >> ${bit}) & 1) << ${k})`))
    .join(' | ');
  return `@micropython.viper
def _la_pack(src: ptr16, dst: ptr8, n: int):
    # Sample i becomes a nibble whose bit k is the k-th chosen pin, two samples
    # per byte, the first in the low nibble. Done in place: byte i // 2 is
    # written only after the 16-bit sample at bytes 2 * i is read.
    i = 0
    while i < n:
        s = src[i]
        q = ${quartet}
        j = i >> 1
        if i & 1:
            dst[j] = dst[j] | (q << 4)
        else:
            dst[j] = q
        i += 1


`;
}

function demarrage(declenchement) {
  if (declenchement === null) {
    return `        mem32[CR1] = 1                     # CEN
`;
  }
  return `        # Wait for the trigger edge in bounded viper chunks so Ctrl-C works.
        t0 = time.ticks_ms()
        armed = 0
        while True:
            armed = _la_wait(armed, ${LECTURES_PAR_APPEL})
            if armed == 2:
                break
            if time.ticks_diff(time.ticks_ms(), t0) >= ${ATTENTE_FRONT_S * 1000}:
                print('LA:AUCUN_FRONT')
                return
`;
}

/**
 * Builds the MicroPython script that captures the chosen port A pins.
 * Output, one line each: `LA:DEBUT <n> <flags>`, base64 lines of packed
 * samples, `LA:FIN`; or `LA:AUCUN_FRONT`; or `LA:ERREUR_DMA <flags>`.
 */
export function scriptCapture({ broches, frequence, echantillons, declenchement = null } = {}) {
  verifier({ broches, frequence, echantillons, declenchement });
  const bits = broches.map(bitDe);
  // The buttons (P5, P11) rely on their pull-up: keep it during the capture.
  const entrees = broches
    .map((nom) =>
      BOUTONS.includes(nom) ? `Pin('${nom}', Pin.IN, Pin.PULL_UP)` : `Pin('${nom}', Pin.IN)`,
    )
    .join(', ');
  const fonctions = ['_la_run', '_la_pack'];
  let attente = '';
  if (declenchement !== null) {
    attente = fonctionAttente(bitDe(declenchement.broche), declenchement.niveau);
    fonctions.push('_la_wait');
  }
  return `${attente}${fonctionEmpaquetage(bits)}def _la_run():
    import gc, sys, time, machine, uctypes, binascii
    from machine import Pin, mem32
    n = ${echantillons}
    pins = [${entrees}]
    gc.collect()
    buf = bytearray(2 * n)                 # 16-bit samples
    RCC = 0x58000000                       # AHB1ENR = +0x48, APB2ENR = +0x60
    DMA2 = 0x40020400
    CH = 7                                 # DMA2 channel 7
    CCR = 0x40020480
    CNDTR = CCR + 4; CPAR = CCR + 8; CMAR = CCR + 12
    ISR = DMA2; IFCR = DMA2 + 4
    MUX = 0x40020834                       # DMAMUX1 channel 13 = DMA2 channel 7
    TIM1 = 0x40012C00
    CR1, DIER, EGR, CNT, PSC, ARR = TIM1, TIM1+0x0C, TIM1+0x14, TIM1+0x24, TIM1+0x28, TIM1+0x2C
    mem32[RCC + 0x48] |= 0x7               # clocks DMA1, DMA2, DMAMUX1
    mem32[RCC + 0x60] |= 1 << 11           # clock TIM1
    per = machine.freq()[0] // ${frequence}
    try:
        mem32[CR1] = 0; mem32[DIER] = 0
        mem32[CCR] = 0
        mem32[IFCR] = 0xF << (4 * (CH - 1))
        mem32[CPAR] = 0x48000010           # GPIOA_IDR
        mem32[CMAR] = uctypes.addressof(buf)
        mem32[CNDTR] = n
        mem32[MUX] = 0x19                  # DMAREQ_ID = TIM1_UP
        mem32[CCR] = (3 << 12) | (1 << 10) | (2 << 8) | (1 << 7) | 1   # PL very high, MSIZE 16, PSIZE 32, MINC, EN
        mem32[PSC] = 0; mem32[ARR] = per - 1; mem32[CNT] = 0
        mem32[EGR] = 1
        mem32[DIER] = 1 << 8               # UDE
${demarrage(declenchement)}        while mem32[CNDTR]:
            pass
        mem32[CR1] = 0; mem32[DIER] = 0
        flags = (mem32[ISR] >> (4 * (CH - 1))) & 0xF
        mem32[CCR] = 0
    finally:
        # Also stops the timer and the DMA on Ctrl-C or on a missing edge.
        mem32[CR1] = 0; mem32[DIER] = 0
        # The CCR fields are read-only while EN = 1: clear EN first, then
        # write 0, or a single write leaves the channel configured.
        mem32[CCR] &= ~1
        mem32[CCR] = 0
    if flags & 8:
        print('LA:ERREUR_DMA', flags)
        return
    _la_pack(buf, buf, n)
    m = (n + 1) // 2
    mv = memoryview(buf)[:m]
    print('LA:DEBUT', n, flags)
    for i in range(0, m, ${OCTETS_PAR_LIGNE}):
        sys.stdout.write(binascii.b2a_base64(mv[i:i + ${OCTETS_PAR_LIGNE}]).decode())
    print('LA:FIN')


try:
    _la_run()
finally:
    del ${fonctions.join(', ')}
    import gc
    gc.collect()
    del gc
`;
}

// MicroPython script of the logic analyser: TIM1 update events trigger DMA2
// channel 7, which copies GPIOA_IDR into a 16-bit sample buffer. The DMA part
// repeats the capture validated on the V1c board (registers, order of the
// writes, wait on CNDTR, reset), see steamicc/micropython-steami-editor#80.
//
// With a trigger, the DMA fills the buffer in a circle from the start, and the timer stops once
// enough samples follow the edge: those before it are kept, in the same memory. The observer of a
// line (observation/carte.mjs) never does so, because the program goes on during its capture and
// may lose the buffer, that a circular DMA would then write over for ever. Here nothing else runs:
// the buffer is held by _la_run() until its finally has stopped the timer and the DMA.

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
// Margin added to the expected sample acquisition duration (echantillons / frequence)
// so a stalled DMA is detected without ever cutting off a slow valid capture (e.g. 20 s at 1 kHz).
export const MARGE_ACQUISITION_MS = 2000;
export const delaiAcquisitionMs = (echantillons, frequence) =>
  Math.ceil((echantillons / frequence) * 1000) + MARGE_ACQUISITION_MS;

// The share of a triggered capture that comes before the edge, so that the edge is seen.
export const PART_AVANT = 0.1;

// Reads of GPIOA_IDR per call of the viper wait, after which Python sees a
// pending Ctrl-C and checks the ATTENTE_FRONT_S limit. Measured on a V1c at
// 64 MHz: 0.595 us per read (119 ms for 200000), so about 60 ms per call. The count of the
// samples after the edge takes a few reads more for each round.
const LECTURES_PAR_APPEL = 100000;
// Bytes of packed samples per base64 line. A line is shorter than the serial buffer of the DAPLink
// (512 bytes): a page that freezes for a moment loses a few lines only, which it asks for again.
export const OCTETS_PAR_LIGNE = 240;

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
def _la_wait(e: ptr32, rounds: int) -> int:
    # Wait for the edge, then for the samples that follow it, at most \`rounds\`
    # rounds a call. e: [n, samples to keep before the edge, phase, last place in
    # the ring, samples since the edge, samples to take after it]. Phases: 0 the
    # pin is at ${niveau}, 1 it was seen at ${1 - niveau} (armed), 2 the edge came,
    # 3 the timer is stopped. The edge and the count are in one function, so that
    # nothing slow comes between them.
    idr = ptr32(0x48000010)
    cr1 = ptr32(0x40012C00)
    cndtr = ptr32(0x40020484)
    isr = ptr32(0x40020400)
    n = int(e[0])
    phase = int(e[2])
    i = 0
    if phase < 2:
        while i < rounds:
            if ((idr[0] >> ${bit}) & 1) == ${niveau}:
                if phase == 1:
                    # CNDTR before the flag of a whole turn: a turn that ends in
                    # between is then not missed.
                    p = n - int(cndtr[0])
                    if p == n:
                        p = 0
                    avant = int(e[1])
                    if p < avant:
                        if (int(isr[0]) & 0x02000000) == 0:
                            avant = p        # the edge came early
                    e[3] = p
                    e[4] = 0
                    e[5] = n - avant
                    phase = 2
                    break
            else:
                phase = 1
            i += 1
    if phase == 2:
        last = int(e[3])
        faits = int(e[4])
        but = int(e[5])
        while i < rounds:
            if faits >= but:
                cr1[0] = 0
                phase = 3
                break
            p = n - int(cndtr[0])
            if p == n:
                p = 0
            d = p - last
            if d < 0:
                d += n
            faits += d
            last = p
            i += 1
        e[3] = last
        e[4] = faits
    e[2] = phase
    return phase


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

// Without a trigger: the DMA stops by itself at the end of the buffer.
// Watch DMA error flags (TEIF7 = bit 27), channel enable (CCR.EN) and elapsed time
// so a stalled DMA never hangs the capture.
const demarrageDirect = (delaiAcq) => `        t0 = time.ticks_ms()
        mem32[CR1] = 1                     # CEN
        while mem32[CNDTR]:
            if (mem32[ISR] & 0x08000000) or not (mem32[CCR] & 1):
                print('LA:ERREUR_DMA', (mem32[ISR] >> (4 * (CH - 1))) & 0xF)
                return
            if time.ticks_diff(time.ticks_ms(), t0) >= ${delaiAcq}:
                print('LA:DMA_FIGE')
                return
        debut = avant = 0
`;

// The oldest sample is the next one that the DMA would write. A late stop loses as many samples
// before the edge, hence the count made after it.
const demarrageSurFront = (
  avant,
  delaiAcq,
) => `        e = array.array('i', [n, ${avant}, 0, 0, 0, 0])
        mem32[CR1] = 1                     # CEN
        # Bounded viper chunks, so that Ctrl-C works.
        t0 = time.ticks_ms()
        t_front = None
        while _la_wait(e, ${LECTURES_PAR_APPEL}) != 3:
            maintenant = time.ticks_ms()
            if (mem32[ISR] & 0x08000000) or not (mem32[CCR] & 1):
                print('LA:ERREUR_DMA', (mem32[ISR] >> (4 * (CH - 1))) & 0xF)
                return
            if e[2] < 2:
                if time.ticks_diff(maintenant, t0) >= ${ATTENTE_FRONT_S * 1000}:
                    print('LA:AUCUN_FRONT')
                    return
            else:
                if t_front is None:
                    t_front = maintenant
                elif time.ticks_diff(maintenant, t_front) >= ${delaiAcq}:
                    print('LA:DMA_FIGE')
                    return
        debut = (n - mem32[CNDTR]) % n
        avant = max(0, n - e[4] - (debut - e[3]) % n)
`;

/**
 * Builds the MicroPython script that captures the chosen port A pins.
 * Output, one line each: `LA:DEBUT <n> <flags> <first> <before> <crc>`, then the packed samples,
 * `<line number> <base64> <crc>`, where <crc> is the CRC-32 of what precedes it on the line. The
 * samples are a ring that begins at the sample <first>, and <before> of them were taken before the
 * edge (0 0 without a trigger). Or `LA:AUCUN_FRONT`, or `LA:ERREUR_DMA <flags>`.
 * The samples stay on the board, in `_la`, for scriptRenvoi, until SCRIPT_LIBERATION. A script that
 * is stopped or fails keeps nothing.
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
  const delaiAcq = delaiAcquisitionMs(echantillons, frequence);
  return `${attente}${fonctionEmpaquetage(bits)}def _la_run():
    import array, gc, time, machine, uctypes, binascii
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
        mem32[CCR] = (3 << 12) | (1 << 10) | (2 << 8) | (1 << 7) | ${declenchement ? '(1 << 5) | ' : ''}1   # PL very high, MSIZE 16, PSIZE 32, MINC, ${declenchement ? 'CIRC, ' : ''}EN
        mem32[PSC] = 0; mem32[ARR] = per - 1; mem32[CNT] = 0
        mem32[EGR] = 1
        mem32[DIER] = 1 << 8               # UDE
${declenchement ? demarrageSurFront(Math.round(echantillons * PART_AVANT), delaiAcq) : demarrageDirect(delaiAcq)}        mem32[CR1] = 0; mem32[DIER] = 0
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

    def dire(texte):
        print(texte, binascii.crc32(texte))

    def envoyer(lignes):
        dire('LA:DEBUT %d %d %d %d' % (n, flags, debut, avant))
        for k in lignes:
            i = k * ${OCTETS_PAR_LIGNE}
            t = binascii.b2a_base64(mv[i:i + ${OCTETS_PAR_LIGNE}]).decode().strip()
            dire('%d %s' % (k, t))

    envoyer(range((m + ${OCTETS_PAR_LIGNE - 1}) // ${OCTETS_PAR_LIGNE}))
    return envoyer


try:
    _la = _la_run()
finally:
    del ${fonctions.join(', ')}
    import gc
    gc.collect()
    del gc
`;
}

// Sends the header and these lines of the last capture again.
export const scriptRenvoi = (lignes) => `_la([${lignes.join(', ')}])\n`;

// Gives the memory of the samples back.
export const SCRIPT_LIBERATION = `_la = None
del _la
import gc
gc.collect()
del gc
`;

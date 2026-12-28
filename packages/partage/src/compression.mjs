// Compression of what is shared (deflate-raw), and the error of the formats.

// Raised by the format of an editor when a project cannot be shared, or when what a link
// holds cannot be read. An editor may extend it, with a message of its own.
export class ErreurFormat extends Error {
  // code: 'illisible' | 'trop-grand' | 'version'
  constructor(code, message = code) {
    super(message);
    this.name = 'ErreurFormat';
    this.code = code;
  }
}

async function passerPar(flux, octets, limite = Infinity) {
  const lecteur = new Blob([octets]).stream().pipeThrough(flux).getReader();
  const morceaux = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    total += value.length;
    if (total > limite) {
      lecteur.cancel().catch(() => {});
      throw new ErreurFormat('trop-grand');
    }
    morceaux.push(value);
  }
  const sortie = new Uint8Array(total);
  let pos = 0;
  for (const m of morceaux) {
    sortie.set(m, pos);
    pos += m.length;
  }
  return sortie;
}

export const comprimer = (octets) => passerPar(new CompressionStream('deflate-raw'), octets);

// The size is bounded while unpacking, not after: a bomb of a few characters must not
// fill the memory. Rejects with an ErreurFormat.
export async function decomprimer(octets, limite) {
  try {
    return await passerPar(new DecompressionStream('deflate-raw'), octets, limite);
  } catch (e) {
    throw e instanceof ErreurFormat ? e : new ErreurFormat('illisible');
  }
}

// Before the engine, in its worker: the files that it asks for are those that the page has read
// (telechargement.mjs), sent as { type: 'fichiers', fichiers }. The engine itself is the one of the
// editor, which reads them from the network.
// Says { type: 'signe' } when the worker is there, and when the engine asks for a file.
const recus = new Promise((resolve) => {
  self.addEventListener('message', ({ data }) => {
    if (data.type === 'fichiers') resolve(data.fichiers);
  });
});

// Taken now: the engine removes it from the worker (confinement.mjs).
const poster = self.postMessage.bind(self);

const TYPES = { json: 'application/json', wasm: 'application/wasm' };

self.fetch = async (adresse) => {
  poster({ type: 'signe' });
  const nom = new URL(adresse).pathname.split('/').at(-1);
  const contenu = (await recus)[nom];
  if (!contenu) return new Response(null, { status: 404 });
  return new Response(contenu, { headers: { 'Content-Type': TYPES[nom.split('.').at(-1)] } });
};

poster({ type: 'signe' });

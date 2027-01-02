// Lock of a project between tabs, on the Web Locks API: one exclusive lock per
// project, held as long as the project is open. The browser frees it when the
// tab closes or crashes, and a frozen tab keeps it (nobody else can edit).
//
// Without navigator.locks (old browsers), the controller falls back to the
// BroadcastChannel lock of verrou.mjs.

export const PREFIXE_VERROU = 'steami-editeur:projet:';

// `initial` resolves with the read-only state at the start (true when another
// tab holds the project). A read-only tab queues a request; when it gets the
// lock, `surPromotion()` is awaited (it reloads the project), then the tab edits.
// `fermer()` frees the lock (or drops the queued request) and resolves once the
// lock is really free.
export function creerVerrouProjet({
  projetId,
  locks,
  surPromotion,
  lectureSeuleSiEchec = false,
  surEchec = null,
}) {
  const nom = PREFIXE_VERROU + projetId;
  const abandon = new AbortController();
  let liberer;
  const tenu = new Promise((resolve) => {
    liberer = resolve;
  });
  let ferme = false;
  const fins = [];

  const initial = new Promise((resolve) => {
    let premiere;
    try {
      premiere = locks
        .request(nom, { mode: 'exclusive', ifAvailable: true }, async (verrou) => {
          if (verrou) {
            resolve(false);
            await tenu;
            return;
          }
          resolve(true);
          const attente = locks
            .request(nom, { mode: 'exclusive', signal: abandon.signal }, async () => {
              if (ferme) return;
              await surPromotion();
              await tenu;
            })
            .catch((e) => {
              if (e?.name !== 'AbortError') surEchec?.(e);
            });
          fins.push(attente);
          await attente;
        })
        // The API itself failed: editor falls back to editing by default, while
        // callers requiring strict exclusivity (board series) stay read-only.
        .catch((e) => {
          surEchec?.(e);
          resolve(lectureSeuleSiEchec);
        });
    } catch (e) {
      surEchec?.(e);
      resolve(lectureSeuleSiEchec);
      return;
    }
    fins.push(premiere);
  });

  return {
    initial,
    async fermer() {
      ferme = true;
      abandon.abort();
      liberer();
      await Promise.allSettled(fins);
    },
  };
}

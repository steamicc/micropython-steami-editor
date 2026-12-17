// Test double of navigator.locks: exclusive locks, ifAvailable, signal, FIFO queue.
// The lock is freed when the callback's promise settles.
export class FauxLocks {
  constructor() {
    this.tenus = new Set();
    this.files = new Map();
  }

  request(nom, options, callback) {
    return new Promise((resolve, reject) => {
      const demarrer = () => {
        this.tenus.add(nom);
        Promise.resolve()
          .then(() => callback({ name: nom }))
          .then(resolve, reject)
          .finally(() => {
            this.tenus.delete(nom);
            this.files.get(nom)?.shift()?.();
          });
      };
      if (!this.tenus.has(nom)) return demarrer();
      if (options.ifAvailable) {
        return Promise.resolve()
          .then(() => callback(null))
          .then(resolve, reject);
      }
      const file = this.files.get(nom) ?? [];
      this.files.set(nom, file);
      file.push(demarrer);
      options.signal?.addEventListener('abort', () => {
        const i = file.indexOf(demarrer);
        if (i >= 0) {
          file.splice(i, 1);
          reject(new DOMException('aborted', 'AbortError'));
        }
      });
      return undefined;
    });
  }
}

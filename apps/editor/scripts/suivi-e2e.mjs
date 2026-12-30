// What the end-to-end tests are doing, in the log of the CI (playwright.config.mjs). The usual
// reporter writes a dot per finished test: when a part stops, nothing says on which test.
//
//   [e2e] 5 min: 131/264 done, 9.8 GB free; running: demo.spec.mjs:155 (12 s)
//
// One line a minute, and a last one when the run is cut (globalTimeout) with tests under way.
import { freemem } from 'node:os';
import { basename } from 'node:path';

const MINUTE = 60_000;

export default class SuiviE2e {
  #total = 0;
  #finis = 0;
  #debut;
  #minuterie;
  #enCours = new Map(); // test -> when it started

  constructor({
    ecrire = (ligne) => process.stdout.write(`${ligne}\n`),
    maintenant = Date.now,
    libre = freemem,
  } = {}) {
    Object.assign(this, { ecrire, maintenant, libre });
  }

  // The usual reporter stays beside this one.
  printsToStdio() {
    return false;
  }

  onBegin(config, suite) {
    this.#total = suite.allTests().length;
    this.#debut = this.maintenant();
    // It never keeps the process alive.
    this.#minuterie = setInterval(() => this.dire(), MINUTE).unref();
  }

  onTestBegin(test) {
    this.#enCours.set(test, this.maintenant());
  }

  onTestEnd(test) {
    this.#enCours.delete(test);
    this.#finis++;
  }

  onEnd() {
    clearInterval(this.#minuterie);
    if (this.#enCours.size > 0) this.dire();
  }

  dire() {
    const t = this.maintenant();
    const tests = [...this.#enCours].map(
      ([{ location }, depuis]) =>
        `${basename(location.file)}:${location.line} (${Math.round((t - depuis) / 1000)} s)`,
    );
    this.ecrire(
      `\n[e2e] ${Math.round((t - this.#debut) / MINUTE)} min: ${this.#finis}/${this.#total} done, ` +
        `${(this.libre() / 2 ** 30).toFixed(1)} GB free; running: ${tests.join(', ') || 'nothing'}`,
    );
  }
}

// The closed room where the code of an extension runs, whoever wrote it: a worker, started
// inside a frame of an opaque origin. Together they keep it away from the site:
// - sandbox="allow-scripts", without allow-same-origin: the origin is « null », so neither the
//   projects (IndexedDB), nor localStorage, the cookies, the caches or the BroadcastChannel of
//   the site, nor the permissions given to it (WebUSB);
// - the policy of the frame, which its worker and any worker made by it inherit: no network at
//   all, no code from a text, scripts only from a blob made there;
// - a worker: no page (DOM, window.parent), and it can be stopped even when it loops for ever,
//   without holding the page. Chromium takes up to 2 s to end such a worker; its port is
//   closed at once.
// The worker is a classic one: Chromium refuses a module worker from a blob in an opaque origin.
//
// e2e/extensions.spec.mjs tries the walls in the three browsers.
import HARNAIS_COMMUN from './harnais.js?raw';
import HARNAIS_JACDAC from './harnais.jacdac.js?raw';
import HARNAIS_RADIO from './harnais.radio.js?raw';

const HARNAIS = [HARNAIS_COMMUN, HARNAIS_RADIO, HARNAIS_JACDAC].join('\n');

const POLITIQUE = "default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:";

function cadre(politique, script) {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-scripts');
  iframe.hidden = true;
  iframe.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${politique}"><script>${script}</script>`;
  return iframe;
}

// Its first message, once loaded: with a port, of which the other end is given back.
function relier(iframe, message) {
  const { port1, port2 } = new MessageChannel();
  iframe.addEventListener('load', () => iframe.contentWindow.postMessage(message, '*', [port2]), {
    once: true,
  });
  document.body.append(iframe);
  return port1;
}

const OUVRIR_WORKER = `
addEventListener('message', ({ data: { harnais, ...depart }, ports }) => {
  const url = URL.createObjectURL(new Blob([harnais], { type: 'text/javascript' }));
  new Worker(url).postMessage(depart, ports);
}, { once: true });`;

// depart: the first message of the harness, { code }. Gives { port, fermer() }: the port
// talks with the harness directly. fermer() ends the worker with its frame.
export function ouvrirPiece(depart) {
  const iframe = cadre(POLITIQUE, OUVRIR_WORKER);
  const port = relier(iframe, { harnais: HARNAIS, ...depart });
  return {
    port,
    fermer() {
      port.close();
      iframe.remove();
    },
  };
}

// An open parenthesis at the end: no text can be a whole program with it, whatever comes
// before, so the code is read and never runs.
const LIRE_SANS_LANCER = `
addEventListener('message', ({ data, ports: [port] }) => {
  addEventListener('error', ({ lineno }) => port.postMessage(lineno));
  const script = document.createElement('script');
  script.type = 'module';
  script.textContent = data + '\\n(';
  document.head.append(script);
}, { once: true });`;

const DELAI_SYNTAXE_MS = 2000;

// The line of the first syntax error of a code, null when it is not found. Chromium does not
// say it for a module that a worker imports.
export async function ligneDeSyntaxe(code) {
  const iframe = cadre("default-src 'none'; script-src 'unsafe-inline'", LIRE_SANS_LANCER);
  const port = relier(iframe, code);
  try {
    const ligne = await new Promise((resolve) => {
      port.onmessage = ({ data }) => resolve(data);
      setTimeout(resolve, DELAI_SYNTAXE_MS, null);
    });
    return Number.isInteger(ligne) ? Math.min(ligne, code.trimEnd().split('\n').length) : null;
  } finally {
    port.close();
    iframe.remove();
  }
}

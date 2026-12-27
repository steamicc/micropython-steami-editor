// A site like the wiki, for the page of the demo: a page that a service worker isolates, a button
// that opens the demo in a frame, and the demo under a versioned folder. Served as GitHub Pages does:
// no header of isolation, compressed, kept 10 minutes by the browser.
import { readFileSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import { lireArchive } from '../scripts/archive-demo.mjs';

const RACINE = fileURLToPath(new URL('../', import.meta.url));
export const DOSSIER_DEMO = '/demo/1.2.3/';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

// The page is built here, as `npm run build:demo` does, in a folder of its own: several browsers
// may do it at the same time. DEMO_ARCHIVE=<zip>: the page and the reading of the programs are those
// of that archive (scripts/archive-demo.mjs), unzipped there. Gives { dossier, lireProgramme, retirer }.
export async function construireDemo() {
  const { DEMO_ARCHIVE } = process.env;
  const dossier = join(RACINE, `../../node_modules/.cache/steami-demo/${process.pid}`);
  const retirer = () => rm(dossier, { recursive: true, force: true });
  if (DEMO_ARCHIVE) {
    for (const [nom, octets] of Object.entries(lireArchive(await readFile(DEMO_ARCHIVE)))) {
      await mkdir(dirname(join(dossier, nom)), { recursive: true });
      await writeFile(join(dossier, nom), octets);
    }
    const outil = pathToFileURL(join(dossier, 'outils/lecture.mjs')).href;
    return { dossier: join(dossier, 'demo'), retirer, ...(await import(outil)) };
  }
  await build({
    configFile: join(RACINE, 'demo/vite.config.mjs'),
    logLevel: 'error',
    build: { outDir: dossier },
  });
  return { dossier, retirer, ...(await import('../demo/lecture.mjs')) };
}

const exemple = (id) =>
  JSON.parse(readFileSync(join(RACINE, `public/exemples/${id}.json`), 'utf8')).fichiers;

const programme = (id, fichiers, consigne) => ({ id, fichiers, consigne });
const essai = (id, contenu, consigne) => programme(id, [{ nom: 'main.py', contenu }], consigne);

// The three demos of the wiki, with the pinned examples of the editor, then small programs.
export const PROGRAMMES = {
  boutons: programme(
    'inovmicro/i03-boutons',
    exemple('inovmicro/i03-boutons'),
    'Garder le doigt sur A (LED rouge) ou sur B (LED bleue), puis relâcher.',
  ),
  thermometre: programme(
    'inovmicro/i11-thermometre',
    exemple('inovmicro/i11-thermometre'),
    'Faire glisser Température : la jauge et le message changent.',
  ),
  dino: programme(
    'activites/dino-steam',
    exemple('activites/dino-steam'),
    'MENU pour jouer, puis A (petit saut) ou B (grand saut) avant chaque cactus. Perdu ? MENU pour rejouer.',
  ),
  question: essai(
    'question',
    "nom = input('Prénom ? ')\nprint('Bonjour', nom)\nage = input('Âge ? ')\nprint(age, 'ans')\n",
    'Répondre aux questions.',
  ),
  erreur: essai('erreur', "print('avant')\nprint(temperature)\n", 'Lire le texte affiché.'),
  mesures: essai(
    'mesures',
    "print('temps_ms;distance_mm')\nfor i in range(20):\n    print(i * 50, 100 + i * i, sep=';')\n",
    'Regarder les courbes.',
  ),
  bavard: essai(
    'bavard',
    'from steami import Temperature\nfrom time import sleep_ms\nt = Temperature()\nt.begin()\n' +
      "while True:\n    print('Température :', round(t.read(), 1), '°C')\n    sleep_ms(300)\n",
    'Faire glisser Température : le texte change.',
  ),
  lignes: essai(
    'lignes',
    "from time import sleep_ms\nfor i in range(60):\n    print('ligne', i)\nn = 0\n" +
      "while True:\n    n += 1\n    print('suite', n)\n    sleep_ms(300)\n",
    'Lire le texte affiché.',
  ),
  // The drivers of the library, without the classes of steami.
  pilotes: essai(
    'pilotes',
    'from time import sleep_ms\nfrom machine import I2C\nfrom ism330dl import ISM330DL\n' +
      "from vl53l1x import VL53L1X\ni2c = I2C('I2CINT')\nimu = ISM330DL(i2c)\nd = VL53L1X(i2c)\n" +
      "while True:\n    ax, ay, az = imu.acceleration_g()\n    print('d', d.read(), 'g', round(ay))\n    sleep_ms(300)\n",
    'Faire glisser Distance.',
  ),
  son: essai(
    'son',
    'from time import sleep_ms\nfrom steami import tone\ntone(440, 200)\nsleep_ms(300)\nwhile True:\n    sleep_ms(100)\n',
    'Activer le son, puis relancer.',
  ),
};

// window.envoyer(message): to the demo; window.recus: what it has said.
const PAGE = `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page du wiki</title>
<style>
  * { box-sizing: border-box }
  body { margin: 0; padding: 0 16px; font: 16px system-ui }
  body.sombre { background: #1b1b1d; color: #e3e3e3 }
  .bloc { max-width: 700px; margin: 0 auto }
  .long { height: 1500px }
  iframe { display: block; width: 100%; border: 1px solid #8888; border-radius: 6px }
</style></head>
<body><div class="bloc">
<h1>Page du wiki</h1><div class="long" style="height: 300px"></div>
<button id="simuler">Simuler</button><div id="place"></div><div class="long"></div>
</div>
<script type="module">
  const p = new URLSearchParams(location.search);
  if (!p.has('nu')) {
    await navigator.serviceWorker.register('/isolation.js');
    await navigator.serviceWorker.ready;
    if (!window.crossOriginIsolated) location.reload();
  }
  document.body.classList.toggle('sombre', p.get('theme') === 'sombre');
  const programme = (await (await fetch('/programmes.json')).json())[p.get('demo')];
  let cadre;
  window.recus = [];
  window.envoyer = (message) => cadre.contentWindow.postMessage(message, location.origin);
  window.addEventListener('message', ({ data, source, origin }) => {
    if (origin !== location.origin || source !== cadre?.contentWindow) return;
    window.recus.push(data);
    if (data.type !== 'steami-demo:prete' || p.has('muet')) return;
    window.envoyer({
      type: 'steami-demo:programme', contrat: Number(p.get('contrat') ?? 1),
      theme: p.get('theme') ?? 'clair', clavier: !p.has('sansClavier'), ...programme,
    });
  });
  document.getElementById('simuler').addEventListener('click', () => {
    cadre = document.createElement('iframe');
    cadre.title = 'Carte simulée';
    cadre.src = '${DOSSIER_DEMO}index.html';
    cadre.style.height = (p.get('hauteur') ?? 720) + 'px';
    document.getElementById('place').replaceChildren(cadre);
  });
  document.body.dataset.prete = '';
</script></body></html>`;

// The service worker of the wiki: that of the editor, which isolates the frames too.
function isolation() {
  const source = readFileSync(join(RACINE, 'public/isolation.js'), 'utf8');
  if (source.includes("'iframe'")) return source;
  const avec = source.replace("['document', ", "['document', 'iframe', ");
  if (avec === source) throw new Error('public/isolation.js: DESTINATIONS not found');
  return avec;
}

// The programs as the wiki gives them: with what each one uses.
const lus = (lireProgramme) =>
  Object.fromEntries(
    Object.entries(PROGRAMMES).map(([nom, p]) => [
      nom,
      { ...p, lecture: lireProgramme(p.fichiers) },
    ]),
  );

// repondre(nom, res): may answer in place of the site for a file of the demo; true when it does.
// Gives { url, servis, fermer }; servis: [{ nom, octets }], what went on the network.
export async function servirWiki({ dossier, lireProgramme }, { repondre = () => false } = {}) {
  const fixes = {
    '/': ['.html', PAGE],
    '/isolation.js': ['.js', isolation()],
    '/programmes.json': ['.json', JSON.stringify(lus(lireProgramme))],
  };
  const servis = [];
  const serveur = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const nom = pathname.replace(DOSSIER_DEMO, '');
    if (nom !== pathname && repondre(nom, res)) return;
    let type = extname(pathname);
    let contenu = null;
    if (fixes[pathname]) [type, contenu] = fixes[pathname];
    else if (nom !== pathname)
      contenu = await readFile(join(dossier, normalize(nom))).catch(() => null);
    if (contenu === null) {
      servis.push({ nom: pathname, octets: 0, absent: true });
      res.writeHead(404).end();
      return;
    }
    res.setHeader('Content-Type', TYPES[type] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', 'max-age=600');
    if (/html|javascript|css|json|wasm/.test(res.getHeader('Content-Type'))) {
      contenu = gzipSync(contenu);
      res.setHeader('Content-Encoding', 'gzip');
    }
    servis.push({ nom, octets: contenu.length });
    res.end(contenu);
  });
  await new Promise((r) => serveur.listen(0, 'localhost', r));
  return {
    servis,
    url: `http://localhost:${serveur.address().port}`,
    fermer() {
      serveur.closeAllConnections();
      return new Promise((r) => serveur.close(r));
    },
  };
}

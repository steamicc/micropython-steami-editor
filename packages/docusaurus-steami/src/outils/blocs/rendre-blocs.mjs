// Rendu SVG des blocs isolés (<Bloc type="…" />) : chaque bloc tel qu'il
// apparaît dans la boîte à outils de l'éditeur STeaMi de steamicc/interfaces,
// avec ses valeurs par défaut.
//
// Usage (appelé par generer.sh, navigateur lancé par
// with-steami-browser.sh d'interfaces, qui fournit STEAMI_URL et
// CHROME_DEVTOOLS_URL) :
//   bash <interfaces>/.github/scripts/with-steami-browser.sh <interfaces> \
//     node node_modules/@steamicc/docusaurus-steami/src/outils/blocs/rendre-blocs.mjs --out-dir <dossier> <type>...
// Écrit <dossier>/bloc__<type>.svg pour chaque bloc rendu et
// <dossier>/echecs-blocs.json ({ "<type>": "<raison>" }) ; code de sortie 1
// si un bloc échoue.
//
// Méthode reprise de render-blocks.mjs (steamicc/interfaces,
// .github/scripts/render-blocks.mjs, non modifié) : même page de l'éditeur, même
// fenêtre fixe, même fonction Blockly.VittaScreenshot.workspaceSvg et même
// normalisation (ids renommés dans l'ordre d'apparition, aria-label retirés),
// pour un SVG reproductible octet pour octet. Le XML du bloc est celui de la
// boîte à outils chargée par l'éditeur (assistants Set et textes {…} déjà
// résolus) : premier bloc de ce type dans la palette, sinon
// ToolboxManager.getXmlByBlockType (blockDB.js), avec la même substitution des
// textes que la boîte à outils.
import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delai } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const { fichierBloc, TYPE_VALIDE } = createRequire(import.meta.url)('../../greffon/blocs.cjs');

/**
 * Renomme dans l'ordre d'apparition les ids que Blockly tire au hasard
 * (chemins de découpe, motifs, filtres, blocs) et retire les aria-label, calculés
 * paresseusement par Blockly et non dessinés. Copie de normalize() de
 * render-blocks.mjs.
 */
export function normaliser(svg) {
  const ids = new Map();
  const attrId = /\b(id|data-id)="([^"]*)"/g;
  for (const m of svg.matchAll(attrId)) {
    if (!ids.has(m[2])) ids.set(m[2], `b${ids.size + 1}`);
  }
  let sortie = svg.replace(attrId, (_, nom, id) => `${nom}="${ids.get(id)}"`);
  sortie = sortie.replace(/url\(#([^)]*)\)/g, (m, id) =>
    ids.has(id) ? `url(#${ids.get(id)})` : m,
  );
  sortie = sortie.replace(/\b(xlink:href|href)="#([^"]*)"/g, (m, nom, id) =>
    ids.has(id) ? `${nom}="#${ids.get(id)}"` : m,
  );
  return sortie.replace(/ aria-label="[^"]*"/g, '');
}

// Évalué dans la page de l'éditeur : XML du bloc, ou erreur si le type est inconnu.
const XML_DU_BLOC = (type) => `(() => {
  const type = ${JSON.stringify(type)};
  if (!Blockly.Blocks[type]) throw new Error("type de bloc inconnu de l'éditeur");
  let trouve = null;
  const parcourir = (elements) => {
    for (const e of elements || []) {
      if (trouve) return;
      if (e.kind === 'block' && typeof e.blockxml === 'string'
        && e.blockxml.startsWith('<block type="' + type + '"')) trouve = e.blockxml;
      else if (e.contents) parcourir(e.contents);
    }
  };
  parcourir(Main.getToolboxManager()._getToolboxTreeContent());
  if (trouve) return trouve;
  let xml = ToolboxManager.getXmlByBlockType(type);
  if (!xml) throw new Error("type de bloc inconnu de l'éditeur");
  if (Blockly.MESSAGES !== undefined) {
    xml = xml.replace(/(^|[^%]){(\\w+)}/g, (m, p1, p2) => p1 + Blockly.MESSAGES[p2]);
  }
  return xml;
})()`;

async function jusqua(description, predicat, delaiMax = 30000) {
  const fin = Date.now() + delaiMax;
  do {
    const valeur = await predicat();
    if (valeur) return valeur;
    await delai(120);
  } while (Date.now() < fin);
  throw new Error(`${description} : délai dépassé`);
}

// Onglet Chrome piloté par le protocole DevTools (comme openTab de render-blocks.mjs).
async function ouvrirOnglet(devtools) {
  await jusqua('Chrome DevTools prêt', async () => {
    try {
      const r = await fetch(new URL('/json/version', devtools), {
        signal: AbortSignal.timeout(1000),
      });
      return r.ok;
    } catch {
      return false;
    }
  });
  const url = new URL('/json/new', devtools);
  url.search = 'about:blank';
  const reponse = await fetch(url, { method: 'PUT', signal: AbortSignal.timeout(5000) });
  if (!reponse.ok) throw new Error(`Impossible de créer un onglet Chrome : ${reponse.status}`);
  const onglet = await reponse.json();
  const socket = new WebSocket(onglet.webSocketDebuggerUrl);
  const attente = new Map();
  let dernier = 0;
  socket.addEventListener('message', (evenement) => {
    const message = JSON.parse(evenement.data);
    attente.get(message.id)?.(message);
  });
  await new Promise((resoudre, rejeter) => {
    const minuterie = setTimeout(
      () => rejeter(new Error('websocket Chrome : délai dépassé')),
      5000,
    );
    socket.addEventListener(
      'open',
      () => {
        clearTimeout(minuterie);
        resoudre();
      },
      { once: true },
    );
    socket.addEventListener(
      'error',
      () => {
        clearTimeout(minuterie);
        rejeter(new Error('websocket Chrome en échec'));
      },
      { once: true },
    );
  });
  function requete(methode, parametres = {}) {
    const id = ++dernier;
    return new Promise((resoudre, rejeter) => {
      const minuterie = setTimeout(() => {
        attente.delete(id);
        rejeter(new Error(`${methode} : délai dépassé`));
      }, 30000);
      attente.set(id, (message) => {
        clearTimeout(minuterie);
        attente.delete(id);
        if (message.error) rejeter(new Error(message.error.message));
        else resoudre(message.result);
      });
      socket.send(JSON.stringify({ id, method: methode, params: parametres }));
    });
  }
  async function evaluer(expression) {
    const resultat = await requete('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (resultat.exceptionDetails) {
      const exception = resultat.exceptionDetails.exception;
      throw new Error(exception?.description ?? resultat.exceptionDetails.text);
    }
    return resultat.result.value;
  }
  async function fermer() {
    socket.close();
    await fetch(new URL(`/json/close/${onglet.id}`, devtools), {
      signal: AbortSignal.timeout(5000),
    }).catch(() => {});
  }
  return { requete, evaluer, fermer };
}

async function principal(args) {
  let dossier = null;
  const types = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out-dir') dossier = args[++i];
    else types.push(args[i]);
  }
  if (!dossier || types.length === 0) {
    console.error(
      'Usage : node node_modules/@steamicc/docusaurus-steami/src/outils/blocs/rendre-blocs.mjs --out-dir <dossier> <type>...',
    );
    process.exit(2);
  }
  const page = new URL(process.env.STEAMI_URL ?? 'http://127.0.0.1:8000/steami/');
  page.searchParams.set('mode', 'blocks');
  page.searchParams.delete('simu');
  const devtools = new URL(process.env.CHROME_DEVTOOLS_URL ?? 'http://127.0.0.1:9222');

  await fs.mkdir(dossier, { recursive: true });
  const echecs = {};
  const onglet = await ouvrirOnglet(devtools);
  try {
    await onglet.requete('Page.enable');
    // Fenêtre et densité fixes : la mise en page ne dépend pas de la machine.
    await onglet.requete('Emulation.setDeviceMetricsOverride', {
      width: 1400,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await onglet.requete('Page.navigate', { url: page.toString() });
    await jusqua('Blockly, CodeManager et la boîte à outils chargés', () =>
      onglet.evaluer(`Boolean(window.Blockly && Blockly.getMainWorkspace && Blockly.getMainWorkspace()
        && typeof CodeManager !== "undefined" && Blockly.VittaScreenshot && Blockly.VittaScreenshot.workspaceSvg
        && typeof Main !== "undefined" && Main.getToolboxManager
        && Main.getToolboxManager()._getToolboxTreeContent().length > 0)`),
    );
    for (const type of types) {
      try {
        if (!TYPE_VALIDE.test(type)) throw new Error('type invalide');
        const bloc = await onglet.evaluer(XML_DU_BLOC(type));
        const xml = `<xml xmlns="https://developers.google.com/blockly/xml">${bloc}</xml>`;
        const svg = await onglet.evaluer(`(async () => {
          const cm = CodeManager.getSharedInstance();
          const ws = Blockly.getMainWorkspace();
          ws.clear();
          cm._xmlToWorkspace(${JSON.stringify(xml)});
          ws.cleanUp();
          // Le rendu dépend de la mesure des textes : le laisser finir.
          await new Promise((resolve) => setTimeout(resolve, 300));
          const blocs = ws.getTopBlocks(false);
          if (blocs.length !== 1 || blocs[0].type !== ${JSON.stringify(type)}) {
            throw new Error('bloc non chargé dans l\\'espace de travail');
          }
          return Blockly.VittaScreenshot.workspaceSvg(ws, '');
        })()`);
        const fichier = path.join(dossier, `${fichierBloc(type)}.svg`);
        await fs.writeFile(fichier, normaliser(svg));
        console.log(`[OK] ${type} -> ${fichier}`);
      } catch (err) {
        echecs[type] = err.message.split('\n')[0].replace(/^Error: /, '');
        console.error(`[ÉCHEC] ${type} : ${echecs[type]}`);
      }
    }
  } finally {
    await onglet.fermer();
  }
  await fs.writeFile(
    path.join(dossier, 'echecs-blocs.json'),
    `${JSON.stringify(echecs, null, 2)}\n`,
  );
  process.exit(Object.keys(echecs).length > 0 ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await principal(process.argv.slice(2));
}

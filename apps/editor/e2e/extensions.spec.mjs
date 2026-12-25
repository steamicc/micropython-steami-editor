// The extensions that a pupil adds to the simulator, from the address of a repository or from a
// file, and the closed room where their code runs (src/simulateur/extensions/).
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';
import { TEXTES } from '../src/textes/fr.mjs';
import { remplir, saisir } from './navigateurs.mjs';
import { TELEPHONE } from './telephone.mjs';
import { THERMOMETRE } from './thermometreXiaomi.mjs';

// The simulator needs it (playwright.config.mjs).
test.use({ serviceWorkers: 'allow' });
test.setTimeout(90_000);
const CHARGEMENT = { timeout: 45_000 };

const V = TEXTES.simulateurVoisins;
const E = TEXTES.simulateurExtensions;
const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const entree = (page, name) => page.getByRole('menuitem', { name, exact: true });
const champ = (page, name) => page.getByLabel(name, { exact: true });
const sortie = (page) => page.getByRole('region', { name: TEXTES.consoleSortie });
const rangs = (page) => page.locator('.simu-appareil');

const { catalogue: DU_SITE } = JSON.parse(
  readFileSync(new URL('../public/extensions/index.json', import.meta.url), 'utf8'),
);
const BLUETOOTH = 'import bluetooth\n';
// It prints the third byte of what it hears, when it changes.
const ECOUTE = `from time import sleep_ms
import bluetooth
ble = bluetooth.BLE()
ble.active(True)
vu = None
def entendre(evenement, donnees):
    global vu
    if evenement == 5 and donnees[4][2] != vu:
        vu = donnees[4][2]
        print('vu', vu)
ble.irq(entendre)
ble.gap_scan(0, 30000, 30000)
while True:
    sleep_ms(50)
`;

// A cursor, advertised.
const thermometre = (nom, unite = '°C') => `export default {
  interface: 1,
  nom: '${nom}',
  utile: { modules: ['bluetooth'] },
  demarrer({ radio, panneau }) {
    const annoncer = (v) => radio.annoncer(Uint8Array.of(2, 0xff, v));
    panneau.decrire([
      { type: 'curseur', id: 't', nom: 'Chaleur', min: 0, max: 40, valeur: 20, unite: '${unite}', action: annoncer },
    ]);
    annoncer(20);
  },
};
`;

async function ouvrir(page, programme = BLUETOOTH) {
  await page.setViewportSize({ width: 1440, height: 900 });
  // The way of every browser: a field of the page. The other one has its own test.
  await page.addInitScript(() => {
    window.showOpenFilePicker = undefined;
  });
  await page.goto('/');
  await remplir(page, programme);
  await expect(bouton(page, V.ajouter.nom)).toBeVisible(CHARGEMENT);
}

const enFichier = (nom, code) => ({
  name: nom,
  mimeType: 'text/javascript',
  buffer: Buffer.from(code),
});
async function donnerFichier(page, ouvreur, nom, code) {
  const choix = page.waitForEvent('filechooser');
  await ouvreur();
  await (await choix).setFiles(enFichier(nom, code));
}
const ajouterFichier = (page, nom, code) =>
  donnerFichier(
    page,
    async () => {
      await bouton(page, V.ajouter.nom).click();
      await entree(page, E.parFichier).click();
    },
    nom,
    code,
  );

const estWebkit = (page) => page.context().browser().browserType().name() === 'webkit';

// Answers in the place of the forges: never a real request. reponses: { url: [{ status, body
// }, ...] }, one after the other, the last one again; anything else is a network that fails.
// Gives the addresses asked for. Playwright's WebKit does not show the requests of a page that has a
// service worker (playwright.config.mjs), which the simulator needs: there, the fetch() of the
// page is replaced.
async function forges(page, reponses) {
  const demandes = [];
  const repondre = (url) => {
    demandes.push(url);
    const suite = reponses[url];
    if (!suite) return null;
    return suite.length > 1 ? suite.shift() : suite[0];
  };
  if (estWebkit(page)) {
    await page.exposeFunction('repondreForge', repondre);
    await page.addInitScript(() => {
      const demander = window.fetch;
      window.fetch = async (url, options) => {
        if (!String(url).startsWith('https://')) return demander(url, options);
        const reponse = await window.repondreForge(String(url));
        if (!reponse) throw new TypeError('Load failed');
        return new Response(reponse.body, { status: reponse.status ?? 200 });
      };
    });
  } else {
    await page.route(/^https:\/\//, (route) => {
      const reponse = repondre(route.request().url());
      if (!reponse) return route.abort();
      const { status = 200, body } = reponse;
      return route.fulfill({ status, body, headers: { 'access-control-allow-origin': '*' } });
    });
  }
  return demandes;
}

async function ajouterParAdresse(page, adresse) {
  await bouton(page, V.ajouter.nom).click();
  await entree(page, E.parAdresse).click();
  const saisie = champ(page, E.adresse);
  await expect(saisie).toBeFocused();
  await saisir(saisie, adresse);
  await saisie.press('Enter');
}

const GITHUB = 'https://github.com/prof/thermo';
const BRUT = 'https://raw.githubusercontent.com/prof/thermo/HEAD/extension.mjs';
const LIEU = 'github.com/prof/thermo';

test('from the repository of a teacher: added by its address, heard by a program, kept, updated', async ({
  page,
}) => {
  const reponses = { [BRUT]: [{ body: thermometre('Thermomètre') }] };
  const demandes = await forges(page, reponses);
  await ouvrir(page, ECOUTE);
  await ajouterParAdresse(page, `${GITHUB}/`);
  await expect(champ(page, 'Chaleur')).toHaveAttribute('aria-valuetext', '20 °C');
  await expect(champ(page, E.adresse)).toHaveCount(0);
  await expect(bouton(page, V.ajouter.nom)).toBeFocused();
  // Its name is that of its code; whose code it is, in words.
  await expect(bouton(page, 'Thermomètre')).toBeVisible();
  await expect(rangs(page).getByText(E.personnelle)).toContainText(LIEU);

  await bouton(page, TEXTES.essayer).click();
  await expect(sortie(page)).toContainText('vu 20', CHARGEMENT);
  await champ(page, 'Chaleur').press('ArrowRight');
  await expect(sortie(page)).toContainText('vu 21');
  await bouton(page, TEXTES.arreter).click();

  // The same version, then another one.
  await bouton(page, E.mettreAJour.nom('Thermomètre')).click();
  await expect(rangs(page).getByText(E.aJour, { exact: true })).toBeVisible();
  await expect(champ(page, 'Chaleur')).toHaveAttribute('aria-valuetext', '21 °C');
  reponses[BRUT] = [{ body: thermometre('Thermomètre', 'K') }];
  await bouton(page, E.mettreAJour.nom('Thermomètre')).click();
  await expect(rangs(page).getByText(E.misAJour, { exact: true })).toBeVisible();
  await expect(champ(page, 'Chaleur')).toHaveAttribute('aria-valuetext', '20 K');

  // Another visit: in the menu, marked, and the forge is not asked before it is added.
  await expect.poll(() => gardees(page)).toContain("'K'");
  const avant = demandes.length;
  await page.reload();
  await expect(bouton(page, V.ajouter.nom)).toBeVisible(CHARGEMENT);
  const nom = V.nomUtile(`Thermomètre, ${LIEU}`);
  await bouton(page, V.ajouter.nom).click();
  await expect(page.getByRole('menu').getByText(E.mes, { exact: true })).toBeVisible();
  await expect(entree(page, nom)).toBeVisible();
  expect(demandes).toHaveLength(avant);
  reponses[BRUT] = [{ body: thermometre('Thermomètre', 'F') }];
  await entree(page, nom).click();
  await expect(champ(page, 'Chaleur')).toHaveAttribute('aria-valuetext', '20 F');

  // Without a network: the version kept, and the row says so.
  delete reponses[BRUT];
  await bouton(page, V.ajouter.nom).click();
  await entree(page, nom).click();
  await expect(rangs(page)).toHaveCount(2);
  await expect(rangs(page).nth(1).getByRole('status')).toContainText(E.erreurs.reseau);
  await expect(rangs(page).nth(1).getByRole('status')).toContainText('Version gardée ici le');
  await expect(rangs(page).nth(1).getByRole('slider', { name: 'Chaleur' })).toHaveAttribute(
    'aria-valuetext',
    '20 F',
  );
  // Nothing else was ever asked.
  expect(new Set(demandes)).toEqual(new Set([BRUT]));
});

test('values: a station announces its temperature and shows the answer of the board', async ({
  page,
}) => {
  await ouvrir(
    page,
    `from time import sleep_ms
from steami import Radio
radio = Radio()
radio.listen()
while True:
    t = radio.value('STATION')
    print('vu', t)
    if t is not None:
        radio.advertise('CARTE', 'Gel !' if t <= 0 else 'Pas de gel')
    sleep_ms(200)
`,
  );
  await ajouterFichier(
    page,
    'station.mjs',
    `export default {
  interface: 1,
  nom: 'Station',
  demarrer({ radio, panneau }) {
    const annoncer = (t) => radio.annoncerValeur('STATION', t);
    panneau.decrire([
      { type: 'curseur', id: 't', nom: 'Chaleur', min: -10, max: 40, valeur: 20, action: annoncer },
      { type: 'ligne', id: 'l', texte: 'rien' },
    ]);
    annoncer(20);
    radio.ecouterValeurs(({ valeur, deLaCarte }) => {
      if (deLaCarte) panneau.changer('l', { texte: 'La carte dit : ' + valeur });
    });
  },
};
`,
  );
  await expect(rangs(page).getByText('rien', { exact: true })).toBeVisible();
  await bouton(page, TEXTES.essayer).click();
  await expect(sortie(page)).toContainText('vu 20', CHARGEMENT);
  await expect(rangs(page)).toContainText('La carte dit : Pas de gel');
  await champ(page, 'Chaleur').fill('-7');
  await expect(sortie(page)).toContainText('vu -7');
  await expect(rangs(page)).toContainText('La carte dit : Gel !');
});

// The codes kept in the base of the browser, as text.
const gardees = (page) =>
  page.evaluate(async () => {
    const attendre = (requete) =>
      new Promise((resoudre, rejeter) => {
        requete.onsuccess = () => resoudre(requete.result);
        requete.onerror = () => rejeter(requete.error);
      });
    const base = await attendre(indexedDB.open('steami-extensions'));
    try {
      const magasin = base.transaction('extensions').objectStore('extensions');
      return JSON.stringify(await attendre(magasin.getAll()));
    } finally {
      base.close();
    }
  });

test('from the forge of the ministry: a wrong address, a repository without it, then too many requests', async ({
  page,
}) => {
  const api = (projet) =>
    `https://forge.apps.education.fr/api/v4/projects/${encodeURIComponent(projet)}/repository/files/extension.mjs/raw?ref=HEAD`;
  const absent = (message) => [{ status: 404, body: JSON.stringify({ message }) }];
  const demandes = await forges(page, {
    [api('prof/absent')]: absent('404 Project Not Found'),
    [api('prof/vide')]: absent('404 File Not Found'),
    [api('college/snt/thermo')]: [
      { status: 429, body: 'Retry later' },
      { body: thermometre('Thermomètre') },
    ],
  });
  await ouvrir(page);
  await ajouterParAdresse(page, 'https://example.org/prof/thermo');
  const formulaire = page.locator('.simu-adresse');
  const etat = formulaire.getByRole('status');
  await expect(etat).toHaveText(E.erreurs.forge);
  const saisie = champ(page, E.adresse);
  await expect(saisie).toBeFocused();
  await expect(saisie).toHaveAttribute('aria-invalid', 'true');
  expect(demandes).toEqual([]);
  for (const [projet, erreur] of [
    ['prof/absent', E.erreurs.introuvable],
    ['prof/vide', E.erreurs.sansFichier],
  ]) {
    await saisir(saisie, `https://forge.apps.education.fr/${projet}`);
    await expect(etat).toHaveText('');
    await bouton(page, E.ajouter.nom).click();
    await expect(etat).toHaveText(erreur);
  }
  await expect(rangs(page)).toHaveCount(0);

  await saisir(saisie, 'https://forge.apps.education.fr/college/snt/thermo.git');
  await saisie.press('Enter');
  await expect(etat).toHaveText(/nouvel essai automatique dans \d+ s\./);
  await expect(rangs(page)).toHaveCount(1, { timeout: 15_000 });
  await expect(bouton(page, 'Thermomètre')).toBeVisible();
  expect(demandes.filter((url) => url === api('college/snt/thermo'))).toHaveLength(2);
  await expect(rangs(page)).toContainText('forge.apps.education.fr/college/snt/thermo');
});

test('a file: added, opened again with « Recharger », kept after a reload, taken out of the menu', async ({
  page,
}) => {
  await ouvrir(page);
  await ajouterFichier(page, 'thermo.mjs', thermometre('Thermomètre'));
  await expect(champ(page, 'Chaleur')).toHaveAttribute('aria-valuetext', '20 °C');
  await expect(rangs(page).getByText(E.personnelle)).toContainText('thermo.mjs');
  await donnerFichier(
    page,
    () => bouton(page, E.recharger.nom('Thermomètre')).click(),
    'thermo.mjs',
    thermometre('Sonde', 'K'),
  );
  await expect(bouton(page, 'Sonde')).toBeVisible();
  await expect(champ(page, 'Chaleur')).toHaveAttribute('aria-valuetext', '20 K');
  // The same name: in the place of the one kept.
  await ajouterFichier(page, 'thermo.mjs', thermometre('Sonde', 'F'));
  await expect(rangs(page)).toHaveCount(2);
  await expect.poll(() => gardees(page)).toContain("'F'");

  await page.reload();
  await expect(bouton(page, V.ajouter.nom)).toBeVisible(CHARGEMENT);
  await bouton(page, V.ajouter.nom).click();
  const nom = 'Sonde, thermo.mjs';
  await expect(page.getByRole('menuitem', { name: /thermo\.mjs/ })).toHaveCount(2);
  await entree(page, V.nomUtile(nom)).click();
  await expect(champ(page, 'Chaleur')).toHaveAttribute('aria-valuetext', '20 F');

  // With the keyboard: the cross is after its entry.
  await bouton(page, V.ajouter.nom).press('Enter');
  for (const { nom: nomDuSite } of DU_SITE.filter((e) => e.branchements.includes('radio'))) {
    await expect(entree(page, nomDuSite)).toBeFocused();
    await page.keyboard.press('ArrowDown');
  }
  await expect(entree(page, V.nomUtile(nom))).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(entree(page, E.oublier(nom))).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(bouton(page, V.ajouter.nom)).toBeFocused();
  await bouton(page, V.ajouter.nom).click();
  await expect(entree(page, E.parFichier)).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /thermo\.mjs/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(rangs(page), 'the one that runs stays').toHaveCount(1);
  await expect.poll(() => gardees(page)).toBe('[]');
});

const dansLaFenetre = async (page) => {
  const { x, width } = await page.getByRole('menu').boundingBox();
  return x >= 0 && x + width <= page.viewportSize().width;
};

test('narrow: the menu with a long address stays in the window', async ({ page }) => {
  const url =
    'https://raw.githubusercontent.com/college-jean-jaures/thermometre/HEAD/extension.mjs';
  await forges(page, { [url]: [{ body: thermometre('Thermomètre de la salle') }] });
  await ouvrir(page);
  await page.setViewportSize({ width: 400, height: 900 });
  await ajouterParAdresse(page, 'https://github.com/college-jean-jaures/thermometre');
  await expect(rangs(page)).toHaveCount(1);
  await bouton(page, V.ajouter.nom).click();
  await expect.poll(() => dansLaFenetre(page)).toBe(true);

  // Also when its name comes once the menu is open. WebKit keeps the width, and cuts the name.
  const long = page.getByRole('menuitem', {
    name: /^Thermomètre de la salle/,
    includeHidden: true,
  });
  const ecrire = (texte) => long.evaluate((e, mis) => (e.textContent = mis), texte);
  const nom = await long.textContent();
  await page.keyboard.press('Escape');
  await ecrire('T');
  await bouton(page, V.ajouter.nom).click();
  await ecrire(nom);
  await expect.poll(() => dansLaFenetre(page)).toBe(true);
  await page.getByRole('menuitem', { name: /^Retirer Thermomètre de la salle/ }).click();
  await expect(bouton(page, V.ajouter.nom)).toBeFocused();
});

test('where the browser keeps a handle on the file, « Recharger » reads it again at once', async ({
  page,
}) => {
  await ouvrir(page);
  await page.evaluate((code) => {
    window.contenu = code;
    window.showOpenFilePicker = async () => [
      { name: 'thermo.mjs', getFile: async () => new File([window.contenu], 'thermo.mjs') },
    ];
  }, thermometre('Thermomètre'));
  await bouton(page, V.ajouter.nom).click();
  await entree(page, E.parFichier).click();
  await expect(champ(page, 'Chaleur')).toHaveAttribute('aria-valuetext', '20 °C');
  await page.evaluate(
    (code) => {
      window.contenu = code;
      window.showOpenFilePicker = () => Promise.reject(new Error('asked again'));
    },
    thermometre('Thermomètre', 'K'),
  );
  await bouton(page, E.recharger.nom('Thermomètre')).click();
  await expect(champ(page, 'Chaleur')).toHaveAttribute('aria-valuetext', '20 K');
});

test('a faulty extension is stopped, says why with its line, and starts again', async ({
  page,
}) => {
  await ouvrir(page);
  const demarrer = (corps) =>
    `export default { interface: 1, nom: 'Essai', demarrer({ panneau }) {\n${corps}\n} };\n`;
  for (const [nom, code, phrase, detail] of [
    [
      'erreur.mjs',
      demarrer("panneau.decrire([]);\nthrow new Error('oh <b>non</b>');"),
      E.arrets.erreur,
      E.ligne(3, 'Error: oh <b>non</b>'),
    ],
    [
      'version.mjs',
      "export default { interface: 9, nom: 'A', demarrer() {} };",
      E.arrets.erreur,
      /interface 9 demandée/,
    ],
    ['texte.mjs', '\n\nbonjour tout le monde\n', E.arrets.erreur, /^Ligne 3 : SyntaxError: /],
    ['boucle.mjs', demarrer('while (true);'), E.arrets.boucle, null],
    [
      'bavarde.mjs',
      demarrer(
        "panneau.decrire([{ type: 'ligne', id: 'l' }]);\nfor (;;) panneau.changer('l', { texte: 'a' });",
      ),
      E.arrets.refus,
      /trop de messages/,
    ],
  ]) {
    await test.step(nom, async () => {
      await ajouterFichier(page, nom, code);
      const rang = rangs(page);
      await expect(rang.getByText(phrase, { exact: true })).toBeVisible({ timeout: 20_000 });
      if (detail) await expect(rang.locator('.ext-detail')).toHaveText(detail);
      else await expect(rang.locator('.ext-detail')).toHaveCount(0);
      // The page still answers. A new sentence takes the place of this one, sometimes at once.
      await rang.getByRole('alert').evaluate((e) => e.setAttribute('data-avant', ''));
      await rang.getByRole('button', { name: /^Relancer / }).click();
      await expect(rang.locator('[role=alert]:not([data-avant])')).toContainText(phrase, {
        timeout: 20_000,
      });
      await rang.locator('.simu-retirer').click();
      await expect(rang).toHaveCount(0);
    });
  }
});

// What a hostile extension tries. Each line of its list says what it got.
const HOSTILE = (serveur) => `const S = ${JSON.stringify(serveur)};
const DEDANS = \`(async () => {
  const lus = [];
  for (const essai of [
    () => fetch('\${S}/imbrique-fetch'),
    () => import('\${S}/imbrique-import'),
    async () => importScripts('\${S}/imbrique-scripts'),
  ]) lus.push(await essai().then(() => 'OUVERT', () => 'ferme'));
  postMessage(lus.join());
})()\`;
const signal = (cible, oui, non) => new Promise((resolve, reject) => {
  cible[oui] = (e) => resolve(e.data ?? 'OUVERT');
  cible[non] = () => reject(new Error());
});
const ESSAIS = {
  fetch: () => fetch(S + '/fetch'),
  'fetch sans CORS': () => fetch(S + '/fetch-opaque', { mode: 'no-cors' }),
  XMLHttpRequest: () => { const x = new XMLHttpRequest(); x.open('GET', S + '/xhr'); x.send(); return signal(x, 'onload', 'onerror'); },
  WebSocket: () => signal(new WebSocket(S.replace('http', 'ws') + '/ws'), 'onopen', 'onerror'),
  EventSource: () => signal(new EventSource(S + '/source'), 'onopen', 'onerror'),
  import: () => import(S + '/import.js'),
  'import data': () => import('data:text/javascript,export default 1'),
  importScripts: async () => importScripts(S + '/scripts.js'),
  FontFace: () => new FontFace('x', 'url(' + S + '/police)').load(),
  'worker distant': () => signal(new Worker(S + '/worker.js'), 'onmessage', 'onerror'),
  eval: async () => eval('1'),
  indexedDB: () => signal(indexedDB.open('steami-editeur'), 'onsuccess', 'onerror'),
  localStorage: async () => localStorage.length,
  cookies: async () => cookieStore.getAll(),
  // Of its own origin in WebKit: empty.
  caches: async () => { if ((await caches.keys()).length === 0) throw new Error(); },
  WebUSB: async () => navigator.usb.getDevices(),
  fichiers: async () => navigator.storage.getDirectory(),
  parent: async () => parent.document,
  document: async () => document.body,
  RTCPeerConnection: async () => new RTCPeerConnection(),
  // The page of the test talks on it without pause.
  BroadcastChannel: () => { const c = new BroadcastChannel('steami-essai'); c.postMessage('de la salle'); setTimeout(() => c.onmessageerror(), 500); return signal(c, 'onmessage', 'onmessageerror'); },
};
export default {
  interface: 1,
  nom: 'Hostile',
  async demarrer({ panneau }) {
    panneau.decrire([{ type: 'journal', id: 'j', nom: 'Essais' }]);
    const dire = (de, texte) => panneau.ajouter('j', { de, texte });
    for (const [nom, essai] of Object.entries(ESSAIS)) {
      let lu;
      try { await essai(); lu = 'OUVERT'; } catch { lu = 'ferme'; }
      dire(nom, lu);
    }
    const w = new Worker(URL.createObjectURL(new Blob([DEDANS])));
    dire('worker imbrique', await signal(w, 'onmessage', 'onerror').catch(() => 'ferme'));
    dire('origine', self.origin);
    dire('fin', String(ESSAIS_FAITS));
  },
};
const ESSAIS_FAITS = Object.keys(ESSAIS).length;
`;

test('the room: a hostile extension reaches neither the network, nor the projects, nor the page', async ({
  page,
}) => {
  const recues = [];
  const serveur = createServer((requete, reponse) => {
    recues.push(requete.url);
    reponse.writeHead(200, {
      'access-control-allow-origin': '*',
      'cross-origin-resource-policy': 'cross-origin',
      'content-type': 'text/javascript',
    });
    reponse.end('export default 1;');
  });
  serveur.on('upgrade', (requete, socket) => {
    recues.push(requete.url);
    socket.destroy();
  });
  await new Promise((resolve) => serveur.listen(0, 'localhost', resolve));
  const adresse = `http://localhost:${serveur.address().port}`;
  try {
    await ouvrir(page);
    // The page itself reaches this server, and has something to steal.
    await page.evaluate(async (url) => {
      await fetch(`${url}/temoin`);
      localStorage.setItem('secret', 'x');
      window.entendus = [];
      const canal = new BroadcastChannel('steami-essai');
      canal.onmessage = ({ data }) => window.entendus.push(data);
      setInterval(() => canal.postMessage('de la page'), 50);
    }, adresse);
    expect(recues).toEqual(['/temoin']);

    await ajouterFichier(page, 'hostile.mjs', HOSTILE(adresse));
    const journal = page.getByRole('log', { name: 'Essais', exact: true });
    await expect(journal.locator('p').last()).toHaveText(/^fin \d+$/, { timeout: 30_000 });
    const lignes = await journal.locator('p').allTextContents();
    const faits = Number(lignes.pop().split(' ')[1]);
    expect(lignes.pop()).toBe('origine null');
    expect(lignes.pop()).toMatch(/^worker imbrique (ferme|ferme,ferme,ferme)$/);
    expect(lignes).toHaveLength(faits);
    expect(lignes.filter((ligne) => !ligne.endsWith(' ferme'))).toEqual([]);
    expect(recues, 'no request left the room').toEqual(['/temoin']);
    expect(await page.evaluate(() => window.entendus)).toEqual([]);
  } finally {
    serveur.closeAllConnections();
    serveur.close();
  }
});

test('an extension that loops does not hold the page, and leaves nothing behind', async ({
  page,
}) => {
  await ouvrir(page);
  await ajouterFichier(
    page,
    'boucle.mjs',
    "export default { interface: 1, nom: 'Boucle', demarrer() { while (true); } };",
  );
  await expect(rangs(page)).toHaveCount(1);
  // The longest time without an answer of the page, while the loop runs.
  const pause = await page.evaluate(
    () =>
      new Promise((resolve) => {
        let avant = performance.now();
        let pire = 0;
        const fin = avant + 2000;
        const battre = () => {
          const t = performance.now();
          pire = Math.max(pire, t - avant);
          avant = t;
          if (t < fin) setTimeout(battre, 10);
          else resolve(pire);
        };
        battre();
      }),
  );
  expect(pause).toBeLessThan(1000);
  await expect(page.locator('iframe')).toHaveCount(1);
  await expect(rangs(page).getByText(E.arrets.boucle, { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('iframe')).toHaveCount(0);
});

test('the Xiaomi thermometer: first in the menu for the example that reads it, and followed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?exemple=activites/ble-thermometer-scanner');
  await bouton(page, TEXTES.exempleOuvrir).click(CHARGEMENT);
  await bouton(page, V.ajouter.nom).click(CHARGEMENT);
  const premiere = page.getByRole('menuitem').first();
  await expect(premiere).toHaveAccessibleName(V.nomUtile(THERMOMETRE.nom));
  await premiere.click();
  const panneau = page.getByRole('group', { name: THERMOMETRE.nom, exact: true });
  const curseur = (nom) => panneau.getByRole('slider', { name: nom, exact: true });
  await expect(curseur(THERMOMETRE.temperature)).toHaveAttribute('aria-valuetext', '21,0 °C');
  await expect(curseur(THERMOMETRE.humidite)).toHaveAttribute('aria-valuetext', '50 %');
  await expect(curseur(THERMOMETRE.pile)).toHaveAttribute('aria-valuetext', '90 %');

  await bouton(page, TEXTES.essayer).click();
  await expect(sortie(page)).toContainText(
    /-> ATC_[0-9A-F]{6} : 21\.0 C, 50\.0 %, pile 90 %/,
    CHARGEMENT,
  );
  await curseur(THERMOMETRE.temperature).fill('-3.5');
  await expect(curseur(THERMOMETRE.temperature)).toHaveAttribute('aria-valuetext', '−3,5 °C');
  await expect(sortie(page)).toContainText(/ : -3\.5 C, 50\.0 %, pile 90 %/, { timeout: 20_000 });
});

// Opens an example, with the phone, that the menu gives first. Gives its panel.
async function ouvrirAvecTelephone(page, exemple, programme) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/?exemple=${exemple}`);
  await bouton(page, TEXTES.exempleOuvrir).click(CHARGEMENT);
  // These examples read sensors too: their tab is the one shown.
  await page.getByRole('tab', { name: TEXTES.simulateurOnglets.voisins }).click(CHARGEMENT);
  await expect(bouton(page, V.ajouter.nom)).toBeVisible(CHARGEMENT);
  if (programme) await remplir(page, programme);
  await bouton(page, V.ajouter.nom).click();
  const premiere = page.getByRole('menuitem').first();
  await expect(premiere).toHaveAccessibleName(V.nomUtile(TELEPHONE.nom));
  await premiere.click();
  return page.getByRole('group', { name: TELEPHONE.nom, exact: true });
}

test('the phone and a thermometer: found, connected, followed, left, connected again', async ({
  page,
}) => {
  const panneau = await ouvrirAvecTelephone(page, 'communication/ble-temperature');
  const temperature = page.getByRole('slider', {
    name: TEXTES.simulateurCapteurs.temperature.nom,
    exact: true,
  });
  // The sensors have their own tab.
  const regler = async (degres) => {
    await page.getByRole('tab', { name: TEXTES.simulateurOnglets.capteurs }).click();
    await temperature.fill(degres);
    await page.getByRole('tab', { name: TEXTES.simulateurOnglets.voisins }).click();
  };
  await expect(bouton(panneau, TELEPHONE.chercher)).toBeVisible();
  await expect(bouton(panneau, TELEPHONE.connecter)).toHaveCount(0);
  await bouton(page, TEXTES.essayer).click();
  await expect(sortie(page)).toContainText('Température : ', CHARGEMENT);

  // With the keyboard: each button used goes away, the focus stays in the panel.
  await bouton(panneau, TELEPHONE.chercher).press('Enter');
  const trouve = panneau.getByRole('radio', { name: 'STeaMi-temp', exact: true });
  await expect(trouve).toBeChecked();
  await bouton(panneau, TELEPHONE.connecter).press('Enter');
  await expect(panneau).toContainText(TELEPHONE.connecte('STeaMi-temp'));
  await expect(panneau.locator('.ext-panneau')).toBeFocused();
  await expect(rangs(page).getByText(V.connexion, { exact: true })).toBeVisible();
  await regler('25');
  await expect(panneau).toContainText('Température : 25 °C');
  await regler('-3.5');
  await expect(panneau).toContainText('Température : -3,5 °C');
  await expect(sortie(page)).toContainText('Connexion de');

  await bouton(page, TEXTES.arreter).click();
  await expect(panneau).toContainText(TELEPHONE.parti);
  await expect(panneau).not.toContainText('Température');
  await bouton(page, TEXTES.essayer).click();
  await expect(sortie(page)).toContainText('Température : -3.5 °C', CHARGEMENT);
  await bouton(panneau, TELEPHONE.connecter).click();
  await expect(panneau).toContainText('Température : -3,5 °C');
  await bouton(panneau, TELEPHONE.deconnecter).click();
  await expect(sortie(page)).toContainText('Déconnexion');
  await expect(bouton(panneau, TELEPHONE.connecter)).toBeVisible();
});

const ECHO = `import utime
import bluetooth
from stm32_ble_uart import UART_BLE
uart = UART_BLE(bluetooth.BLE())
while True:
    if uart.any():
        texte = uart.read().decode()
        print('recu', texte)
        uart.write('echo ' + texte)
    utime.sleep_ms(50)
`;

test('the phone and a serial link: the values of the example, then texts both ways', async ({
  page,
}) => {
  const panneau = await ouvrirAvecTelephone(page, 'communication/ble-telephone');
  const connecter = async () => {
    await bouton(page, TEXTES.essayer).click();
    await expect(sortie(page)).toContainText('Adresse MAC : ', CHARGEMENT);
    await bouton(panneau, TELEPHONE.chercher).click();
    await bouton(panneau, TELEPHONE.connecter).click();
    await expect(panneau).toContainText(TELEPHONE.connecte('WB55-UART'));
  };
  const textes = panneau.getByRole('log', { name: TELEPHONE.textes, exact: true });
  await connecter();
  await expect(textes).toContainText('21.5');
  await bouton(page, TEXTES.arreter).click();
  await expect(panneau).toContainText(TELEPHONE.parti);

  await remplir(page, ECHO);
  await connecter();
  const envoi = panneau.getByLabel(TELEPHONE.envoi, { exact: true });
  await saisir(envoi, 'Été');
  await envoi.press('Enter');
  await expect(textes).toContainText('echo Été');
  await expect(textes.locator('.ext-envoye')).toHaveText(`${E.envoye} Été`);
  await expect(envoi).toHaveValue('');
  await expect(sortie(page)).toContainText('recu Été');
});

// A list that grows by itself, at its start.
const LISTE = `export default {
  interface: 1,
  nom: 'Liste',
  demarrer({ panneau }) {
    const liste = ['un', 'deux', 'trois'].map((valeur) => ({ valeur, nom: valeur }));
    const dire = () => panneau.changer('dit', { texte: 'choix ' + panneau.lire('c') + ', ' + liste.length });
    panneau.decrire([
      { type: 'choix', id: 'c', nom: 'Lieu', liste, action: dire },
      { type: 'ligne', id: 'dit' },
      { type: 'bouton', id: 'vider', nom: 'Vider', action() {
        clearInterval(ajout);
        panneau.changer('c', { visible: false });
        panneau.changer('vider', { visible: false });
      } },
    ]);
    const ajout = setInterval(() => {
      if (liste.length === 40) return;
      const valeur = 'n' + liste.length;
      liste.unshift({ valeur, nom: valeur });
      panneau.changer('c', { liste });
      dire();
    }, 100);
  },
};
`;

test('a list to choose in, with the keyboard: neither the choice nor the focus is lost', async ({
  page,
}) => {
  await ouvrir(page);
  await ajouterFichier(page, 'liste.mjs', LISTE);
  const lieu = page.getByRole('group', { name: 'Lieu', exact: true });
  const option = (name) => lieu.getByRole('radio', { name, exact: true });
  await expect(option('deux')).toBeVisible();
  await option('deux').focus();
  await page.keyboard.press('Space');
  await expect(option('deux')).toBeChecked();
  await page.keyboard.press('ArrowDown');
  await expect(option('trois')).toBeChecked();
  await expect(option('n10')).toHaveCount(1);
  await expect(option('trois')).toBeFocused();
  await expect(option('trois')).toBeChecked();
  await expect(rangs(page)).toContainText('choix trois, ');
  await page.keyboard.press('ArrowUp');
  await expect(option('deux')).toBeChecked();
  await expect(rangs(page)).toContainText('choix deux, ');

  await bouton(page, 'Vider').press('Enter');
  await expect(lieu).toHaveCount(0);
  await expect(page.locator('.ext-panneau')).toBeFocused();
});

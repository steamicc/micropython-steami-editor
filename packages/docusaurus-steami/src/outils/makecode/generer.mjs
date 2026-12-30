// Refait static/blocs/makecode/ d'un site : pour chaque programme cité par <Blocs> qui existe dans
// MakeCode, son image <page>__<exemple>.svg, son code <page>__<exemple>.ts, et le manifeste.
//
// Tout vient de l'éditeur en ligne : makecode.steami.cc publie ses exemples, traduits du même
// micropython-steami-sample et exécutés par sa CI. Un programme qui n'y est pas reste sans version
// MakeCode ; ce n'est pas une erreur.
//
// Usage, à la racine du site (il lui faut @playwright/test et son Chromium) :
//   node node_modules/@steamicc/docusaurus-steami/src/outils/makecode/generer.mjs [<page>/<exemple>…]
// Avec des noms, seulement ceux-là sont refaits.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { MAKECODE, nomMakeCode } from '../../blocs/makecode.mjs';
import { fichierBlocs } from '../../blocs/logique.mjs';
import { programmesCites } from '../blocs/extraire.mjs';

const DOSSIER = 'static/blocs/makecode';
const EN_MEME_TEMPS = 4;

/** Le programme, la version du sample et les extensions d'une page d'exemple de MakeCode. */
export function lireExemple(markdown) {
  const code = /^```blocks\n([\s\S]*?)^```/m.exec(markdown)?.[1];
  const version = /micropython-steami-sample\/tree\/(v\d+\.\d+\.\d+)\//.exec(markdown)?.[1];
  if (!code || !version) throw new Error('page d’exemple de MakeCode illisible');
  const extensions = /^```package\n([\s\S]*?)^```/m.exec(markdown)?.[1] ?? '';
  return {
    code: `${code.trimEnd()}\n`,
    version,
    extensions: extensions.split('\n').filter(Boolean).join(),
  };
}

/** Le manifeste, clés triées. */
export const ecrireManifeste = (programmes) =>
  `${JSON.stringify(
    {
      programmes: Object.fromEntries(
        Object.entries(programmes).sort(([a], [b]) => (a < b ? -1 : 1)),
      ),
    },
    null,
    2,
  )}\n`;

const simple = (texte) =>
  texte
    .replace(/&(lt|gt|quot|apos|amp|#160|nbsp);/g, (_, nom) =>
      nom in ENTITES ? ENTITES[nom] : ' ',
    )
    .replace(/\s+/g, '');
const ENTITES = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };

const textesDe = (svg) =>
  simple([...svg.matchAll(/<text\b[^>]*>([^<]*)</g)].map((m) => m[1]).join(' '));

/** Les lignes du programme que l'image montre en JavaScript, dans un bloc gris. */
export function lignesSansBloc(code, svg) {
  const montre = textesDe(svg);
  return code
    .split('\n')
    .map((ligne) => ligne.trim())
    .filter((ligne) => /^[^/].*\w\(.*\)$/.test(ligne) && montre.includes(simple(ligne)));
}

/**
 * Les textes du programme que son image ne montre pas : vide, sauf si l'image est celle d'un autre
 * programme ou s'il lui manque des blocs. Seuls comptent les textes courts et sans échappement, que
 * MakeCode écrit en entier.
 */
export function textesAbsents(code, svg) {
  const montre = textesDe(svg);
  return [...code.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)]
    .map((m) => m[1])
    .filter((texte) => texte.trim().length > 1 && texte.length <= 20 && !texte.includes('\\'))
    .filter((texte) => !montre.includes(simple(texte)));
}

async function telecharger(sample) {
  const reponse = await fetch(`${MAKECODE}/docs/examples/${nomMakeCode(sample)}.md`);
  if (reponse.status === 404) return null;
  if (!reponse.ok) throw new Error(`${sample} : MakeCode répond ${reponse.status}`);
  return lireExemple(await reponse.text());
}

// Dans une page vide, à côté du cadre docs.html?render=1 de MakeCode : l'image du programme, sans la feuille de style qu'il
// y met (1,5 Mo, presque toute en polices). Ce qu'elle donnait à chaque élément est écrit dessus.
async function dessiner({ code, extensions, id }) {
  const PROPRIETES = [
    ...['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray'],
    ...['stroke-linecap', 'stroke-linejoin', 'opacity', 'font-family', 'font-size', 'font-weight'],
    ...['font-style', 'text-anchor', 'dominant-baseline', 'visibility'],
  ];
  const recu = await new Promise((resolve) => {
    setTimeout(() => resolve({ error: 'pas de réponse après 30 s' }), 30000);
    const ecouter = ({ data }) => {
      if (data?.type !== 'renderblocks' || data.id !== id) return;
      removeEventListener('message', ecouter);
      resolve(data);
    };
    addEventListener('message', ecouter);
    window.moteur.contentWindow.postMessage(
      { type: 'renderblocks', id, code, options: { svgOnly: true, package: extensions } },
      '*',
    );
  });
  if (!recu.svg) throw new Error(recu.error || 'aucune image');
  // Dans un cadre à part : seule la feuille de style de l'image y compte.
  const cadre = document.createElement('iframe');
  cadre.style.cssText = 'position:absolute;left:0;top:0;width:3000px;height:3000px';
  document.body.append(cadre);
  const page = cadre.contentDocument;
  const svg = page.importNode(
    new DOMParser().parseFromString(recu.svg, 'image/svg+xml').documentElement,
    true,
  );
  page.body.append(svg);
  await page.fonts.ready;
  const vue = cadre.contentWindow;
  const elements = [...svg.querySelectorAll('*')].filter((e) => !e.closest('style, defs'));
  const lus = elements.map((e) => {
    const style = vue.getComputedStyle(e);
    const longueur =
      e.localName === 'text' && e.childElementCount === 0 && e.getComputedTextLength();
    return {
      cache: style.display === 'none',
      longueur,
      styles: PROPRIETES.map((nom) => [nom, style.getPropertyValue(nom)]),
    };
  });
  const neutre = svg.appendChild(page.createElementNS('http://www.w3.org/2000/svg', 'g'));
  const defauts = new Map(
    PROPRIETES.map((nom) => [nom, vue.getComputedStyle(neutre).getPropertyValue(nom)]),
  );
  neutre.remove();
  elements.forEach((e, i) => {
    if (lus[i].cache) return e.remove();
    e.removeAttribute('style');
    const parent = lus[elements.indexOf(e.parentElement)]?.styles;
    lus[i].styles.forEach(([nom, valeur], n) => {
      // opacity n'est pas héritée ; pour les autres, la valeur du parent suffit.
      const herite = nom === 'opacity' || !parent ? defauts.get(nom) : parent[n][1];
      if (valeur === herite) e.removeAttribute(nom);
      else e.setAttribute(nom, valeur);
    });
    // La largeur prévue par MakeCode, même avec une autre police.
    if (lus[i].longueur) {
      e.setAttribute('textLength', lus[i].longueur.toFixed(1));
      e.setAttribute('lengthAdjust', 'spacingAndGlyphs');
    }
    return undefined;
  });
  svg.querySelectorAll('style').forEach((e) => e.remove());
  for (const e of [svg, ...svg.querySelectorAll('*')]) {
    for (const { name } of [...e.attributes]) {
      if (/^(class|tabindex|role|focusable|data-.*|aria-.*)$/.test(name)) e.removeAttribute(name);
    }
  }
  svg.removeAttribute('style');
  // Une icône répétée n'est écrite qu'une fois : une image de menu compte des centaines de flèches.
  const definitions = svg.insertBefore(
    page.createElementNS('http://www.w3.org/2000/svg', 'defs'),
    svg.firstChild,
  );
  const icones = new Map();
  for (const e of [...svg.querySelectorAll('image')]) {
    const cle = [e.href.baseVal, e.getAttribute('width'), e.getAttribute('height')].join(' ');
    if (!icones.has(cle)) {
      const icone = e.cloneNode();
      for (const { name } of [...icone.attributes]) {
        if (!/^(xlink:)?href$|^width$|^height$/.test(name)) icone.removeAttribute(name);
      }
      icone.id = `icone-${icones.size}`;
      icones.set(cle, definitions.appendChild(icone));
    }
    const usage = page.createElementNS('http://www.w3.org/2000/svg', 'use');
    for (const { name, value } of [...e.attributes]) {
      if (!/^(xlink:)?href$|^width$|^height$|^id$/.test(name)) usage.setAttribute(name, value);
    }
    usage.setAttribute('href', `#${icones.get(cle).id}`);
    e.replaceWith(usage);
  }
  // Blockly tire ses identifiants au hasard : renommés dans l'ordre quand ils servent, retirés sinon.
  // Deux rendus du même programme donnent la même image.
  const parId = new Map([...svg.querySelectorAll('[id]')].map((e) => [e.id, e]));
  const noms = new Map();
  const nommer = (id) => {
    if (!noms.has(id)) noms.set(id, `m${noms.size + 1}`);
    return noms.get(id);
  };
  for (const e of svg.querySelectorAll('*')) {
    for (const attribut of [...e.attributes]) {
      const [, adresse] = /^url\(["']?#(.*?)["']?\)$/.exec(attribut.value) ?? [];
      if (adresse && parId.has(adresse)) attribut.value = `url(#${nommer(adresse)})`;
      else if (adresse) e.removeAttributeNode(attribut);
      const cible = attribut.localName === 'href' && attribut.value.slice(1);
      if (cible && parId.has(cible)) attribut.value = `#${nommer(cible)}`;
    }
  }
  for (const [ancien, e] of parId) {
    if (noms.has(ancien)) e.id = noms.get(ancien);
    else e.removeAttribute('id');
  }
  // L'image commence et finit avec les blocs.
  const cadrage = svg.getBBox();
  const [x, y, l, h] = [
    ...[Math.floor(cadrage.x) - 1, Math.floor(cadrage.y) - 1],
    ...[Math.ceil(cadrage.width) + 3, Math.ceil(cadrage.height) + 3],
  ];
  const echelle = recu.width / svg.viewBox.baseVal.width || 1;
  svg.setAttribute('viewBox', `${x} ${y} ${l} ${h}`);
  svg.setAttribute('width', Math.round(l * echelle));
  svg.setAttribute('height', Math.round(h * echelle));
  const texte = new XMLSerializer().serializeToString(svg);
  cadre.remove();
  return texte;
}

async function principal() {
  const site = process.cwd();
  const dossier = path.join(site, DOSSIER);
  const demandes = process.argv.slice(2);
  const cites = programmesCites(site);
  const inconnus = demandes.filter((sample) => !cites.includes(sample));
  if (inconnus.length) throw new Error(`aucune page ne cite ${inconnus.join(', ')}`);
  const ancien = path.join(dossier, 'manifeste.json');
  const programmes = {};
  if (demandes.length && fs.existsSync(ancien)) {
    Object.assign(programmes, JSON.parse(fs.readFileSync(ancien, 'utf-8')).programmes);
  }
  fs.mkdirSync(dossier, { recursive: true });

  const { chromium } = createRequire(path.join(site, 'package.json'))('@playwright/test');
  const navigateur = await chromium.launch();
  const contexte = await navigateur.newContext({ locale: 'fr-FR' });
  const file = [...(demandes.length ? demandes : cites)];
  const absents = [];
  const echecs = [];
  async function travailler() {
    const page = await contexte.newPage();
    // Dans un cadre : ouverte seule, la page de MakeCode reçoit ses propres réponses et les prend
    // pour des demandes. Avant « renderready », elle n'écoute pas.
    await page.evaluate(
      (adresse) =>
        new Promise((resolve, reject) => {
          setTimeout(() => reject(new Error('MakeCode ne répond pas')), 30000);
          addEventListener('message', ({ data }) => data?.type === 'renderready' && resolve());
          window.moteur = document.createElement('iframe');
          window.moteur.src = adresse;
          document.body.append(window.moteur);
        }),
      `${MAKECODE}/docs.html?render=1&lang=fr`,
    );
    for (let sample = file.shift(); sample; sample = file.shift()) {
      try {
        const exemple = await telecharger(sample);
        delete programmes[sample];
        if (!exemple) {
          absents.push(sample);
          continue;
        }
        const image = await page.evaluate(dessiner, { ...exemple, id: sample });
        const absentsDeLImage = textesAbsents(exemple.code, image);
        if (absentsDeLImage.length) {
          throw new Error(`l'image ne montre pas ${absentsDeLImage.join(', ')}`);
        }
        const sansBloc = lignesSansBloc(exemple.code, image);
        if (sansBloc.length) throw new Error(`pas de bloc pour ${sansBloc.join(', ')}`);
        const base = path.join(dossier, fichierBlocs(sample));
        fs.writeFileSync(`${base}.svg`, `${image}\n`);
        fs.writeFileSync(`${base}.ts`, exemple.code);
        programmes[sample] = { sample: exemple.version };
      } catch (err) {
        echecs.push(`${sample} : ${err.message.split('\n')[0]}`);
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: EN_MEME_TEMPS }, travailler));
  } finally {
    await navigateur.close();
  }
  // Un échec laisse le dossier tel quel, sans manifeste nouveau : rien à moitié.
  if (echecs.length) throw new Error(`échecs :\n${echecs.sort().join('\n')}`);
  const gardes = new Set(Object.keys(programmes).map(fichierBlocs));
  for (const nom of fs.readdirSync(dossier)) {
    if (/\.(svg|ts)$/.test(nom) && !gardes.has(nom.replace(/\.\w+$/, ''))) {
      fs.rmSync(path.join(dossier, nom));
    }
  }
  fs.writeFileSync(ancien, ecrireManifeste(programmes));
  console.log(`${Object.keys(programmes).length} programmes dans ${DOSSIER}/.`);
  if (absents.length)
    console.log(`Pas dans MakeCode (${absents.length}) : ${absents.sort().join(', ')}`);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().catch((err) => {
    console.error(`Erreur : ${err.message}`);
    process.exit(1);
  });
}

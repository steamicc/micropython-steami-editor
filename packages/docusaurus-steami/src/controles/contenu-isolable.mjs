// Une page isolée (en-têtes COOP et COEP, demandés par la mémoire partagée du simulateur) bloque
// les contenus incorporés d'une autre origine, et Chromium et WebKit n'y affichent plus un SVG
// placé dans une balise object, même s'il vient du site. L'isolation suit le lecteur d'une page à
// l'autre par les liens internes : aucune page ne doit donc en contenir.
//
// Le contrôle lit les sources du site. Les blocs de code du Markdown ne comptent pas.
import fs from 'node:fs';
import path from 'node:path';

const BALISE =
  /<(object|embed|iframe|img|video|audio|source|track|script)\b(?:=>|"[^"]*"|'[^']*'|[^>"'])*>/gi;
const ADRESSE_EXTERNE = /\b(?:src|srcset|poster)\s*=\s*\{?\s*["'`]\s*(?:https?:)?\/\/[^"'`]*["'`]/i;
const IMAGE_MARKDOWN = /!\[[^\]]*\]\(\s*<?(?:https?:)?\/\/[^)]*\)/gi;
const ADRESSE_CSS = /(?:url\(\s*["']?|@import\s+["'])(?:https?:)?\/\/[^"')]*/gi;

// Le code cité dans une page n'est pas du contenu incorporé. Les sauts de ligne restent, pour que
// les numéros de ligne soient justes.
function sansCode(markdown) {
  const vider = (code) => code.replace(/[^\n]/g, ' ');
  return markdown
    .replace(/^[ \t>]*(`{3,}|~{3,})[\s\S]*?^[ \t>]*\1/gm, vider)
    .replace(/(`+)(?!`)[^\n]*?[^`\n]\1(?!`)/g, vider);
}

// `permis` : débuts d'adresses d'autres sites qui autorisent l'affichage dans une page isolée
// (en-tête Cross-Origin-Resource-Policy), à essayer dans les trois navigateurs avant d'en ajouter.
export function contenusRefuses(texte, { markdown = false, permis = [] } = {}) {
  const estPermis = (extrait) => permis.some((adresse) => extrait.includes(adresse));
  const source = markdown ? sansCode(texte) : texte;
  const trouves = [];
  const noter = (m) =>
    estPermis(m[0]) ||
    trouves.push({
      ligne: source.slice(0, m.index).split('\n').length,
      extrait: m[0].replace(/\s+/g, ' ').slice(0, 120),
    });
  for (const m of source.matchAll(BALISE)) {
    if (/^(object|embed)$/i.test(m[1]) || ADRESSE_EXTERNE.test(m[0])) noter(m);
  }
  for (const m of source.matchAll(ADRESSE_CSS)) noter(m);
  if (markdown) for (const m of source.matchAll(IMAGE_MARKDOWN)) noter(m);
  return trouves;
}

// Tout ce qu'une page isolée bloquerait dans les `dossiers` du site : « fichier:ligne : extrait ».
export function contenusRefusesDuSite(site, { dossiers = ['docs', 'src'], permis = [] } = {}) {
  const trouves = [];
  for (const dossier of dossiers) {
    for (const nom of fs.readdirSync(path.join(site, dossier), { recursive: true })) {
      if (!/\.(mdx?|[cm]?jsx?|tsx?|css)$/.test(nom) || nom.endsWith('.test.mjs')) continue;
      const fichier = path.join(dossier, nom);
      const texte = fs.readFileSync(path.join(site, fichier), 'utf-8');
      const options = { markdown: /\.mdx?$/.test(nom), permis };
      for (const { ligne, extrait } of contenusRefuses(texte, options)) {
        trouves.push(`${fichier}:${ligne} : ${extrait}`);
      }
    }
  }
  return trouves;
}

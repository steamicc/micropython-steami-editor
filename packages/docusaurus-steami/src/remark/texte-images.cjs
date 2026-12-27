// Docusaurus échappe le texte et le titre des images Markdown (`transformImage`), puis React les
// échappe encore : « l'écran » s'écrit « l&amp;#39;écran » dans la page, et un lecteur d'écran lit
// ces signes. Ce greffon défait le premier échappement. Un texte qui n'est pas entièrement échappé
// n'est pas touché : le greffon devient sans effet si Docusaurus se corrige.
const SIGNES = { '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>', '&amp;': '&' };
const RESTE = /["'<>]|&(?!(?:quot|#39|lt|gt|amp);)/;

const rendre = (texte) =>
  RESTE.test(texte) ? texte : texte.replace(/&(?:quot|#39|lt|gt|amp);/g, (s) => SIGNES[s]);

module.exports = function remarkTexteImages() {
  function parcourir(noeud) {
    if (noeud.name === 'img' && noeud.type?.startsWith('mdxJsx')) {
      for (const attribut of noeud.attributes) {
        if (['alt', 'title'].includes(attribut.name) && typeof attribut.value === 'string') {
          attribut.value = rendre(attribut.value);
        }
      }
    }
    noeud.children?.forEach(parcourir);
  }

  return parcourir;
};

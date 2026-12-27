import assert from 'node:assert/strict';
import test from 'node:test';
import remarkTexteImages from './texte-images.cjs';

const image = (attributs) => ({
  type: 'mdxJsxTextElement',
  name: 'img',
  attributes: Object.entries(attributs).map(([name, value]) => ({
    type: 'mdxJsxAttribute',
    name,
    value,
  })),
  children: [],
});
const lire = (noeud, nom) => noeud.attributes.find(({ name }) => name === nom)?.value;
const passer = (...children) => remarkTexteImages()({ children: [{ children }] });

test("rend au texte d'une image les caractères que Docusaurus a échappés", () => {
  const noeud = image({
    alt: 'L&#39;écran d&#39;une V1c : &quot;a &lt; b &amp; c &gt; d&quot;',
    title: 'L&#39;écran',
  });
  passer(noeud);
  assert.equal(lire(noeud, 'alt'), 'L\'écran d\'une V1c : "a < b & c > d"');
  assert.equal(lire(noeud, 'title'), "L'écran");
});

test("ne rend qu'un seul niveau", () => {
  const noeud = image({ alt: 'Écrire &amp;lt; dans la page' });
  passer(noeud);
  assert.equal(lire(noeud, 'alt'), 'Écrire &lt; dans la page');
});

test("laisse un texte qui n'est pas échappé, une image sans texte et les autres éléments", () => {
  const brut = image({ alt: "L'écran, &lt; et &amp;" });
  const sans = image({ src: { type: 'mdxJsxAttributeValueExpression', value: 'require("a")' } });
  const autre = { ...image({ alt: 'L&#39;écran' }), name: 'Capture' };
  passer(brut, sans, autre);
  assert.equal(lire(brut, 'alt'), "L'écran, &lt; et &amp;");
  assert.equal(lire(sans, 'alt'), undefined);
  assert.equal(lire(autre, 'alt'), 'L&#39;écran');
});

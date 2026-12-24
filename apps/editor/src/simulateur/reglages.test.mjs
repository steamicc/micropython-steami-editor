// The settings under the simulated board, drawn once without a browser: what each page asks for.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { TEXTES_SIMULATEUR as TEXTES } from '../textes/simulateur.fr.mjs';
import { creerSimulateur } from './simulateur.mjs';

// Vite reads the JSX, as for the site.
const vite = await createServer({
  ...{ configFile: false, root: import.meta.dirname, appType: 'custom', logLevel: 'error' },
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { Reglages } = await vite.ssrLoadModule('/Reglages.jsx');

const PROGRAMME = { fichiers: [], capteurs: ['temperature'], radio: false, jacdac: false };
const T = TEXTES.simulateurCapteurs;

function dessiner(props, { air } = {}) {
  const simulateur = creerSimulateur({ isolation: 'ok', air });
  return renderToStaticMarkup(
    createElement(Reglages, { simulateur, programme: PROGRAMME, ...props }),
  );
}

test('the sensors that the program does not use are folded, or not there', () => {
  const avec = dessiner({});
  const sans = dessiner({ autres: false });
  for (const page of [avec, sans]) assert.match(page, new RegExp(T.temperature.nom));
  assert.match(avec, new RegExp(TEXTES.simulateurAutresCapteurs));
  assert.match(avec, new RegExp(T.pression.nom));
  assert.doesNotMatch(sans, /<button/);
  assert.doesNotMatch(sans, new RegExp(T.pression.nom));
});

test('a program without a sensor: nothing is left of them', () => {
  const page = dessiner({ autres: false, programme: { ...PROGRAMME, capteurs: [] } });
  assert.equal(page.replace(/<[^>]*>/g, ''), '');
});

test('the neighbours: the panel that is given, for a simulator that has some', () => {
  const PanneauVoisins = ({ visible }) => (visible ? 'the neighbours' : null);
  const programme = { ...PROGRAMME, radio: true };
  const air = () => ({ air: null, appareils: { liste: [] }, extensions: {} });
  const onglet = new RegExp(`role="tab"[^>]*>${TEXTES.simulateurOnglets.voisins}`);
  const avec = dessiner({ programme, PanneauVoisins }, { air });
  assert.match(avec, onglet);
  assert.match(avec, /the neighbours/);
  for (const page of [dessiner({ programme, PanneauVoisins }), dessiner({ programme }, { air })]) {
    assert.doesNotMatch(page, /role="tab"/);
    assert.doesNotMatch(page, /the neighbours/);
  }
});

test('the Jacdac modules: the panel that is given, for a program that imports jacdac', () => {
  const PanneauModules = ({ visible }) => (visible ? 'the modules' : null);
  const programme = { ...PROGRAMME, jacdac: true };
  const voisinage = (liste) => () => ({ air: null, appareils: { liste }, extensions: {} });
  const venus = voisinage([{ cle: 1, place: 'jacdac' }]);
  const PanneauVoisins = () => 'the neighbours';
  const page = dessiner({ programme, PanneauModules, PanneauVoisins }, { air: venus });
  assert.match(page, /the modules/);
  assert.doesNotMatch(page, /role="tab"/, 'a module is no neighbour');
  for (const [props, options] of [
    [{ PanneauModules }, { air: venus }],
    [{ programme }, { air: venus }],
    [{ programme, PanneauModules }],
  ]) {
    const sans = dessiner(props, options);
    assert.doesNotMatch(sans, /the modules/);
    assert.doesNotMatch(sans, new RegExp(TEXTES.simulateurJacdac.titre));
  }
});

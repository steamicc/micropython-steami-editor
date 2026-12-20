import assert from 'node:assert/strict';
import test from 'node:test';
import { fausseApi } from './fausseApi.mjs';
import { completerApi } from './micropython.mjs';
import { apiValide, membres, modules } from './modele.mjs';
import { depuisFormes } from './types.mjs';

const api = completerApi(fausseApi());
const ajoutes = Object.entries(api.modules).filter(([nom]) => !fausseApi().modules[nom]);

test('the modules added have the format of the API file', () => {
  assert.ok(apiValide(api));
  assert.ok(modules(api).includes('asyncio'));
  assert.ok(!modules(api).includes('aioble.central'));
});

test('a module that the file describes is taken from the file', () => {
  const lue = fausseApi();
  lue.modules.asyncio = { ...lue.modules.random };
  assert.equal(completerApi(lue).modules.asyncio, lue.modules.asyncio);
});

test('each sentence and each type names something that exists', () => {
  for (const [nom, module] of ajoutes) {
    for (const [classe, dans] of [[null, module], ...Object.entries(module.classes)]) {
      const connus = membres(api, nom, classe).map((m) => m.nom);
      for (const dit of [...Object.keys(dans.phrases ?? {}), ...Object.keys(dans.types ?? {})]) {
        assert.ok(connus.includes(dit), `${nom}.${classe}.${dit}`);
      }
      for (const [dit, { retour }] of Object.entries(dans.types ?? {})) {
        assert.ok(depuisFormes(api, retour), `${nom}.${classe}.${dit}: ${retour}`);
      }
    }
  }
});

test('the sentences end with a full stop', () => {
  for (const [nom, module] of ajoutes) {
    for (const dans of [module, ...Object.values(module.classes)]) {
      for (const phrase of Object.values(dans.phrases ?? {})) assert.match(phrase, /\.$/, nom);
    }
  }
});

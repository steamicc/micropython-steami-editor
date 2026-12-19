import test from 'node:test';
import assert from 'node:assert/strict';
import { lireConfiguration } from './configuration.mjs';

const S3 = {
  S3_ADRESSE: 'https://s3.exemple.fr',
  S3_REGION: 'fr-par',
  S3_SEAU: 'seau',
  S3_ACCES: 'ACCES',
  S3_SECRET: 'valeur-secrete',
};

test('defaults: port 8080, the editor as origin, x-real-ip, s3', () => {
  assert.deepEqual(lireConfiguration(S3), {
    port: 8080,
    origines: ['https://python.steami.cc'],
    creationsFermees: false,
    enteteIp: 'x-real-ip',
    s3: {
      adresse: 'https://s3.exemple.fr',
      region: 'fr-par',
      seau: 'seau',
      acces: 'ACCES',
      secret: 'valeur-secrete',
    },
  });
});

test('every value can be given; the memory store needs no S3 variable', () => {
  const env = {
    PORT: '0',
    ORIGINES: 'https://python.steami.cc, http://localhost:5173',
    ENTETE_IP: 'CF-Connecting-IP',
    STOCKAGE: 'memoire',
    CREATIONS: 'fermees',
  };
  assert.deepEqual(lireConfiguration(env), {
    port: 0,
    origines: ['https://python.steami.cc', 'http://localhost:5173'],
    creationsFermees: true,
    enteteIp: 'cf-connecting-ip',
    s3: null,
  });
});

test('a missing S3 variable stops with its name, and never shows a value', () => {
  for (const nom of Object.keys(S3)) {
    for (const env of [
      { ...S3, [nom]: undefined },
      { ...S3, [nom]: '' },
    ]) {
      assert.throws(
        () => lireConfiguration(env),
        (erreur) => erreur.message.includes(nom) && !erreur.message.includes('valeur-secrete'),
      );
    }
  }
});

test('a wrong value stops with the name of its variable', () => {
  for (const [nom, valeur] of [
    ['PORT', 'http'],
    ['PORT', '70000'],
    ['STOCKAGE', 'disque'],
    ['CREATIONS', 'non'],
    ['S3_ADRESSE', 's3.exemple.fr'],
    ['ORIGINES', 'https://python.steami.cc/'],
    ['ORIGINES', '*'],
  ]) {
    assert.throws(() => lireConfiguration({ ...S3, [nom]: valeur }), new RegExp(nom));
  }
});

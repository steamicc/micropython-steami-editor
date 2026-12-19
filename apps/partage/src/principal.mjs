// Entry point of the service (configuration: see configuration.mjs).
import { lireConfiguration } from './configuration.mjs';
import { demarrer } from './service.mjs';

const journal = (ligne) => console.log(ligne);

try {
  const arreter = await demarrer(lireConfiguration(process.env), journal);
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, arreter);
} catch (erreur) {
  console.error(`démarrage impossible : ${erreur.message}`);
  process.exitCode = 1;
}

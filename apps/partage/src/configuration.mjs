// Configuration of the service and of its scripts, read from the environment.
// Errors name the variable, never its value.

// The five S3_* variables, all required.
export function lireConfigurationS3(env) {
  const s3 = {};
  for (const nom of ['adresse', 'region', 'seau', 'acces', 'secret']) {
    const variable = `S3_${nom.toUpperCase()}`;
    if (!env[variable]) throw new Error(`variable ${variable} absente`);
    s3[nom] = env[variable];
  }
  if (!/^https?:\/\//.test(s3.adresse) || !URL.canParse(s3.adresse)) {
    throw new Error('variable S3_ADRESSE : adresse http(s) attendue');
  }
  return s3;
}

export function lireConfiguration(env) {
  const port = Number(env.PORT || 8080);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('variable PORT : numéro de port attendu');
  }
  const origines = (env.ORIGINES || 'https://python.steami.cc').split(',').map((o) => o.trim());
  // Compared as is with the Origin header: a final slash would never match.
  if (!origines.every((o) => URL.canParse(o) && new URL(o).origin === o)) {
    throw new Error('variable ORIGINES : origines séparées par des virgules, sans « / » final');
  }
  const stockage = env.STOCKAGE || 's3';
  if (!['s3', 'memoire'].includes(stockage)) {
    throw new Error('variable STOCKAGE : s3 ou memoire attendu');
  }
  const creations = env.CREATIONS || 'ouvertes';
  if (!['ouvertes', 'fermees'].includes(creations)) {
    throw new Error('variable CREATIONS : ouvertes ou fermees attendu');
  }
  return {
    port,
    origines,
    creationsFermees: creations === 'fermees',
    enteteIp: (env.ENTETE_IP || 'x-real-ip').toLowerCase(),
    // null: in-memory store.
    s3: stockage === 's3' ? lireConfigurationS3(env) : null,
  };
}

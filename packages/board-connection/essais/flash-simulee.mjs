// For the tests (not published): the /flash of the board, and what the scripts of
// repl.mjs and of the editor (sauvegarde.mjs) do to it. Every suite uses this one.
// The scripts are recognised, not run: src/carte/scriptsCarte.test.mjs of the editor
// holds this /flash and a real MicroPython to the same cases.
//
// As the FAT of the board, it ignores the case of the names. Stricter on purpose: the
// board replaces a file by the one renamed over it, without a copy if it is unplugged
// then; here that is refused, for no script may count on it.
//
// fichiers: { path from /flash: text or bytes }, whose folders are made; dossiers: the
// other folders. place(): the bytes that /flash can hold. sha256(bytes): in hexadecimal,
// or its promise.
// Returns:
// - fichiers: Map, path -> bytes; dossiers: Set of paths;
// - texte(path): the text of a file, or undefined;
// - reel(path): the path as it is written on the board, or undefined;
// - reconnaitre(code): { quoi, nom } for a script of /flash (quoi: 'lister', 'lire',
//   'preparer'...), null for another code;
// - commande(code): runs it: { sortie, erreur } as the board prints them, or null.
//   sortie is a promise for the fingerprints when sha256 gives one;
// - vider(): a new firmware erases everything;
// - refus: the number of the OSError when a file is made, 0 for none (13: what FAT says
//   when a folder has no room for one more name).
//
// This function also runs in a page (its source is sent there by fausseCarte.mjs): it
// must use nothing from this module.
export function creerFlash({
  fichiers: initiaux = {},
  dossiers: autres = [],
  place = () => Infinity,
  sha256,
} = {}) {
  const ENOENT = 2;
  const EEXIST = 17;
  const EISDIR = 21;
  const ENOSPC = 28;
  const encodeur = new TextEncoder();
  const fichiers = new Map();
  const dossiers = new Set(autres);
  for (const [nom, contenu] of Object.entries(initiaux)) {
    fichiers.set(nom, typeof contenu === 'string' ? encodeur.encode(contenu) : contenu);
    const parties = nom.split('/').slice(0, -1);
    parties.forEach((_, i) => dossiers.add(parties.slice(0, i + 1).join('/')));
  }

  const trouver = (noms, nom) => [...noms].find((n) => n.toLowerCase() === nom.toLowerCase());
  const reel = (nom) => trouver(fichiers.keys(), nom);
  const dossier = (nom) => trouver(dossiers, nom);
  const existe = (nom) => Boolean(reel(nom) ?? dossier(nom));
  const ok = (sortie = '') => ({ sortie, erreur: '' });
  const refuser = (numero) => ({
    sortie: '',
    erreur:
      'Traceback (most recent call last):\r\n' +
      `  File "<stdin>", line 1, in <module>\r\nOSError: ${numero}\r\n`,
  });
  const ligne = (valeur) => `${JSON.stringify(valeur)}\r\n`;

  // os.remove and os.rename: the number of the error, or 0.
  function retirer(nom) {
    if (reel(nom)) fichiers.delete(reel(nom));
    else return dossier(nom) ? EISDIR : ENOENT;
    return 0;
  }
  function renommer(de, vers) {
    if (!existe(de)) return ENOENT;
    if (existe(vers)) return EEXIST;
    if (reel(de)) {
      const contenu = fichiers.get(reel(de));
      fichiers.delete(reel(de));
      fichiers.set(vers, contenu);
      return 0;
    }
    const racine = dossier(de);
    const deplace = (n) => n === racine || n.startsWith(`${racine}/`);
    for (const n of [...dossiers].filter(deplace)) {
      dossiers.delete(n);
      dossiers.add(vers + n.slice(racine.length));
    }
    for (const [n, contenu] of [...fichiers].filter(([x]) => deplace(x))) {
      fichiers.delete(n);
      fichiers.set(vers + n.slice(racine.length), contenu);
    }
    return 0;
  }
  // The two names of the os.rename of a script.
  const renommage = (code) =>
    /os\.rename\('\/flash\/([^']+)', '\/flash\/([^']+)'\)/.exec(code).slice(1);
  const rendre = (numero) => (numero ? refuser(numero) : ok());

  const COMMANDES = {
    lister(code) {
      const ou = /ilistdir\('\/flash\/?([^']*)'\)/.exec(code)[1];
      if (ou && !dossier(ou)) return refuser(ENOENT);
      const debut = ou ? `${dossier(ou)}/` : '';
      const ici = (n) => n.startsWith(debut) && !n.slice(debut.length).includes('/');
      const decrire = (n, taille, estDossier) => ({
        nom: n.slice(debut.length),
        taille,
        dossier: estDossier,
      });
      return ok(
        ligne([
          ...[...dossiers].filter(ici).map((n) => decrire(n, 0, true)),
          ...[...fichiers].filter(([n]) => ici(n)).map(([n, o]) => decrire(n, o.length, false)),
        ]),
      );
    },
    lire(code, nom) {
      if (!reel(nom)) return refuser(dossier(nom) ? EISDIR : ENOENT);
      const debut = Number(/f\.seek\((\d+)\)/.exec(code)[1]);
      const n = Number(/f\.read\((\d+)\)/.exec(code)[1]);
      const octets = fichiers.get(reel(nom)).slice(debut, debut + n);
      return ok(`${btoa(String.fromCharCode(...octets))}\r\n`);
    },
    empreintes(code) {
      const noms = JSON.parse(/for nom in (\[.*\]):/.exec(code)[1]);
      const lues = noms.map((n) => {
        const vrai = reel(`lib/${n}`);
        return vrai ? sha256(fichiers.get(vrai)) : null;
      });
      const rendu = (valeurs) => ligne(Object.fromEntries(noms.map((n, i) => [n, valeurs[i]])));
      const attendre = lues.some((x) => x instanceof Promise);
      return ok(attendre ? Promise.all(lues).then(rendu) : rendu(lues));
    },
    preparer(code, nom) {
      if (dossier(nom)) return refuser(EISDIR);
      for (const [, cree] of code.matchAll(/os\.mkdir\('\/flash\/([^']+)'\)/g)) {
        if (!existe(cree)) dossiers.add(cree);
      }
      if (existe(`${nom}.steami-bak`)) {
        const erreur = existe(nom)
          ? retirer(`${nom}.steami-bak`)
          : renommer(`${nom}.steami-bak`, nom);
        if (erreur) return refuser(erreur);
      }
      return rendre(existe(`${nom}.steami-tmp`) ? retirer(`${nom}.steami-tmp`) : 0);
    },
    ecrire(code, nom) {
      const [, mode, base64] = /'(wb|ab)'[\s\S]*a2b_base64\('([^']*)'\)/.exec(code);
      const parent = nom.split('/').slice(0, -1).join('/');
      if (parent && !dossier(parent)) return refuser(ENOENT);
      if (dossier(nom)) return refuser(EISDIR);
      if (!reel(nom) && etat.refus) return refuser(etat.refus);
      const recus = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const debut = mode === 'ab' && reel(nom) ? fichiers.get(reel(nom)) : new Uint8Array(0);
      const cle = reel(nom) ?? nom;
      fichiers.set(cle, debut);
      const occupe = [...fichiers.values()].reduce((n, o) => n + o.length, 0);
      const ecrits = recus.slice(0, Math.max(0, place() - occupe));
      const contenu = new Uint8Array(debut.length + ecrits.length);
      contenu.set(debut);
      contenu.set(ecrits, debut.length);
      fichiers.set(cle, contenu);
      return rendre(ecrits.length < recus.length ? ENOSPC : 0);
    },
    sauvegarder: (code, nom) => rendre(existe(nom) ? renommer(...renommage(code)) : 0),
    installer: (code) => rendre(renommer(...renommage(code))),
    purger(_code, nom) {
      retirer(nom);
      return ok();
    },
    nettoyer(_code, nom) {
      retirer(nom);
      return ok();
    },
    supprimer: (_code, nom) => rendre(retirer(nom)),
    // Before the list is read (sauvegarde.mjs): prints the names put back.
    reparer() {
      const remis = [];
      const racine = [...fichiers.keys()].filter((n) => !n.includes('/'));
      for (const suffixe of ['.steami-tmp', '.steami-bak']) {
        for (const nom of racine) {
          const cible = nom.slice(0, -suffixe.length);
          if (!cible || !nom.toLowerCase().endsWith(suffixe)) continue;
          if (suffixe === '.steami-tmp' || reel(cible)) retirer(nom);
          else if (!dossier(cible)) {
            renommer(nom, cible);
            remis.push(cible);
          }
        }
      }
      return ok(ligne(remis));
    },
  };

  function reconnaitre(code) {
    const quoi = /^def _(\w+)\(\):/.exec(code)?.[1];
    if (!Object.hasOwn(COMMANDES, quoi ?? '')) return null;
    const chemin = quoi === 'preparer' ? /\/flash\/([^']+)\.steami-bak'/ : /\/flash\/([^']+)'/;
    return { quoi, nom: chemin.exec(code)?.[1] };
  }

  const etat = {
    fichiers,
    dossiers,
    refus: 0,
    reel,
    reconnaitre,
    texte(nom) {
      const vrai = reel(nom);
      return vrai && new TextDecoder().decode(fichiers.get(vrai));
    },
    commande(code) {
      const trouvee = reconnaitre(code);
      return trouvee && COMMANDES[trouvee.quoi](code, trouvee.nom);
    },
    vider() {
      fichiers.clear();
      dossiers.clear();
    },
  };
  return etat;
}

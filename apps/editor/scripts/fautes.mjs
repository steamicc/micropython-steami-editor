// Puts mistakes in correct programs: one letter less, more or changed in a name after a dot.
// To count those that a checker sees (controler-verificateur.mjs). Pure.
//
// glisserFautes(projets, api, { graine, parFichier }) -> [{ fichier, contenu, fichiers, nom,
//   mis, de }]. projets: [{ fichiers: [{ nom, contenu }] }]; api: completerApi(). Always the same
//   ones for a seed. fichier: the name of the file; contenu: its text, with the mistake;
//   fichiers: those of the project, with it; nom, mis: the name, and what is written instead;
//   de: where.
import { apiDuProjet } from '../src/reference/fichiers.mjs';
import { analyserTexte, resultatDe } from '../src/reference/portee.mjs';

const LETTRES_MIN = 3;

// The generator of the C standard: the same numbers everywhere.
function hasard(graine) {
  let x = graine;
  return (n) => {
    x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff;
    return Math.floor((x / 0x80000000) * n);
  };
}

function abimer(nom, tirer) {
  const i = 1 + tirer(nom.length - 1);
  const sorte = tirer(3);
  if (sorte === 0) return nom.slice(0, i) + nom.slice(i + 1);
  if (sorte === 1 && i < nom.length - 1)
    return nom.slice(0, i) + nom[i + 1] + nom[i] + nom.slice(i + 2);
  return `${nom.slice(0, i)}e${nom.slice(i)}`;
}

// The names after a dot that the program reads: [{ nom, de }].
function lireMembres(contenu, api) {
  const analyse = analyserTexte(contenu);
  const trouves = [];
  analyse.arbre.iterate({
    enter({ name, node }) {
      const ecrit = name === 'MemberExpression' && node.getChild('PropertyName');
      if (!ecrit) return;
      const nom = analyse.lire(ecrit);
      if (nom.length < LETTRES_MIN || analyse.attributs.has(nom)) return;
      // Only where the object is known: elsewhere nobody can see it.
      if (resultatDe(analyse, api, node.firstChild))
        trouves.push({ nom, de: analyse.depuis(ecrit.from) });
    },
  });
  return trouves;
}

export function glisserFautes(projets, api, { graine = 11, parFichier = 6 } = {}) {
  const tirer = hasard(graine);
  const fautes = [];
  for (const { fichiers } of projets) {
    for (const { nom: fichier, contenu } of fichiers.filter((f) => f.nom.endsWith('.py'))) {
      const membres = lireMembres(contenu, apiDuProjet(api, fichiers, fichier));
      for (let i = 0; i < parFichier && membres.length > 0; i += 1) {
        const { nom, de } = membres[tirer(membres.length)];
        const mis = abimer(nom, tirer);
        if (mis === nom) continue;
        const abime = contenu.slice(0, de) + mis + contenu.slice(de + nom.length);
        const autres = fichiers.map((f) =>
          f.nom === fichier ? { nom: fichier, contenu: abime } : f,
        );
        fautes.push({ fichier, contenu: abime, fichiers: autres, nom, mis, de });
      }
    }
  }
  return fautes;
}

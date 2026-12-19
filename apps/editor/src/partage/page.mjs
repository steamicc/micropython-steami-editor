// The information page "Partage et données" of the editor, built as a static
// file (partage-et-donnees.html) only when the sharing service is open. One
// self-contained document: no script, no external request, light and dark.
// What it says comes from the design of the service and from apps/partage/README.md.

export const NOM_PAGE_PARTAGE = 'partage-et-donnees.html';

const echapper = (texte) =>
  String(texte)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

// A contact that looks like an address of mail or of a web page becomes a link;
// anything else stays plain text. The value is escaped in both cases.
function contactEnLien(contact) {
  const texte = echapper(contact);
  if (/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(contact)) {
    return `<a href="mailto:${texte}">${texte}</a>`;
  }
  if (/^https:\/\/[^\s<>"']+$/.test(contact)) return `<a href="${texte}">${texte}</a>`;
  return texte;
}

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

const STYLE = `
:root { color-scheme: light dark; --fond: #ffffff; --texte: #1f2430; --doux: #4a5160; --bord: #e1e4ea; --lien: #7a5900; }
@media (prefers-color-scheme: dark) {
  :root { --fond: #14171d; --texte: #eceef2; --doux: #b4bac6; --bord: #343a46; --lien: #ffcf5a; }
}
body { margin: 0; background: var(--fond); color: var(--texte); font: 1.0625rem/1.6 system-ui, sans-serif; }
main { max-width: 42rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
h1 { font-size: 1.75rem; line-height: 1.25; }
h2 { font-size: 1.2rem; margin: 2rem 0 0.25rem; padding-top: 1rem; border-top: 1px solid var(--bord); }
p { margin: 0.5rem 0; }
a { color: var(--lien); }
a:focus-visible { outline: 3px solid var(--lien); outline-offset: 2px; }
.doux { color: var(--doux); }
`;

// reglage: what lireReglagePartage returned (not null).
export function pagePartage({ responsable, contact, joursJournaux }) {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Partage et données – Éditeur MicroPython STeaMi</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<p><a href="./">Retour à l’éditeur</a></p>
<h1>Partage et données</h1>
<p class="doux">Cette page explique ce qui se passe quand un programme est partagé par un lien court depuis l’éditeur.</p>

<h2>Ce qui est envoyé</h2>
<p>Le programme (le nom du projet et ses fichiers) est chiffré dans le navigateur, avant l’envoi. Le service reçoit seulement cette copie chiffrée, un numéro de rangement calculé à partir du lien et l’empreinte d’un jeton de suppression. La clé de chiffrement vient du lien, et la partie du lien qui la contient (après le signe #) n’est jamais envoyée au service. Le service ne peut donc pas lire le programme.</p>

<h2>Ce que le service voit</h2>
<p>Le service voit la taille de la copie, ses dates (création, dernière ouverture) et, le temps d’une requête, l’adresse IP de l’appareil qui la fait. Cette adresse sert à limiter les abus. Le service ne l’écrit pas dans ses journaux, pas plus que le numéro de la copie ou le jeton. Il n’y a ni cookie ni mesure d’audience.</p>
<p>L’hébergeur tient de son côté des journaux techniques, conservés ${pluriel(joursJournaux, 'jour')}.</p>

<h2>Où sont rangées les copies</h2>
<p>Les copies sont rangées en France, dans un stockage de la région de Paris. Le responsable du service est ${echapper(responsable)}.</p>

<h2>Combien de temps</h2>
<p>Une copie reste au moins un an après sa dernière ouverture : chaque ouverture renouvelle ce délai. Sans ouverture, une copie est effacée au plus tard après 395 jours.</p>

<h2>Après une suppression</h2>
<p>Quand une copie est supprimée, son contenu est effacé. Une marque vide reste pendant 13 mois : elle ne contient que le numéro et la date. Elle empêche qu’un autre contenu prenne la place de la copie supprimée.</p>

<h2>Le lien dans le navigateur</h2>
<p>Toute personne qui a le lien peut lire la copie. Un lien donné ne peut pas être repris, et un lien perdu ne peut pas être retrouvé. Le lien reste aussi dans l’historique du navigateur : sur un ordinateur partagé, mieux vaut ne pas l’y laisser, ou vider l’historique après usage.</p>

<h2>Supprimer une copie</h2>
<p>La suppression se fait depuis le navigateur qui a créé le lien, dans la fenêtre de partage de l’éditeur : c’est là que le jeton de suppression est gardé. Quand un projet est supprimé, une case, non cochée au départ, permet de supprimer aussi ses copies en ligne. Sans elle, les liens déjà donnés continuent de marcher. Si le jeton n’est plus là (autre navigateur, données effacées), demander la suppression au contact ci-dessous.</p>

<h2>Contact</h2>
<p>Pour toute question ou demande de suppression : ${contactEnLien(contact)}.</p>
</main>
</body>
</html>
`;
}

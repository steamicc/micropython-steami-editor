// The height of the header of the preview: whole when the panel leaves room for the
// code under it, in short otherwise (style.css). Measured, not guessed from the size
// of the window: it depends on the texts, the width and the panels around.

// Three lines of code, their padding and a scrollbar.
const CODE_MIN = 95;
// Before the files are there: the row of their tabs.
const ONGLETS = 33;
// From the whole header to the shortest one.
const FORMES = [[], ['apercu-serre'], ['apercu-serre', 'apercu-minimal']];

// Sets on the preview the first form that leaves room for the code, and
// `apercu-entier` when the folded text has nothing more to show. All in one go,
// between two images: nothing blinks. The form is the one of the folded text, so
// that « Lire la suite » does not change it.
export function ajusterHauteur(zone) {
  const texte = zone.querySelector('.apercu-texte');
  const tete = zone.querySelector('.apercu-tete');
  const onglets = zone.querySelector('.barre-code');
  const ouvert = !texte.classList.contains('apercu-texte-coupe');
  const { scrollTop } = texte;
  const former = (forme) => {
    zone.classList.remove(...FORMES.at(-1));
    zone.classList.add(...forme);
  };

  texte.classList.add('apercu-texte-coupe');
  former(FORMES[0]);
  const coupe = [...zone.querySelectorAll('.apercu-longs p')].some(
    (p) => p.scrollHeight > p.clientHeight + 1,
  );
  zone.classList.toggle('apercu-entier', !coupe);
  const tient = (forme) => {
    former(forme);
    const reste = zone.clientHeight - tete.offsetHeight - (onglets?.offsetHeight ?? ONGLETS);
    return reste >= CODE_MIN;
  };
  const forme = FORMES.find(tient) ?? FORMES.at(-1);
  former(forme);

  if (ouvert) texte.classList.remove('apercu-texte-coupe');
  // In short, there is always more to read; open, the button folds it.
  if (ouvert || forme.length > 0) zone.classList.remove('apercu-entier');
  texte.scrollTop = scrollTop;
}

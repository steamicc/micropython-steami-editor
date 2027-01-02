// The icons of the buttons, on a 16 px grid.
const TRACES = {
  nouveau: 'M9 2H4v12h8V5zM9 2v3h3',
  ouvrir: 'M2 4h4l1.5 2H14v7H2z',
  enregistrer: 'M8 2v8M5 7l3 3 3-3M3 13h10',
  partager:
    'M6.5 9.5l3-3M7 5l1.5-1.5a2.5 2.5 0 0 1 3.5 3.5L10.5 8.5M9 11l-1.5 1.5A2.5 2.5 0 0 1 4 9l1.5-1.5',
  envoyer: 'M8 10V2.5M5 5.5l3-3 3 3M4 9H2.5v4.5h11V9H12',
  aide: 'M6 6.2a2 2 0 1 1 3 1.7c-.7.4-1 .8-1 1.6M8 11.7v.1M8 1.8a6.2 6.2 0 1 0 0 12.4A6.2 6.2 0 0 0 8 1.8',
  ajouter: 'M8 3v10M3 8h10',
  actualiser: 'M13 8a5 5 0 1 1-1.5-3.6M13 2.5V5h-2.5',
  effacer: 'M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.5 8.5h6l.5-8.5',
  agrandir: 'M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5L9 7M2.5 13.5L7 9',
  retablir: 'M9 3v4h4M7 13V9H3M9 7l4.5-4.5M7 9l-4.5 4.5',
  zoomAvant: 'M7 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8M10 10l3.5 3.5M5 7h4M7 5v4',
  zoomArriere: 'M7 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8M10 10l3.5 3.5M5 7h4',
  toutVoir: 'M2 4v8M14 4v8M4 8h8M6 6L4 8l2 2M10 6l2 2-2 2',
  reglages:
    'M2 5h7M12 5h2M2 11h2M7 11h7M9 5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M4 11a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0',
  enregistre: 'M3 8.5l3 3 7-7',
  enAttente: 'M3.5 8h.1M8 8h.1M12.5 8h.1',
  pause: 'M5.5 3.5v9M10.5 3.5v9',
  reprendre: 'M5 3l8 5-8 5z',
  son: 'M2.5 6v4H5l3.5 3V3L5 6zM10.8 5.8a3.2 3.2 0 0 1 0 4.4M12.6 4a5.7 5.7 0 0 1 0 8',
  sonCoupe: 'M2.5 6v4H5l3.5 3V3L5 6zM10.8 6.2l3.4 3.6M14.2 6.2l-3.4 3.6',
  precedent: 'M10 4L6 8l4 4',
  suivant: 'M6 4l4 4-4 4',
};

export function Icone({ nom }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={TRACES[nom]} />
    </svg>
  );
}

// A button with an icon alone: its name is read to screen readers, and shown by
// InfoBulle. bulle: more words for the latter.
export function BoutonIcone({ icone, nom, bulle = nom, className = '', ...reste }) {
  return (
    <button
      type="button"
      className={`bouton-ico ${className}`}
      aria-label={nom}
      data-bulle={bulle}
      {...reste}
    >
      <Icone nom={icone} />
    </button>
  );
}

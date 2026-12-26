// A LED of a ring or of a strip, with a glow of its colour when it is lit.
export const Led = ({ x, y, couleur }) => (
  <circle
    className="simu-anneau-led"
    data-eteinte={couleur === 'rgb(0, 0, 0)' || undefined}
    cx={x}
    cy={y}
    r="7"
    fill={couleur}
    stroke={couleur}
  />
);

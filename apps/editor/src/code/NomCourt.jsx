// Where names that start alike differ: "_10.py", "_2.csv"... Short enough for
// "c…" to hold before it: a cut name must not pass for a whole one.
const FIN = 6;

// The name of a file, cut in its middle when it lacks room. Whole on hover, and
// for screen readers, which skip the two parts.
export function NomCourt({ nom }) {
  if (nom.length <= 2 * FIN) return <span title={nom}>{nom}</span>;
  return (
    <span className="nom-court" title={nom}>
      <span className="sr-seul">{nom}</span>
      <span className="nom-court-debut" aria-hidden="true">
        {nom.slice(0, -FIN)}
      </span>
      <span className="nom-court-fin" aria-hidden="true">
        {nom.slice(-FIN)}
      </span>
    </span>
  );
}

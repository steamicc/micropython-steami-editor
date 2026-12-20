// Data to spare, or a slow network: nothing is loaded ahead.
export function donneesComptees(fenetre = globalThis) {
  const { saveData, effectiveType } = fenetre.navigator.connection ?? {};
  return (
    Boolean(saveData) ||
    ['slow-2g', '2g', '3g'].includes(effectiveType) ||
    fenetre.matchMedia('(prefers-reduced-data: reduce)').matches
  );
}

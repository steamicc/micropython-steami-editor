// The localStorage of the browser, or null when it refuses it: with cookies blocked,
// reading the property is enough to throw. Every reader does without it.
export function stockageDuNavigateur(fenetre = globalThis) {
  try {
    return fenetre.localStorage ?? null;
  } catch {
    return null;
  }
}

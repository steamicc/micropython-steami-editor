// The Jacdac exchanges of a view, with the background frames apart: { liste, oublies, fond:
// { liste, oublies } }. The simulator keeps them so; the board gives all of them in one list.
export function separerFond({ liste, oublies, fond }) {
  if (fond) return { liste, oublies, fond };
  return {
    liste: liste.filter((e) => e.genre !== 'fond'),
    oublies,
    fond: { liste: liste.filter((e) => e.genre === 'fond'), oublies: 0 },
  };
}

// The messages between the wiki and this page, in a frame of the same site. All of them are here.
//
// To the wiki:
//   prete { contrat, isolation }   the page listens; isolation: 'ok', or 'refusee' when it cannot run
//   etat { etat }                  one of ETATS (etats.mjs), at each change
//   echec { code }                 'isolation', 'chargement' or 'contrat': nothing runs any more
// From the wiki:
//   programme { contrat, id, fichiers: [{ nom, contenu }], lecture, consigne, theme, clavier }
//       runs it at once. lecture: what it uses, read before { capteurs, radio, jacdac,
//       modulesJacdac, fichierUsb, son }; consigne: what to do while it runs; clavier: the board
//       takes the keyboard.
//   theme { theme }                'clair' or 'sombre'
export const CONTRAT = 1;

const PREFIXE = 'steami-demo:';

export const direPrete = (isolation) => ({
  ...{ type: `${PREFIXE}prete`, contrat: CONTRAT, isolation },
});
export const direEtat = (etat) => ({ type: `${PREFIXE}etat`, etat });
export const direEchec = (code) => ({ type: `${PREFIXE}echec`, code });

const themeDe = (theme) => (theme === 'sombre' ? 'sombre' : 'clair');

const estFichier = (f) => typeof f?.nom === 'string' && typeof f.contenu === 'string';
const estProgramme = ({ contrat, fichiers, lecture, consigne }) =>
  contrat === CONTRAT &&
  Array.isArray(fichiers) &&
  fichiers.length > 0 &&
  fichiers.every(estFichier) &&
  Array.isArray(lecture?.capteurs) &&
  Array.isArray(lecture.modulesJacdac) &&
  typeof (consigne ?? '') === 'string';

// evenement: the MessageEvent; fenetre: this page. Gives null for what does not come from the wiki
// around it; { type: 'refus' } for a program that this page does not understand; else the message.
export function lireMessage({ data, origin, source }, { parent, location }) {
  if (origin !== location.origin || source !== parent) return null;
  if (data?.type === `${PREFIXE}theme`) return { type: 'theme', theme: themeDe(data.theme) };
  if (data?.type !== `${PREFIXE}programme`) return null;
  if (!estProgramme(data)) return { type: 'refus' };
  const { id, fichiers, lecture, consigne = '', theme, clavier = false } = data;
  return {
    ...{ type: 'programme', id, fichiers, lecture, consigne },
    ...{ theme: themeDe(theme), clavier },
  };
}

// Whether a page of the same site is around this one.
export function dansLeWiki(fenetre) {
  if (fenetre.parent === fenetre) return false;
  try {
    return fenetre.parent.location.origin === fenetre.location.origin;
  } catch {
    return false;
  }
}

// Échanges avec la page de démo, dans son cadre, et place de ce cadre. Sans React.
//
// Contrat 1, décrit dans apps/editor/demo/messages.mjs de steamicc/micropython-steami-editor. Les
// deux pages sont du même site : chaque côté vérifie l'origine et l'expéditeur.
const CONTRAT = 1;
const PREFIXE = 'steami-demo:';

const themeDe = (theme) => (theme === 'dark' ? 'sombre' : 'clair');

// cadre : la fenêtre du cadre. Rend { type: 'prete' }, { type: 'echec', code } ou null.
export function lireMessage({ data, origin, source }, { cadre, location }) {
  if (!cadre || source !== cadre || origin !== location.origin) return null;
  if (data?.type === `${PREFIXE}prete`) {
    return data.contrat === CONTRAT ? { type: 'prete' } : { type: 'echec', code: 'contrat' };
  }
  if (data?.type === `${PREFIXE}echec`) return { type: 'echec', code: data.code };
  return null;
}

// theme : celui de Docusaurus, 'dark' ou 'light'. clavier : la carte le prend.
export function direProgramme({ id, code, fichiers, simulation, theme, clavier }) {
  return {
    type: `${PREFIXE}programme`,
    contrat: CONTRAT,
    id,
    fichiers: [{ nom: 'main.py', contenu: code }, ...fichiers],
    lecture: simulation.lecture,
    consigne: simulation.consigne,
    theme: themeDe(theme),
    clavier,
  };
}

export const direTheme = (theme) => ({ type: `${PREFIXE}theme`, theme: themeDe(theme) });

// Attribut simulation= posé par plugins/remark-micropython-run.js : { consigne, lecture }.
export function lireSimulation(texte) {
  if (!texte) return null;
  try {
    return JSON.parse(texte);
  } catch {
    return null;
  }
}

// De combien faire défiler la page à l'ouverture. haut : place du bloc dans la fenêtre ; voulu :
// celle à lui rendre ; debut, hauteur : du cadre, dans le bloc ; fenetre : hauteur visible ; libre :
// ce que cachent la barre du site et celle du bloc. La barre du bloc garde sa place si le cadre
// tient à l'écran, sinon la page bouge du nécessaire : le début du cadre doit se voir.
export function defilement({ haut, voulu, debut, hauteur, fenetre, libre }) {
  return haut - Math.max(Math.min(voulu, fenetre - debut - hauteur), libre - debut);
}

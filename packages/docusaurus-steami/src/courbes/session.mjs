// La session de « Essayer sur la carte » (deroulement de @steamicc/board-connection), dont la sortie
// va aussi aux courbes. À donner au lancement d'un programme seulement : les commandes de la ligne
// « >>> » passent par la session elle-même, et ne sont pas des mesures.
export function sessionAvecCourbes(session, courbes) {
  return Object.create(session, {
    commencer: {
      value(...args) {
        courbes.vider();
        return session.commencer(...args);
      },
    },
    ajouterSortie: {
      value(jeton, texte) {
        if (jeton === session.jeton) courbes.ajouter(texte);
        session.ajouterSortie(jeton, texte);
      },
    },
  });
}

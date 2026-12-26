// Un relais devant le site construit, pour rendre isolation.js lent ou absent comme le ferait un
// vrai réseau. Pas page.route() : retenu par Playwright, un service worker bloque parfois la page.
import http from 'node:http';

/** `regle` : 'coupe', ou un délai en millisecondes. Elle se change en cours de route. */
export async function ouvrirRelais(site) {
  const { port: portDuSite, hostname } = new URL(site);
  const relais = { regle: 0 };
  const serveur = http.createServer((demande, reponse) => {
    const passer = () => {
      const { url: path, method, headers } = demande;
      const suite = http.request({ hostname, port: portDuSite, path, method, headers }, (r) => {
        reponse.writeHead(r.statusCode, r.headers);
        r.pipe(reponse);
      });
      suite.on('error', () => reponse.destroy());
      demande.pipe(suite);
    };
    if (!demande.url.startsWith('/isolation.js')) passer();
    else if (relais.regle === 'coupe') demande.socket.destroy();
    else setTimeout(passer, relais.regle);
  });
  await new Promise((resolve) => serveur.listen(0, 'localhost', resolve));
  relais.url = `http://localhost:${serveur.address().port}`;
  relais.fermer = () => {
    serveur.closeAllConnections();
    return new Promise((resolve) => serveur.close(resolve));
  };
  return relais;
}

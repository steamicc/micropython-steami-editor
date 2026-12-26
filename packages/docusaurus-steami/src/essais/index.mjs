// Chaque programme à simuler d'un site, comme un lecteur l'essaie : un clic, un rechargement, une
// action et son effet, l'arrêt. À appeler dans un fichier d'essai de Playwright, sur le site
// construit et servi sans en-tête d'isolation.
//
//   essayerDemos({ test, expect, blocs, scenarios, deblocage })
//
// test, expect : ceux de Playwright, que le paquet n'installe pas.
// blocs : [{ page, id, exemple, adresse }] ; exemple : `<page>/<exemple>` du sample, ou null.
// scenarios : par `exemple`, ou par `id` pour un programme écrit dans la page :
//   avant({ page })          dès que la carte a le clavier, pendant le chargement (facultatif)
//   jouer({ page, carte })   le programme est en marche ; carte : creerCarte(), plus bas
//   finit: true              le programme se termine seul, pendant ou après jouer (facultatif)
// deblocage : phrase ajoutée au journal d'un échec, pour qui ne connaît pas ces essais.
import { ouvrirRelais } from './relais.mjs';

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** La carte simulée d'un bloc, dans son cadre. */
function creerCarte(bloc, expect) {
  const cadre = bloc.frameLocator('iframe');
  const image = () => cadre.locator('.simu-ecran').evaluate((toile) => toile.toDataURL());
  return {
    ...{ cadre, image, led: cadre.locator('.simu-led') },
    texte: cadre.locator('.demo-texte pre'),
    bouton: (name) => cadre.getByRole('button', { name, exact: true }),
    etat: (etat) => cadre.locator(`.demo[data-etat="${etat}"]`),
    lance: cadre.locator('.demo:is([data-etat="marche"], [data-etat="fin"])'),
    // Le programme a dessiné : une image vide est unie.
    dessine: () =>
      expect
        .poll(() =>
          cadre.locator('.simu-ecran').evaluate((toile) => {
            const { data } = toile.getContext('2d').getImageData(0, 0, toile.width, toile.height);
            return data.some((v, i) => i % 4 < 3 && v > 60);
          }),
        )
        .toBe(true),
    // L'écran change sans cesse : la partie est en cours.
    bouge: () =>
      expect
        .poll(
          async () => {
            const vues = new Set();
            for (let i = 0; i < 5; i += 1) {
              vues.add(await image());
              await pause(60);
            }
            return vues.size;
          },
          { timeout: 15_000 },
        )
        .toBeGreaterThan(3),
    // L'écran ne change plus : la partie est perdue.
    async fige() {
      let avant = null;
      await expect
        .poll(
          async () => {
            const vue = await image();
            const fixe = vue === avant;
            avant = vue;
            return fixe;
          },
          { timeout: 25_000, intervals: [700] },
        )
        .toBe(true);
    },
  };
}

export function essayerDemos({ test, expect, blocs, scenarios, deblocage = '' }) {
  const titreDe = ({ page, id, exemple }) => `${page} : ${exemple ?? id}`;
  const titres = new Set(blocs.map(titreDe));
  // eslint-disable-next-line no-empty-pattern
  test.afterEach(({}, info) => {
    if (!titres.has(info.title) || info.status === info.expectedStatus) return;
    console.log(
      `${process.env.CI ? '::error::' : ''}${info.title} : la démo ne marche pas. ${deblocage}`,
    );
  });

  for (const { page: source, id, exemple, adresse } of blocs) {
    const titre = titreDe({ page: source, id, exemple });
    test(titre, async ({ page }) => {
      const scenario = scenarios[exemple] ?? scenarios[id];
      expect(scenario, `Pas de scénario pour ${exemple ?? id} `).toBeDefined();

      let chargements = 0;
      page.on('request', (demande) => {
        if (demande.isNavigationRequest() && demande.frame() === page.mainFrame()) chargements += 1;
      });
      await page.goto(adresse);
      const bloc = page.locator(`[data-simuler="${id}"]`);
      const carte = creerCarte(bloc, expect);
      const simuler = bloc.getByRole('button', { name: 'Simuler', exact: true });
      // Un programme court peut être terminé avant qu'on l'ait vu en marche.
      const lance = scenario.finit ? carte.lance : carte.etat('marche');
      const fermer = bloc.getByRole('button', { name: 'Fermer le simulateur' });

      const debut = Date.now();
      await simuler.click();
      await expect(carte.cadre.locator('.simu-carte')).toBeFocused({ timeout: 20_000 });
      await scenario.avant?.({ page, carte });
      await expect(lance).toBeVisible({ timeout: 20_000 });
      console.log(`${titre} : en marche ${Date.now() - debut} ms après le premier clic`);
      await scenario.jouer({ page, carte });

      if (scenario.finit) {
        await expect(carte.etat('fin')).toBeVisible();
      } else {
        await carte.bouton('Arrêter').click();
        await expect(carte.etat('arret')).toBeVisible();
      }
      await fermer.click();
      await expect(bloc.locator('iframe')).toHaveCount(0);
      await expect(simuler).toBeFocused();

      // La page est isolée : elle ne se recharge plus. Un double-clic ouvre la démo, sans la refermer.
      const second = Date.now();
      await simuler.dblclick();
      await expect(lance).toBeVisible({ timeout: 20_000 });
      console.log(`${titre} : en marche ${Date.now() - second} ms après le second clic`);
      expect(chargements).toBe(2);
    });
  }

  // GitHub Pages met parfois plusieurs secondes à répondre, et un réseau d'école aussi.
  test('réseau coupé, puis lent : Réessayer suffit, sans accuser le navigateur', async ({
    page,
    baseURL,
  }) => {
    const [{ id, adresse }] = blocs;
    const bloc = page.locator(`[data-simuler="${id}"]`);
    const relais = await ouvrirRelais(baseURL);
    try {
      relais.regle = 'coupe';
      await page.goto(new URL(adresse, relais.url).href);
      await bloc.getByRole('button', { name: 'Simuler', exact: true }).click();
      await expect(bloc).toContainText("Le simulateur ne s'est pas chargé.");
      relais.regle = 5000;
      await bloc.getByRole('button', { name: 'Réessayer' }).click();
      await expect(creerCarte(bloc, expect).etat('marche')).toBeVisible({ timeout: 25_000 });
    } finally {
      await relais.fermer();
    }
  });

  test('les scénarios servent tous', () => {
    const utiles = new Set(blocs.flatMap(({ id, exemple }) => [id, exemple]));
    const seuls = Object.keys(scenarios).filter((cle) => !utiles.has(cle));
    // Un simple avertissement : retirer le mot « simuler » d'un bloc doit suffire à débloquer.
    if (seuls.length) console.log(`Scénario(s) sans bloc « simuler » : ${seuls.join(', ')}`);
  });
}

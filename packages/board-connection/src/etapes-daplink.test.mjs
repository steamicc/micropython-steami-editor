import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  LIBELLES_DAPLINK,
  NOM_FIRMWARE_DAPLINK,
  etapesDaplink,
  texteMorceaux,
} from './etapes-daplink.mjs';

// Le texte affiché par le wiki STeaMi (src/components/EssayerExemple/EtapesDaplink.js)
// avant que ses étapes viennent du paquet : avec ses libellés, rien ne change.
const DERNIERE_ETAPE_WIKI =
  "Cliquer de nouveau sur « Essayer sur la carte », puis choisir la carte si la fenêtre de connexion s'ouvre.";
const ETAPES_WIKI = [
  'Télécharger le firmware : le fichier stm32f103xb_steami32_if_crc.bin arrive dans le dossier des téléchargements.',
  "Débrancher le câble USB de la carte, puis le rebrancher en maintenant le bouton Reset enfoncé : un lecteur MAINTENANCE apparaît à la place du lecteur de la carte (STEAMI). Relâcher alors le bouton. Si une batterie est branchée, la débrancher aussi : sinon la carte reste alimentée et le lecteur MAINTENANCE n'apparaît pas.",
  'Copier le fichier téléchargé sur le lecteur MAINTENANCE, puis attendre que le lecteur de la carte revienne.',
  DERNIERE_ETAPE_WIKI,
];
const RECOURS_WIKI =
  "Si le lecteur MAINTENANCE n'apparaît pas, ou pour ne pas débrancher la batterie, créer un fichier vide nommé START_BL.ACT sur le lecteur de la carte (STEAMI) : la carte redémarre sur le lecteur MAINTENANCE (voir le dépannage).";

describe('etapesDaplink', () => {
  test('avec les libellés du wiki, le texte est celui du wiki', () => {
    const e = etapesDaplink({ derniereEtape: DERNIERE_ETAPE_WIKI, depannage: true });
    assert.equal(e.titre, 'Mise à jour du DAPLink');
    assert.deepEqual(e.etapes.map(texteMorceaux), ETAPES_WIKI);
    assert.equal(texteMorceaux(e.recours), RECOURS_WIKI);
  });

  test('les liens de l hôte : firmware dans la première étape, dépannage sur demande', () => {
    const e = etapesDaplink({ depannage: true });
    assert.deepEqual(e.etapes[0][0], { lien: 'firmware', texte: 'Télécharger le firmware' });
    assert.deepEqual(e.etapes[0][2], { code: NOM_FIRMWARE_DAPLINK });
    assert.deepEqual(
      e.recours.filter((m) => m.lien),
      [{ lien: 'depannage', texte: 'voir le dépannage' }],
    );
    const sans = etapesDaplink();
    assert.deepEqual(
      sans.recours.filter((m) => m.lien),
      [],
    );
    assert.match(texteMorceaux(sans.recours), /sur le lecteur MAINTENANCE\.$/);
  });

  test('les mots mis en évidence', () => {
    const e = etapesDaplink();
    assert.deepEqual(
      e.etapes[1].filter((m) => m.fort).map((m) => m.fort),
      ['Reset', 'MAINTENANCE', 'STEAMI', 'MAINTENANCE'],
    );
    assert.deepEqual(
      e.recours.find((m) => m.code),
      { code: 'START_BL.ACT' },
    );
    assert.deepEqual(
      e.recours.filter((m) => m.fort).map((m) => m.fort),
      ['MAINTENANCE', 'STEAMI', 'MAINTENANCE'],
    );
  });

  test('libellés absents, vides ou d un autre type : valeurs par défaut', () => {
    assert.deepEqual(LIBELLES_DAPLINK, {
      telecharger: 'Télécharger le firmware',
      derniereEtape:
        "Relancer la connexion à la carte, puis choisir la carte si la fenêtre de connexion s'ouvre.",
      depannage: false,
    });
    assert.ok(Object.isFrozen(LIBELLES_DAPLINK));
    const defaut = etapesDaplink();
    for (const libelles of [
      undefined,
      null,
      {},
      { telecharger: '', derniereEtape: 3, depannage: 'oui' },
    ]) {
      assert.deepEqual(etapesDaplink(libelles), defaut);
    }
    const autre = etapesDaplink({
      telecharger: "Télécharger le programme de l'interface DAPLink",
      derniereEtape: 'Cliquer sur « Reconnecter la carte ».',
    });
    assert.equal(autre.etapes[0][0].texte, "Télécharger le programme de l'interface DAPLink");
    assert.equal(texteMorceaux(autre.etapes[3]), 'Cliquer sur « Reconnecter la carte ».');
  });

  test('le résultat est figé', () => {
    const e = etapesDaplink();
    assert.ok(Object.isFrozen(e));
    assert.ok(Object.isFrozen(e.etapes));
    assert.ok(Object.isFrozen(e.etapes[0]));
    assert.ok(Object.isFrozen(e.etapes[0][0]));
    assert.ok(Object.isFrozen(e.recours));
  });
});

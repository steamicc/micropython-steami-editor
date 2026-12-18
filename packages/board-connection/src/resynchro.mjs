// Resynchronisation du DAPLink avant chaque connexion.
//
// Le DAPLink répond aux commandes CMSIS-DAP dans l'ordre où il les reçoit.
// Un onglet fermé ou rechargé pendant une commande (la boucle de lecture
// série, le plus souvent) laisse sa réponse dans la file du DAPLink : chaque
// échange suivant lit alors la réponse du précédent, et toute connexion, depuis
// n'importe quel onglet, échoue sur « Bad response for 8 -> 17 » jusqu'à ce
// qu'un échange lise la réponse en trop. Mesuré sur une V1c le 2026-12-02
// (Chrome 158, DAP.js 2.3.0) : onglet fermé pendant la lecture série, réponse
// 0x83 orpheline dans 2 essais sur 6 ; une lecture de plus suffit à repartir.
//
// resynchroniser() envoie DAP_Info (version CMSIS-DAP) et lit jusqu'à sa
// réponse, en jetant au passage les réponses orphelines. Le transport est
// celui de DAP.js (open, write, read, close) ; il est refermé dans tous les
// cas, pour que DAP.js l'ouvre ensuite normalement.

// DAP_Info (0x00), information 0x04 : version du protocole CMSIS-DAP.
export const DAP_INFO_VERSION = [0x00, 0x04];

// Réponses jetées au plus avant d'abandonner.
export const LECTURES_MAX = 8;

// Attente maximale d'une réponse : un DAPLink qui ne répond plus ne doit pas
// bloquer la connexion, qui échouera alors avec son propre message.
export const DELAI_REPONSE_MS = 500;

// La réponse lue, ou null si rien n'arrive dans le délai. La lecture USB
// restée en attente est annulée par la fermeture du transport.
function lireAvecDelai(transport, delaiMs) {
  let minuterie;
  const delai = new Promise((resolve) => {
    minuterie = setTimeout(() => resolve(null), delaiMs);
  });
  return Promise.race([transport.read(), delai]).finally(() => clearTimeout(minuterie));
}

// Renvoie { synchronisee, jetees } : synchronisee vaut false si la réponse à
// DAP_Info n'est pas arrivée (DAPLink muet, ou plus de lecturesMax réponses
// orphelines). L'erreur d'ouverture (carte prise par un autre onglet, accès
// refusé) et les erreurs de transfert remontent telles quelles.
//
// vider : seconde chance, après une resynchronisation qui n'a pas abouti ou
// un échange décalé. La réponse en retard d'un DAP_Info précédent ressemble à
// celle-ci : la première lue ne suffit pas, la file est lue jusqu'à ce que
// rien ne vienne plus pendant delaiMs (lecturesMax réponses au plus).
export async function resynchroniser(
  transport,
  { lecturesMax = LECTURES_MAX, delaiMs = DELAI_REPONSE_MS, vider = false } = {},
) {
  try {
    await transport.open();
    await transport.write(new Uint8Array(DAP_INFO_VERSION));
    let jetees = 0;
    let synchronisee = false;
    while (jetees < lecturesMax) {
      const reponse = await lireAvecDelai(transport, delaiMs);
      if (!reponse) break;
      if (!synchronisee && reponse.getUint8(0) === DAP_INFO_VERSION[0]) {
        synchronisee = true;
        if (!vider) break;
      } else {
        jetees += 1;
      }
    }
    return { synchronisee, jetees };
  } finally {
    await transport.close().catch(() => {});
  }
}

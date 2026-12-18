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
//
// Une resynchronisation qui abandonne trop tôt laisse le DAPLink décalé :
// DAP.js échoue alors sur « Bad response for 8 -> 0 » (issue #88). D'où :
// - une marge de lectures large : le DAPLink garde peu de réponses, les lire
//   toutes est rapide ;
// - une réponse en retard n'est pas perdue : la lecture USB restée en attente
//   après le délai est reprise (une nouvelle lecture prendrait la réponse
//   suivante, et la première serait perdue) ;
// - sans réponse dans le délai, DAP_Info est renvoyé (au plus relances fois) ;
//   la synchronisation n'est acquise qu'une fois lues autant de réponses à
//   DAP_Info que de DAP_Info envoyés.

// DAP_Info (0x00), information 0x04 : version du protocole CMSIS-DAP.
export const DAP_INFO_VERSION = [0x00, 0x04];

// Réponses orphelines jetées au plus avant d'abandonner.
export const LECTURES_MAX = 64;

// Attente maximale d'une réponse : un DAPLink qui ne répond plus ne doit pas
// bloquer la connexion.
export const DELAI_REPONSE_MS = 500;

// DAP_Info renvoyés au plus après une attente sans réponse.
export const RELANCES = 2;

// Lecteur du transport : lire() renvoie la réponse suivante, ou null si rien
// n'arrive dans le délai ; la lecture USB lancée reste alors en attente et
// sert à l'appel suivant.
function lecteur(transport, delaiMs) {
  let enAttente = null;
  return async function lire() {
    enAttente ??= transport.read();
    let minuterie;
    const delai = new Promise((resolve) => {
      minuterie = setTimeout(() => resolve(null), delaiMs);
    });
    try {
      const reponse = await Promise.race([enAttente, delai]);
      if (reponse) enAttente = null;
      return reponse;
    } finally {
      clearTimeout(minuterie);
    }
  };
}

// Renvoie { synchronisee, jetees } : synchronisee vaut false si le DAPLink
// reste muet, ou si plus de lecturesMax réponses orphelines arrivent. Une
// lecture encore en attente est annulée par la fermeture du transport.
// L'erreur d'ouverture (carte prise par un autre onglet, accès refusé) et les
// erreurs de transfert remontent telles quelles.
export async function resynchroniser(
  transport,
  { lecturesMax = LECTURES_MAX, delaiMs = DELAI_REPONSE_MS, relances = RELANCES } = {},
) {
  try {
    await transport.open();
    const lire = lecteur(transport, delaiMs);
    await transport.write(new Uint8Array(DAP_INFO_VERSION));
    // DAP_Info envoyés dont la réponse n'est pas encore lue.
    let attendues = 1;
    let relancees = 0;
    let jetees = 0;
    while (jetees < lecturesMax) {
      const reponse = await lire();
      if (!reponse) {
        if (relancees >= relances) return { synchronisee: false, jetees };
        relancees += 1;
        attendues += 1;
        await transport.write(new Uint8Array(DAP_INFO_VERSION));
      } else if (reponse.getUint8(0) === DAP_INFO_VERSION[0]) {
        attendues -= 1;
        if (attendues === 0) return { synchronisee: true, jetees };
      } else {
        jetees += 1;
      }
    }
    return { synchronisee: false, jetees };
  } finally {
    await transport.close().catch(() => {});
  }
}

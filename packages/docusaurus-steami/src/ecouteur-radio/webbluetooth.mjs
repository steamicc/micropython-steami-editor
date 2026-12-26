// Adaptation Web Bluetooth (`requestLEScan`, expérimental dans Chrome) pour
// <EcouteurRadio>.
//
// Observation passive uniquement : aucune connexion, aucune émission, et tout
// appareil Bluetooth dont les données fabricant ne commencent pas par le
// marqueur 0x03 du kit est ignoré immédiatement (jamais affiché ni stocké).

import { trameDepuisWebBluetooth } from './decodeur.mjs';

export async function demarrerEcouteNavigateur({
  surTrame,
  surArret,
  bluetooth = typeof navigator !== 'undefined' ? navigator.bluetooth : null,
}) {
  if (!bluetooth || typeof bluetooth.requestLEScan !== 'function') {
    throw new Error('Le scan Web Bluetooth (requestLEScan) est indisponible dans ce navigateur.');
  }

  let actif = true;
  const surAnnonce = (evenement) => {
    if (!actif || !evenement?.manufacturerData) return;
    const rssi = typeof evenement.rssi === 'number' ? evenement.rssi : null;
    for (const [identifiantFabricant, donnees] of evenement.manufacturerData.entries()) {
      const octets = trameDepuisWebBluetooth(identifiantFabricant, donnees);
      if (octets) {
        surTrame(octets, rssi);
      }
    }
  };

  bluetooth.addEventListener('advertisementreceived', surAnnonce);
  let scan = null;
  try {
    scan = await bluetooth.requestLEScan({
      acceptAllAdvertisements: true,
      keepRepeatedDevices: true,
    });
  } catch (err) {
    actif = false;
    bluetooth.removeEventListener('advertisementreceived', surAnnonce);
    throw err;
  }

  const arreter = () => {
    if (!actif) return;
    actif = false;
    bluetooth.removeEventListener('advertisementreceived', surAnnonce);
    try {
      scan?.stop?.();
    } catch {
      // Déjà arrêté par le navigateur.
    }
    surArret?.();
  };

  return { arreter };
}

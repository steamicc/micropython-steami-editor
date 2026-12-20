import { useEffect, useState } from 'react';
import photo from './steami-v1c-recto.webp';

// The panel may be mounted again, on the right or at the bottom: loaded once for the page.
let enCours = null;

// Read whole, then shown from the memory. In an isolated page, WebKit loads an image that
// comes in pieces, as on the Internet, but draws nothing.
async function charger() {
  try {
    const reponse = await fetch(photo);
    if (!reponse.ok) throw new Error(`${photo}: ${reponse.status}`);
    return URL.createObjectURL(await reponse.blob());
  } catch {
    // Tried again by the next panel; the browser may do better for this one.
    enCours = null;
    return photo;
  }
}

// The address of the photo of the board, null while it loads. voulue: it can be loaded.
export function usePhoto(voulue) {
  const [adresse, setAdresse] = useState(null);
  useEffect(() => {
    if (!voulue) return undefined;
    let la = true;
    enCours ??= charger();
    enCours.then((a) => la && setAdresse(a));
    return () => {
      la = false;
    };
  }, [voulue]);
  return adresse;
}

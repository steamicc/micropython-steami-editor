import { useEffect, useMemo, useRef, useState } from 'react';
import { TEXTES } from '../textes/fr.mjs';
import { creerAppuis } from './appuis.mjs';
import { HAUTEUR, LARGEUR } from './memoire.mjs';
import { couleurLed, pixelsDe } from './peinture.mjs';
import { usePhoto } from './usePhoto.js';

// In pixels of the photo, as all the places below.
const PHOTO = { largeur: 700, hauteur: 1064 };
const ID_CLAVIER = 'simu-clavier';
const ECRAN = { x: 357, y: 355, rayon: 212 };
const LED = { x: 350, y: 729, rayon: 95 };

const CROIX = { x: 196, y: 827 };
const ECART = 42;
const DEMI = 100;
const coin = (dx, dy) => [CROIX.x + dx * DEMI, CROIX.y + dy * DEMI];
const direction = (nom, dx, dy) => ({
  nom,
  x: CROIX.x + dx * ECART,
  y: CROIX.y + dy * ECART,
  rayon: 22,
  // A quarter of a square, from its centre.
  zone: [[CROIX.x, CROIX.y], coin(dx || -1, dy || -1), coin(dx || 1, dy || 1)],
});

// zone: what a finger or the mouse reaches, wider than the button and up to halfway to the
// next one: on a small screen the photo alone would be too small for a finger.
const BOUTONS = [
  {
    nom: 'A',
    x: 517,
    y: 784,
    rayon: 32,
    zone: [
      [440, 705],
      [625, 705],
      [625, 880],
      [570, 880],
      [440, 755],
    ],
  },
  {
    nom: 'B',
    x: 472,
    y: 831,
    rayon: 32,
    zone: [
      [411, 728],
      [560, 870],
      [560, 920],
      [411, 920],
    ],
  },
  {
    nom: 'MENU',
    x: 350,
    y: 829,
    rayon: 33,
    zone: [
      [297, 775],
      [410, 775],
      [410, 920],
      [297, 920],
    ],
  },
  direction('UP', 0, -1),
  direction('DOWN', 0, 1),
  direction('LEFT', -1, 0),
  direction('RIGHT', 1, 0),
];

const pourcent = (n, total) => `${((100 * n) / total).toFixed(3)}%`;

// The box { x, y, l, h } as a style, in % of the box around it.
const placer = ({ x, y, l, h }, dans = { x: 0, y: 0, l: PHOTO.largeur, h: PHOTO.hauteur }) => ({
  left: pourcent(x - dans.x, dans.l),
  top: pourcent(y - dans.y, dans.h),
  width: pourcent(l, dans.l),
  height: pourcent(h, dans.h),
});
const autour = ({ x, y, rayon }) => ({
  x: x - rayon,
  y: y - rayon,
  l: 2 * rayon,
  h: 2 * rayon,
});

function stylesDe(bouton) {
  const xs = bouton.zone.map(([x]) => x);
  const ys = bouton.zone.map(([, y]) => y);
  const boite = { x: Math.min(...xs), y: Math.min(...ys) };
  boite.l = Math.max(...xs) - boite.x;
  boite.h = Math.max(...ys) - boite.y;
  const points = bouton.zone.map(
    ([x, y]) => `${pourcent(x - boite.x, boite.l)} ${pourcent(y - boite.y, boite.h)}`,
  );
  return {
    zone: { ...placer(boite), clipPath: `polygon(${points.join(', ')})` },
    rond: placer(autour(bouton), boite),
  };
}
const TOUS = BOUTONS.map((bouton) => ({ ...bouton, styles: stylesDe(bouton) }));

// A press of a screen reader comes as a click alone: as long as a short press of a finger.
const APPUI_MS = 150;

// Holds the buttons for the pointers and the keys, and releases all of them when the window
// loses the focus and when the board goes away.
function useAppuis(simulateur) {
  const [tenus, setTenus] = useState([]);
  const appuis = useMemo(
    () =>
      creerAppuis({
        appuyer(nom) {
          simulateur.appuyer(nom);
          setTenus((noms) => [...noms, nom]);
        },
        relacher(nom) {
          simulateur.relacher(nom);
          setTenus((noms) => noms.filter((n) => n !== nom));
        },
      }),
    [simulateur],
  );
  useEffect(() => {
    const cache = () => document.hidden && appuis.toutRelacher();
    window.addEventListener('blur', appuis.toutRelacher);
    document.addEventListener('visibilitychange', cache);
    return () => {
      window.removeEventListener('blur', appuis.toutRelacher);
      document.removeEventListener('visibilitychange', cache);
      appuis.toutRelacher();
    };
  }, [appuis]);
  return { appuis, tenus };
}

const CLAVIER = 'clavier';
const LECTEUR = 'lecteur';
// The keys of the board in the focus, by e.key; MENU only on the board itself: on a
// button, Space presses that button.
const TOUCHES = {
  a: 'A',
  b: 'B',
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
};
const TOUCHE_MENU = ' ';
const SOURCE_TOUCHE = 'touche';

function boutonDeTouche(e) {
  if (e.key === TOUCHE_MENU) return e.target === e.currentTarget ? 'MENU' : null;
  return TOUCHES[e.key.length === 1 ? e.key.toLowerCase() : e.key] ?? null;
}

function Bouton({ nom, styles, tenu, appuis }) {
  const minuterie = useRef();
  useEffect(() => () => clearTimeout(minuterie.current), []);
  const relacher = (e) => appuis.relacher(nom, e.pointerId);
  const surTouche = (e) => {
    if (![' ', 'Enter'].includes(e.key)) return;
    // A shortcut, not a press. A release counts whatever key came meanwhile.
    if (e.type === 'keydown' && (e.ctrlKey || e.altKey || e.metaKey)) return;
    // Neither a click nor a page that scrolls.
    e.preventDefault();
    if (e.type === 'keydown') appuis.appuyer(nom, CLAVIER);
    else appuis.relacher(nom, CLAVIER);
  };
  return (
    <button
      type="button"
      className="simu-bouton"
      style={styles.zone}
      aria-label={TEXTES.simulateurBoutons[nom]}
      title={TEXTES.simulateurBoutons[nom]}
      data-tenu={tenu || undefined}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        // A finger would keep the button as long as it touches the screen.
        if (e.target.hasPointerCapture(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
        appuis.appuyer(nom, e.pointerId);
      }}
      onPointerUp={relacher}
      onPointerCancel={relacher}
      onPointerLeave={relacher}
      onKeyDown={surTouche}
      onKeyUp={surTouche}
      // Not the pointers: a second finger takes the focus of the first one.
      onBlur={() => appuis.relacher(nom, CLAVIER)}
      onClick={(e) => {
        if (e.detail !== 0) return;
        appuis.appuyer(nom, LECTEUR);
        clearTimeout(minuterie.current);
        minuterie.current = setTimeout(() => appuis.relacher(nom, LECTEUR), APPUI_MS);
      }}
    >
      <span className="simu-rond" style={styles.rond} />
    </button>
  );
}

// Looks at the screen and at the LED once a frame while a program runs, and once more at
// its end. Gives the colour of the LED; the screen is painted only when it has changed.
function useAffichage(simulateur, toile, loupe) {
  const [led, setLed] = useState(() => couleurLed(simulateur.led));
  const { etat } = simulateur;
  // What the canvas shows: nothing yet when it has just been mounted.
  const peinte = useRef(null);
  useEffect(() => {
    let id;
    const regarder = () => {
      const { image } = simulateur;
      if (image !== peinte.current) {
        // Before the first program, the screen of the photo is off.
        if (peinte.current || image.some(Boolean)) {
          toile.current
            .getContext('2d')
            .putImageData(new ImageData(pixelsDe(image), LARGEUR, HAUTEUR), 0, 0);
          loupe.current?.getContext('2d').drawImage(toile.current, 0, 0);
        }
        peinte.current = image;
      }
      setLed(couleurLed(simulateur.led));
      if (simulateur.etat === 'execution') id = requestAnimationFrame(regarder);
    };
    regarder();
    return () => cancelAnimationFrame(id);
  }, [simulateur, etat, toile, loupe]);
  return led;
}

// The board of the simulator: the photo, with its screen, its LED and its buttons.
// avecPhoto: it can be loaded. actif: false when there is no simulator in this page.
// loupe: next to it, the screen again at its own size, shown only while presenting
// (style.css): on the photo, what the program draws is too small for a classroom.
export function CarteSimulee({ simulateur, avecPhoto, actif, loupe = false }) {
  const toile = useRef(null);
  const grande = useRef(null);
  const led = useAffichage(simulateur, toile, grande);
  // Shown after a program: what the screen already shows.
  useEffect(() => {
    if (loupe) grande.current.getContext('2d').drawImage(toile.current, 0, 0);
  }, [loupe]);
  const { appuis, tenus } = useAppuis(simulateur);
  const photo = usePhoto(avecPhoto);
  // Keys held on the board: a key released elsewhere would leave its button held.
  const touches = useRef(new Map());
  const surTouche = (e) => {
    const nom = boutonDeTouche(e);
    if (!nom) return;
    // A shortcut, not a press. A release counts whatever key came meanwhile.
    if (e.type === 'keydown' && (e.ctrlKey || e.altKey || e.metaKey)) return;
    // Neither a page that scrolls nor a click.
    e.preventDefault();
    if (e.type === 'keydown') {
      touches.current.set(e.key.toLowerCase(), nom);
      appuis.appuyer(nom, SOURCE_TOUCHE);
    } else {
      touches.current.delete(e.key.toLowerCase());
      // Another key may still hold it (b and B).
      if (![...touches.current.values()].includes(nom)) appuis.relacher(nom, SOURCE_TOUCHE);
    }
  };
  const quitter = (e) => {
    if (e.currentTarget.contains(e.relatedTarget)) return;
    for (const nom of touches.current.values()) appuis.relacher(nom, SOURCE_TOUCHE);
    touches.current.clear();
  };
  const carte = (
    <div
      className="simu-carte"
      role="group"
      aria-label={TEXTES.simulateurCarte}
      aria-describedby={actif ? ID_CLAVIER : undefined}
      tabIndex={actif ? 0 : undefined}
      onKeyDown={actif ? surTouche : undefined}
      onKeyUp={actif ? surTouche : undefined}
      onBlur={quitter}
      onContextMenu={(e) => e.preventDefault()}
    >
      {photo && (
        <img
          className="simu-photo"
          src={photo}
          alt=""
          width={PHOTO.largeur}
          height={PHOTO.hauteur}
          draggable={false}
        />
      )}
      <canvas
        ref={toile}
        className="simu-ecran"
        style={placer(autour(ECRAN))}
        width={LARGEUR}
        height={HAUTEUR}
        role="img"
        aria-label={TEXTES.simulateurEcran}
      />
      <span
        className="simu-led"
        style={placer(autour(LED))}
        data-couleur={led}
        role="img"
        aria-label={TEXTES.simulateurLed[led]}
      />
      {actif &&
        TOUS.map(({ nom, styles }) => (
          <Bouton key={nom} nom={nom} styles={styles} tenu={tenus.includes(nom)} appuis={appuis} />
        ))}
      {actif && (
        <p className="simu-clavier" id={ID_CLAVIER}>
          {TEXTES.simulateurClavier}
        </p>
      )}
    </div>
  );
  if (!loupe) return carte;
  return (
    <>
      {carte}
      {/* The same screen as on the photo, which screen readers already have. */}
      <canvas
        ref={grande}
        className="simu-loupe"
        width={LARGEUR}
        height={HAUTEUR}
        aria-hidden="true"
      />
    </>
  );
}

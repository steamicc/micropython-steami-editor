import { useEffect, useId, useRef, useState } from 'react';
import { TEXTES } from '../textes/fr.mjs';
import { CAPTEURS, masseDe, tensionDe } from './capteurs.mjs';
import { couleurAffichee } from './peinture.mjs';
import { useAppuis, useGestes } from './useAppuis.js';

const J = TEXTES.simulateurJacdac;

function Reglage({ capteur, simulateur }) {
  const id = useId();
  const valeur = simulateur.reglage(capteur.id);
  const texte = capteur.valeur(valeur);
  return (
    <div className="simu-reglage">
      <label htmlFor={id}>{capteur.nom}</label>
      <span className="simu-valeur" aria-hidden="true">
        {texte}
      </span>
      <input
        id={id}
        type="range"
        min={capteur.min}
        max={capteur.max}
        step={capteur.pas}
        value={valeur}
        aria-valuetext={texte}
        onChange={(e) => simulateur.regler(capteur.id, e.target.valueAsNumber)}
      />
    </div>
  );
}

function Action({ capteur, simulateur }) {
  if (capteur.bascule) {
    const { capteur: regle, valeurs } = capteur.bascule;
    const presse =
      Math.abs(simulateur.reglage(regle) - valeurs[1]) <
      Math.abs(simulateur.reglage(regle) - valeurs[0]);
    return (
      <button
        type="button"
        className="simu-action"
        aria-pressed={presse}
        onClick={() => simulateur.regler(regle, valeurs[presse ? 0 : 1])}
      >
        {capteur.nom}
      </button>
    );
  }
  return (
    <button type="button" className="simu-action" onClick={() => simulateur.declencher(capteur.id)}>
      {capteur.nom}
    </button>
  );
}

// The cursors, then the buttons of the actions on one line.
function Liste({ capteurs, simulateur }) {
  const estBouton = (c) => c.action || c.bascule;
  const curseurs = capteurs.filter((c) => !estBouton(c));
  const actions = capteurs.filter(estBouton);
  return (
    <>
      {curseurs.map((c) => (
        <Reglage key={c.id} capteur={c} simulateur={simulateur} />
      ))}
      {actions.length > 0 && (
        <div className="simu-actions">
          {actions.map((c) => (
            <Action key={c.id} capteur={c} simulateur={simulateur} />
          ))}
        </div>
      )}
    </>
  );
}

// Looks at simulateur[cle] (broches, stockage) once a frame while a program runs, and
// once more at its end. regarder(): to look again at once.
function useSuivi(simulateur, cle) {
  const [valeur, setValeur] = useState(() => simulateur[cle]);
  const { etat } = simulateur;
  useEffect(() => {
    let id;
    const regarder = () => {
      setValeur(simulateur[cle]);
      if (simulateur.etat === 'execution') id = requestAnimationFrame(regarder);
    };
    regarder();
    return () => cancelAnimationFrame(id);
  }, [simulateur, etat, cle]);
  return [valeur, () => setValeur(simulateur[cle])];
}

// The pins of the edge connector that the program uses: a voltage for those that it reads
// with machine.ADC, a wire to GND for its inputs, and what drives its outputs.
function Broches({ simulateur }) {
  const [{ entrees, analogiques, signaux }] = useSuivi(simulateur, 'broches');
  if (entrees.length + analogiques.length + signaux.length === 0) return null;
  return (
    <>
      <h3>{TEXTES.simulateurBroches}</h3>
      <Liste
        capteurs={[...analogiques.map(tensionDe), ...entrees.map(masseDe)]}
        simulateur={simulateur}
      />
      {signaux.length > 0 && (
        <ul className="simu-signaux">
          {signaux.map((ligne) => (
            <li key={ligne}>{ligne}</li>
          ))}
        </ul>
      )}
    </>
  );
}

// What the DAPLink chip keeps, once it is no more as on a prepared board: the file of the
// USB drive, its last lines, and the config zone.
function Stockage({ simulateur }) {
  const [stockage, regarder] = useSuivi(simulateur, 'stockage');
  const fin = useRef(null);
  useEffect(() => {
    if (fin.current) fin.current.scrollTop = fin.current.scrollHeight;
  }, [stockage?.fin]);
  if (!stockage) return null;
  const { nom, taille, config } = stockage;
  const telecharger = () => {
    const url = URL.createObjectURL(new Blob([simulateur.contenuFichier()]));
    const lien = Object.assign(document.createElement('a'), { href: url, download: nom ?? '' });
    lien.click();
    URL.revokeObjectURL(url);
  };
  const effacer = () => {
    simulateur.effacerFichier();
    regarder();
  };
  return (
    <>
      <h3>{TEXTES.simulateurFichierUsb}</h3>
      <p className="simu-fichier-nom">
        {TEXTES.simulateurFichierTaille(nom ?? TEXTES.simulateurFichierSansNom, taille)}
      </p>
      {taille > 0 && (
        <pre
          className="simu-fichier"
          ref={fin}
          tabIndex={0}
          aria-label={TEXTES.simulateurFichierUsb}
        >
          {stockage.fin}
        </pre>
      )}
      <div className="simu-actions">
        <button
          type="button"
          className="simu-action"
          disabled={taille === 0}
          aria-label={TEXTES.simulateurTelecharger.nom}
          onClick={telecharger}
        >
          {TEXTES.simulateurTelecharger.texte}
        </button>
        <button
          type="button"
          className="simu-action"
          disabled={taille === 0}
          aria-label={TEXTES.simulateurEffacerFichier.nom}
          onClick={effacer}
        >
          {TEXTES.simulateurEffacerFichier.texte}
        </button>
      </div>
      <h3>{TEXTES.simulateurZoneConfig}</h3>
      <p className="simu-config">{config || TEXTES.simulateurZoneVide}</p>
    </>
  );
}

// A button held while it is pressed, as A and B of the board: the button of a module.
function Appuyer({ cle, nom, appuis, tenu }) {
  const gestes = useGestes(cle, appuis);
  return (
    <button
      type="button"
      className="simu-action"
      aria-label={J.appuyer.nom(nom)}
      aria-pressed={tenu}
      {...gestes}
    >
      {J.appuyer.texte}
    </button>
  );
}

// The 8 LEDs, clockwise from the top, at the brightness that the program sets.
function Anneau({ nom, anneau: { pixels, luminosite } }) {
  const leds = Array.from({ length: pixels.length / 3 }, (_, i) => {
    const angle = (2 * Math.PI * i) / (pixels.length / 3);
    return {
      x: 50 + 36 * Math.sin(angle),
      y: 50 - 36 * Math.cos(angle),
      couleur: couleurAffichee(pixels.slice(3 * i, 3 * i + 3), luminosite),
    };
  });
  return (
    <svg
      className="simu-anneau"
      viewBox="0 0 100 100"
      role="img"
      aria-label={J.anneau(nom, luminosite)}
    >
      <circle cx="50" cy="50" r="36" fill="none" strokeWidth="14" />
      {leds.map(({ x, y, couleur }, i) => (
        <circle key={i} className="simu-anneau-led" cx={x} cy={y} r="8" fill={couleur} />
      ))}
    </svg>
  );
}

// regarder(): to show at once a module plugged or unplugged while no program runs.
function ModuleJacdac({ module, simulateur, appuis, tenus, regarder }) {
  const { cle, genre, nom, branche, identifie } = module;
  const curseur = J.curseurs[genre];
  return (
    <li className="simu-module" data-identifie={identifie || undefined}>
      <p className="simu-module-nom">{branche ? nom : J.debranche(nom)}</p>
      {curseur && (
        <Reglage
          capteur={{
            id: cle,
            nom: curseur(nom),
            min: 0,
            max: 100,
            pas: 1,
            valeur: J.pourcent,
          }}
          simulateur={simulateur}
        />
      )}
      {genre === 'RotaryButton' && <p className="simu-crans">{J.crans(simulateur.reglage(cle))}</p>}
      {genre === 'RgbRing' && <Anneau nom={nom} anneau={module.anneau} />}
      <div className="simu-actions">
        {genre === 'RotaryButton' &&
          [
            [J.gauche, -1],
            [J.droite, 1],
          ].map(([texte, sens]) => (
            <button
              key={sens}
              type="button"
              className="simu-action"
              aria-label={texte.nom(nom)}
              onClick={() => simulateur.regler(cle, simulateur.reglage(cle) + sens)}
            >
              {texte.texte}
            </button>
          ))}
        {['KeycapButton', 'RotaryButton'].includes(genre) && (
          <Appuyer cle={cle} nom={nom} appuis={appuis} tenu={tenus.includes(cle)} />
        )}
        <button
          type="button"
          className="simu-action"
          aria-label={(branche ? J.debrancher : J.brancher).nom(nom)}
          onClick={() => {
            simulateur.brancherJacdac(cle, !branche);
            regarder();
          }}
        >
          {(branche ? J.debrancher : J.brancher).texte}
        </button>
      </div>
    </li>
  );
}

// The Jacdac modules that the program names, plugged when it starts: each can be unplugged,
// and set as the real one.
function ModulesJacdac({ simulateur }) {
  const [{ modules }, regarder] = useSuivi(simulateur, 'jacdac');
  const { appuis, tenus } = useAppuis(simulateur.appuyerJacdac, simulateur.relacherJacdac);
  if (modules.length === 0) return null;
  return (
    <>
      <h3>{J.titre}</h3>
      <ul className="simu-modules">
        {modules.map((module) => (
          <ModuleJacdac
            key={module.cle}
            module={module}
            simulateur={simulateur}
            appuis={appuis}
            tenus={tenus}
            regarder={regarder}
          />
        ))}
      </ul>
    </>
  );
}

const V = TEXTES.simulateurVoisins;

// The distance to another board, from 10 cm to 10 m, and whether it is connected to this one
// by Bluetooth.
function Distance({ voisin, simulateur }) {
  const id = useId();
  const texte = V.metres(voisin.distance);
  const idEtat = `${id}-etat`;
  return (
    <li className="simu-reglage">
      <span className="simu-voisin-nom">
        <label htmlFor={id}>{V.distance(voisin.nom)}</label>
        {voisin.connectee && (
          <span id={idEtat} className="simu-voisin-connectee">
            {V.connectee}
          </span>
        )}
      </span>
      <span className="simu-valeur" aria-hidden="true">
        {texte}
      </span>
      <input
        id={id}
        type="range"
        min={0.1}
        max={10}
        step={0.1}
        value={voisin.distance}
        aria-valuetext={texte}
        aria-describedby={voisin.connectee ? idEtat : undefined}
        onChange={(e) => simulateur.reglerDistance(voisin.adresse, e.target.valueAsNumber)}
      />
    </li>
  );
}

// The boards of the other tabs that advertise, while the program uses the radio: the
// distance of each sets the strength at which it is heard, in both tabs.
function CartesVoisines({ simulateur }) {
  const [radio] = useSuivi(simulateur, 'radio');
  if (!radio) return null;
  const { voisins } = simulateur;
  return (
    <>
      <h3>{V.titre}</h3>
      {voisins.length === 0 ? (
        <p className="simu-voisins-aucune">{V.aucune}</p>
      ) : (
        <ul className="simu-voisins">
          {voisins.map((voisin) => (
            <Distance key={voisin.adresse} voisin={voisin} simulateur={simulateur} />
          ))}
        </ul>
      )}
    </>
  );
}

const ID_AUTRES = 'simu-autres';

// The settings of the sensors: first those that the program uses (utilises, their ids;
// null when nobody could read it: then all of them show), the others folded.
export function Reglages({ simulateur, utilises, ouvert, onOuvrir }) {
  const liste = (capteurs) => <Liste capteurs={capteurs} simulateur={simulateur} />;
  if (!utilises) {
    return (
      <>
        <ModulesJacdac simulateur={simulateur} />
        <CartesVoisines simulateur={simulateur} />
        <Broches simulateur={simulateur} />
        <Stockage simulateur={simulateur} />
        <h3>{TEXTES.simulateurTousCapteurs}</h3>
        {liste(CAPTEURS)}
      </>
    );
  }
  const premiers = CAPTEURS.filter((c) => utilises.includes(c.id));
  const autres = CAPTEURS.filter((c) => !utilises.includes(c.id));
  return (
    <>
      <ModulesJacdac simulateur={simulateur} />
      <CartesVoisines simulateur={simulateur} />
      <Broches simulateur={simulateur} />
      <Stockage simulateur={simulateur} />
      {premiers.length > 0 && <h3>{TEXTES.simulateurCapteursUtilises}</h3>}
      {liste(premiers)}
      {autres.length > 0 && (
        <>
          <button
            type="button"
            className="simu-deplier"
            aria-expanded={ouvert}
            aria-controls={ID_AUTRES}
            onClick={() => onOuvrir(!ouvert)}
          >
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path d="M3 1l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" />
            </svg>
            {premiers.length > 0 ? TEXTES.simulateurAutresCapteurs : TEXTES.simulateurTousCapteurs}
          </button>
          <div id={ID_AUTRES} hidden={!ouvert}>
            {liste(autres)}
          </div>
        </>
      )}
    </>
  );
}

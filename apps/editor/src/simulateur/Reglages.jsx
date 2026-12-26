import { useEffect, useId, useRef } from 'react';
import { TEXTES_SIMULATEUR as TEXTES } from '../textes/simulateur.fr.mjs';
import { ongletVise } from '../disposition/clavierOnglets.mjs';
import { CAPTEURS, cranDe, masseDe, tensionDe } from './capteurs.mjs';
import { ONGLETS_REGLAGES, ongletMontre, ongletsPresents } from './ongletsReglages.mjs';
import { couleurAffichee } from './peinture.mjs';
import { ModuleKitA } from './kitA/ModuleKitA.jsx';
import { Led } from './Led.jsx';
import { useAppuis, useGestes } from './useAppuis.js';
import { useSuivi } from './useSuivi.js';
import { useVoisinsVisibles } from './useVoisinsVisibles.js';

const J = TEXTES.simulateurJacdac;

function Reglage({ capteur, simulateur }) {
  const id = useId();
  const valeur = simulateur.reglage(capteur.id);
  const texte = capteur.valeur(valeur);
  const { crans } = capteur;
  return (
    <div className="simu-reglage">
      <label htmlFor={id}>{capteur.nom}</label>
      <span className="simu-valeur" aria-hidden="true">
        {texte}
      </span>
      <input
        id={id}
        type="range"
        min={crans ? 0 : capteur.min}
        max={crans ? crans.length - 1 : capteur.max}
        step={crans ? 1 : capteur.pas}
        value={crans ? cranDe(crans, valeur) : valeur}
        aria-valuetext={texte}
        onChange={({ target: { valueAsNumber: v } }) =>
          simulateur.regler(capteur.id, crans ? crans[v] : v)
        }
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
// USB drive, its last lines, and the config zone. montre: its tab is the one shown.
function Stockage({ simulateur, stockage, regarder, montre }) {
  const fin = useRef(null);
  useEffect(() => {
    if (fin.current) fin.current.scrollTop = fin.current.scrollHeight;
  }, [stockage.fin, montre]);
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

// A button held as A and B of the board: the button of a module.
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
      <circle cx="50" cy="50" r="36" fill="none" strokeWidth="22" />
      {leds.map(({ x, y, couleur }, i) => (
        <Led key={i} x={x} y={y} couleur={couleur} />
      ))}
    </svg>
  );
}

// regarder(): to show at once a module plugged or unplugged while no program runs.
function ModuleJacdac({ module, simulateur, appuis, tenus, regarder }) {
  const { cle, genre, nom, branche, identifie } = module;
  const curseur = J.curseurs[genre];
  const brancher = (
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
  );
  if (module.panneau) {
    return (
      <ModuleKitA module={module} simulateur={simulateur}>
        {brancher}
      </ModuleKitA>
    );
  }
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
        {brancher}
      </div>
    </li>
  );
}

// identify() lasts longer than a short program.
const unClignote = ({ modules }) => modules.some(({ identifie }) => identifie);

// The Jacdac modules that the program names, plugged when it starts: each can be unplugged,
// and set as the real one. PanneauModules: see Reglages.
function ModulesJacdac({ simulateur, programme, PanneauModules }) {
  const [{ modules }, regarder] = useSuivi(simulateur, 'jacdac', unClignote);
  const { appuis, tenus } = useAppuis(simulateur.appuyerJacdac, simulateur.relacherJacdac);
  const enfonces = [...tenus, ...simulateur.gardes];
  const avecAjouts = Boolean(PanneauModules && simulateur.extensions && programme?.jacdac);
  const liste = modules.map((module) => (
    <ModuleJacdac
      key={module.cle}
      module={module}
      simulateur={simulateur}
      appuis={appuis}
      tenus={enfonces}
      regarder={regarder}
    />
  ));
  return (
    <>
      {PanneauModules && (
        <PanneauModules simulateur={simulateur} programme={programme} visible={avecAjouts}>
          {liste}
        </PanneauModules>
      )}
      {!avecAjouts && liste.length > 0 && (
        <>
          <h3>{J.titre}</h3>
          <ul className="simu-modules">{liste}</ul>
        </>
      )}
    </>
  );
}

const ID_AUTRES = 'simu-autres';

// The settings of the sensors: first those that the program uses (programme.capteurs, their
// ids; programme is null when nobody could read it: then all of them show), the others folded,
// or not there at all (avecAutres).
function Capteurs({ simulateur, programme, avecAutres, ouvert, onOuvrir }) {
  const liste = (capteurs) => <Liste capteurs={capteurs} simulateur={simulateur} />;
  if (!programme) {
    return (
      <>
        <h3>{TEXTES.simulateurTousCapteurs}</h3>
        {liste(CAPTEURS)}
      </>
    );
  }
  const premiers = CAPTEURS.filter((c) => programme.capteurs.includes(c.id));
  const autres = avecAutres ? CAPTEURS.filter((c) => !programme.capteurs.includes(c.id)) : [];
  return (
    <>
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

const idOnglet = (onglet) => `onglet-reglages-${onglet}`;
const idVolet = (onglet) => `volet-reglages-${onglet}`;

// The same keyboard as the other rows of tabs (PanneauBas.jsx).
function Onglets({ presents, montre, onChoisir }) {
  const liste = useRef(null);
  function surTouche(e) {
    const cible = ongletVise(e.key, presents.indexOf(montre), presents.length);
    if (cible === null) return;
    e.preventDefault();
    onChoisir(presents[cible]);
    liste.current?.querySelectorAll('[role="tab"]')[cible]?.focus();
  }
  return (
    <div
      role="tablist"
      aria-label={TEXTES.simulateurOnglets.nom}
      className="simu-onglets"
      ref={liste}
      onKeyDown={surTouche}
    >
      {presents.map((o) => (
        <button
          key={o}
          type="button"
          role="tab"
          id={idOnglet(o)}
          aria-selected={o === montre}
          aria-controls={idVolet(o)}
          tabIndex={o === montre ? 0 : -1}
          className="onglet-bas"
          onClick={() => onChoisir(o)}
        >
          {TEXTES.simulateurOnglets[o]}
        </button>
      ))}
    </div>
  );
}

// Under the board, a tab for each kind of settings (ongletsReglages.mjs). All stay mounted: an
// address being typed is not lost, and the devices are read for the program. cle: the project
// shown; choix, onChoisir: the tab chosen by the user, kept above the layout. PanneauVoisins:
// AppareilsVoisins, for a simulator that has neighbours (voisinage.mjs). PanneauModules: the one of
// that name, for the Jacdac modules that extensions bring, around those of kit A. autres: whether
// the sensors that the program does not use are there, folded; ouvert, onOuvrir: them unfolded.
export function Reglages({
  simulateur,
  programme,
  PanneauVoisins = null,
  PanneauModules = null,
  autres = true,
  cle,
  choix,
  onChoisir,
  ouvert,
  onOuvrir,
}) {
  const [stockage, regarder] = useSuivi(simulateur, 'stockage');
  const voisins = useVoisinsVisibles(simulateur, programme) && Boolean(PanneauVoisins);
  const presents = ongletsPresents({ voisins, stockage: Boolean(stockage) });
  const montre = ongletMontre({ presents, programme, choix, cle });
  const seul = presents.length === 1;
  const volets = {
    capteurs: (
      <>
        <ModulesJacdac
          simulateur={simulateur}
          programme={programme}
          PanneauModules={PanneauModules}
        />
        <Broches simulateur={simulateur} />
        <Capteurs
          simulateur={simulateur}
          programme={programme}
          avecAutres={autres}
          ouvert={ouvert}
          onOuvrir={onOuvrir}
        />
      </>
    ),
    voisins: PanneauVoisins && (
      <PanneauVoisins simulateur={simulateur} programme={programme} visible={voisins} />
    ),
    stockage: stockage && (
      <Stockage
        simulateur={simulateur}
        stockage={stockage}
        regarder={regarder}
        montre={montre === 'stockage'}
      />
    ),
  };
  return (
    <>
      {!seul && (
        <Onglets
          presents={presents}
          montre={montre}
          onChoisir={(onglet) => onChoisir({ cle, onglet })}
        />
      )}
      {ONGLETS_REGLAGES.map((o) => (
        <div
          key={o}
          id={idVolet(o)}
          className="simu-volet"
          hidden={o !== montre}
          {...(!seul && { role: 'tabpanel', 'aria-labelledby': idOnglet(o) })}
        >
          {volets[o]}
        </div>
      ))}
    </>
  );
}

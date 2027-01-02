import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { TEXTES_SIMULATEUR as TEXTES } from '../textes/simulateur.fr.mjs';
import { ongletVise } from '../disposition/clavierOnglets.mjs';
import { CAPTEURS, cranDe, grouperCapteurs, masseDe, tensionDe } from './capteurs.mjs';
import { ONGLETS_REGLAGES, ongletMontre, ongletsPresents } from './ongletsReglages.mjs';
import { ModuleKitA } from './kitA/ModuleKitA.jsx';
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

// regarder(): to show at once a module plugged or unplugged while no program runs.
function ModuleJacdac({ module, simulateur, regarder }) {
  const { cle, nom, branche } = module;
  const geste = branche ? J.debrancher : J.brancher;
  return (
    <ModuleKitA module={module} simulateur={simulateur}>
      <button
        type="button"
        className="simu-action"
        aria-label={geste.nom(nom)}
        onClick={() => {
          simulateur.brancherJacdac(cle, !branche);
          regarder();
        }}
      >
        {geste.texte}
      </button>
    </ModuleKitA>
  );
}

// identify() lasts longer than a short program.
const unClignote = ({ modules }) => modules.some(({ identifie }) => identifie);

// The Jacdac modules that the program names, plugged when it starts: each can be unplugged,
// and set as the real one. PanneauModules: see Reglages.
function ModulesJacdac({ simulateur, programme, PanneauModules }) {
  const [{ modules }, regarder] = useSuivi(simulateur, 'jacdac', unClignote);
  const avecAjouts = Boolean(PanneauModules && simulateur.extensions && programme?.jacdac);
  const liste = modules.map((module) => (
    <ModuleJacdac key={module.cle} module={module} simulateur={simulateur} regarder={regarder} />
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
// Width of the fade on the scrollable tab row (simulateur.css).
const FONDU = 28;

// Secondary sensors grouped by usage (ambiance, movement & orientation, power & pins).
// The first group starts open so ambient sliders are immediately reachable on unfold,
// while keeping the panel height bounded and preserving open state across re-renders.
function GroupesCapteurs({ capteurs, simulateur }) {
  const groupes = grouperCapteurs(capteurs);
  const [ouverts, setOuverts] = useState(() => new Set([groupes[0]?.id].filter(Boolean)));
  const basculer = (id) =>
    setOuverts((avant) => {
      const suivant = new Set(avant);
      if (suivant.has(id)) suivant.delete(id);
      else suivant.add(id);
      return suivant;
    });
  return groupes.map((groupe) => {
    const estOuvert = ouverts.has(groupe.id);
    const idCorps = `simu-groupe-${groupe.id}`;
    return (
      <div key={groupe.id} className="simu-groupe">
        <button
          type="button"
          className="simu-groupe-titre"
          aria-expanded={estOuvert}
          aria-controls={idCorps}
          onClick={() => basculer(groupe.id)}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M3 1l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
          {groupe.nom}
        </button>
        <div id={idCorps} className="simu-groupe-corps" hidden={!estOuvert}>
          <Liste capteurs={groupe.capteurs} simulateur={simulateur} />
        </div>
      </div>
    );
  });
}

// The settings of the sensors: first those that the program uses (programme.capteurs, their
// ids; programme is null when nobody could read it: then all of them show), the others folded,
// or not there at all (avecAutres).
function Capteurs({ simulateur, programme, avecAutres, ouvert, onOuvrir }) {
  if (!programme) {
    return (
      <>
        <h3>{TEXTES.simulateurTousCapteurs}</h3>
        <GroupesCapteurs capteurs={CAPTEURS} simulateur={simulateur} />
      </>
    );
  }
  const premiers = CAPTEURS.filter((c) => programme.capteurs.includes(c.id));
  const autres = avecAutres ? CAPTEURS.filter((c) => !programme.capteurs.includes(c.id)) : [];
  return (
    <>
      {premiers.length > 0 && <h3>{TEXTES.simulateurCapteursUtilises}</h3>}
      <Liste capteurs={premiers} simulateur={simulateur} />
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
            <GroupesCapteurs capteurs={autres} simulateur={simulateur} />
          </div>
        </>
      )}
    </>
  );
}

const idOnglet = (onglet) => `onglet-reglages-${onglet}`;
const idVolet = (onglet) => `volet-reglages-${onglet}`;

// Scroll one tab into view inside its own strip, never scrolling the settings container.
function montrerDansRangee(rangee, element) {
  if (!rangee || !element) return;
  const zone = rangee.getBoundingClientRect();
  const onglet = element.getBoundingClientRect();
  if (!zone.width || !onglet.width) return;
  const marge = Math.max(0, Math.min(FONDU, (zone.width - onglet.width) / 2));
  const avant = zone.left + marge - onglet.left;
  const apres = onglet.right - (zone.right - marge);
  if (avant > 0) rangee.scrollLeft -= Math.ceil(avant);
  else if (apres > 0) rangee.scrollLeft += Math.ceil(apres);
}

// The same keyboard as the other rows of tabs (PanneauBas.jsx), with its own horizontal
// scrolling on narrow mobile columns so tab panels stay fixed horizontally.
function Onglets({ presents, montre, onChoisir }) {
  const liste = useRef(null);
  const ordre = presents.join('/');

  useLayoutEffect(() => {
    const rangee = liste.current;
    if (!rangee) return undefined;
    const signaler = () => {
      const reste = rangee.scrollWidth - rangee.clientWidth - rangee.scrollLeft;
      rangee.classList.toggle('suite-avant', rangee.scrollLeft > 1);
      rangee.classList.toggle('suite-apres', reste > 1);
    };
    const ajuster = () => {
      montrerDansRangee(rangee, rangee.querySelector('[aria-selected="true"]'));
      signaler();
    };
    ajuster();
    const observateur = new ResizeObserver(ajuster);
    observateur.observe(rangee);
    rangee.addEventListener('scroll', signaler);
    return () => {
      observateur.disconnect();
      rangee.removeEventListener('scroll', signaler);
    };
  }, [montre, ordre]);

  function surTouche(e) {
    const cible = ongletVise(e.key, presents.indexOf(montre), presents.length);
    if (cible === null) return;
    e.preventDefault();
    onChoisir(presents[cible]);
    const bouton = liste.current?.querySelectorAll('[role="tab"]')[cible];
    if (bouton) {
      montrerDansRangee(liste.current, bouton);
      bouton.focus({ preventScroll: true });
    }
  }
  return (
    <div
      role="tablist"
      aria-label={TEXTES.simulateurOnglets.nom}
      className="simu-onglets"
      ref={liste}
      onKeyDown={surTouche}
      onFocus={(e) => {
        if (e.target.getAttribute?.('role') === 'tab') {
          montrerDansRangee(liste.current, e.target);
        }
      }}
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

import { TEXTES } from '../textes/fr.mjs';
import '../courbes/courbes.css';
import { aFinirAvantDeFermer } from './situation.mjs';
import { useModulesJacdac } from './useJacdac.js';

const T = TEXTES.modulesJacdac;

function Service({ service: { nom, valeur, evenement } }) {
  return (
    <div className="module-service">
      <dt>{nom}</dt>
      <dd>
        <span className={valeur ? 'module-valeur' : 'module-sans-valeur'}>
          {valeur ? valeur.texte : T.pasLu}
        </span>
        {valeur?.couleurs && (
          <span className="module-couleurs" aria-hidden="true">
            {valeur.couleurs.map((couleur, i) => (
              <span key={i} style={{ background: couleur }} />
            ))}
          </span>
        )}
        {evenement && (
          // Another key at each event: it lights up again.
          <span key={evenement.numero} className="module-evenement">
            {T.evenement(evenement.texte)}
          </span>
        )}
      </dd>
    </div>
  );
}

// What there is to say beside the modules, or null.
function noteDe({ connectee, actif, modules, ancien, muet }) {
  if (!connectee) return T.sansCarte;
  if (actif && modules.length) return muet ? T.muet : null;
  if (actif) return T.aucunModule;
  if (ancien) return T.firmwareAncien;
  if (modules.length) return T.arrete;
  return actif === null ? T.recherche : T.sansProgramme;
}

// The « Modules Jacdac » tab of the board: the real modules, and what the program reads of them or
// asks them. Read only.
export function ModulesJacdac({ etatCarte: { connectee }, etatSession }) {
  const { modules, actif, muet } = useModulesJacdac({
    connectee,
    libre: !aFinirAvantDeFermer(etatSession),
  });
  const ancien = Boolean(etatSession.installationReportee);
  const note = noteDe({ connectee, actif, modules, ancien, muet });
  return (
    <section className="modules-jacdac" aria-label={T.titre}>
      <p className="modules-note" role="status">
        {note}
      </p>
      {modules.length > 0 && (
        <ul className={actif ? 'modules-liste' : 'modules-liste modules-arretes'}>
          {modules.map(({ id, court, services }) => (
            <li key={id} className="module-jacdac">
              <dl>
                {services.map((service) => (
                  <Service key={service.index} service={service} />
                ))}
              </dl>
              <p className="module-identifiant">{T.module(court)}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

import { useEffect, useId, useRef, useState } from 'react';
import { TEXTES_SIMULATEUR as TEXTES } from '../../textes/simulateur.fr.mjs';
import { Croix } from './Appareil.jsx';
import { ordonner, placeDe } from './catalogue.mjs';

const V = TEXTES.simulateurVoisins;
const E = TEXTES.simulateurExtensions;

// The address of a repository, that a teacher gives. place: of the menu (placeDe()). demande: what
// it waits for. onFermer(): given up, or added.
export function FormulaireAdresse({ extensions, place, demande, onFermer }) {
  const id = useId();
  const champ = useRef(null);
  const [adresse, setAdresse] = useState('');
  const erreur = demande?.etat === 'erreur';
  useEffect(() => champ.current.focus(), []);
  return (
    <form
      className="simu-adresse"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await extensions.ajouterParAdresse(adresse, place)) onFermer();
        else champ.current?.focus();
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        // Prevented: the panel open over the code stays (App.jsx).
        e.preventDefault();
        onFermer();
      }}
    >
      <label htmlFor={id}>{E.adresse}</label>
      <input
        id={id}
        ref={champ}
        className="ext-champ"
        type="text"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={adresse}
        aria-invalid={erreur}
        aria-describedby={`${id}-aide ${id}-etat`}
        onChange={(e) => {
          setAdresse(e.target.value);
          if (erreur) extensions.annuler();
        }}
      />
      <p id={`${id}-aide`} className="ext-aide">
        {E.aideAdresse}
      </p>
      <p id={`${id}-etat`} className={erreur ? 'ext-erreur' : undefined} role="status">
        {demande?.texte}
      </p>
      <div className="ext-ligne">
        <button type="submit" className="simu-action" aria-label={E.ajouter.nom}>
          {E.ajouter.texte}
        </button>
        <button type="button" className="simu-action" onClick={onFermer}>
          {E.annuler}
        </button>
      </div>
    </form>
  );
}

// What « + Ajouter » lists: the devices of the site for this place, those of the pupil, then how to
// add one.
export function actionsDuMenu({ extensions, place, noms, ajouter, onAdresse, onFichier }) {
  const libelle = (nom, utile, lieu) => (
    <>
      {nom}
      {lieu && <span className="simu-utile">{lieu}</span>}
      {utile && <span className="simu-utile">{V.utile}</span>}
    </>
  );
  const nomComplet = (nom, utile) => (utile ? V.nomUtile(nom) : nom);
  const dIci = (entrees) =>
    ordonner(
      entrees.filter((e) => placeDe(e) === place),
      noms,
    );
  const site = dIci(extensions.catalogue).map(({ id, nom, utile }) => ({
    cle: id,
    nom: nomComplet(nom, utile),
    libelle: libelle(nom, utile),
    agir: () => ajouter(() => extensions.ajouterDuSite(id)),
  }));
  const mes = dIci(extensions.mes).map(({ cle, nom, lieu, utile }) => {
    const deux = nom === lieu ? nom : `${nom}, ${lieu}`;
    return {
      cle,
      nom: nomComplet(deux, utile),
      libelle: libelle(nom, utile, nom === lieu ? null : lieu),
      agir: () => ajouter(() => extensions.ajouterGardee(cle)),
      retirer: {
        nom: E.oublier(deux),
        contenu: <Croix />,
        agir: () => extensions.oublier(cle),
      },
    };
  });
  return [
    ...site,
    ...(mes.length > 0 ? [{ cle: 'mes', titre: E.mes }, ...mes] : []),
    { cle: 'adresse', nom: E.parAdresse, libelle: E.parAdresse, agir: onAdresse, trait: true },
    { cle: 'fichier', nom: E.parFichier, libelle: E.parFichier, agir: onFichier },
  ];
}

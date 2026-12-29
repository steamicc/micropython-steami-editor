import React, { memo, useState } from 'react';
import { enBlocs, estFini } from './blocs.mjs';

// Un bloc fini est mis en page à part des autres ; le dernier reste dans le fil du texte, pour que
// ce qui le suit (une erreur Python) continue sa ligne.
const Bloc = memo(function Bloc({ texte }) {
  return <span style={estFini({ texte }) ? { display: 'block' } : undefined}>{texte}</span>;
});

// Le texte d'une console, dans un <pre> : le même qu'avec {texte}, sans tout réécrire à chaque image
// (blocs.mjs).
export default function TexteConsole({ texte }) {
  const [garde, setGarde] = useState({ texte: '', blocs: [] });
  let { blocs } = garde;
  if (garde.texte !== texte) {
    blocs = enBlocs(texte, garde.blocs);
    setGarde({ texte, blocs });
  }
  return blocs.map((bloc) => <Bloc key={bloc.cle} texte={bloc.texte} />);
}

import { useLayoutEffect, useRef } from 'react';
import { Avis } from '../code/Avis.jsx';

// What « Insérer » says, above the code: the panel keeps its place, and « Insérer » stays
// under the pointer. The code scrolls by the height of the message, so that its lines
// stay where they are. editeur: ref of Editeur.jsx.
export function MessageInsertion({ avis, editeur, onFermer }) {
  const zone = useRef(null);
  const hauteur = useRef(0);

  useLayoutEffect(() => {
    const nouvelle = zone.current.offsetHeight;
    editeur.current?.decaler(nouvelle - hauteur.current);
    hauteur.current = nouvelle;
  }, [avis, editeur]);
  useLayoutEffect(
    () => () => {
      editeur.current?.decaler(-hauteur.current);
      hauteur.current = 0;
    },
    [editeur],
  );

  return (
    <div ref={zone} className="avis-insertion">
      <Avis avis={avis} onFermer={onFermer} />
    </div>
  );
}

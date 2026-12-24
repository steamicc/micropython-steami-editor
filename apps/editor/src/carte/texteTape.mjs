// What is typed for a program or a prompt.

// eslint-disable-next-line no-control-regex
const CONTROLES = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/g;
// What the field takes: a pasted Ctrl-D would restart the board.
export const nettoyer = (texte) => texte.replace(/\r\n?/g, '\n').replace(CONTROLES, '');

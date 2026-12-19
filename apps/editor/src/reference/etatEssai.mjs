// For the tests: a state of the editor without a page. The | of the text is the cursor.
import { python } from '@codemirror/lang-python';
import { EditorState } from '@codemirror/state';

export function etatEssai(texte) {
  const position = texte.indexOf('|');
  const doc = position < 0 ? texte : texte.slice(0, position) + texte.slice(position + 1);
  const anchor = position < 0 ? doc.length : position;
  return EditorState.create({ doc, selection: { anchor }, extensions: [python()] });
}

// WebKit (Safari) keeps the place where the next letter goes apart from the selection
// that a page reads. A text put just before the cursor by the editor (a choice of the
// list) leaves that selection as it is, at the start of the same node: CodeMirror has
// nothing to set again, and the next letter went before that text. Setting the same
// selection again is enough.
import { EditorView } from '@codemirror/view';

// Every browser of an iPhone or an iPad is one too.
export const estWebKit = (agent = globalThis.navigator?.userAgent ?? '') =>
  /AppleWebKit\//.test(agent) && !/Chrome\//.test(agent);

const reposer = EditorView.updateListener.of(({ view, docChanged, transactions }) => {
  // What is typed moves the cursor by itself.
  if (!docChanged || view.composing || transactions.every((tr) => tr.isUserEvent('input.type'))) {
    return;
  }
  const selection = document.getSelection();
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
  if (!view.hasFocus || !view.contentDOM.contains(anchorNode)) return;
  selection.removeAllRanges();
  selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
});

// WebKit forgets the selection of the code when the focus leaves, and puts the cursor at the
// start when it comes back, unless there is already a selection in the code. CodeMirror moves it
// back, but not when the page was busy for 200 ms: the next letter went to the first line.
const revenir = EditorView.domEventObservers({
  focus(_, view) {
    const selection = document.getSelection();
    if (view.contentDOM.contains(selection.focusNode)) return;
    const { anchor, head } = view.state.selection.main;
    const debut = view.domAtPos(anchor);
    const fin = view.domAtPos(head);
    selection.setBaseAndExtent(debut.node, debut.offset, fin.node, fin.offset);
  },
});

export const curseurSuivi = estWebKit() ? [reposer, revenir] : [];

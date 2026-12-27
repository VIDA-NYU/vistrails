/**
 * @module CodeField
 * CodeMirror as the place where people write scripts.
 */
import { indentWithTab } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { EditorState } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { basicSetup, EditorView } from 'codemirror';

/** @param changed - Called when the user changes the text. */
export function createCodeField(changed) {
  const extensions = [
    basicSetup,
    // Escape and then Tab leaves the field.
    keymap.of([indentWithTab]),
    javascript(),
    EditorView.contentAttributes.of({ 'aria-label': 'Code' }),
    EditorView.updateListener.of(({ docChanged }) => docChanged && changed()),
  ];
  const view = new EditorView({ extensions });
  return {
    element: view.dom,
    get value() {
      return view.state.doc.toString();
    },
    // Another state also has its own undo.
    set value(doc) {
      view.setState(EditorState.create({ doc, extensions }));
    },
    focus: () => view.focus(),
  };
}

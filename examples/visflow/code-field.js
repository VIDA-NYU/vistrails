/**
 * @module CodeField
 * CodeMirror as the place where people write scripts, and what they see next to it.
 */
import { indentWithTab } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { EditorState } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { basicSetup, EditorView } from 'codemirror';
import { format, html } from './drawing.js';

/** Enough to see what is in a table. */
const MAX_ROWS = 3;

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

/** The first rows of a table, for next to the code. */
export function showRows(element, { table: { names, columns }, rows }) {
  const cells = (tag, values) => html('tr', {}, ...values.map((value) => html(tag, {}, format(value))));
  const lines = Array.from(rows.slice(0, MAX_ROWS), (row) =>
    cells(
      'td',
      names.map((name) => columns[name][row]),
    ),
  );
  const count = `${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`;
  element.append(
    html('p', {}, rows.length > MAX_ROWS ? `${count}, of which these are the first ${MAX_ROWS}` : count),
    html('table', {}, html('thead', {}, cells('th', names)), html('tbody', {}, ...lines)),
  );
}

/**
 * @module Script
 * A module whose code people write themselves.
 */
import { defineModule } from '@vistrails/dataflow';
import { createTable, subset, wholeTable } from './subset.mjs';

const EXAMPLE = `// input has columns, and rows with their values.
// With a second input, it is a list of both.
(input) => ({
  columns: input.columns,
  rows: input.rows.slice(0, 10),
})`;

const plain = ({ table: { names, columns }, rows }) => ({
  columns: names,
  rows: Array.from(rows, (row) => names.map((name) => columns[name][row])),
});

/** @param run - Runs code that nobody has checked: `(code, input) => output`. */
export const createScript = (run) =>
  defineModule({
    name: 'visflow.script',
    title: 'Script',
    description:
      'Makes a table with a function in JavaScript. It cannot reach the page or the network. What it made cannot be traced to single rows.',
    category: 'New tables',
    icon: 'M8 8l-4 4 4 4M16 8l4 4-4 4M13 6l-2 12',
    tags: 'code editor javascript function',
    inputs: { in: subset, in2: { type: subset, isOptional: true } },
    outputs: { out: subset },
    defaults: { code: EXAMPLE },
    parameters: { code: { kind: 'code' } },
    async run({ in: first, in2: second }, { code }) {
      const output = await run(code, second ? [first, second].map(plain) : plain(first));
      return { outputs: { out: wholeTable(tableFrom(output)) } };
    },
  });

/** Trust nothing about what a script returns. */
function tableFrom({ columns, rows } = {}) {
  if (!Array.isArray(columns) || !Array.isArray(rows)) throw Error('The script has to return { columns, rows }');
  const names = columns.map(String);
  if (!names.length || new Set(names).size < names.length) throw Error('The columns need different names');
  if (rows.some((row) => !Array.isArray(row) || row.length !== names.length))
    throw Error('Every row needs a value for each column');
  const valueOf = (value) => (value === null || typeof value === 'number' ? value : String(value));
  return createTable(Object.fromEntries(names.map((name, i) => [name, rows.map((row) => valueOf(row[i]))])));
}

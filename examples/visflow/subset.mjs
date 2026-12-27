/**
 * @module Subset
 * What flows in VisFlow: some rows of a table, and what they look like. The functions here are what its modules share.
 */
import { contentId, NO_ELEMENT } from '@vistrails/dataflow';

/** `rows` are positions in the table, in ascending order. `colors` has one for each of them, or `''`. The `legend` says what
 * colors mean. `looks` can have more lists like `colors`, with `null` for what nobody set: `size` and `width` in pixels,
 * `opacity` and `border`. */
export const subset = {
  name: 'subset',
  parts: ({ table, rows, colors, legend, looks = {} }) => ({
    table: table.id,
    rows,
    colors,
    legend,
    ...(Object.keys(looks).length && { looks }),
  }),
  elements: ({ rows }) => ({ rows: rows.length }),
};

/** A few values, for example to filter by. */
export const constants = {
  name: 'constants',
  parts: ({ values }) => ({ values }),
  elements: ({ values }) => ({ values: values.length }),
};

/** @param key - A column with a different value in each row, which says what the row is about, also in a later table. */
export function createTable(columns, key) {
  const names = Object.keys(columns);
  const id = contentId(key === undefined ? columns : { columns, key });
  return { id, names, columns, key, count: columns[names[0]]?.length ?? 0 };
}

/** The parameters of a module that remembers rows. Positions mean nothing in another table, so it remembers the table too. If
 * the table has a key, it remembers the values of that instead, which can be found again.
 * @param positions - In the table. */
export function remember({ id, key, columns }, positions) {
  if (!positions.length) return { rows: [], table: '' };
  if (key === undefined) return { rows: [...positions], table: id };
  return { rows: positions.map((row) => columns[key][row]), table: `by ${key}` };
}

/** The positions of remembered rows, or none if these are from another table. */
export function recall({ id, key, columns }, { rows = [], table = '' }) {
  if (table === id) return rows;
  if (key === undefined || table !== `by ${key}`) return [];
  const wanted = new Set(rows);
  return [...columns[key].keys()].filter((row) => wanted.has(columns[key][row]));
}

/** For the types of modules that remember rows. */
export const REMEMBERED = {
  defaults: { rows: [], table: '' },
  parametersFor: (label) => ({ rows: { label, kind: 'data' }, table: { isHidden: true } }),
};

/** A number, or text. An ID such as 001 or a very long one is not a number, because it would change. */
export function readValue(text) {
  if (text === '') return null;
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text) && !isCode(text) ? Number(text) : text;
}

export const isCode = (text) => /^[+-]?0\d/.test(text) || /^\d{16,}$/.test(text);

export const wholeTable = (table) => ({
  table,
  rows: Uint32Array.from({ length: table.count }, (_, row) => row),
  colors: Array(table.count).fill(''),
  legend: [],
  looks: {},
});

export const isNumeric = ({ columns }, name) =>
  columns[name].every((value) => value === null || typeof value === 'number');
export const columnsOf = (port) => (inputs) => inputs[port].table.names;
export const numbersOf = (port) => (inputs) =>
  inputs[port].table.names.filter((name) => isNumeric(inputs[port].table, name));

export function valuesOf({ table }, column) {
  if (!Object.hasOwn(table.columns, column)) throw Error(column ? `There is no column "${column}"` : 'Choose a column');
  return table.columns[column];
}

/** Say which rows of an input are in the output, if both have the same table. */
export function relate(input, from, output, to) {
  const places = new Map(Array.from(to.rows, (row, i) => [row, i]));
  const targets = Uint32Array.from(from.rows, (row) => places.get(row) ?? NO_ELEMENT);
  return { input, from: 'rows', output, to: 'rows', map: { kind: 'table', targets } };
}

/** The rows of a subset for which a test holds. They keep their colors. */
export function keep(from, test) {
  const places = [...from.rows.keys()].filter((i) => test(from.rows[i]));
  const rows = Uint32Array.from(places, (i) => from.rows[i]);
  return { ...from, rows, ...stylesAt(from, places) };
}

/** What some rows look like. */
export function stylesAt({ colors, looks = {} }, places) {
  const lists = Object.entries(looks).map(([name, list]) => [name, places.map((i) => list[i])]);
  return { colors: places.map((i) => colors[i]), looks: Object.fromEntries(lists) };
}

/** Say which rows became which.
 * @param pairs - Places in the input and the output in turn. */
export const relatePairs = (input, pairs, output = 'out') => ({
  input,
  from: 'rows',
  output,
  to: 'rows',
  map: { kind: 'pairs', pairs: Uint32Array.from(pairs) },
});

/** Numbers by size, text by letters, and what is missing at the end. */
export function compare(a, b) {
  if (a === null || b === null) return (a === null) - (b === null);
  return typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'en');
}

export const distinct = (values) => [...new Set(values)].sort(compare);

/** The columns that someone chose, or all that have numbers. */
export function numbersIn(table, columns = []) {
  const chosen = columns.length ? columns : table.names.filter((name) => isNumeric(table, name));
  for (const name of chosen) {
    valuesOf({ table }, name);
    if (!isNumeric(table, name)) throw Error(`"${name}" has text`);
  }
  if (!chosen.length) throw Error('This needs a column with numbers');
  return chosen;
}

/** Random numbers from 0 to 1 that are the same for the same seed, so that a result can be made again. */
export function createRandom(seed) {
  let state = (Math.trunc(seed) * 2654435761 + 1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** The same values in a random order. */
export function shuffle(values, random) {
  const mixed = [...values];
  for (let i = mixed.length - 1; i > 0; i--) {
    const other = Math.floor(random() * (i + 1));
    [mixed[i], mixed[other]] = [mixed[other], mixed[i]];
  }
  return mixed;
}

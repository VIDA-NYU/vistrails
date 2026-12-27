/**
 * @module Subsets
 * The subset flow of VisFlow (https://github.com/yubowenok/visflow) as modules of VisTrails 3.
 *
 * No module here changes a table. They only choose rows, or change what these look like. Each says which row became which, so
 * a result can be traced.
 */
import { defineModule } from '@vistrails/dataflow';
import { csvParseRows } from 'd3';
import { CATEGORY_COLORS, colorsAlong, OTHER_COLOR, SCALES, shareIn } from './colors.mjs';
import {
  columnsOf,
  compare,
  constants,
  createRandom,
  createTable,
  distinct,
  isCode,
  keep,
  numbersOf,
  readValue,
  recall,
  relate,
  relatePairs,
  REMEMBERED,
  shuffle,
  subset,
  valuesOf,
  wholeTable,
} from './subset.mjs';

export const data = defineModule({
  name: 'visflow.data',
  version: 2,
  title: 'Data',
  description: 'Reads a table from text with commas. The first line has the names of the columns.',
  category: 'Subsets',
  icon: 'M5 6c0-4 14-4 14 0v12c0 4-14 4-14 0zM5 6c0 4 14 4 14 0M5 12c0 4 14 4 14 0',
  tags: 'csv file table open source',
  outputs: { out: subset },
  parameters: { text: { label: 'Text', kind: 'file' } },
  resolve({ text }) {
    if (!text) throw Error('Open a file with a table');
    return { text };
  },
  run(_, { text }) {
    const [names, ...lines] = csvParseRows(text.replace(/^\uFEFF/, '').trim());
    if (lines.some(({ length }) => length !== names.length)) throw Error('Some lines have more or fewer values');
    const columns = names.map((name, i) => {
      const cells = lines.map((line) => line[i]);
      // With one ID such as 001, the others in the column are IDs too.
      const read = cells.some(isCode) ? (cell) => cell || null : readValue;
      return [name, cells.map(read)];
    });
    return { outputs: { out: wholeTable(createTable(Object.fromEntries(columns))) } };
  },
});

const MATCHES = {
  contains: (value, wanted) => value.includes(wanted),
  is: (value, wanted) => value === wanted,
  matches: (value, wanted) => new RegExp(wanted, 'i').test(value),
};

export const filter = defineModule({
  name: 'visflow.filter',
  title: 'Filter',
  description:
    'Keeps the rows with a text in a column, or with a number between two limits. The values can also come from Values.',
  category: 'Subsets',
  icon: 'M4 5h16l-6 8v7l-4-2v-5z',
  tags: 'attribute range pattern search regular expression',
  inputs: { in: subset, values: { type: constants, isOptional: true } },
  outputs: { out: subset },
  defaults: { column: '', how: 'contains', text: '' },
  parameters: {
    column: { options: columnsOf('in') },
    how: { options: [...Object.keys(MATCHES), 'is between'] },
    min: { kind: 'number' },
    max: { kind: 'number' },
  },
  run({ in: from, values: given }, { column, how, text, min = -Infinity, max = Infinity }) {
    const values = valuesOf(from, column);
    const isBetween = how === 'is between';
    const [low, high] = isBetween && given ? limitsIn(given) : [min, max];
    const hasLimits = isBetween || low !== -Infinity || high !== Infinity;
    const wanted = (given ? given.values.map(String) : [text]).map((each) =>
      how === 'matches' ? each : each.toLowerCase(),
    );
    const out = keep(from, (row) => {
      const value = values[row];
      if (hasLimits && !(typeof value === 'number' && value >= low && value <= high)) return false;
      const shown = String(value ?? '').toLowerCase();
      return isBetween || wanted.some((each) => MATCHES[how](shown, each));
    });
    return { outputs: { out }, relations: [relate('in', from, 'out', out)] };
  },
});

function limitsIn({ values }) {
  const numbers = values.map(Number).filter((value) => !Number.isNaN(value));
  if (!numbers.length) throw Error('Give the limits as numbers');
  return [Math.min(...numbers), Math.max(...numbers)];
}

export const sample = defineModule({
  name: 'visflow.sample',
  title: 'Sample',
  description: 'Keeps some of the rows: the highest, the lowest or random ones, in all or in each group.',
  category: 'Subsets',
  icon: 'M4 18h16M6 14h12M9 10h6M11 6h2',
  tags: 'filter extremum maximum minimum top random percent',
  inputs: { in: subset },
  outputs: { out: subset },
  defaults: { which: 'highest', column: '', amount: 10, unit: 'percent', group: '', distinct: false, seed: 1 },
  parameters: {
    which: { options: ['highest', 'lowest', 'random'] },
    column: { options: (inputs) => ['', ...columnsOf('in')(inputs)] },
    amount: { min: 0 },
    unit: { options: ['percent', 'rows'] },
    group: { label: 'in each', options: (inputs) => ['', ...columnsOf('in')(inputs)] },
    distinct: { label: 'Count equal values once' },
    seed: { label: 'random start', min: 1, step: 1 },
  },
  run({ in: from }, { which, column, amount, unit, group, distinct: isDistinct, seed }) {
    const isRandom = which === 'random';
    // Random rows need no column, unless equal values stay together.
    const values = isRandom && !isDistinct ? undefined : valuesOf(from, column);
    const groups = group ? valuesOf(from, group) : undefined;
    const random = createRandom(seed);
    const kept = new Set();
    for (const rows of Map.groupBy(from.rows, (row) => groups?.[row] ?? '').values()) {
      const known = isRandom ? rows : rows.filter((row) => values[row] !== null);
      const keyOf = isDistinct ? (row) => values[row] : (row) => row;
      const keys = [...new Set(known.map(keyOf))];
      const ordered = isRandom
        ? shuffle(keys, random)
        : keys.sort((a, b) => compare(...(isDistinct ? [a, b] : [values[a], values[b]])));
      if (which === 'highest') ordered.reverse();
      const count = unit === 'rows' ? amount : Math.ceil((amount / 100) * keys.length);
      const chosen = new Set(ordered.slice(0, count));
      for (const row of known) if (chosen.has(keyOf(row))) kept.add(row);
    }
    const out = keep(from, (row) => kept.has(row));
    return { outputs: { out }, relations: [relate('in', from, 'out', out)] };
  },
});

export const paint = defineModule({
  name: 'visflow.paint',
  title: 'Color',
  description: 'Gives all rows one color, or colors for the values of a column. Every chart after it shows them.',
  category: 'Looks',
  icon: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3',
  tags: 'visual editor highlight encoding property scale',
  inputs: { in: subset },
  outputs: { out: subset },
  defaults: { color: '#d03b3b', by: '', scale: 'categories' },
  parameters: {
    by: { label: 'or by', options: (inputs) => ['', ...columnsOf('in')(inputs)] },
    scale: { label: 'with', options: ['categories', ...Object.keys(SCALES)] },
  },
  run({ in: from }, { color, by, scale }) {
    const { colors, legend } = by
      ? colorsBy(from, by, scale)
      : { colors: Array(from.rows.length).fill(color), legend: [] };
    return { outputs: { out: { ...from, colors, legend } }, relations: [relate('in', from, 'out', from)] };
  },
});

/** From the whole table, so that a value keeps its color in every subset. */
function colorsBy(from, column, scale) {
  const values = valuesOf(from, column);
  if (scale !== 'categories') {
    if (values.some((value) => typeof value === 'string')) throw Error('This scale needs a column with numbers');
    const share = shareIn(values);
    const colorAt = colorsAlong(SCALES[scale]);
    const colorOf = (value) => (value === null ? OTHER_COLOR : colorAt(share(value)));
    const known = distinct(values.filter((value) => value !== null));
    const legend = [known[0], known.at(-1)].map((value) => ({ label: String(value), color: colorOf(value) }));
    return { colors: Array.from(from.rows, (row) => colorOf(values[row])), legend };
  }
  const categories = [...new Set(values)];
  const colorOf = (value) => CATEGORY_COLORS[categories.indexOf(value)] ?? OTHER_COLOR;
  const legend = CATEGORY_COLORS.slice(0, categories.length).map((color, i) => ({
    label: String(categories[i] ?? 'none'),
    color,
  }));
  if (categories.length > legend.length) legend.push({ label: 'other', color: OTHER_COLOR });
  return { colors: Array.from(from.rows, (row) => colorOf(values[row])), legend };
}

/** What someone sees first. */
const LOOKS = { size: [4, 24], width: [1, 5], opacity: [0.2, 1] };

export const look = defineModule({
  name: 'visflow.look',
  title: 'Size and border',
  description:
    'Sets the size, line width, opacity or border of the rows. All but the border can follow a column with numbers.',
  category: 'Looks',
  icon: 'M6 15a2 2 0 1 0 0 4a2 2 0 1 0 0-4M15 5a5 5 0 1 0 0 10a5 5 0 1 0 0-10',
  tags: 'visual editor encoding property bubble transparent outline',
  inputs: { in: subset },
  outputs: { out: subset },
  defaults: { what: 'size', by: '', border: '#111111' },
  parameters: {
    what: { options: [...Object.keys(LOOKS), 'border'] },
    by: { options: (inputs) => ['', ...numbersOf('in')(inputs)] },
    low: { label: 'value, or lowest', kind: 'number', min: 0 },
    high: { label: 'highest', kind: 'number', min: 0 },
    border: { label: 'border color' },
  },
  run({ in: from }, { what, by, border, ...given }) {
    let valueOf = () => border;
    if (what !== 'border') {
      const { low = LOOKS[what][0], high = LOOKS[what][1] } = given;
      const values = by ? valuesOf(from, by) : [];
      const share = by ? shareIn(values) : () => 0;
      // People compare the area of points, not their diameter.
      const curve = what === 'size' ? Math.sqrt : (value) => value;
      valueOf = by
        ? (row) => (values[row] === null ? low : low + (high - low) * curve(share(values[row])))
        : () => given.low ?? high;
    }
    const looks = { ...from.looks, [what]: Array.from(from.rows, valueOf) };
    return { outputs: { out: { ...from, looks } }, relations: [relate('in', from, 'out', from)] };
  },
});

const PORTS = ['first', 'second', 'third', 'fourth'];

export const combine = defineModule({
  name: 'visflow.combine',
  version: 2,
  title: 'Combine',
  description:
    'Union, intersection or difference of up to four subsets of one table. The difference is the first without the others. The colors of the last one win.',
  category: 'Subsets',
  icon: 'M9 6a6 6 0 1 0 0 12a6 6 0 1 0 0-12M15 6a6 6 0 1 0 0 12a6 6 0 1 0 0-12',
  tags: 'set operator union intersection difference merge',
  inputs: {
    first: subset,
    second: subset,
    third: { type: subset, isOptional: true },
    fourth: { type: subset, isOptional: true },
  },
  outputs: { out: subset },
  defaults: { how: 'union' },
  parameters: { how: { options: ['union', 'intersection', 'difference'] } },
  run(inputs, { how }) {
    const ports = PORTS.filter((port) => inputs[port]);
    const all = ports.map((port) => inputs[port]);
    const [{ table }, ...others] = all;
    if (others.some((other) => other.table.id !== table.id))
      throw Error('These rows are from different tables. Use Link to go from one to the other');
    const places = all.map(({ rows }) => new Map(Array.from(rows, (row, i) => [row, i])));
    const isIn = {
      union: () => true,
      intersection: (row) => places.every((each) => each.has(row)),
      difference: (row) => !places.slice(1).some((each) => each.has(row)),
    }[how];
    const rows = Uint32Array.from(new Set(all.flatMap(({ rows }) => [...rows])))
      .sort()
      .filter(isIn);
    /** What the last input that says something says. */
    const last = (row, listOf) =>
      all.reduce((found, input, i) => {
        const value = listOf(input)?.[places[i].get(row)];
        // Zero says something, such as an opacity.
        return value === '' ? found : (value ?? found);
      }, null);
    const names = new Set(all.flatMap(({ looks = {} }) => Object.keys(looks)));
    const looks = [...names].map((name) => [name, Array.from(rows, (row) => last(row, ({ looks }) => looks?.[name]))]);
    const colors = Array.from(rows, (row) => last(row, ({ colors }) => colors) ?? '');
    const legend = all
      .flatMap((each) => each.legend)
      .filter(
        ({ label, color }, i, all) => all.findIndex((other) => other.label === label && other.color === color) === i,
      );
    const out = { table, rows, colors, legend, looks: Object.fromEntries(looks) };
    // Nothing of the others is in a difference.
    const sources = how === 'difference' ? ports.slice(0, 1) : ports;
    return { outputs: { out }, relations: sources.map((port) => relate(port, inputs[port], 'out', out)) };
  },
});

export const link = defineModule({
  name: 'visflow.link',
  title: 'Link',
  description: 'Keeps the rows of one table whose value is also in a column of another table.',
  category: 'Subsets',
  icon: 'M10 14l4-4M8 11l-2 2a3.5 3.5 0 0 0 5 5l2-2M16 13l2-2a3.5 3.5 0 0 0-5-5l-2 2',
  tags: 'linker constants key join',
  inputs: { keys: subset, in: subset },
  outputs: { out: subset },
  defaults: { key: '', column: '' },
  parameters: { key: { options: columnsOf('keys') }, column: { options: columnsOf('in') } },
  run({ keys, in: from }, { key, column }) {
    const [sources, values] = [valuesOf(keys, key), valuesOf(from, column)];
    const wanted = new Map();
    keys.rows.forEach((row, i) => wanted.set(sources[row], [...(wanted.get(sources[row]) ?? []), i]));
    const out = keep(from, (row) => wanted.has(values[row]));
    const pairs = Array.from(out.rows, (row, i) => wanted.get(values[row]).flatMap((place) => [place, i])).flat();
    return { outputs: { out }, relations: [relate('in', from, 'out', out), relatePairs('keys', pairs)] };
  },
});

export const values = defineModule({
  name: 'visflow.constants',
  version: 2,
  title: 'Values',
  description: 'Gives values to a filter. They are from a column, or typed, with commas between them.',
  category: 'Subsets',
  icon: 'M5 7h3v10M12 7h7M12 12h7M12 17h7',
  tags: 'constants generator extract list',
  inputs: { in: { type: subset, isOptional: true } },
  outputs: { out: constants },
  defaults: { text: '', column: '', distinct: true, sort: false },
  parameters: {
    text: { label: 'values' },
    column: { label: 'or from', options: (inputs) => (inputs.in ? columnsOf('in')(inputs) : ['']) },
    distinct: { label: 'Each only once' },
  },
  run({ in: from }, { text, column, distinct: isDistinct, sort }) {
    let values;
    if (from) {
      const all = valuesOf(from, column);
      values = Array.from(from.rows, (row) => all[row]).filter((value) => value !== null);
    } else
      values = text
        .split(',')
        .map((each) => each.trim())
        .filter(Boolean)
        .map(readValue);
    if (isDistinct) values = [...new Set(values)];
    if (sort) values = values.toSorted(compare);
    return { outputs: { out: { values } } };
  },
});

/** The app draws a slider and a button for it. */
export const player = defineModule({
  name: 'visflow.player',
  title: 'Player',
  description: 'Keeps the rows with one value of a column, such as a year, and can play through all of them.',
  category: 'Subsets',
  icon: 'M7 5l12 7-12 7z',
  tags: 'series time animation sequence',
  inputs: { in: subset },
  outputs: { out: subset },
  defaults: { column: '' },
  parameters: {
    column: { options: columnsOf('in') },
    at: { label: 'value' },
    speed: { label: 'steps per second', kind: 'number', min: 0.5, max: 10, step: 0.5, default: 2, isVisual: true },
  },
  run({ in: from }, { column, at }) {
    const values = valuesOf(from, column);
    const all = distinct(Array.from(from.rows, (row) => values[row])).map(String);
    // Another column does not have the old value.
    const now = all.includes(at) ? at : all[0];
    const out = keep(from, (row) => String(values[row]) === now);
    return { outputs: { out }, relations: [relate('in', from, 'out', out)] };
  },
});

/** The app draws a button that changes the rows. */
export const reservoir = defineModule({
  name: 'visflow.reservoir',
  version: 2,
  title: 'Reservoir',
  description: 'Holds the rows that it had when someone released them, whatever comes in later from the same table.',
  category: 'Subsets',
  icon: 'M5 4v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V4M5 11h14',
  tags: 'data save hold release',
  inputs: { in: subset },
  outputs: { out: subset },
  defaults: REMEMBERED.defaults,
  parameters: REMEMBERED.parametersFor('held'),
  run({ in: from }, held) {
    const places = new Map(Array.from(from.rows, (row, i) => [row, i]));
    const kept = Uint32Array.from(recall(from.table, held)).sort();
    const listFor = (list, none) => Array.from(kept, (row) => list[places.get(row)] ?? none);
    const looks = Object.entries(from.looks ?? {}).map(([name, list]) => [name, listFor(list, null)]);
    const out = { ...from, rows: kept, colors: listFor(from.colors, ''), looks: Object.fromEntries(looks) };
    return { outputs: { out }, relations: [relate('in', from, 'out', out)] };
  },
});

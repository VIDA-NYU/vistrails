/**
 * @module Subsets
 * The subset flow of VisFlow (https://github.com/yubowenok/visflow) as modules of vistrails-js.
 *
 * What flows is a subset: some rows of a table, and their colors. No module here changes a table, except `average`, which
 * makes a new one. Every module says which row became which, so a result can be traced even through that one.
 *
 * A chart has an output with the rows that someone selected in it, as in VisFlow. They are a parameter, so another selection
 * is another computation, and gets a version. An axis is only visual, and gets none.
 */
import { contentId, createPackage, defineModule, NO_ELEMENT, Pipeline } from '@vistrails/dataflow';

/** Colors for categories, in this order. The rest is gray. Any two of these can be told apart, also by color-blind people. */
const CATEGORY_COLORS = ['#257de0', '#f47230', '#00b894'];
const OTHER_COLOR = '#8a949e';

/** `rows` are positions in the table, in ascending order. `colors` has one for each of them, or `''`. The `legend` says what
 * colors mean. */
export const subset = {
  name: 'subset',
  parts: ({ table, rows, colors, legend }) => ({ table: table.id, rows, colors, legend }),
  elements: ({ rows }) => ({ rows: rows.length }),
};

function createTable(columns) {
  const names = Object.keys(columns);
  return { id: contentId(columns), names, columns, count: columns[names[0]]?.length ?? 0 };
}

const wholeTable = (table) => ({
  table,
  rows: Uint32Array.from({ length: table.count }, (_, row) => row),
  colors: Array(table.count).fill(''),
  legend: [],
});

const isNumeric = ({ columns }, name) => columns[name].every((value) => value === null || typeof value === 'number');
const columnsOf = (port) => (inputs) => inputs[port].table.names;
const numbersOf = (port) => (inputs) => inputs[port].table.names.filter((name) => isNumeric(inputs[port].table, name));

function valuesOf({ table }, column) {
  if (!Object.hasOwn(table.columns, column)) throw Error(column ? `There is no column "${column}"` : 'Choose a column');
  return table.columns[column];
}

/** Say which rows of an input are in the output. */
function relate(input, from, output, to) {
  const places = new Map(Array.from(to.rows, (row, i) => [row, i]));
  const targets = Uint32Array.from(from.rows, (row) => places.get(row) ?? NO_ELEMENT);
  return { input, from: 'rows', output, to: 'rows', map: { kind: 'table', targets } };
}

/** The rows of a subset for which a test holds. They keep their colors. */
function keep(from, test) {
  const places = [...from.rows.keys()].filter((i) => test(from.rows[i]));
  const rows = Uint32Array.from(places, (i) => from.rows[i]);
  return { ...from, rows, colors: places.map((i) => from.colors[i]) };
}

const data = defineModule({
  name: 'visflow.data',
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
    const [names, ...lines] = text
      .trim()
      .split(/\r?\n/)
      .map((line) => line.split(','));
    if (lines.some(({ length }) => length !== names.length)) throw Error('Some lines have more or fewer values');
    const valueOf = (cell) => (cell === '' ? null : Number.isNaN(Number(cell)) ? cell : Number(cell));
    const columns = names.map((name, i) => [name, lines.map((line) => valueOf(line[i]))]);
    return { outputs: { out: wholeTable(createTable(Object.fromEntries(columns))) } };
  },
});

const filter = defineModule({
  name: 'visflow.filter',
  title: 'Filter',
  description: 'Keeps the rows with a text in a column, or with a number between two limits.',
  category: 'Subsets',
  icon: 'M4 5h16l-6 8v7l-4-2v-5z',
  tags: 'attribute range pattern search',
  inputs: { in: subset },
  outputs: { out: subset },
  defaults: { column: '', text: '' },
  parameters: { column: { options: columnsOf('in') }, min: { kind: 'number' }, max: { kind: 'number' } },
  run({ in: from }, { column, text, min = -Infinity, max = Infinity }) {
    const values = valuesOf(from, column);
    const hasLimits = min !== -Infinity || max !== Infinity;
    const out = keep(from, (row) => {
      const value = values[row];
      if (hasLimits && !(typeof value === 'number' && value >= min && value <= max)) return false;
      return String(value ?? '')
        .toLowerCase()
        .includes(text.toLowerCase());
    });
    return { outputs: { out }, relations: [relate('in', from, 'out', out)] };
  },
});

const paint = defineModule({
  name: 'visflow.paint',
  title: 'Color',
  description: 'Gives all rows one color, or a color for each value of a column. Every chart after it shows them.',
  category: 'Subsets',
  icon: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3',
  tags: 'visual editor highlight encoding property',
  inputs: { in: subset },
  outputs: { out: subset },
  defaults: { color: '#d03b3b', by: '' },
  parameters: { by: { label: 'or by', options: (inputs) => ['', ...columnsOf('in')(inputs)] } },
  run({ in: from }, { color, by }) {
    const relations = [relate('in', from, 'out', from)];
    if (!by)
      return { outputs: { out: { ...from, colors: Array(from.rows.length).fill(color), legend: [] } }, relations };
    const values = valuesOf(from, by);
    // From the whole table, so that a value keeps its color in every subset.
    const categories = [...new Set(values)];
    const colorOf = (value) => CATEGORY_COLORS[categories.indexOf(value)] ?? OTHER_COLOR;
    const legend = CATEGORY_COLORS.slice(0, categories.length).map((color, i) => ({
      label: String(categories[i] ?? 'none'),
      color,
    }));
    if (categories.length > legend.length) legend.push({ label: 'other', color: OTHER_COLOR });
    const colors = Array.from(from.rows, (row) => colorOf(values[row]));
    return { outputs: { out: { ...from, colors, legend } }, relations };
  },
});

const combine = defineModule({
  name: 'visflow.combine',
  title: 'Combine',
  description: 'Union, intersection or difference of two subsets of one table. The colors of the second one win.',
  category: 'Subsets',
  icon: 'M9 6a6 6 0 1 0 0 12a6 6 0 1 0 0-12M15 6a6 6 0 1 0 0 12a6 6 0 1 0 0-12',
  tags: 'set operator union intersection difference merge',
  inputs: { first: subset, second: subset },
  outputs: { out: subset },
  defaults: { how: 'union' },
  parameters: { how: { options: ['union', 'intersection', 'difference'] } },
  run({ first, second }, { how }) {
    const { table } = first;
    if (table.id !== second.table.id)
      throw Error('These rows are from different tables. Use Link to go from one to the other');
    const [firstColors, secondColors] = [first, second].map(
      ({ rows, colors }) => new Map(Array.from(rows, (row, i) => [row, colors[i]])),
    );
    const isIn = {
      union: () => true,
      intersection: (row) => firstColors.has(row) && secondColors.has(row),
      difference: (row) => !secondColors.has(row),
    }[how];
    const rows = Uint32Array.from(new Set([...first.rows, ...second.rows]))
      .sort()
      .filter(isIn);
    const colors = Array.from(rows, (row) => secondColors.get(row) || firstColors.get(row) || '');
    const legend = [...first.legend, ...second.legend].filter(
      ({ label, color }, i, all) => all.findIndex((other) => other.label === label && other.color === color) === i,
    );
    const out = { table, rows, colors, legend };
    const relations = [relate('first', first, 'out', out)];
    if (how !== 'difference') relations.push(relate('second', second, 'out', out));
    return { outputs: { out }, relations };
  },
});

const link = defineModule({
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
    const fromKeys = {
      input: 'keys',
      from: 'rows',
      output: 'out',
      to: 'rows',
      map: { kind: 'pairs', pairs: Uint32Array.from(pairs) },
    };
    return { outputs: { out }, relations: [relate('in', from, 'out', out), fromKeys] };
  },
});

/** What VisFlow calls a data mutation boundary. There, colors and selections end here. */
const average = defineModule({
  name: 'visflow.average',
  title: 'Average',
  description:
    'Makes a new table: for each value of a column, how many rows have it, and the average of another column.',
  category: 'New tables',
  icon: 'M4 20h16M6 16v-5M12 16V5M18 16V9M4 12h16',
  tags: 'aggregation group mean',
  inputs: { in: subset },
  outputs: { out: subset },
  defaults: { group: '', column: '' },
  parameters: { group: { options: columnsOf('in') }, column: { options: numbersOf('in') } },
  run({ in: from }, { group, column }) {
    const [labels, values] = [valuesOf(from, group), valuesOf(from, column)];
    const groups = new Map();
    const pairs = [];
    from.rows.forEach((row, i) => {
      const found = groups.get(labels[row]) ?? { place: groups.size, rows: 0, count: 0, sum: 0 };
      groups.set(labels[row], found);
      found.rows += 1;
      if (values[row] !== null) {
        found.count += 1;
        found.sum += values[row];
      }
      pairs.push(i, found.place);
    });
    const all = [...groups.values()];
    const table = createTable({
      [group]: [...groups.keys()],
      rows: all.map(({ rows }) => rows),
      [`average ${column}`]: all.map(({ sum, count }) => (count ? sum / count : null)),
    });
    const relation = {
      input: 'in',
      from: 'rows',
      output: 'out',
      to: 'rows',
      map: { kind: 'pairs', pairs: Uint32Array.from(pairs) },
    };
    return { outputs: { out: wholeTable(table) }, relations: [relation] };
  },
});

/** A chart that people can select in. The rows are positions in the table. It computes the selection, and the app draws it. */
function defineChart({ name, parameters = {}, ...about }) {
  const visual = Object.entries(parameters).map(([parameter, info]) => [parameter, { ...info, isVisual: true }]);
  return defineModule({
    ...about,
    name,
    category: 'Charts',
    inputs: { in: subset },
    outputs: { selection: subset },
    defaults: { rows: [] },
    parameters: { ...Object.fromEntries(visual), rows: { label: 'selected' } },
    run({ in: from }, { rows }) {
      const selected = new Set(rows);
      const selection = keep(from, (row) => selected.has(row));
      return { outputs: { selection }, relations: [relate('in', from, 'selection', selection)] };
    },
  });
}

const axis = { options: numbersOf('in') };

export const scatterplot = defineChart({
  name: 'visflow.scatterplot',
  title: 'Scatterplot',
  description: 'Drag over points to select them. With Shift, they are added.',
  icon: 'M4 4v16h16M9 15v.01M12 10v.01M16 12v.01M17 7v.01M8 11v.01',
  tags: 'points xy',
  parameters: { x: axis, y: axis },
});

export const histogram = defineChart({
  name: 'visflow.histogram',
  title: 'Histogram',
  description: 'Drag over bars to select their rows. With Shift, they are added.',
  icon: 'M4 20h16M6 20v-6h3v6M11 20V5h3v15M16 20v-9h3v9',
  tags: 'bars distribution',
  parameters: { column: axis, bins: { kind: 'number', min: 4, max: 40, step: 1 } },
});

export const parallel = defineChart({
  name: 'visflow.parallel',
  title: 'Parallel coordinates',
  description: 'Drag along an axis to select the lines that go through there. With Shift, they are added.',
  icon: 'M5 4v16M12 4v16M19 4v16M5 8l7 8 7-10M5 16l7-9 7 9',
  tags: 'lines multivariate axes',
});

export const list = defineChart({
  name: 'visflow.table',
  title: 'Table',
  description: 'Click on rows to select them, and again to take them out.',
  icon: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14',
  tags: 'rows data',
});

export const visflow = createPackage({
  name: 'visflow',
  title: 'VisFlow',
  description: 'Follows subsets of tables through charts.',
  modules: [data, filter, paint, combine, link, average, scatterplot, histogram, parallel, list],
});

/** Where the modules of the example are, so that no connection crosses a chart. */
const PLACES = {
  cars: { x: 340, y: 0 },
  origin: { x: 100, y: 90 },
  scatterplot: { x: 0, y: 200 },
  highlight: { x: 370, y: 380 },
  all: { x: 390, y: 490 },
  histogram: { x: 240, y: 610 },
  average: { x: 640, y: 380 },
  table: { x: 600, y: 490 },
};

/** The first steps of the guide of VisFlow: what is selected in the scatterplot is red in the histogram. */
export function createExample(text) {
  return new Pipeline([visflow])
    .add('cars', data, { text })
    .add('origin', paint, { by: 'origin' })
    .add('scatterplot', scatterplot, { x: 'horsepower', y: 'mpg' })
    .add('highlight', paint)
    .add('all', combine)
    .add('histogram', histogram, { column: 'weight' })
    .add('average', average, { group: 'cylinders', column: 'mpg' })
    .add('table', list)
    .connect('cars.out', 'origin.in')
    .connect('origin.out', 'scatterplot.in')
    .connect('scatterplot.selection', 'highlight.in')
    .connect('cars.out', 'all.first')
    .connect('highlight.out', 'all.second')
    .connect('all.out', 'histogram.in')
    .connect('scatterplot.selection', 'average.in')
    .connect('average.out', 'table.in')
    .place(new Map(Object.entries(PLACES)));
}

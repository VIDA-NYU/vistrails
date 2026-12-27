/**
 * @module Tables
 * Modules that make a new table. VisFlow calls these a data mutation boundary, because colors and selections end there.
 * Here, each says which rows a new row was made from, so a selection can be traced through all of them.
 */
import { defineModule } from '@vistrails/dataflow';
import {
  columnsOf,
  compare,
  createRandom,
  createTable,
  distinct,
  numbersIn,
  numbersOf,
  relatePairs,
  shuffle,
  stylesAt,
  subset,
  valuesOf,
  wholeTable,
} from './subset.mjs';

const sum = (values) => values.reduce((total, value) => total + value, 0);
const SUMMARIES = {
  average: (values) => sum(values) / values.length,
  sum,
  lowest: (values) => values.toSorted(compare)[0],
  highest: (values) => values.toSorted(compare).at(-1),
};

export const aggregate = defineModule({
  name: 'visflow.aggregate',
  version: 2,
  title: 'Aggregate',
  description:
    'Makes a table with a row for each value of a column: how many rows have it, and a summary of another column.',
  category: 'New tables',
  icon: 'M4 20h16M6 16v-5M12 16V5M18 16V9M4 12h16',
  tags: 'aggregation group mean average sum count minimum maximum',
  inputs: { in: subset },
  outputs: { out: subset },
  defaults: { group: '', how: 'average', column: '' },
  parameters: {
    group: { label: 'for each', options: columnsOf('in') },
    how: { options: [...Object.keys(SUMMARIES), 'count only'] },
    column: { label: 'of', options: columnsOf('in') },
  },
  run({ in: from }, { group, how, column }) {
    const labels = valuesOf(from, group);
    const groups = Map.groupBy(from.rows.keys(), (i) => labels[from.rows[i]]);
    const columns = {
      [group]: [...groups.keys()],
      rows: Array.from(groups.values(), (places) => places.length),
    };
    if (how !== 'count only') {
      const values = valuesOf(from, column);
      if (how === 'average' || how === 'sum') numbersIn(from.table, [column]);
      columns[`${how} ${column}`] = Array.from(groups.values(), (places) => {
        const known = places.map((i) => values[from.rows[i]]).filter((value) => value !== null);
        return known.length ? SUMMARIES[how](known) : null;
      });
    }
    const pairs = [...groups.values()].flatMap((places, target) => places.flatMap((i) => [i, target]));
    return { outputs: { out: wholeTable(createTable(columns, group)) }, relations: [relatePairs('in', pairs)] };
  },
});

export const join = defineModule({
  name: 'visflow.join',
  title: 'Join',
  description: 'Puts the rows of two tables with the same value in a column next to each other, in a new table.',
  category: 'New tables',
  icon: 'M4 6h7v12H4zM13 6h7v12h-7zM11 12h2',
  tags: 'table merge inner left right full key',
  inputs: { left: subset, right: subset },
  outputs: { out: subset },
  defaults: { leftColumn: '', rightColumn: '', keep: 'only matches' },
  parameters: {
    leftColumn: { label: 'left column', options: columnsOf('left') },
    rightColumn: { label: 'right column', options: columnsOf('right') },
    keep: { options: ['only matches', 'all left', 'all right', 'all'] },
  },
  run({ left, right }, { leftColumn, rightColumn, keep }) {
    const [leftKeys, rightKeys] = [valuesOf(left, leftColumn), valuesOf(right, rightColumn)];
    const matches = Map.groupBy(right.rows.keys(), (i) => rightKeys[right.rows[i]]);
    const used = new Set();
    /** Places in both inputs, or `null`. */
    const lines = [];
    left.rows.forEach((row, i) => {
      // A missing value is equal to nothing.
      const found = leftKeys[row] === null ? [] : (matches.get(leftKeys[row]) ?? []);
      for (const j of found) {
        used.add(j);
        lines.push([i, j]);
      }
      if (!found.length && (keep === 'all left' || keep === 'all')) lines.push([i, null]);
    });
    if (keep === 'all right' || keep === 'all')
      for (const j of right.rows.keys()) if (!used.has(j)) lines.push([null, j]);

    const valueAt = ({ table, rows }, name, place) => (place === null ? null : table.columns[name][rows[place]]);
    const columns = {};
    for (const name of left.table.names)
      columns[name] = lines.map(([i, j]) =>
        i === null && name === leftColumn ? valueAt(right, rightColumn, j) : valueAt(left, name, i),
      );
    for (const name of right.table.names) {
      if (name === rightColumn) continue;
      let free = name;
      for (let i = 2; Object.hasOwn(columns, free); i++) free = `${name} ${i}`;
      columns[free] = lines.map(([, j]) => valueAt(right, name, j));
    }
    const pairsOf = (side) => lines.flatMap((line, target) => (line[side] === null ? [] : [line[side], target]));
    return {
      outputs: { out: wholeTable(createTable(columns)) },
      relations: [relatePairs('left', pairsOf(0)), relatePairs('right', pairsOf(1))],
    };
  },
});

export const unpivot = defineModule({
  name: 'visflow.unpivot',
  title: 'Columns to rows',
  description: 'Makes a row for each of several columns, for example to draw each of them as a line.',
  category: 'New tables',
  icon: 'M4 5h16M7 9v10M12 9v10M17 9v10M4 5v4h16V5',
  tags: 'series transpose melt long',
  inputs: { in: subset },
  outputs: { out: subset },
  defaults: { key: '', columns: [], series: 'series', value: 'value' },
  parameters: {
    key: { label: 'keep', options: columnsOf('in') },
    columns: { isList: true, options: numbersOf('in') },
    series: { label: 'name of the series' },
    value: { label: 'name of the values' },
  },
  run({ in: from }, { key, columns, series, value }) {
    const keys = valuesOf(from, key);
    const names = numbersIn(from.table, columns).filter((name) => name !== key);
    if (new Set([key, series, value]).size < 3) throw Error('Give the new columns different names');
    const lines = Array.from(from.rows).flatMap((row, i) => names.map((name) => ({ row, i, name })));
    const table = createTable({
      [key]: lines.map(({ row }) => keys[row]),
      [series]: lines.map(({ name }) => name),
      [value]: lines.map(({ row, name }) => from.table.columns[name][row]),
    });
    const pairs = lines.flatMap(({ i }, target) => [i, target]);
    return { outputs: { out: wholeTable(table) }, relations: [relatePairs('in', pairs)] };
  },
});

/** The rows of a subset with one more column. They keep their looks, because each is still the same row. */
export function withColumn(from, name, values) {
  const { names, columns, key } = from.table;
  const entries = names.map((each) => [each, Array.from(from.rows, (row) => columns[each][row])]);
  let free = name;
  for (let i = 2; names.includes(free); i++) free = `${name} ${i}`;
  const out = wholeTable(createTable({ ...Object.fromEntries(entries), [free]: values }, key));
  const places = [...from.rows.keys()];
  return { ...out, ...stylesAt(from, places), legend: from.legend };
}

export const relateSame = (input) => ({ input, from: 'rows', output: 'out', to: 'rows', map: { kind: 'same' } });

const MAX_ROUNDS = 200;

export const cluster = defineModule({
  name: 'visflow.cluster',
  title: 'Clusters',
  description: 'Finds groups of similar rows with k-means, and adds a column with the group of each row.',
  category: 'New tables',
  icon: 'M7 7v.01M9 9v.01M6 10v.01M16 6v.01M18 8v.01M17 10v.01M11 17v.01M13 18v.01M12 15v.01',
  tags: 'clustering k-means groups learning',
  inputs: { in: subset },
  outputs: { out: subset },
  defaults: { columns: [], count: 3, seed: 1 },
  parameters: {
    columns: { isList: true, options: numbersOf('in') },
    count: { label: 'how many', min: 1, max: 12, step: 1 },
    seed: { label: 'random start', min: 1, step: 1 },
  },
  run({ in: from }, { columns, count, seed }) {
    const names = numbersIn(from.table, columns);
    const points = scaled(names.map((name) => Array.from(from.rows, (row) => from.table.columns[name][row])));
    const labels = findClusters(points, count, createRandom(seed));
    // The names go by size, because the numbers mean nothing.
    const sizes = [...Map.groupBy(labels, (label) => label)].sort(([, a], [, b]) => b.length - a.length);
    const names2 = new Map(sizes.map(([label], i) => [label, `group ${i + 1}`]));
    const out = withColumn(
      from,
      'cluster',
      labels.map((label) => names2.get(label)),
    );
    return { outputs: { out }, relations: [relateSame('in')] };
  },
});

/** Points with all values from 0 to 1, so that every column counts as much. A missing value is in the middle. */
function scaled(columns) {
  const shares = columns.map((values) => {
    const known = values.filter((value) => value !== null);
    const [low, high] = [Math.min(...known), Math.max(...known)];
    const middle = known.length ? sum(known) / known.length : 0;
    return values.map((value) => (high > low ? ((value ?? middle) - low) / (high - low) : 0));
  });
  return (shares[0] ?? []).map((_, i) => shares.map((values) => values[i]));
}

const distance = (a, b) => sum(a.map((value, i) => (value - b[i]) ** 2));

function findClusters(points, count, random) {
  if (!points.length) return [];
  // Each start is far from the others.
  const centers = [points[Math.floor(random() * points.length)]];
  while (centers.length < Math.min(count, points.length)) {
    const far = points.map((point) => Math.min(...centers.map((center) => distance(point, center))));
    let rest = random() * sum(far);
    const at = far.findIndex((each) => (rest -= each) < 0);
    if (at < 0) break;
    centers.push(points[at]);
  }
  let labels = [];
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const next = points.map((point) => {
      const far = centers.map((center) => distance(point, center));
      return far.indexOf(Math.min(...far));
    });
    if (next.every((label, i) => label === labels[i])) break;
    labels = next;
    for (const [label, members] of Map.groupBy(points, (_, i) => labels[i]))
      centers[label] = members[0].map((_, i) => sum(members.map((point) => point[i])) / members.length);
  }
  return labels;
}

export const network = defineModule({
  name: 'visflow.predict',
  title: 'Neural network',
  description:
    'Learns a column from other columns, and adds what it predicts for each row, or for the rows of the second input.',
  category: 'New tables',
  icon: 'M6 6v.01M6 12v.01M6 18v.01M12 9v.01M12 15v.01M18 12v.01M7 6l4 3M7 12l4-3M7 12l4 3M7 18l4-3M13 9l4 3M13 15l4-3',
  tags: 'machine learning perceptron training classifier regression predict',
  inputs: { train: subset, test: { type: subset, isOptional: true } },
  outputs: { out: subset },
  defaults: { target: '', features: [], hidden: 6, layers: 1, rate: 0.05, rounds: 60, seed: 1 },
  parameters: {
    target: { label: 'learn', options: columnsOf('train') },
    features: { label: 'from', isList: true, options: columnsOf('train') },
    hidden: { label: 'units in a layer', min: 1, max: 24, step: 1 },
    layers: { label: 'hidden layers', min: 1, max: 3, step: 1 },
    rate: { label: 'learning rate', min: 0.005, max: 0.5, step: 0.005 },
    rounds: { min: 1, max: 500, step: 1 },
    seed: { label: 'random start', min: 1, step: 1 },
  },
  run({ train, test = train }, { target, features, hidden, layers, rate, rounds, seed }) {
    valuesOf(train, target);
    const names = features.length ? features : numbersIn(train.table).filter((name) => name !== target);
    if (names.includes(target)) throw Error(`It cannot learn "${target}" from itself`);
    const inputs = names.map((name) => createCoder(train, name));
    const output = createCoder(train, target);
    const encode = (from, row) => inputs.flatMap(({ encode }, i) => encode(valuesOf(from, names[i])[row]));
    // A row without the answer teaches nothing.
    const lessons = Array.from(train.rows)
      .filter((row) => train.table.columns[target][row] !== null)
      .map((row) => ({ input: encode(train, row), wanted: output.encode(train.table.columns[target][row]) }));
    if (!lessons.length) throw Error('There is nothing to learn from');
    const sizes = [lessons[0].input.length, ...Array(layers).fill(hidden), lessons[0].wanted.length];
    const random = createRandom(seed);
    const model = createModel(sizes, random);
    for (let round = 0; round < rounds; round++)
      for (const { input, wanted } of shuffle(lessons, random)) learn(model, input, wanted, rate);
    const predicted = Array.from(test.rows, (row) => output.decode(activate(model, encode(test, row)).at(-1)));
    const out = withColumn(test, `predicted ${target}`, predicted);
    // Every row that it learned from is behind every prediction, which says nothing about one of them.
    return { outputs: { out }, relations: [relateSame(test === train ? 'train' : 'test')] };
  },
});

/** Turns the values of a column into numbers for the network, and back. */
function createCoder(from, name) {
  const all = valuesOf(from, name);
  const known = distinct(Array.from(from.rows, (row) => all[row]).filter((value) => value !== null));
  if (!known.length) throw Error(`"${name}" is empty`);
  if (known.some((value) => typeof value === 'string'))
    return {
      encode: (value) => known.map((each) => Number(each === value)),
      decode: (numbers) => known[numbers.indexOf(Math.max(...numbers))],
    };
  const [low, high] = [known[0], known.at(-1)];
  const size = high - low || 1;
  return {
    encode: (value) => [value === null ? 0 : (2 * (value - low)) / size - 1],
    // Digits that nobody needs can differ between computers.
    decode: ([number]) => Number((low + ((number + 1) / 2) * size).toPrecision(6)),
  };
}

/** The weights of each layer, by unit. The last weight of a unit is for a constant. */
const createModel = (sizes, random) =>
  sizes
    .slice(1)
    .map((size, i) =>
      Array.from({ length: size }, () =>
        Array.from({ length: sizes[i] + 1 }, () => (random() * 2 - 1) / Math.sqrt(sizes[i] + 1)),
      ),
    );

/** What each layer gives. The last one has no curve, so that it can reach every value. */
function activate(model, input) {
  const given = [input];
  model.forEach((units, layer) => {
    const before = given[layer];
    given.push(
      units.map((weights) => {
        const total = before.reduce((all, value, i) => all + value * weights[i], weights[before.length]);
        return layer === model.length - 1 ? total : Math.tanh(total);
      }),
    );
  });
  return given;
}

function learn(model, input, wanted, rate) {
  const given = activate(model, input);
  let errors = given.at(-1).map((value, i) => value - wanted[i]);
  for (let layer = model.length - 1; layer >= 0; layer--) {
    const before = given[layer];
    const back = before.map(
      (value, i) => sum(model[layer].map((weights, unit) => errors[unit] * weights[i])) * (1 - value * value),
    );
    model[layer].forEach((weights, unit) => {
      before.forEach((value, i) => (weights[i] -= rate * errors[unit] * value));
      weights[before.length] -= rate * errors[unit];
    });
    errors = back;
  }
}

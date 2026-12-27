import assert from 'node:assert/strict';
import test from 'node:test';
import { compareData, defineModule, Engine, listOf, Pipeline } from '@vistrails/dataflow';
import { listDataDifferences, slowModulesFor } from '@vistrails/provenance-view';

const rows = listOf('rows');
const read = defineModule({
  name: 'read',
  outputs: { rows },
  defaults: { values: [1, 2, 3, 4, 5, 6] },
  run: (_, { values }) => ({ outputs: { rows: values } }),
});
const atLeast = defineModule({
  name: 'atLeast',
  title: 'At least',
  inputs: { rows },
  outputs: { rows },
  defaults: { min: 0 },
  run: ({ rows }, { min }) => {
    const kept = [...rows.keys()].filter((row) => rows[row] >= min);
    const pairs = Uint32Array.from(kept.flatMap((row, index) => [row, index]));
    const relation = { input: 'rows', from: 'rows', output: 'rows', to: 'rows', map: { kind: 'pairs', pairs } };
    return { outputs: { rows: kept.map((row) => rows[row]) }, relations: [relation] };
  },
});
/** Even and odd numbers, as two rows. */
const groups = defineModule({
  name: 'groups',
  inputs: { rows },
  outputs: { rows },
  run: ({ rows }) => {
    const pairs = Uint32Array.from([...rows.keys()].flatMap((row) => [row, rows[row] % 2]));
    const sums = [0, 1].map((rest) =>
      rows.filter((value) => value % 2 === rest).reduce((sum, value) => sum + value, 0),
    );
    const relation = { input: 'rows', from: 'rows', output: 'rows', to: 'rows', map: { kind: 'pairs', pairs } };
    return { outputs: { rows: sums }, relations: [relation] };
  },
});
/** Does not say what became what. */
const script = defineModule({
  name: 'script',
  inputs: { rows },
  outputs: { rows },
  defaults: { factor: 1 },
  run: ({ rows }, { factor }) => ({ outputs: { rows: rows.map((value) => value * factor) } }),
});
const join = defineModule({
  name: 'join',
  inputs: { first: rows, second: rows },
  outputs: { rows },
  run: ({ first, second }) => {
    const part = (input, start) => ({
      input,
      from: 'rows',
      output: 'rows',
      to: 'rows',
      map: { kind: 'offset', offset: start },
    });
    return { outputs: { rows: [...first, ...second] }, relations: [part('first', 0), part('second', first.length)] };
  },
});
const chart = defineModule({ name: 'chart', title: 'Chart', inputs: { rows }, defaults: { color: 'red' } });
const types = [read, atLeast, groups, script, join, chart];

const start = new Pipeline(types)
  .add('read', read)
  .add('some', atLeast, { min: 2 })
  .add('groups', groups)
  .add('chart', chart)
  .connect('read.rows', 'some.rows')
  .connect('some.rows', 'groups.rows')
  .connect('groups.rows', 'chart.rows');

async function compare(before, after, output, elements) {
  const engine = new Engine(types);
  await engine.run(before);
  await engine.run(after);
  const options = { left: before.output(output), right: after.output(output), set: 'rows', elements };
  const { sources, isComplete } = await compareData(engine, options);
  return { sources: sources.map(({ both, left, right }) => ({ both, left, right })), isComplete };
}

test('two filters are compared by the rows of their source', async () => {
  const after = start.configure('some', { min: 4 });
  const expected = { sources: [{ both: [3, 4, 5], left: [1, 2], right: [] }], isComplete: true };
  assert.deepEqual(await compare(start, after, 'some.rows'), expected);
  assert.deepEqual(await compare(start, after, 'groups.rows'), expected);
});

test('only some elements can be compared, such as one group', async () => {
  const after = start.configure('some', { min: 4 });
  const { sources } = await compare(start, after, 'groups.rows', { left: [1], right: [1] });
  assert.deepEqual(sources, [{ both: [4], left: [2], right: [] }]);
});

test('a result without elements still has the source of the other', async () => {
  const { sources, isComplete } = await compare(start, start.configure('some', { min: 9 }), 'some.rows');
  assert.deepEqual(sources, [{ both: [], left: [1, 2, 3, 4, 5], right: [] }]);
  assert.ok(isComplete);
});

test('replaced data has nothing in common, and the answer says so', async () => {
  const after = start.configure('read', { values: [1, 2, 3] });
  assert.deepEqual(await compare(start, after, 'groups.rows'), { sources: [], isComplete: false });
});

test('with two sources, only the replaced one cannot be compared', async () => {
  const before = new Pipeline(types)
    .add('one', read)
    .add('two', read, { values: [7, 8] })
    .add('join', join)
    .connect('one.rows', 'join.first')
    .connect('two.rows', 'join.second');
  const { sources, isComplete } = await compare(before, before.configure('two', { values: [9] }), 'join.rows');
  assert.deepEqual(sources, [{ both: [0, 1, 2, 3, 4, 5], left: [], right: [] }]);
  assert.equal(isComplete, false);
});

test('a module without relations ends the comparison', async () => {
  const before = new Pipeline(types).add('read', read).add('script', script).connect('read.rows', 'script.rows');
  const after = before.configure('script', { factor: 2 });
  assert.deepEqual(await compare(before, after, 'script.rows'), { sources: [], isComplete: false });
});

test('the panel says what differs behind the views, and runs what has no result', async () => {
  const engine = new Engine(types);
  const after = start.configure('some', { min: 4 });
  assert.deepEqual(await listDataDifferences(engine, start, after, ['chart']), [
    { title: 'Chart', kind: 'changed', lines: ['rows: 2 only on the left, 3 on both sides'] },
  ]);
  assert.deepEqual(await listDataDifferences(engine, after, start, ['chart']), [
    { title: 'Chart', kind: 'changed', lines: ['rows: 2 only on the right, 3 on both sides'] },
  ]);
  const color = start.configure('chart', { color: 'blue' });
  assert.deepEqual(await listDataDifferences(engine, start, color, ['chart']), [], 'the data is the same');
  const equal = start.configure('some', { min: 1.5 });
  assert.deepEqual(await listDataDifferences(engine, start, equal, ['chart']), [], 'another setting, but equal data');
  const other = start.configure('read', { values: [1, 2, 3] });
  const [{ lines }] = await listDataDifferences(engine, start, other, ['chart']);
  assert.deepEqual(lines, ['made from other data, so it cannot be compared']);
});

test('views with the same answer are together, and those of one version are left out', async () => {
  const before = start.add('second', chart).connect('some.rows', 'second.rows');
  const after = before.configure('some', { min: 4 }).add('third', chart).connect('some.rows', 'third.rows');
  const found = await listDataDifferences(new Engine(types), before, after, ['chart', 'second', 'third']);
  assert.equal(found.length, 1);
  assert.match(found[0].title, /, /);
});

test('slow modules without a result are named, and not run', async () => {
  const slow = defineModule({ ...atLeast, isSlow: true });
  const available = [read, slow, groups, chart];
  const before = new Pipeline(available)
    .add('read', read)
    .add('some', slow, { min: 2 })
    .add('chart', chart)
    .connect('read.rows', 'some.rows')
    .connect('some.rows', 'chart.rows');
  const after = before.configure('some', { min: 4 });
  const engine = new Engine(available);
  assert.deepEqual(slowModulesFor(engine, before, after, ['chart']), ['At least']);
  assert.equal(engine.steps.size, 0);
  await engine.run(before);
  await engine.run(after);
  assert.deepEqual(slowModulesFor(engine, before, after, ['chart']), []);
  // A saved record has no results.
  const opened = new Engine(available, { steps: [...engine.steps.values()] });
  assert.deepEqual(slowModulesFor(opened, before, after, ['chart']), ['At least']);
});

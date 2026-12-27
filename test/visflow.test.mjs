/** The modules of the VisFlow example that compute something. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { Engine, Pipeline, trace } from '@vistrails/dataflow';
import { createVisFlow } from '../examples/visflow/examples.mjs';

// The scripts are those below. The page has a sandbox, which test/browser/visflow.mjs tries.
// oxlint-disable-next-line no-eval
const visflow = createVisFlow((code, input) => (0, eval)(code)(input));
const typeOf = (name) => visflow.modules.find((type) => type.name === `visflow.${name}`);
const PEOPLE = `name,city,age
Ada,Bonn,30
"Bo, Jr.",Rome,50
Cy,Rome,10
Di,Oslo,`;

/** Run one module after `Data`, for each of its inputs.
 * @returns Its output, its rows as text, and the rows of the input behind one of them. */
async function use(name, parameters, texts = { in: PEOPLE }) {
  const engine = new Engine([visflow]);
  let pipeline = new Pipeline([visflow]).add('it', typeOf(name), parameters);
  for (const [port, text] of Object.entries(texts))
    pipeline = pipeline.add(port, typeOf('data'), { text }).connect(`${port}.out`, `it.${port}`);
  await engine.run(pipeline);
  const out = await engine.value(pipeline.output('it.out'));
  const lines = out.table && Array.from(out.rows, (row) => out.table.names.map((name) => out.table.columns[name][row]));
  const behind = async (row, port = 'in') => {
    const found = await trace(engine, pipeline.output('it.out'), 'rows', [row]);
    const { step } = pipeline.output(`${port}.out`);
    return [...(found.find(({ ref }) => ref.step === step)?.elements ?? [])];
  };
  return { out, lines, behind };
}

const names = ({ lines }) => lines.map(([name]) => name);

test('a filter finds text, patterns and ranges', async () => {
  assert.deepEqual(names(await use('filter', { column: 'name', text: 'bo,' })), ['Bo, Jr.']);
  assert.deepEqual(names(await use('filter', { column: 'name', how: 'is', text: 'ada' })), ['Ada']);
  assert.deepEqual(names(await use('filter', { column: 'name', how: 'matches', text: '^.[iy]$' })), ['Cy', 'Di']);
  assert.deepEqual(names(await use('filter', { column: 'age', how: 'is between', min: 20 })), ['Ada', 'Bo, Jr.']);
});

test('a sample takes the ends of each group, and the same random rows each time', async () => {
  const one = { column: 'age', amount: 1, unit: 'rows' };
  assert.deepEqual(names(await use('sample', one)), ['Bo, Jr.']);
  assert.deepEqual(names(await use('sample', { ...one, which: 'lowest', group: 'city' })), ['Ada', 'Cy']);
  const random = { which: 'random', amount: 50 };
  const first = names(await use('sample', random));
  assert.equal(first.length, 2);
  assert.deepEqual(names(await use('sample', random)), first);
});

test('looks go through modules that keep the rows', async () => {
  const { out } = await use('look', { what: 'size', by: 'age', low: 0, high: 10 });
  assert.deepEqual(
    out.looks.size.map((size) => Math.round(size)),
    [7, 10, 0, 0],
  );
});

test('an aggregate counts and summarizes, and knows its rows', async () => {
  const { lines, behind } = await use('aggregate', { group: 'city', column: 'age' });
  assert.deepEqual(lines, [
    ['Bonn', 1, 30],
    ['Rome', 2, 30],
    ['Oslo', 1, null],
  ]);
  assert.deepEqual(await behind(1), [1, 2]);
});

test('a join keeps what someone asks for', async () => {
  const texts = { left: PEOPLE, right: 'town,age\nRome,2777\nLima,490' };
  const columns = { leftColumn: 'city', rightColumn: 'town' };
  const inner = await use('join', columns, texts);
  assert.deepEqual(inner.lines, [
    ['Bo, Jr.', 'Rome', 50, 2777],
    ['Cy', 'Rome', 10, 2777],
  ]);
  assert.deepEqual(await inner.behind(1, 'left'), [2]);
  assert.deepEqual(await inner.behind(1, 'right'), [0]);
  const all = await use('join', { ...columns, keep: 'all' }, texts);
  assert.equal(all.lines.length, 5);
  assert.deepEqual(all.lines.at(-1), [null, 'Lima', null, 490]);
});

test('columns become rows', async () => {
  const text = 'year,cats,dogs\n2000,1,2\n2001,3,4';
  const { lines, behind } = await use('unpivot', { key: 'year', columns: ['cats', 'dogs'] }, { in: text });
  assert.deepEqual(lines[3], [2001, 'dogs', 4]);
  assert.equal(lines.length, 4);
  assert.deepEqual(await behind(3), [1]);
});

test('clusters are the groups that are far from each other', async () => {
  const { lines } = await use('cluster', { count: 2 }, { in: 'x,y\n1,1\n90,91\n2,1\n1,2\n91,90' });
  assert.deepEqual(
    lines.map(([, , group]) => group),
    ['group 1', 'group 2', 'group 1', 'group 1', 'group 2'],
  );
});

test('a neural network learns numbers and categories', async () => {
  const numbers = Array.from({ length: 40 }, (_, i) => i);
  const train = ['x,double,half', ...numbers.map((x) => `${x},${2 * x},${x < 20 ? 'low' : 'high'}`)].join('\n');
  const test = 'x,double,half\n5,0,?\n35,0,?';
  const doubled = await use('predict', { target: 'double', features: ['x'], rounds: 200 }, { train, test });
  const [five, large] = doubled.lines.map((line) => line.at(-1));
  assert.ok(Math.abs(five - 10) < 3 && Math.abs(large - 70) < 3, `${five}, ${large}`);
  const halves = await use('predict', { target: 'half', features: ['x'], rounds: 200 }, { train, test });
  assert.deepEqual(
    halves.lines.map((line) => line.at(-1)),
    ['low', 'high'],
  );
});

test('a player shows one value, and the lowest at first', async () => {
  assert.deepEqual(names(await use('player', { column: 'age' })), ['Cy']);
  assert.deepEqual(names(await use('player', { column: 'age', at: '30' })), ['Ada']);
});

test('a reservoir holds the rows that it was given', async () => {
  assert.deepEqual(names(await use('reservoir', { rows: [0, 3] })), ['Ada', 'Di']);
});

test('a script makes a table, or an error that says why not', async () => {
  const code = '({ rows }) => ({ columns: ["n"], rows: [[rows.length]] })';
  assert.deepEqual((await use('script', { code })).lines, [[4]]);
  await assert.rejects(
    use('script', { code: '() => ({ columns: ["a", "b"], rows: [[1]] })' }),
    /value for each column/,
  );
});

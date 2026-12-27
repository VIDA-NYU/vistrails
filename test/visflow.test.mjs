/** The modules of the VisFlow example that compute something. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { Engine, Pipeline, trace } from '@vistrails/dataflow';
import { describeChange } from '@vistrails/provenance-view';
import { createVisFlow } from '../examples/visflow/examples.mjs';
import { recall, remember } from '../examples/visflow/subset.mjs';

// The scripts are those below. The page has a sandbox, which test/browser/visflow.mjs tries.
// oxlint-disable-next-line no-eval
const visflow = createVisFlow((code, inputs) => (0, eval)(code)(...inputs));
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
  const { table: people } = (await use('filter', { column: 'name' })).out;
  assert.deepEqual(names(await use('reservoir', remember(people, [0, 3]))), ['Ada', 'Di']);
});

test('a script makes a table, or an error that says why not', async () => {
  const code = '({ rows }) => ({ columns: ["n"], rows: [[rows.length]] })';
  assert.deepEqual((await use('script', { code }, { first: PEOPLE })).lines, [[4]]);
  const both = '(first, second) => ({ columns: ["n"], rows: [[first.rows.length], [second?.rows.length ?? null]] })';
  assert.deepEqual((await use('script', { code: both }, { first: PEOPLE })).lines, [[4], [null]]);
  assert.deepEqual((await use('script', { code: both }, { first: PEOPLE, second: 'a\n1' })).lines, [[4], [1]]);
  await assert.rejects(
    use('script', { code: '() => ({ columns: ["a", "b"], rows: [[1]] })' }, { first: PEOPLE }),
    /value for each column/,
  );
});

/** A chart that selects cities behind one that selects people. */
async function selectCities(people, texts = PEOPLE, cities) {
  const engine = new Engine([visflow]);
  const start = new Pipeline([visflow])
    .add('data', typeOf('data'), { text: texts })
    .add('people', typeOf('table'))
    .add('cities', typeOf('aggregate'), { group: 'city', how: 'count only' })
    .add('list', typeOf('table'))
    .connect('data.out', 'people.in')
    .connect('people.selection', 'cities.in')
    .connect('cities.out', 'list.in');
  const valueOf = async (pipeline, output) => {
    await engine.run(pipeline);
    return engine.value(pipeline.output(output));
  };
  const { table } = await valueOf(start, 'data.out');
  const some = start.configure('people', remember(table, people));
  const groups = await valueOf(some, 'cities.out');
  const pipeline = some.configure('list', cities ?? remember(groups.table, [0]));
  const { rows, table: from } = await valueOf(pipeline, 'list.selection');
  const origins = await trace(engine, pipeline.output('list.selection'), 'rows', rows.keys());
  return {
    pipeline,
    cities: Array.from(rows, (row) => from.columns.city[row]),
    people: [...(origins.find(({ isSource }) => isSource)?.elements ?? [])],
  };
}

test('a selected group stays the same group, or nothing', async () => {
  const first = await selectCities([1, 2]);
  assert.deepEqual([first.cities, first.people], [['Rome'], [1, 2]]);
  const { parameters: rome } = first.pipeline.find('list');
  // Bonn is now at the position where Rome was.
  const moved = await selectCities([0, 2], PEOPLE, rome);
  assert.deepEqual([moved.cities, moved.people], [['Rome'], [2]]);
  const gone = await selectCities([0, 3], PEOPLE, rome);
  assert.deepEqual([gone.cities, gone.people], [[], []]);
});

test('rows of another table are not selected', async () => {
  const inTwo = { key: 'year', columns: ['cats', 'dogs'] };
  const { out: old } = await use('unpivot', inTwo, { in: 'year,cats,dogs\n2000,1,2\n2001,3,4' });
  const { out: other } = await use('unpivot', inTwo, { in: 'year,cats,dogs\n2000,1,2\n2001,3,5' });
  const remembered = remember(old.table, [1, 2]);
  assert.deepEqual(recall(old.table, remembered), [1, 2]);
  assert.deepEqual(recall(other.table, remembered), []);
  // Nothing says which table these are from.
  assert.deepEqual(recall(old.table, { rows: [1, 2] }), []);
});

test('descriptions do not have the ID of the table', async () => {
  const { pipeline } = await selectCities([1, 2]);
  const { rows } = pipeline.find('people').parameters;
  const other = pipeline.configure('people', { rows: rows.slice(1), table: 'another' });
  assert.equal(describeChange(other, pipeline), 'Table: 1 rows');
});

test('a chart passes everything on', async () => {
  const engine = new Engine([visflow]);
  const pipeline = new Pipeline([visflow])
    .add('data', typeOf('data'), { text: PEOPLE })
    .add('chart', typeOf('scatterplot'))
    .connect('data.out', 'chart.in');
  await engine.run(pipeline);
  assert.equal((await engine.value(pipeline.output('chart.out'))).rows.length, 4);
  const [{ elements }] = (await trace(engine, pipeline.output('chart.out'), 'rows', [2])).filter(
    (each) => each.isSource,
  );
  assert.deepEqual([...elements], [2]);
});

test('zero is a look, and the last look wins', async () => {
  const engine = new Engine([visflow]);
  const pipeline = new Pipeline([visflow])
    .add('data', typeOf('data'), { text: PEOPLE })
    .add('faint', typeOf('look'), { what: 'opacity', low: 0 })
    .add('all', typeOf('combine'))
    .connect('data.out', 'faint.in')
    .connect('data.out', 'all.first')
    .connect('faint.out', 'all.second');
  await engine.run(pipeline);
  assert.deepEqual((await engine.value(pipeline.output('all.out'))).looks, { opacity: [0, 0, 0, 0] });
});

test('IDs stay text, and values can have several lines', async () => {
  const engine = new Engine([visflow]);
  const text = 'id,size,note\r\n001,1.5,"two\nlines"\r\n1,-2e3,\r\n12345678901234567890,.5,"a ""b"""\r\n';
  const pipeline = new Pipeline([visflow]).add('data', typeOf('data'), { text });
  await engine.run(pipeline);
  const { columns } = (await engine.value(pipeline.output('data.out'))).table;
  assert.deepEqual(
    { ...columns },
    {
      id: ['001', '1', '12345678901234567890'],
      size: [1.5, -2000, 0.5],
      note: ['two\nlines', null, 'a "b"'],
    },
  );
  const joined = await use(
    'join',
    { leftColumn: 'id', rightColumn: 'code' },
    { left: 'id\n001\n1', right: 'code\n1\n001' },
  );
  assert.deepEqual(names(joined), ['001', '1']);
});

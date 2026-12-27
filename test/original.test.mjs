/** Files of the original VisTrails. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  listRuns,
  openDocument,
  openFile,
  Pipeline,
  pruneFile,
  saveDocument,
  saveOriginal,
  Session,
} from '@vistrails/dataflow';
import { ZipReader, ZipWriter } from '../packages/dataflow/src/zip.ts';

const BASIC = 'org.vistrails.vistrails.basic';
/** The IDs of what an action adds have to be different, so everything gets the next one. */
let next = 0;
const add = (what, id, owner, element) =>
  `<add id="${next++}" objectId="${id}" parentObjId="${owner}" parentObjType="" what="${what}">${element}</add>`;
const remove = (what, id) =>
  `<delete id="${next++}" objectId="${id}" parentObjId="" parentObjType="" what="${what}" />`;
const module = (id, name, from = BASIC) =>
  add('module', id, '', `<module cache="1" id="${id}" name="${name}" namespace="" package="${from}" version="2.1" />`) +
  add('location', id, id, `<location id="${id}" x="10.0" y="${id * 100}.0" />`);
const set = (id, owner, name, ...values) =>
  add('function', id, owner, `<function id="${id}" name="${name}" pos="0" />`) +
  values
    .map(([type, value], i) =>
      add(
        'parameter',
        id * 10 + i,
        id,
        `<parameter id="${id * 10 + i}" pos="${i}" type="${BASIC}:${type}" val="${value}" />`,
      ),
    )
    .join('');
const port = (id, type, moduleId, name) => `<port id="${id}" moduleId="${moduleId}" name="${name}" type="${type}" />`;
const connect = (id, [from, output], [to, input]) =>
  add('connection', id, '', `<connection id="${id}" />`) +
  add('port', id * 10, id, port(id * 10, 'source', from, output)) +
  add('port', id * 10 + 1, id, port(id * 10 + 1, 'destination', to, input));
const action = (id, before, content, user = 'ana') =>
  `<action date="2013-10-14 15:05:0${id % 10}" id="${id}" prevId="${before}" session="0" user="${user}">${content}</action>`;
const about = (id, key, value) =>
  `<actionAnnotation actionId="${id}" id="${next++}" key="__${key}__" value="${value}" />`;

async function fileOf(vistrail, others = {}, version = '1.0.3') {
  const zip = new ZipWriter();
  const files = { vistrail: `<?xml version="1.0"?>\n<vistrail version="${version}">${vistrail}</vistrail>`, ...others };
  for (const [name, content] of Object.entries(files))
    await zip.add(name, typeof content === 'string' ? new TextEncoder().encode(content) : content);
  return zip.finish();
}
const openOriginal = async (...content) => openFile(await fileOf(...content), { who: 'Ben' });

const at = (history, number) => history.versions.find(({ how }) => how?.vistrail === number);

test('versions, tags, notes, pictures and hidden branches are there', async () => {
  const note =
    '&lt;html&gt;&lt;head&gt;&lt;style&gt;p {}&lt;/style&gt;&lt;/head&gt;&lt;p&gt;One &amp;amp; two&lt;/p&gt;&lt;p&gt;three&lt;/p&gt;';
  const { history, steps, problems } = await openOriginal(
    [
      action(1, 0, module(0, 'String') + set(0, 0, 'value', ['String', 'a &lt; b'])),
      action(2, 1, module(1, 'Integer') + set(1, 1, 'value', ['Integer', '7']), 'carl'),
      action(3, 1, remove('module', 0)),
      about(2, 'tag', 'Good'),
      about(2, 'notes', note),
      about(2, 'thumb', 'x.png'),
      about(3, 'prune', 'True'),
    ].join(''),
    { 'thumbs/x.png': Uint8Array.of(137, 80, 78, 71) },
  );
  assert.deepEqual([steps, problems, history.who], [[], [], 'Ben']);
  const [one, two, three] = [1, 2, 3].map((number) => at(history, number));
  assert.deepEqual([one.parent, two.parent, three.parent], [history.versions[0], one, one]);
  assert.deepEqual(
    [one.label, two.label, three.label, two.note],
    ['Add String', 'Good', 'Remove a module', 'One & two\nthree'],
  );
  assert.deepEqual([one.who, two.who, two.annotations.isNamed], ['ana', 'carl', true]);
  // Nobody knows the time zone, so it is the time that people saw, wherever the file is opened.
  assert.deepEqual([two.record.when, two.when.getHours()], ['2013-10-14T15:05:02', 15]);
  assert.equal(two.annotations.picture, 'data:image/png;base64,iVBORw==');
  // The last version is hidden, so the one before it is open.
  assert.deepEqual([three.annotations.hidden, history.current], [true, one]);
  assert.deepEqual(two.state.modules, [
    { name: 'String 0', type: 'basic.String/1', parameters: { value: 'a < b' }, position: { x: 14, y: 0 } },
    { name: 'Integer 1', type: 'basic.Integer/1', parameters: { value: 7 }, position: { x: 14, y: -140 } },
  ]);
  assert.deepEqual(three.state.modules, []);
});

test('an opened file is saved as one of this library, and modules with the same names run', async () => {
  const connected =
    module(0, 'String') + module(1, 'Out') + connect(0, [0, 'value'], [1, 'in']) + connect(1, [0, 'value'], [1, 'in']);
  const { history } = await openOriginal(action(1, 0, connected));
  const again = openDocument(saveDocument({ history }));
  assert.deepEqual(again.history.toJSON(), history.toJSON());
  // An input can have only one connection here.
  const { connections } = history.state;
  assert.deepEqual(
    connections.map(({ to }) => `${to.module}.${to.port}`),
    ['Out 1.in', 'Out 1.in 2'],
  );
  assert.deepEqual(new Session([], history).pipeline.missingTypes, ['basic.String/1', 'basic.Out/1']);
  const text = { name: 'text', parts: (value) => ({ value }), elements: () => ({}) };
  const string = {
    name: 'basic.String',
    version: 1,
    inputs: {},
    outputs: { value: text },
    resolve: (all) => all,
    run: () => {},
  };
  assert.deepEqual(new Session([string], history).pipeline.missingTypes, ['basic.Out/1']);
});

const inside = (content) => `<workflow id="" name="" version="">${content}</workflow>`;
const inner = (id, name, ...given) =>
  `<module id="${id}" name="${name}" package="${BASIC}"><location id="${id}" x="0" y="0" />${given
    .map(
      (value, i) =>
        `<function id="${i}" name="name" pos="0"><parameter id="0" pos="0" type="${BASIC}:String" val="${value}" /></function>`,
    )
    .join('')}</module>`;
const line = (id, from, to) =>
  `<connection id="${id}">${port(1, 'source', ...from)}${port(2, 'destination', ...to)}</connection>`;

test('groups and subworkflows become composites', async () => {
  const content =
    inner(1, 'InputPort', 'a') +
    inner(2, 'InputPort', 'free') +
    inner(3, 'Sum') +
    inner(4, 'OutputPort', 'result') +
    line(1, [1, 'InternalPipe'], [3, 'x']) +
    line(2, [3, 'y'], [4, 'InternalPipe']);
  const group = `<group id="1" name="Group" package="${BASIC}">${inside(content)}</group>`;
  const used = (id, version) =>
    add(
      'abstraction',
      id,
      '',
      `<abstraction id="${id}" name="Area" namespace="ns" internalVersion="${version}" package="local.abstractions" />`,
    );
  const own = (id, before, name) =>
    action(id, before, module(id, 'OutputPort') + set(id, id, 'name', ['String', name]));
  const { history, problems } = await openOriginal(
    action(
      1,
      0,
      module(0, 'String') +
        add('group', 1, '', group) +
        set(5, 1, 'free', ['Integer', '3']) +
        connect(0, [0, 'value'], [1, 'a']) +
        module(2, 'While') +
        connect(1, [1, 'self'], [2, 'loop']) +
        connect(2, [1, 'result'], [2, 'value']),
    ) +
      action(
        2,
        1,
        used(3, 1) + used(4, 2) + add('abstraction', 5, '', '<abstraction id="5" name="Gone" namespace="" />'),
      ),
    { 'abstraction_Area(ns).xml': `<vistrail>${own(1, 0, 'one')}${own(2, 1, 'two')}</vistrail>` },
  );
  assert.deepEqual(problems, ['The subworkflow Gone is not in the file']);
  const pipeline = Pipeline.open([], history.state);
  const type = pipeline.typeOf('Group 1');
  assert.deepEqual(
    [type.title, Object.keys(type.inputs), Object.keys(type.outputs)],
    ['Group', ['a', 'free'], ['result', 'self']],
  );
  assert.deepEqual(pipeline.connections.length, 3);
  assert.deepEqual(pipeline.find('Group 1').parameters, { free: 3 });
  assert.equal(pipeline.expanded.find('Group 1/InputPort 2').parameters.value, 3);
  // Each use has the version of the subworkflow that it was made with.
  const outputs = ['Area 3', 'Area 4'].map((name) => Object.keys(pipeline.typeOf(name).outputs));
  assert.deepEqual(outputs, [['one'], ['one', 'two']]);
  openDocument(saveDocument({ history }));
});

test('the log says what ran, but is no record that an engine can use', async () => {
  const exec = (id, name, more) =>
    `<moduleExec moduleId="${id}" moduleName="${name}" tsStart="2014-01-01 10:00:00" tsEnd="2014-01-01 10:00:04" ${more} />`;
  const run = (version, content) =>
    `<workflowExec parentVersion="${version}" tsStart="2014-01-01 10:00:00" tsEnd="2014-01-01 10:00:05" user="carl">${content}</workflowExec>`;
  const modules =
    exec(0, 'String', 'cached="1" completed="1" error=""') +
    exec(1, 'Slow', 'cached="0" completed="1" error=""') +
    exec(2, 'Bad', 'cached="0" completed="-1" error="No &lt;file&gt;"');
  const all = module(0, 'String') + module(1, 'Slow') + module(2, 'Bad');
  const { history, problems } = await openOriginal(action(1, 0, all), { log: run(1, modules) + run(9, '') });
  assert.deepEqual(problems, ['A run is of version 9, which is missing']);
  const [listed, ...others] = listRuns(history.steps);
  assert.equal(others.length, 0);
  assert.deepEqual([listed.version, listed.step.who, listed.reused], [history.current, 'carl', 1]);
  assert.deepEqual(listed.modules, [
    { title: 'Slow', duration: 4000 },
    { title: 'Bad', duration: 4000, error: 'No <file>' },
  ]);
  assert.deepEqual(openDocument(saveDocument({ history })).steps, []);
  const damaged = await openOriginal(action(1, 0, all), { log: '<workflowExec>' });
  assert.match(damaged.problems[0], /The log is damaged/);
});

test('a damaged file does not open, and the rest of a strange one does', async () => {
  await assert.rejects(openOriginal('<action>'), /The file is damaged/);
  const loop = module(0, 'A') + module(1, 'B') + connect(0, [0, 'o'], [1, 'i']) + connect(1, [1, 'o'], [0, 'i']);
  const { history, problems } = await openOriginal(
    action(1, 0, loop) + action(2, 7, '') + action(3, 1, remove('module', 0)),
  );
  assert.equal(at(history, 1).state.modules.length, 2);
  assert.deepEqual(problems, [
    'Version 1 is shown without its connections: The connections form a cycle',
    'Version 2 comes from version 7, which is missing',
    'A connection leads to a module that is not there',
  ]);
  const zip = new ZipWriter();
  await zip.add('vistrail', new TextEncoder().encode('<vistrail/>'));
  await assert.rejects(pruneFile(zip.finish()), /original VisTrails/);
});

const textIn = async (file) => new TextDecoder().decode(await (await ZipReader.open(file)).read('vistrail'));
/** What a workflow is, without the names that only we use. */
const contentOf = ({ modules, connections }) => [
  modules.map(({ type, parameters, position }) => ({ type, parameters, position })),
  connections.map(({ from, to }) =>
    [from, to].map((end) => [modules.findIndex(({ name }) => name === end.module), end.port]),
  ),
];

test('new versions are added to an old file, and nothing else changes', async () => {
  const first = action(
    1,
    0,
    module(0, 'String') +
      set(0, 0, 'value', ['String', 'a']) +
      module(1, 'Out') +
      set(1, 1, 'range', ['Float', '1.5'], ['Float', '2']) +
      connect(0, [0, 'value'], [1, 'in']),
  );
  const unknown = '<parameterExploration actionId="1" id="0" name="kept as it is" />';
  const old = await fileOf(first + unknown, { 'mashups/one': Uint8Array.of(1, 2) });
  const { history } = await openFile(old, { who: 'Ben' });
  const [, one] = history.versions;
  const edit = (label, change) => {
    const state = structuredClone(history.state);
    change(state);
    return history.change(label, state);
  };
  edit('Set', ({ modules }) => {
    modules[0].parameters.value = 'b < "c"\nd';
    modules[1].parameters.range = [1.5, 3];
    modules[1].parameters.isBig = true;
    modules[1].position = { x: 70, y: 7 };
  });
  edit('Copy', ({ modules, connections }) => {
    modules.push({ ...modules[0], name: 'mine', parameters: { label: 'Mine', value: 'e' } });
    connections.push({ from: { module: 'mine', port: 'value' }, to: { module: 'Out 1', port: 'in 2' } });
  });
  edit('Remove', (state) => {
    state.modules.shift();
    state.connections.shift();
    state.connections[0].to.port = 'in';
  });
  history.go(one);
  const branch = edit('Disconnect', (state) => state.connections.pop());
  history.annotate(branch, { label: 'Good', isNamed: true, note: 'One & two\né' });
  history.annotate(one, { label: 'Start', isNamed: true });

  const { file, problems, places } = await saveOriginal(old, history);
  assert.deepEqual(problems, []);
  const text = await textIn(file);
  assert.ok(text.includes(first + unknown));
  // Another program can run the file, and finds each version and its modules.
  for (const { id, state } of history.versions) {
    const { number, modules } = places.get(id);
    assert.ok(number === 0 || new RegExp(`<action [^>]*\\bid="${number}"`).test(text));
    assert.deepEqual([...modules.values()].sort(), state.modules.map(({ name }) => name).sort());
  }
  assert.equal(new Set([...places.values()].map(({ number }) => number)).size, history.versions.length);
  // The original program cannot open other letters.
  assert.match(text, /^[\0-\x7f]*$/);
  assert.match(
    text,
    /<parameter alias="" id="\d+" name="[^"]*" pos="0" type="org.vistrails.vistrails.basic:Boolean" val="True"/,
  );
  assert.deepEqual(await (await ZipReader.open(file)).read('mashups/one'), Uint8Array.of(1, 2));

  const again = (await openFile(file)).history;
  assert.equal(again.versions[1].id, one.id);
  assert.deepEqual(
    again.versions.map(({ label, note, who, parent }) => [label, note, who, again.versions.indexOf(parent)]),
    history.versions.map(({ label, note, who, parent }) => [label, note, who, history.versions.indexOf(parent)]),
  );
  for (const [i, { state }] of again.versions.entries())
    assert.deepEqual(contentOf(state), contentOf(history.versions[i].state), history.versions[i].label);

  // The new file can be the start of the next one, and nothing is there twice.
  history.go(branch);
  edit('Later', ({ modules }) => modules.pop());
  const later = await saveOriginal(file, history);
  assert.deepEqual(later.problems, []);
  assert.equal((await openFile(later.file)).history.versions.length, history.versions.length);
});

test('older files get tags, notes and hidden branches in their own way', async () => {
  const note = '<annotation id="5" key="__notes__" value="old" />';
  const vistrail =
    action(1, 0, note + module(0, 'String')) + action(2, 1, remove('module', 0)) + '<tag id="1" name="A" />';
  const old = await fileOf(vistrail, {}, '1.0.0');
  const { history } = await openFile(old);
  const [, one, two] = history.versions;
  assert.deepEqual([one.label, one.note], ['A', 'old']);
  history.go(one);
  const three = history.change('Empty', { modules: [], connections: [] });
  history.annotate(one, { label: 'B', isNamed: true, note: 'new' });
  history.annotate(two, { hidden: true });
  history.annotate(three, { hidden: true });
  const { file, problems } = await saveOriginal(old, history);
  assert.deepEqual(problems, []);
  assert.doesNotMatch(await textIn(file), /actionAnnotation|"old"|name="A"/);
  const again = (await openFile(file)).history;
  assert.deepEqual(
    again.versions.map(({ label, note, annotations }) => [label, note, annotations.hidden]),
    history.versions.map(({ label, note, annotations }) => [label, note, annotations.hidden]),
  );
});

test('what the original VisTrails cannot have is reported', async () => {
  const old = await fileOf(action(1, 0, module(0, 'String')));
  const { history } = await openFile(old);
  const state = structuredClone(history.state);
  state.modules[0].parameters.value = 'é日';
  state.modules.push({ name: 'new', type: 'birds.count/1', parameters: {}, position: { x: 0, y: 0 } });
  history.change('Change', state);
  const { file, problems } = await saveOriginal(old, history);
  assert.deepEqual(problems, [
    'The file has no module birds.count/1, so VisTrails may not know it',
    'VisTrails can only read plain letters outside of notes, so others are replaced',
  ]);
  const [string, added] = (await openFile(file)).history.versions.at(-1).state.modules;
  assert.deepEqual([string.parameters.value, added.type], ['e?', 'birds.count/1']);
  await assert.rejects(saveOriginal(new Blob(['{}']), history), /not a .vt file/);
  const ours = new ZipWriter();
  await ours.add('history.json', new TextEncoder().encode('{}'));
  await assert.rejects(saveOriginal(ours.finish(), history), /not from the original VisTrails/);
});

/**
 * @module VisFlowPage
 * VisFlow with VisTrails 3: its subset flow and its linked charts, with the editor and the version tree from here.
 */
import { startApp } from '@vistrails/app';
import { trace } from '@vistrails/dataflow';
import { PipelineEditor } from '@vistrails/editor';
import airports from './data/airports.csv?raw';
import cars from './data/cars.csv?raw';
import countries from './data/countries.csv?raw';
import flights from './data/flights.csv?raw';
import { createCodeField, showRows } from './code-field.js';
import { drawHistogram, drawParallel, drawScatterplot, drawTable } from './charts.js';
import { drawPlayer, drawReservoir, followControls } from './controls.js';
import { drawn } from './drawing.js';
import { createVisFlow, examples } from './examples.mjs';
import { drawHeatmap, drawLines, drawNetwork } from './more-charts.js';
import { runInSandbox } from './sandbox.js';
import { followSelections, markRows } from './selecting.js';
import { recall, remember } from './subset.mjs';

const visflow = createVisFlow(runInSandbox);
const text = { airports, cars, countries, flights };

const byId = (id) => document.getElementById(id);
const say = (message) => (document.querySelector('output').textContent = message);

let app;
/** The chart that someone selected in last. */
let latest;

const charts = () => app.pipeline.modules.filter(({ name }) => app.elementOf(name)).map(({ name }) => name);
const chartWith = (element) => charts().find((name) => app.elementOf(name) === element);

/** Make a version of every change, as VisFlow has an event for each. Otherwise, people accept what they want to keep. */
function keepSteps() {
  const { session } = app;
  if (byId('keep').checked && session.isPreview && !session.isDraft && !session.isAdjusting) session.accept();
}

/** Say which rows of the sources are behind the last selection, and outline them in every chart. VisFlow cannot do this
 * behind a module that makes a new table. */
async function showOrigins() {
  const { pipeline, engine, session } = app;
  if (session.isAdjusting) return;
  const elements = charts().map((name) => app.elementOf(name));
  const { rows = [] } = pipeline.find(latest)?.parameters ?? {};
  const selection = pipeline.output(`${latest}.selection`);
  if (!rows.length || !engine.steps.has(selection.step)) {
    markRows(elements);
    return say('');
  }
  const { rows: found, table } = await engine.value(selection);
  const origins = await trace(engine, selection, 'rows', found.keys());
  const count = (number) => `${number} ${number === 1 ? 'row' : 'rows'}`;
  const nameOf = ({ step, output }) =>
    pipeline.modules.find(({ name }) => pipeline.signatures.get(name) === step && pipeline.typeOf(name).outputs[output])
      ?.name;
  const sources = [];
  for (const { ref, elements: rows, isSource } of origins) {
    if (!isSource || !rows.length) continue;
    const { table: from } = await engine.value(ref);
    // In its own table, the selection can be seen already.
    if (from.id !== table.id) sources.push({ id: from.id, rows, text: `${count(rows.length)} of ${nameOf(ref)}` });
  }
  if (app.pipeline !== pipeline) return;
  markRows(elements, new Map(sources.map(({ id, rows }) => [id, rows])));
  const selected = `${count(found.length)} selected`;
  if (!sources.length) return say(selected);
  say(`${selected}, made from ${sources.map(({ text }) => text).join(' and ')}, which are outlined`);
}

/** The drawings get positions in the table that is there now. */
const withSelection = (draw) => (element, inputs, parameters, context) => {
  const { table } = inputs.in ?? inputs.nodes;
  return draw(element, inputs, { ...parameters, rows: recall(table, parameters) }, context);
};

/** Autark is large, and only some examples have a map. */
const drawMap = async (...args) => (await import('./map.js')).drawMap(...args);

async function open(file) {
  app = await startApp({
    pipeline: examples[byId('example').value](visflow, text),
    viewTypes: {
      'visflow.scatterplot': withSelection(drawScatterplot),
      'visflow.histogram': withSelection(drawHistogram),
      'visflow.parallel': withSelection(drawParallel),
      'visflow.table': withSelection(drawTable),
      'visflow.heatmap': withSelection(drawHeatmap),
      'visflow.lines': withSelection(drawLines),
      'visflow.network': withSelection(drawNetwork),
      'visflow.map': withSelection(drawMap),
      'visflow.player': drawPlayer,
      'visflow.reservoir': drawReservoir,
    },
    isEditable: true,
    saved: file,
    failed(error) {
      console.error(error);
      say(error.message);
    },
  });
  latest = undefined;
  let timer;
  app.subscribe(() => {
    clearTimeout(timer);
    // After everything that belongs to this change, such as its record.
    timer = setTimeout(() => {
      keepSteps();
      if (latest) showOrigins().catch(({ message }) => say(message));
    });
  });
  byId('versions').replaceChildren(app.panel.element);
  byId('comparison').replaceChildren(app.comparison);
  byId('editor').replaceChildren(new PipelineEditor(app, { createCodeField, showValue: showRows }).element);
}

followSelections(
  byId('editor'),
  (element, rows) => {
    latest = chartWith(element);
    const { table } = drawn.get(element).subset;
    const now = remember(table, rows);
    const { rows: before = [], table: from = '' } = app.pipeline.find(latest).parameters;
    if (JSON.stringify(now) !== JSON.stringify({ rows: before, table: from })) app.adjust(latest, now);
  },
  () => void app.commit(),
);

// A comparison is only for looking. What people drag over is outlined on both sides.
followSelections(
  byId('comparison'),
  (element, rows) => {
    const { id } = drawn.get(element).subset.table;
    markRows(byId('comparison').querySelectorAll('.chart'), new Map([[id, rows]]));
  },
  () => {},
);

followControls(byId('editor'), () => app, chartWith);

byId('keep').onchange = keepSteps;
byId('dashboard').onchange = ({ target }) => document.body.classList.toggle('dashboard', target.checked);
byId('save').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([app.save()], { type: 'application/json' }));
  link.download = 'visflow.vt.json';
  link.click();
  URL.revokeObjectURL(link.href);
  const { isPreview, isDraft } = app.session;
  say(isPreview || isDraft ? 'Saved, without the last change, because nobody accepted it yet' : 'Saved');
};
byId('open').onclick = () => byId('file').click();
byId('file').onchange = async ({ target }) => {
  const [file] = target.files;
  target.value = '';
  if (file) await open(file).catch(({ message }) => say(`${file.name} could not be opened. ${message}`));
};

byId('example').onchange = async ({ target }) => {
  const isUsed = app.session.history.versions.length > 1 || app.session.isPreview;
  if (isUsed && !confirm('Open the example without saving your work?')) {
    target.value = shownExample;
    return;
  }
  location.hash = target.value;
};
addEventListener('hashchange', () => location.reload());

const shownExample = Object.hasOwn(examples, location.hash.slice(1)) ? location.hash.slice(1) : 'cars';
byId('example').value = shownExample;
await open();

/**
 * @module VisFlowPage
 * VisFlow with vistrails-js: its subset flow and its linked charts, with the editor and the version tree from here.
 */
import { startApp } from '@vistrails/app';
import { trace } from '@vistrails/dataflow';
import { PipelineEditor } from '@vistrails/editor';
import airports from './data/airports.csv?raw';
import cars from './data/cars.csv?raw';
import countries from './data/countries.csv?raw';
import flights from './data/flights.csv?raw';
import { drawHistogram, drawParallel, drawScatterplot, drawTable } from './charts.js';
import { drawPlayer, drawReservoir, followControls } from './controls.js';
import { createVisFlow, examples } from './examples.mjs';
import { drawHeatmap, drawLines, drawNetwork } from './more-charts.js';
import { runInSandbox } from './sandbox.js';
import { followSelections, markRows } from './selecting.js';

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
  if (app.pipeline !== pipeline) return;
  const sources = origins.filter(({ isSource, elements }) => isSource && elements.length);
  const count = (number) => `${number} ${number === 1 ? 'row' : 'rows'}`;
  if (!sources.length) return say(count(found.length));
  const tables = await Promise.all(sources.map(async ({ ref }) => (await engine.value(ref)).table.id));
  if (tables.includes(table.id)) {
    markRows(elements);
    return say(`${count(found.length)} selected`);
  }
  markRows(elements, new Map(sources.map(({ elements: rows }, i) => [tables[i], rows])));
  const made = sources.map(({ elements: rows }) => count(rows.length)).join(' and ');
  say(`${count(found.length)} selected, made from ${made}, which are outlined`);
}

/** Autark is large, and only some examples have a map. */
const drawMap = async (...args) => (await import('./map.js')).drawMap(...args);

async function open(file) {
  app = await startApp({
    pipeline: examples[byId('example').value](visflow, text),
    viewTypes: {
      'visflow.scatterplot': drawScatterplot,
      'visflow.histogram': drawHistogram,
      'visflow.parallel': drawParallel,
      'visflow.table': drawTable,
      'visflow.heatmap': drawHeatmap,
      'visflow.lines': drawLines,
      'visflow.network': drawNetwork,
      'visflow.map': drawMap,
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
  byId('editor').replaceChildren(new PipelineEditor(app).element);
}

followSelections(
  document.body,
  (element, rows) => {
    latest = chartWith(element);
    const { rows: before = [] } = app.pipeline.find(latest).parameters;
    if (JSON.stringify(rows) !== JSON.stringify(before)) app.adjust(latest, { rows });
  },
  () => void app.commit(),
);

followControls(document.body, () => app, chartWith);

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

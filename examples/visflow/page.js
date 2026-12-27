/**
 * @module VisFlowPage
 * VisFlow with vistrails-js: its subset flow and its linked charts, with the editor and the version tree from here.
 */
import { startApp } from '@vistrails/app';
import { trace } from '@vistrails/dataflow';
import { PipelineEditor } from '@vistrails/editor';
import cars from './cars.csv?raw';
import { drawHistogram, drawParallel, drawScatterplot, drawTable, followSelections, markRows } from './charts.js';
import { createExample } from './subsets.mjs';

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
  const [source] = origins.filter(({ isSource }) => isSource);
  const count = (number) => `${number} ${number === 1 ? 'row' : 'rows'}`;
  if (!source) return say(count(found.length));
  const { table: from } = await engine.value(source.ref);
  const isSame = from.id === table.id;
  markRows(elements, isSame ? undefined : from.id, source.elements);
  say(
    isSame
      ? `${count(found.length)} selected`
      : `${count(found.length)} selected, made from ${count(source.elements.length)}, which are outlined`,
  );
}

async function open(file) {
  app = await startApp({
    pipeline: createExample(cars),
    viewTypes: {
      'visflow.scatterplot': drawScatterplot,
      'visflow.histogram': drawHistogram,
      'visflow.parallel': drawParallel,
      'visflow.table': drawTable,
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

await open();

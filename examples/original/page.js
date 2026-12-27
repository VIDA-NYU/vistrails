/**
 * @module OriginalPage
 * Opens files of the original VisTrails. In the window of `python/shell`, it also runs them, with the old engine.
 */
import { startApp } from '@vistrails/app';
import { isOriginal, Pipeline, saveOriginal } from '@vistrails/dataflow';
import { PipelineEditor } from '@vistrails/editor';
import { OriginalRun } from './run.js';

const WARNING =
  'This runs the Python code in the file on your computer. It can read, change and delete your files. ' +
  'Only go on if you trust the person who made it.';

const byId = (id) => document.getElementById(id);
const say = (message) => (document.querySelector('output').textContent = message);
/** In a browser, there is no Python. */
const shell = () => window.pywebview?.api;

let app;
let editor;
let original;
let run;
/** The user said that the code in the file can run. */
let isTrusted = false;

function create(tag, properties, ...children) {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
}

function drawCell({ module, url }) {
  // Pages of old workflows can have scripts, which must not get to this page.
  const isPicture = /\.(png|jpe?g|gif|svg|bmp)$/i.test(url);
  const content = isPicture ? create('img', { src: url, alt: module }) : create('iframe', { title: module, src: url });
  if (!isPicture) content.setAttribute('sandbox', '');
  return create('figure', {}, create('figcaption', { textContent: module }), content);
}

function drawResults() {
  const { cells, text, error, failures } = run ?? { cells: [], text: '', failures: [] };
  const problems = [...(error ? [error] : []), ...failures.map(({ title, error }) => `${title}: ${error}`)];
  const parts = [
    ...problems.map((problem) => create('pre', { className: 'failed', textContent: problem })),
    ...cells.map(drawCell),
    ...(text ? [create('figure', {}, create('figcaption', { textContent: 'Printed' }), create('pre', {}, text))] : []),
  ];
  byId('results').replaceChildren(...parts);
  byId('results').hidden = !parts.length;
}

function update() {
  const isRunning = !!run?.isRunning;
  byId('save').disabled = !app;
  byId('run').disabled = !app || !shell() || isRunning;
  byId('run').title = shell() ? '' : 'Only the VisTrails window of python/shell can run this file, not a browser';
  byId('stop').hidden = !isRunning;
  // What another version did says nothing about this one.
  const isShown = run && app.session.current.id === run.version.id && !app.session.isDraft;
  editor?.mark(isShown ? run.marks : new Map());
}

/** If the file cannot be opened, everything stays. */
async function open(file) {
  if (!(await isOriginal(file))) throw Error('It is not from the original VisTrails');
  const opened = await startApp({
    pipeline: new Pipeline([], { modules: [], connections: [] }),
    isEditable: true,
    saved: file,
    failed: ({ message }) => say(message),
  });
  if (run?.isRunning) await shell().stop();
  [app, original, run, isTrusted] = [opened, file, undefined, false];
  editor = new PipelineEditor(app);
  byId('editor').replaceChildren(editor.element);
  byId('versions').replaceChildren(app.panel.element);
  app.panel.setOpen(true);
  app.subscribe(update);
  update();
  drawResults();
}

async function toBase64(blob) {
  const reader = new FileReader();
  await new Promise((resolve, reject) => {
    reader.onload = resolve;
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return reader.result.slice(reader.result.indexOf(',') + 1);
}

/** Run the current version. The shell gets a file that has it, because the engine only knows files. */
async function start() {
  const { session } = app;
  if (session.isDraft || session.isPreview) return say('Accept or reject the last change first');
  if (!isTrusted && !confirm(WARNING)) return;
  isTrusted = true;
  const version = session.current;
  const { file, places } = await saveOriginal(original, session.history);
  const place = places.get(version.id);
  run = new OriginalRun(version, place);
  say('Running');
  update();
  drawResults();
  await shell().run(await toBase64(file), place.number);
}

function finish() {
  run.record(app.session.history);
  const { error, failures } = run;
  if (error) say(`It could not run. ${error.trim().split('\n').at(-1)}`);
  else say(failures.length ? `${failures.length} of ${run.modules.size} modules failed` : 'Done');
}

/** The shell calls this for each event of the engine. */
window.vistrailsReceive = (event) => {
  if (!run?.isRunning) return;
  run.receive(event);
  if (!run.isRunning) finish();
  update();
  if (event.event !== 'module') drawResults();
};

const report = (action, failed) => async () => {
  try {
    await action();
  } catch (error) {
    say(`${failed}. ${error.message}`);
  }
};

byId('open').onclick = () => byId('file').click();
byId('file').onchange = async ({ target }) => {
  const [file] = target.files;
  // The same file can be chosen again.
  target.value = '';
  if (!file) return;
  await report(async () => {
    await open(file);
    say(`Opened ${file.name}`);
  }, `${file.name} could not be opened`)();
};
byId('run').onclick = report(async () => {
  try {
    await start();
  } catch (error) {
    if (run?.isRunning) window.vistrailsReceive({ event: 'end', ok: false, error: error.message });
    else throw error;
  }
}, 'It could not run');
byId('stop').onclick = report(() => shell().stop(), 'It could not be stopped');
byId('save').onclick = report(async () => {
  const { file, problems } = await saveOriginal(original, app.session.history);
  if (shell()) {
    if (!(await shell().save(await toBase64(file), original.name))) return;
  } else {
    const link = create('a', { href: URL.createObjectURL(file), download: original.name });
    link.click();
    URL.revokeObjectURL(link.href);
  }
  say([`Saved ${original.name}`, ...problems].join('. '));
}, 'The file could not be saved');

// The window of the shell can be ready before or after this.
window.addEventListener('pywebviewready', update);
update();

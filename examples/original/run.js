/**
 * @module OriginalRun
 * Follows a run of the original VisTrails in another program: what each module does, and what it shows.
 *
 * The program sends events, which `python/engine` describes. It knows modules by their numbers in the file.
 */
import { recordLog } from '@vistrails/dataflow';

/** The last line of an error of Python says what happened. */
const lastLine = (text) => text.trim().split('\n').at(-1);

export class OriginalRun {
  /** The names of the modules, by their numbers. */
  modules;
  /** What the editor shows, by module. */
  marks;
  /** What cells show, as `{ module, url }`. */
  cells = [];
  /** What the workflow printed. */
  text = '';
  /** Why it could not run at all, or why nothing is known about a failure. */
  error;
  isRunning = true;
  version;
  log = new Map();

  /** @param place - Of the version, from `saveOriginal`. */
  constructor(version, { modules }) {
    this.version = version;
    this.modules = modules;
    this.marks = new Map([...modules.values()].map((name) => [name, { status: 'waiting' }]));
  }

  receive(event) {
    if (event.event === 'module') this.follow(event);
    else if (event.event === 'cell') this.cells.push({ module: this.modules.get(event.module), url: event.url });
    else if (event.event === 'text') this.text += event.text;
    else if (event.event === 'end') this.finish(event.error);
  }

  follow({ module, status, time, progress, error }) {
    const name = this.modules.get(module);
    // It is inside a group, which has events of its own.
    if (!name) return;
    const at = new Date(1000 * time).toISOString();
    const entry = this.log.get(name) ?? { module: name, title: name.replace(/ \d+$/, '') };
    this.log.set(name, entry);
    if (status === 'running') {
      entry.start ??= at;
      const text = progress ? `${Math.round(100 * progress)}%` : 'Running';
      this.marks.set(name, { status, text });
    } else if (status === 'reused') {
      entry.isReused = true;
      this.marks.set(name, { status: 'done' });
    } else {
      // The engine repeats at the end what it said before.
      entry.end ??= at;
      if (status === 'failed') entry.error = error;
      this.marks.set(name, status === 'failed' ? { status, text: lastLine(error) } : { status });
    }
  }

  finish(error) {
    this.isRunning = false;
    this.error = error;
    // Modules that never started look as they did before.
    for (const [name, { status }] of this.marks)
      if (status === 'waiting' || status === 'running') this.marks.delete(name);
  }

  get failures() {
    return [...this.log.values()].filter(({ error }) => error !== undefined);
  }

  /** Add it to the log of the history. */
  record(history) {
    const log = [...this.log.values()];
    if (log.length) recordLog(history, this.version, log);
  }
}

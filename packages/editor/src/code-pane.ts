/**
 * @module CodePane
 * A wide place below the canvas to write code, so that the views stay visible. The code runs with the button, with
 * Ctrl+Enter, or when someone leaves the pane, and not for every key.
 */
import type { App } from '@vistrails/app';
import { uniqueTitle } from '@vistrails/provenance-view';
import { create, followPointer } from './elements.ts';
import { ValuePreview, type ShowValue } from './value-preview.ts';

/** Where people write. An app can give one that knows its language, such as CodeMirror. */
export interface CodeField {
  readonly element: HTMLElement;
  /** Setting it is not a change by the user. */
  value: string;
  focus(): void;
}

/** @param changed - Call this when the user changes the text. */
export type CreateCodeField = (changed: () => void) => CodeField;

export interface CodePaneOptions {
  createCodeField?: CreateCodeField;
  /** Without this, the pane has only the code. */
  showValue?: ShowValue;
  /** Called when the user closes it. */
  closed?: () => void;
}

interface Place {
  module: string;
  parameter: string;
}

const MIN_HEIGHT = 110;
/** What stays of the canvas. */
const MIN_CANVAS = 120;
const IS_MAC = /mac/i.test(navigator.platform);

const createPlainField: CreateCodeField = (changed) => {
  const element = create('textarea', { spellcheck: false, ariaLabel: 'Code', oninput: changed });
  return {
    element,
    get value() {
      return element.value;
    },
    set value(text) {
      element.value = text;
    },
    focus: () => element.focus(),
  };
};

export class CodePane {
  readonly element = create('section', { className: 'vt-code-pane', hidden: true, ariaLabel: 'Code' });
  private readonly app: App;
  private readonly closed: () => void;
  private readonly field: CodeField;
  private readonly preview: ValuePreview | undefined;
  private readonly title = create('b');
  private readonly state = create('span', { className: 'vt-code-state', role: 'status' });
  private readonly problem = create('p', { className: 'vt-code-problem', role: 'status' });
  private place: Place | undefined;
  /** The text in the pipeline, as far as this knows. */
  private known = '';

  constructor(app: App, { createCodeField = createPlainField, showValue, closed = () => {} }: CodePaneOptions = {}) {
    this.app = app;
    this.closed = closed;
    this.field = createCodeField(() => this.update());
    this.preview = showValue && new ValuePreview(app, showValue);
    const run = create('button', { type: 'button', onclick: () => this.run() }, 'Run');
    run.title = `${IS_MAC ? '⌘' : 'Ctrl+'}Enter`;
    const close = create('button', { type: 'button', ariaLabel: 'Close', title: 'Close', onclick: () => this.close() });
    close.textContent = '×';
    const bar = create('div', { className: 'vt-code-bar' }, this.title, this.state, run, close);
    bar.addEventListener('pointerdown', (event) => this.resize(bar, event));
    const field = create('div', { className: 'vt-code-field' }, this.field.element);
    const columns = create(
      'div',
      { className: 'vt-code-columns' },
      field,
      ...(this.preview ? [this.preview.element] : []),
    );
    this.element.append(bar, this.problem, columns);
    // Before the field gets the key, because Enter means something there.
    this.element.addEventListener('keydown', (event) => this.handleKey(event), { capture: true });
    this.element.addEventListener('focusout', ({ relatedTarget }) => {
      const isInside = relatedTarget instanceof Node && this.element.contains(relatedTarget);
      // Another window can have the code that someone copies from.
      if (!isInside && document.hasFocus()) this.apply();
    });
  }

  get isOpen(): boolean {
    return !this.element.hidden;
  }

  open(module: string, parameter: string): void {
    const { place } = this;
    if (place?.module !== module || place.parameter !== parameter) {
      this.apply();
      this.place = { module, parameter };
      this.known = this.textInPipeline() ?? '';
      this.field.value = this.known;
    }
    this.element.hidden = false;
    this.update();
  }

  focus(): void {
    this.field.focus();
  }

  close(): void {
    this.apply();
    this.leave();
    this.closed();
  }

  /** Follow the pipeline, which can be another version by now. What someone is typing stays. */
  update(): void {
    const { app, place } = this;
    if (!place) return;
    const text = this.textInPipeline();
    if (text === undefined) return this.leave();
    if (text !== this.known) {
      if (!this.isChanged) this.field.value = text;
      this.known = text;
    }
    this.preview?.update(place.module);
    const failure = this.isChanged ? undefined : app.failureOf(place.module);
    this.problem.textContent = failure ?? '';
    this.problem.hidden = !failure;
    this.title.textContent = uniqueTitle(app.pipeline, place.module);
    if (this.isChanged) this.state.textContent = 'Not run yet';
    else this.state.textContent = app.runner.isRunning ? 'Running…' : '';
  }

  private get isChanged(): boolean {
    return this.field.value !== this.known;
  }

  /** Undefined if the module is gone. */
  private textInPipeline(): string | undefined {
    const { module, parameter } = this.place!;
    const { pipeline } = this.app;
    const found = pipeline.find(module);
    if (!found) return undefined;
    const own = (found.parameters as Record<string, unknown>)[parameter];
    return String(own ?? pipeline.typeOf(module).parameters?.[parameter]?.default ?? '');
  }

  /** Make a change of what someone typed. */
  private apply(): void {
    if (this.place && this.isChanged) this.run(false);
  }

  /** @param isAsked - Also run it if it is slow. */
  private run(isAsked = true): void {
    const { app, place } = this;
    if (!place || this.textInPipeline() === undefined) return;
    this.known = this.field.value;
    const parameters = { ...app.pipeline.find(place.module)!.parameters, [place.parameter]: this.known };
    const done = app.runner.edit(app.pipeline.configure(place.module, parameters), { isAsked });
    this.update();
    void done.finally(() => this.update());
  }

  private leave(): void {
    this.place = undefined;
    this.element.hidden = true;
  }

  private handleKey(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    event.stopPropagation();
    this.run();
  }

  private resize(bar: HTMLElement, event: PointerEvent): void {
    if ((event.target as Element).closest('button') || event.button !== 0) return;
    const { element } = this;
    const { bottom } = element.getBoundingClientRect();
    const most = element.parentElement!.clientHeight - MIN_CANVAS;
    // Otherwise, the field would lose the focus.
    event.preventDefault();
    followPointer(bar, event, {
      move: ({ clientY }) => {
        element.style.height = `${Math.max(MIN_HEIGHT, Math.min(most, bottom - clientY))}px`;
      },
      end: () => {},
    });
  }
}

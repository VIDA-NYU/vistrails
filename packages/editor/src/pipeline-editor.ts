/**
 * @module PipelineEditor
 * Lets people build the pipeline of an app: a list of modules, the canvas, and a form for the selected module.
 *
 * It only edits the pipeline. The app runs it, draws its views and keeps its versions, so start the app with
 * `isEditable`, and with `viewTypes` for the views that people can add.
 */
import type { App } from '@vistrails/app';
import type { Available, ModuleType, Pipeline } from '@vistrails/dataflow';
import { Canvas } from './canvas.ts';
import { CodePane, type CreateCodeField } from './code-pane.ts';
import { Commands } from './commands.ts';
import { nameFor } from './connections.ts';
import { EditHistory } from './edit-history.ts';
import { create } from './elements.ts';
import { Inspector } from './inspector.ts';
import { ModuleList } from './module-list.ts';
import type { Mark } from './node-view.ts';
import type { ShowValue } from './value-preview.ts';
import { selectionOf } from './selection.ts';

/** How long a message stays, in milliseconds. */
const MESSAGE_TIME = 5000;
const ZOOM_STEP = 1.25;

export interface EditorOptions {
  /** The packages and module types in the list. By default, all that the pipeline can use. */
  available?: readonly Available[];
  /** Where people write code. By default, this is a plain text field. */
  createCodeField?: CreateCodeField;
  /** Draws the inputs and the result of a module next to its code. By default, there is only the code. */
  showValue?: ShowValue;
}

export class PipelineEditor {
  readonly element: HTMLElement;
  /** Undo for single edits. The versions of the app have their own. */
  readonly history: EditHistory;
  private readonly app: App;
  private readonly canvas: Canvas;
  private readonly commands: Commands;
  private readonly inspector: Inspector;
  private readonly code: CodePane;
  private readonly list: ModuleList;
  private readonly message = create('p', { className: 'vt-message', role: 'status', hidden: true });
  private readonly undo = create('button', { type: 'button', onclick: () => this.travel('undo') }, 'Undo');
  private readonly redo = create('button', { type: 'button', onclick: () => this.travel('redo') }, 'Redo');
  private messageTimer: ReturnType<typeof setTimeout> | undefined;
  private frame = 0;

  constructor(app: App, { available = app.pipeline.available, createCodeField, showValue }: EditorOptions = {}) {
    this.app = app;
    this.history = new EditHistory(app);
    const edit = (pipeline: Pipeline) => this.edit(pipeline);
    this.canvas = new Canvas(app, {
      edit,
      selected: () => this.followSelection(),
      tell: (message) => this.tell(message),
      toggle: (group) => this.commands.toggle(group),
      group: (names) => this.commands.group(names),
      ungroup: (names) => this.commands.ungroup(names),
      remove: (names) => this.commands.remove(names),
    });
    this.commands = new Commands(app, this.canvas, edit, (message) => this.tell(message));
    this.canvas.element.tabIndex = -1;
    this.inspector = new Inspector(app, edit, this.commands, (module, parameter) => this.editCode(module, parameter));
    this.code = new CodePane(app, { createCodeField, showValue, closed: () => this.canvas.element.focus() });
    this.canvas.element.addEventListener('dblclick', () => {
      // The canvas gets the event, because it follows the pointer. The first click has selected the module.
      const { names } = this.canvas.selection;
      if (names.size === 1) this.editCode([...names][0]);
    });
    this.list = new ModuleList(available, { add: (type, point) => this.add(type, point) });
    const stage = create('div', { className: 'vt-stage' }, this.canvas.element, this.createTools(), this.message);
    const middle = create('div', { className: 'vt-middle' }, stage, this.code.element);
    const columns = create('div', { className: 'vt-columns' }, this.list.element, middle, this.inspector.element);
    this.element = create('div', { className: 'vt-editor' }, columns);
    this.element.addEventListener('keydown', (event) => this.handleKey(event));
    for (const type of ['copy', 'cut', 'paste'] as const)
      this.element.addEventListener(type, (event) => this.handleClipboard(event));
    app.subscribe(() => this.schedule());
    this.showFirst();
  }

  /** Show the whole pipeline. */
  fit(): void {
    this.canvas.fit();
  }

  /** Show what another program does with the modules, for example with those of the original VisTrails. This takes the place
   * of what was shown before, and stays until the next call.
   * @param marks - By module. Others look as usual. */
  mark(marks: ReadonlyMap<string, Mark>): void {
    this.canvas.scene.marks = marks;
    this.schedule();
  }

  private createTools(): HTMLElement {
    const button = (text: string, label: string, onclick: () => void) =>
      create('button', { type: 'button', title: label, ariaLabel: label, onclick }, text);
    const { canvas } = this;
    return create(
      'div',
      { className: 'vt-tools' },
      this.undo,
      this.redo,
      button('Arrange', 'Lay out all modules again', () => {
        canvas.arrange();
        this.schedule(() => canvas.fit());
      }),
      button('Fit', 'Show everything', () => canvas.fit()),
      button('−', 'Zoom out', () => canvas.viewport.zoomBy(1 / ZOOM_STEP)),
      button('+', 'Zoom in', () => canvas.viewport.zoomBy(ZOOM_STEP)),
    );
  }

  /** Sizes are only known on the page, so wait for that. */
  private showFirst(): void {
    const observer = new ResizeObserver(() => {
      if (!this.canvas.element.clientWidth) return;
      observer.disconnect();
      this.update();
      this.canvas.fit();
    });
    observer.observe(this.canvas.element);
  }

  private schedule(next?: () => void): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      this.update();
      next?.();
    });
  }

  private update(): void {
    this.canvas.update();
    this.list.update(this.app.pipeline.types);
    this.inspector.update(this.canvas.selection.names);
    this.code.update();
    this.undo.disabled = !this.history.canUndo;
    this.redo.disabled = !this.history.canRedo;
  }

  private followSelection(): void {
    const { names } = this.canvas.selection;
    this.inspector.update(names);
    // Other modules leave the pane as it is, so that people can look at what the code gets.
    const [first] = names;
    if (this.code.isOpen && names.size === 1 && this.codeOf(first)) this.code.open(first, this.codeOf(first)!);
  }

  /** The parameter of a module that has its code. */
  private codeOf(module: string): string | undefined {
    const { pipeline } = this.app;
    if (!pipeline.find(module)) return undefined;
    const parameters = Object.entries(pipeline.typeOf(module).parameters ?? {});
    return parameters.find(([, { kind, isHidden }]) => kind === 'code' && !isHidden)?.[0];
  }

  private editCode(module: string, parameter = this.codeOf(module)): void {
    if (!parameter) return;
    this.code.open(module, parameter);
    this.canvas.show(module);
    this.code.focus();
  }

  /** Make an edit. Everything keeps its place, also what was laid out automatically. */
  private edit(pipeline: Pipeline): void {
    const { pipeline: before } = this.app;
    const moved = new Set(pipeline.changesFrom(before).moved);
    const places = [...this.canvas.scene.positions].filter(([name]) => !moved.has(name) && pipeline.find(name));
    void this.app.edit(pipeline.place(new Map(places)));
    // The button that removes a module goes with it.
    if (pipeline.modules.length < before.modules.length) this.canvas.element.focus();
  }

  /** The button can become disabled, and would then lose the focus, and with it the next key. */
  private travel(direction: 'undo' | 'redo'): void {
    this.history[direction]();
    this.canvas.element.focus();
  }

  private add(type: ModuleType, point?: { x: number; y: number }): void {
    const { pipeline } = this.app;
    const { element, viewport } = this.canvas;
    if (point && !element.contains(document.elementFromPoint(point.x, point.y))) return;
    const name = nameFor(pipeline, type);
    const dropped = point && viewport.toSheet({ clientX: point.x, clientY: point.y });
    const position = dropped
      ? { x: Math.round(dropped.x), y: Math.round(dropped.y) }
      : this.canvas.scene.freePlace(viewport.center);
    this.edit(pipeline.add(name, type).place(new Map([[name, position]])));
    this.canvas.select(selectionOf(name));
    this.canvas.show(name);
  }

  private tell(message: string): void {
    this.message.textContent = message;
    this.message.hidden = false;
    clearTimeout(this.messageTimer);
    this.messageTimer = setTimeout(() => (this.message.hidden = true), MESSAGE_TIME);
  }

  private handleKey(event: KeyboardEvent): void {
    if (!(event.ctrlKey || event.metaKey) || isText(event)) return;
    const key = event.key.toLowerCase();
    if (key === 'y' || (key === 'z' && event.shiftKey)) this.history.redo();
    else if (key === 'z') this.history.undo();
    else return;
    event.preventDefault();
  }

  private handleClipboard(event: ClipboardEvent): void {
    const { names } = this.canvas.selection;
    const { clipboardData, type } = event;
    if (isText(event) || !clipboardData) return;
    if (type === 'paste') {
      if (!this.commands.insert(clipboardData.getData('text/plain'))) return;
    } else {
      // Someone can also copy text, such as a cell of a table.
      if (!names.size || !getSelection()?.isCollapsed) return;
      clipboardData.setData('text/plain', this.commands.textOf(names));
      if (type === 'cut') this.commands.remove([...names]);
    }
    event.preventDefault();
  }
}

/** Whether the user is writing, so that keys mean something else. */
function isText({ target }: Event): boolean {
  const element = target as Element;
  if (element.closest('.vt-code-pane')) return true;
  return element.matches('input:not([type=range], [type=color], [type=checkbox]), textarea');
}

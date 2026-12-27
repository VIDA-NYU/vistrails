/**
 * @module SideBySide
 * Draws the views of two versions next to each other, in elements of its own. The app keeps showing the current version.
 */
import type { Pipeline } from '@vistrails/dataflow';
import type { ComparedSide } from '@vistrails/provenance-view';
import type { AppEngine } from './app.ts';
import { loadView, type DrawElement } from './view-drawer.ts';

type Pair = readonly [ComparedSide, ComparedSide];

/** What a view gets, or why it cannot be drawn. */
type Loaded = Awaited<ReturnType<typeof loadView>> | { problem: string };

export class SideBySide {
  /** Hidden while nobody compares. */
  readonly element = create('div', 'pv-beside');
  private readonly engine: AppEngine;
  private readonly viewTypes: Record<string, DrawElement>;
  /** What to draw in, by side, view and type. They stay, because a view can take long to start. */
  private readonly elements = new Map<string, HTMLElement>();
  private wanted: Pair | undefined;
  /** Drawings wait for each other, so that an old one never ends up over a newer one. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(engine: AppEngine, viewTypes: Record<string, DrawElement>) {
    this.engine = engine;
    this.viewTypes = viewTypes;
    this.element.hidden = true;
  }

  /** Both sides need results. This does nothing if the app did not put the element on the page.
   * @returns When it is drawn. */
  show(left: ComparedSide, right: ComparedSide): Promise<unknown> {
    if (!this.element.isConnected) return Promise.resolve();
    const pair: Pair = [left, right];
    this.wanted = pair;
    this.queue = this.queue.then(() => (this.wanted === pair ? this.draw(pair) : undefined));
    return this.queue;
  }

  hide(): void {
    this.wanted = undefined;
    this.element.hidden = true;
  }

  private async draw(pair: Pair): Promise<void> {
    const pipelines = pair.map(({ pipeline }) => pipeline.expanded);
    const names = new Set(pipelines.flatMap((pipeline) => this.viewsIn(pipeline)));
    const different = [...names].filter((name) => {
      const [left, right] = pipelines.map((pipeline) => this.contentOf(name, pipeline));
      return left !== right;
    });
    const rows = await Promise.all(different.map((name) => this.load(name, pipelines)));
    // Someone can have ended the comparison by now.
    if (this.wanted !== pair) return;
    const heads = pair.map(({ label }) => create('b', 'pv-beside-head', label));
    const cells = rows.flatMap(({ title, sides }) => [
      create('h3', '', title),
      ...sides.map(({ element, loaded }) =>
        'problem' in loaded ? create('p', '', loaded.problem) : create('div', 'pv-beside-view', element),
      ),
    ]);
    const same = names.size - different.length;
    const notes = same ? [create('small', '', `${same} ${same === 1 ? 'view is' : 'views are'} the same`)] : [];
    this.element.replaceChildren(...heads, ...cells, ...notes);
    // Views can measure their element.
    this.element.hidden = !names.size;
    await Promise.all(rows.map((row) => this.drawRow(row)));
  }

  private async drawRow({ type, sides }: Awaited<ReturnType<SideBySide['load']>>): Promise<void> {
    const drawings = sides.map(async ({ element, loaded }, i) => {
      if ('problem' in loaded) return;
      const other = sides[1 - i].loaded;
      const beside = 'problem' in other ? undefined : other.inputs;
      try {
        await this.viewTypes[type](element, loaded.inputs, loaded.parameters, { beside });
      } catch (error) {
        element.parentElement?.replaceChildren(create('p', '', messageOf(error)));
      }
    });
    await Promise.all(drawings);
  }

  private async load(name: string, pipelines: readonly Pipeline[]) {
    const known = pipelines.filter((pipeline) => pipeline.find(name)).at(-1)!;
    const { name: type, title = type } = known.typeOf(name);
    const sides = await Promise.all(
      pipelines.map(async (pipeline, side) => {
        const key = JSON.stringify([side, name, type]);
        const element = this.elements.get(key) ?? document.createElement('div');
        this.elements.set(key, element);
        return { element, loaded: await this.loadSide(name, type, pipeline) };
      }),
    );
    return { type, title, sides };
  }

  private async loadSide(name: string, type: string, pipeline: Pipeline): Promise<Loaded> {
    if (!pipeline.find(name) || pipeline.typeOf(name).name !== type) return { problem: 'Not in this version' };
    if (!pipeline.signatures.get(name)) return { problem: 'Something is not connected' };
    try {
      return await loadView(this.engine, pipeline, name);
    } catch (error) {
      return { problem: `There is no result to draw. ${messageOf(error)}` };
    }
  }

  private viewsIn(pipeline: Pipeline): string[] {
    const names = pipeline.modules.map(({ name }) => name);
    return names.filter((name) => Object.hasOwn(this.viewTypes, pipeline.typeOf(name).name));
  }

  /** Stands for what a view shows. A step before it can differ and still give the same data. */
  private contentOf(name: string, pipeline: Pipeline): string | undefined {
    if (!pipeline.find(name)) return undefined;
    const sources = Object.entries(pipeline.sourcesOf(name)).map(([port, { module, port: output }]) => {
      const step = pipeline.signatures.get(module);
      return [port, (step && this.engine.steps.get(step)?.outputs[output]?.id) ?? step];
    });
    return JSON.stringify([pipeline.typeOf(name).name, sources, pipeline.parametersOf(name)]);
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

function create(tag: string, className: string, ...content: (Node | string)[]): HTMLElement {
  const element = Object.assign(document.createElement(tag), { className });
  element.append(...content);
  return element;
}

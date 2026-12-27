/**
 * @module DataComparisonView
 * The part of a comparison that is about data. It takes a moment, so the rest does not wait for it, and if something slow
 * has to run first, people decide.
 */
import type { Engine, Pipeline } from '@vistrails/dataflow';
import { createDifference } from './comparison-view.ts';
import { listDataDifferences, slowModulesFor } from './data-differences.ts';
import { create } from './elements.ts';

export interface DataActions {
  /** Has the results. It has to be in the page, and not in a worker. */
  engine: Engine;
  /** Names of the modules whose inputs people see, such as charts. */
  views(pipeline: Pipeline): readonly string[];
}

export class DataComparisonView {
  readonly element = create('div', { className: 'pv-data', hidden: true });
  private readonly actions: DataActions;
  /** What it shows, or is about to show. */
  private shown: string | undefined;

  constructor(actions: DataActions) {
    this.actions = actions;
  }

  /** @param key - Stands for the two pipelines. The same one changes nothing. */
  show(key: string, before: Pipeline, after: Pipeline): void {
    if (key === this.shown) return;
    this.shown = key;
    this.fill();
    const { engine } = this.actions;
    const views = this.actions.views(after);
    const slow = slowModulesFor(engine, before, after, views);
    const compare = () => void this.compare(key, listDataDifferences(engine, before, after, views));
    if (!slow.length) return compare();
    const start = create('button', { type: 'button', onclick: compare }, 'Compare the data');
    this.fill(start, create('small', {}, `This runs ${slow.join(', ')}, which can take long.`));
  }

  hide(): void {
    this.shown = undefined;
    this.fill();
  }

  private async compare(key: string, work: ReturnType<typeof listDataDifferences>): Promise<void> {
    this.fill(create('small', {}, 'Comparing the data…'));
    const content = await work.then(
      (differences) => (differences.length ? [create('ul', {}, ...differences.map(createDifference))] : []),
      (error) => [
        create('small', {}, `The data cannot be compared. ${error instanceof Error ? error.message : error}`),
      ],
    );
    // Someone can have chosen another version by now.
    if (this.shown === key) this.fill(...content);
  }

  private fill(...content: HTMLElement[]): void {
    this.element.hidden = !content.length;
    this.element.replaceChildren(...(content.length ? [create('b', {}, 'Behind what you see'), ...content] : []));
  }
}

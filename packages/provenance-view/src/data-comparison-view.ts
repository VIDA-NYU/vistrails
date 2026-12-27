/**
 * @module DataComparisonView
 * The part of a comparison that is about data. It takes a moment, so the rest does not wait for it, and if something slow
 * has to run first, people decide.
 */
import type { Engine, Pipeline } from '@vistrails/dataflow';
import { createDifference } from './comparison-view.ts';
import { listDataDifferences, slowModulesFor } from './data-differences.ts';
import { create } from './elements.ts';
import type { Version } from './work.ts';

/** A version that someone compares. */
export interface ComparedSide {
  label: string;
  pipeline: Pipeline;
}

export interface DataActions {
  /** Has the results. It has to be in the page, and not in a worker. */
  engine: Engine;
  /** Names of the modules whose inputs people see, such as charts. */
  views(pipeline: Pipeline): readonly string[];
  /** The results of both versions are there, so the app can show them next to each other. */
  show?(left: ComparedSide, right: ComparedSide): void;
  /** Nobody compares them any more, or something slow has to run first. */
  hide?(): void;
}

export class DataComparisonView {
  readonly element = create('div', { className: 'pv-data', hidden: true });
  private readonly actions: DataActions;
  /** What it shows, or is about to show. */
  private shown: string | undefined;

  constructor(actions: DataActions) {
    this.actions = actions;
  }

  /** The same two versions again change nothing. */
  show(before: Version, after: Version, pipelineOf: (version: Version) => Pipeline): void {
    const key = `${before.id} ${after.id}`;
    if (key === this.shown) return;
    this.shown = key;
    this.fill();
    const [left, right] = [before, after].map((version) => ({ label: version.label, pipeline: pipelineOf(version) }));
    const { engine } = this.actions;
    const views = this.actions.views(right.pipeline);
    const slow = slowModulesFor(engine, left.pipeline, right.pipeline, views);
    const compare = () =>
      void this.compare(key, listDataDifferences(engine, left.pipeline, right.pipeline, views), () =>
        this.actions.show?.(left, right),
      );
    if (!slow.length) return compare();
    this.actions.hide?.();
    const start = create('button', { type: 'button', onclick: compare }, 'Compare the data');
    this.fill(start, create('small', {}, `This runs ${slow.join(', ')}, which can take long.`));
  }

  hide(): void {
    if (this.shown === undefined) return;
    this.actions.hide?.();
    this.shown = undefined;
    this.fill();
  }

  private async compare(key: string, work: ReturnType<typeof listDataDifferences>, ready: () => void): Promise<void> {
    this.fill(create('small', {}, 'Comparing the data…'));
    const content = await work.then(
      (differences) => (differences.length ? [create('ul', {}, ...differences.map(createDifference))] : []),
      (error) => [
        create('small', {}, `The data cannot be compared. ${error instanceof Error ? error.message : error}`),
      ],
    );
    // Someone can have chosen another version by now.
    if (this.shown !== key) return;
    this.fill(...content);
    ready();
  }

  private fill(...content: HTMLElement[]): void {
    this.element.hidden = !content.length;
    this.element.replaceChildren(...(content.length ? [create('b', {}, 'Behind what you see'), ...content] : []));
  }
}

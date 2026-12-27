/**
 * @module DataDifferences
 * Says in words what differs in the data that the views of two pipelines show.
 */
import {
  compareData,
  statusOf,
  type DataRef,
  type Engine,
  type Pipeline,
  type SharedSource,
} from '@vistrails/dataflow';
import { uniqueTitle, type Difference } from './differences.ts';

/** An input of a view that has other data in each pipeline. */
interface Pair {
  view: string;
  left: DataRef;
  right: DataRef;
}

/** Titles of the slow modules that have to run before the data can be compared.
 * @param views - Names of the modules whose inputs people see. */
export function slowModulesFor(engine: Engine, before: Pipeline, after: Pipeline, views: readonly string[]): string[] {
  const pairs = pairsIn(before, after, views);
  const missing = (pipeline: Pipeline, refs: DataRef[]) => {
    const { expanded } = pipeline;
    const ends = new Set<string>(refs.map(({ step }) => step));
    const names = expanded.modules.map(({ name }) => name);
    const needed = names
      .filter((name) => ends.has(expanded.signatures.get(name) ?? ''))
      .flatMap((name) => [...expanded.upstream(name)]);
    return needed
      .filter(({ name }) => expanded.typeOf(name).isSlow && !engine.isReady(expanded.signatures.get(name)!))
      .map(({ name }) => uniqueTitle(expanded, name));
  };
  const all = [
    ...missing(
      before,
      pairs.map(({ left }) => left),
    ),
    ...missing(
      after,
      pairs.map(({ right }) => right),
    ),
  ];
  return [...new Set(all)];
}

/** What is behind the views of one pipeline and not of the other. Views with the same answer are together. This runs what
 * has no result yet.
 * @param views - Names of the modules whose inputs people see. Those that only one pipeline has are left out. */
export async function listDataDifferences(
  engine: Engine,
  before: Pipeline,
  after: Pipeline,
  views: readonly string[],
): Promise<Difference[]> {
  const byText = new Map<string, { titles: Set<string>; lines: string[] }>();
  for (const pair of pairsIn(before, after, views)) {
    await Promise.all([runFor(engine, before, pair.left), runFor(engine, after, pair.right)]);
    const lines = await linesFor(engine, after, pair);
    if (!lines.length) continue;
    const text = lines.join('\n');
    const entry = byText.get(text) ?? { titles: new Set(), lines };
    entry.titles.add(uniqueTitle(after.expanded, pair.view));
    byText.set(text, entry);
  }
  return [...byText.values()].map(({ titles, lines }) => ({ title: [...titles].join(', '), kind: 'changed', lines }));
}

function pairsIn({ expanded: before }: Pipeline, { expanded: after }: Pipeline, views: readonly string[]): Pair[] {
  return views.flatMap((view) => {
    if (!before.find(view) || !after.find(view)) return [];
    const [old, now] = [before.sourcesOf(view), after.sourcesOf(view)];
    return Object.entries(now).flatMap(([port, source]) => {
      const [left, right] = [refOf(before, old[port]), refOf(after, source)];
      if (!left || !right || after.typeOf(source.module).isSettings) return [];
      return left.step === right.step && left.output === right.output ? [] : [{ view, left, right }];
    });
  });
}

function refOf(pipeline: Pipeline, source: { module: string; port: string } | undefined): DataRef | undefined {
  const step = source && pipeline.signatures.get(source.module);
  return step ? { step, output: source.port } : undefined;
}

/** Versions from a file, or of another person, can have results that nobody computed here. */
async function runFor(engine: Engine, { expanded }: Pipeline, { step }: DataRef): Promise<void> {
  if (engine.steps.has(step)) return;
  const statuses = statusOf(expanded, engine.steps);
  const target = expanded.modules.find(({ name }) => expanded.signatures.get(name) === step)!.name;
  if (statuses.get(target) === 'outdated') await engine.run(expanded, { targets: [target] });
}

async function linesFor(engine: Engine, pipeline: Pipeline, { left, right }: Pair): Promise<string[]> {
  const [old, now] = [left, right].map(({ step, output }) => engine.steps.get(step)?.outputs[output]);
  if (!old || !now) return ['Without a result, this cannot be compared'];
  const lines: string[] = [];
  let isSame = old.id === now.id;
  for (const set of Object.keys(now.elements)) {
    if (!Object.hasOwn(old.elements, set) || !(old.elements[set] || now.elements[set])) continue;
    const { sources, isComplete } = await compareData(engine, { left, right, set });
    isSame &&= isComplete && sources.every((source) => !source.left.length && !source.right.length);
    for (const source of sources) {
      const of = sources.length > 1 ? ` of ${nameOf(pipeline, source.ref)}` : '';
      lines.push(`${source.set}${of}: ${countsOf(source)}`);
    }
    if (!isComplete)
      lines.push(sources.length ? 'the rest has nothing in common' : 'made from other data, so it cannot be compared');
  }
  // A step before it can differ in something else, such as a selection.
  return isSame ? [] : [...new Set(lines)];
}

function countsOf({ left, right, both }: SharedSource): string {
  if (!left.length && !right.length) return `the same ${both.length} on both sides`;
  const counts = [
    [left, 'only on the left'],
    [right, 'only on the right'],
    [both, 'on both sides'],
  ] as const;
  const parts = counts.filter(([elements]) => elements.length).map(([{ length }, where]) => `${length} ${where}`);
  return parts.join(', ');
}

function nameOf({ expanded }: Pipeline, { step }: DataRef): string {
  const found = expanded.modules.find(({ name }) => expanded.signatures.get(name) === step);
  return found ? uniqueTitle(expanded, found.name) : 'other data';
}

/**
 * @module Compare
 * Says which elements are behind one result and not behind another, such as those of two versions.
 *
 * Elements of two results cannot be compared by their numbers. But two versions mostly start from the same data, so both
 * results are followed back to what they share, and compared there.
 */
import type { Engine } from './engine.ts';
import { lineage, type DataRef } from './provenance.ts';
import { trace, type Origin } from './trace.ts';

/** Data that is behind both results, or could be. The lists have its elements, in ascending order. */
export interface SharedSource {
  ref: DataRef;
  /** Name of the element set. */
  set: string;
  both: number[];
  left: number[];
  right: number[];
}

export interface DataComparison {
  /** From the earliest step to the latest. */
  sources: SharedSource[];
  /** False if a part of a result comes from data that the other does not have, or from a module that does not say what
   * became what. Nobody can tell then what this part has in common with the other. */
  isComplete: boolean;
}

export interface CompareOptions {
  left: DataRef;
  right: DataRef;
  /** Name of the element set, such as `rows`. */
  set: string;
  /** Compare only these elements, such as one bar on each side. By default, all. */
  elements?: { left: Iterable<number>; right: Iterable<number> };
}

/** Compare what is behind two results. This only says that elements led to one of them, and not that they are the reason
 * for every difference.
 * @throws If a result was not computed, or has no such elements. */
export async function compareData(
  engine: Engine,
  { left, right, set, elements }: CompareOptions,
): Promise<DataComparison> {
  const [before, after] = await Promise.all([
    originsBehind(engine, left, set, elements?.left),
    originsBehind(engine, right, set, elements?.right),
  ]);
  const sources = new Map<string, SharedSource>();
  let isComplete = true;
  for (const [key, origin] of [...before.origins, ...after.origins]) {
    // If a result was made from the same data, but from none of its elements, there is no origin.
    if (!before.steps.has(origin.ref.step) || !after.steps.has(origin.ref.step)) {
      isComplete = false;
      continue;
    }
    const [mine, other] = [before, after].map(({ origins }) => new Set(origins.get(key)?.elements));
    sources.set(key, {
      ref: origin.ref,
      set: origin.set,
      both: [...mine].filter((element) => other.has(element)),
      left: [...mine].filter((element) => !other.has(element)),
      right: [...other].filter((element) => !mine.has(element)),
    });
  }
  return { sources: [...sources.values()], isComplete };
}

async function originsBehind(engine: Engine, ref: DataRef, set: string, elements?: Iterable<number>) {
  const count = engine.steps.get(ref.step)?.outputs[ref.output]?.elements[set] ?? 0;
  const found = await trace(engine, ref, set, elements ?? Array(count).keys());
  const keyOf = ({ ref: { step, output }, set }: Origin) => JSON.stringify([step, output, set]);
  return {
    origins: new Map(found.map((origin) => [keyOf(origin), origin])),
    steps: new Set(lineage(engine.steps, ref.step).map(({ signature }) => signature)),
  };
}

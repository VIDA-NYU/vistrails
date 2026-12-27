/**
 * @module SavedHistory
 * How a history is written. Long data that is similar to what it was made from is there as a difference. That is only a way to
 * store: the ID of data is always the hash of all of it.
 */
import type { SavedArrays } from './arrays.ts';
import { contentId, type ContentId } from './content-id.ts';
import { applyPatch, difference, lengthOf, type Patch } from './patch.ts';
import { Result, STATE, type Annotations, type Step, type StepRecord } from './step.ts';

const FORMAT = 'provenance/1';
/** Some data is only there as a difference, which older programs do not know. */
const FORMAT_WITH_CHANGES = 'provenance/2';
export const FORMATS: readonly string[] = [FORMAT, FORMAT_WITH_CHANGES];
/** Shorter data is always whole, because that is easier to read. In characters, about. */
const LONG = 2000;

/** A history as JSON data. */
export interface SavedHistory {
  format: string;
  /** Every step comes after those that it uses. */
  steps: StepRecord[];
  /** By hash. */
  data: Record<string, unknown>;
  /** By hash, data that is similar to other data. Each comes after the one that it is made from. */
  changes?: Record<string, SavedChange>;
  arrays?: SavedArrays;
  /** By step. The label is kept apart, because every program can show it. */
  labels: Record<string, string>;
  annotations: Record<string, Annotations>;
  /** By step and name, annotations that are similar to the state of the version, as the difference from it. */
  annotationChanges?: Record<string, Record<string, Patch>>;
  /** The version that was open. */
  current: string;
}

/** Data as a difference from other data. */
export interface SavedChange {
  /** The hash of the other data. */
  from: string;
  patch: Patch;
}

type Data = ReadonlyMap<ContentId, unknown>;

/** All data by its hash. Similar data shares what is the same.
 * @throws If something is missing, or was changed. */
export function readData(data: SavedHistory['data'], changes: Record<string, SavedChange>): Map<ContentId, unknown> {
  const all = new Map<ContentId, unknown>();
  const add = (id: string, value: unknown) => {
    if (contentId(value) !== id) throw Error('The data was changed');
    all.set(id as ContentId, value);
  };
  for (const [id, value] of Object.entries(data)) add(id, value);
  for (const [id, { from, patch }] of Object.entries(changes)) {
    if (!all.has(from as ContentId)) throw Error('Some data is missing');
    add(id, applyPatch(all.get(from as ContentId), patch));
  }
  return all;
}

export function readAnnotations(state: unknown, patches: Record<string, Patch>): Annotations {
  return Object.fromEntries(Object.entries(patches).map(([name, patch]) => [name, applyPatch(state, patch)]));
}

/** Everything about the steps. */
export function writeSteps(
  steps: readonly Step[],
  data: Data,
): Pick<SavedHistory, 'format' | 'steps' | 'data' | 'changes' | 'labels' | 'annotations' | 'annotationChanges'> {
  const changes = findChanges(steps, data);
  const labels: SavedHistory['labels'] = {};
  const annotations: SavedHistory['annotations'] = {};
  const annotationChanges: NonNullable<SavedHistory['annotationChanges']> = {};
  for (const { id, record, annotations: about } of steps) {
    const { label, ...others } = about;
    if (label) labels[id] = label;
    for (const [name, value] of Object.entries(others)) {
      const patch = typeof value === 'object' ? shortPatch(data, record.to?.[STATE], value) : undefined;
      if (patch) (annotationChanges[id] ??= {})[name] = patch;
      else (annotations[id] ??= {})[name] = value;
    }
  }
  const hasAnnotationChanges = Object.keys(annotationChanges).length > 0;
  return {
    format: changes.size || hasAnnotationChanges ? FORMAT_WITH_CHANGES : FORMAT,
    steps: steps.map(({ record }) => record),
    data: Object.fromEntries([...data].filter(([id]) => !changes.has(id))),
    ...(changes.size && { changes: Object.fromEntries(changes) }),
    labels,
    annotations,
    ...(hasAnnotationChanges && { annotationChanges }),
  };
}

/** The data that takes less space as a difference from what it was made from, such as the state before. */
function findChanges(steps: readonly Step[], data: Data): Map<ContentId, SavedChange> {
  const changes = new Map<ContentId, SavedChange>();
  const seen = new Set<ContentId>();
  for (const { record, from } of steps)
    for (const [name, id] of Object.entries(record.to ?? {})) {
      if (seen.has(id)) continue;
      seen.add(id);
      const source = from[name] ?? Object.values(from)[0];
      if (!(source instanceof Result)) continue;
      const before = source.step.record.to![source.name];
      const patch = shortPatch(data, before, data.get(id));
      if (patch) changes.set(id, { from: before, patch });
    }
  return changes;
}

/** How to get from some data to a similar value, if the value is long and this is much shorter. */
function shortPatch(data: Data, before: ContentId | undefined, value: unknown): Patch | undefined {
  const length = lengthOf(value);
  if (!before || length < LONG) return undefined;
  const patch = difference(data.get(before), value);
  return lengthOf(patch) < length / 2 ? patch : undefined;
}

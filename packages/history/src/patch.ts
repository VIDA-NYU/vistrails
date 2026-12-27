/**
 * @module Patch
 * The difference between two values, as JSON data, in the format JSON Patch (RFC 6902), with only `add`, `remove` and
 * `replace`. A file uses it to keep a large state that is similar to the one before.
 *
 * This is only a way to store. A program finds the whole value again, and its hash tells whether it is the right one.
 */
export type Patch = readonly PatchStep[];

export interface PatchStep {
  op: 'add' | 'remove' | 'replace';
  /** Names and positions, each after a slash. In a name, `~1` is a slash and `~0` a tilde. */
  path: string;
  value?: unknown;
}

/** What a step takes besides its path and value, about. */
const STEP_SIZE = 30;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;
const nameIn = (path: string, name: string | number) =>
  `${path}/${String(name).replaceAll('~', '~0').replaceAll('/', '~1')}`;

/** About how long a value is as text. */
export function lengthOf(value: unknown): number {
  if (typeof value === 'string') return value.length + 2;
  if (!isObject(value)) return String(value).length;
  let length = 2;
  if (Array.isArray(value)) for (const item of value) length += lengthOf(item) + 1;
  else for (const [name, item] of Object.entries(value)) length += name.length + 4 + lengthOf(item);
  return length;
}

const lengthOfPatch = (patch: Patch) =>
  patch.reduce(
    (sum, { path, value }) => sum + STEP_SIZE + path.length + (value === undefined ? 0 : lengthOf(value)),
    0,
  );

/** How to get from one value to another. Both are JSON data. */
export function difference(before: unknown, after: unknown, path = ''): Patch {
  if (before === after) return [];
  const isList = Array.isArray(after);
  if (!isObject(before) || !isObject(after) || Array.isArray(before) !== isList)
    return [{ op: 'replace', path, value: after }];
  const steps = isList
    ? betweenLists(before as unknown as unknown[], after, path)
    : betweenObjects(before, after, path);
  if (!steps.length) return steps;
  // Many small steps can be longer than the value itself.
  return lengthOfPatch(steps) < STEP_SIZE + path.length + lengthOf(after)
    ? steps
    : [{ op: 'replace', path, value: after }];
}

/** What stays is in the old order, and what is new comes last. So the order is the same after opening a file. */
function betweenObjects(before: Json, after: Json, path: string): PatchStep[] {
  const steps: PatchStep[] = [];
  for (const name of Object.keys(before))
    if (!Object.hasOwn(after, name)) steps.push({ op: 'remove', path: nameIn(path, name) });
  for (const [name, old] of Object.entries(before))
    if (Object.hasOwn(after, name)) steps.push(...difference(old, after[name], nameIn(path, name)));
  for (const [name, value] of Object.entries(after))
    if (!Object.hasOwn(before, name)) steps.push({ op: 'add', path: nameIn(path, name), value });
  return steps;
}

/** What is the same at the start and at the end stays. In between, items are compared one by one. */
function betweenLists(before: readonly unknown[], after: readonly unknown[], path: string): PatchStep[] {
  const isSame = (i: number, j: number) => !difference(before[i], after[j]).length;
  const shorter = Math.min(before.length, after.length);
  let start = 0;
  while (start < shorter && isSame(start, start)) start++;
  let end = 0;
  while (end < shorter - start && isSame(before.length - 1 - end, after.length - 1 - end)) end++;
  const steps: PatchStep[] = [];
  const common = shorter - end;
  for (let i = start; i < common; i++) steps.push(...difference(before[i], after[i], nameIn(path, i)));
  for (let i = common; i < before.length - end; i++) steps.push({ op: 'remove', path: nameIn(path, common) });
  for (let i = common; i < after.length - end; i++) steps.push({ op: 'add', path: nameIn(path, i), value: after[i] });
  return steps;
}

/** Make the other value. The first one stays as it is, and both share what is the same.
 * @throws If the patch is for something else. */
export function applyPatch(value: unknown, patch: Patch): unknown {
  return patch.reduce((now, step) => {
    const names = step.path
      .split('/')
      .slice(1)
      .map((name) => name.replaceAll('~1', '/').replaceAll('~0', '~'));
    return applyAt(now, names, step);
  }, value);
}

function applyAt(value: unknown, [name, ...rest]: string[], step: PatchStep): unknown {
  if (name === undefined && step.op === 'replace') return step.value;
  if (!isObject(value) || name === undefined) throw Error('A difference does not fit');
  const isNew = step.op === 'add' && !rest.length;
  if (Array.isArray(value)) {
    const list: unknown[] = [...value];
    const at = Number(name);
    if (!Number.isInteger(at) || at < 0 || at >= list.length + (isNew ? 1 : 0))
      throw Error('A difference does not fit');
    if (isNew) list.splice(at, 0, step.value);
    else if (step.op === 'remove' && !rest.length) list.splice(at, 1);
    else list[at] = applyAt(list[at], rest, step);
    return list;
  }
  if (isNew) return { ...value, [name]: step.value };
  if (!Object.hasOwn(value, name)) throw Error('A difference does not fit');
  if (step.op === 'remove' && !rest.length)
    return Object.fromEntries(Object.entries(value).filter(([other]) => other !== name));
  return { ...value, [name]: applyAt(value[name], rest, step) };
}

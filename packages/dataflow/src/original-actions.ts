/**
 * @module OriginalActions
 * Finds what someone would have done in the original VisTrails to get from one workflow to another.
 *
 * The file is the source of what our pipelines do not have, such as the packages of modules and the types of parameters.
 */
import type { Connection, Module, PipelineDescription } from './description.ts';
import { BASIC, byPosition, type Originals } from './original-parts.ts';
import { keyOf, kindOf, moduleName, SPREAD, valueOf, VERSION, type Part, type Parts } from './original-workflow.ts';
import type { Element } from './original-xml.ts';

/** A workflow, and what our pipelines call its modules. */
export interface Named {
  parts: Parts;
  /** The IDs of the modules, by our names. */
  ids: ReadonlyMap<string, string>;
}

/** The kinds of parts that belong to others. */
const INSIDE: Readonly<Record<string, readonly string[]>> = {
  module: ['location', 'function', 'annotation', 'portSpec', 'controlParameter'],
  function: ['parameter'],
  connection: ['port'],
};
const LABEL = '__desc__';
const NO_DESCRIPTION = '<no description>';
/** An input with a number has it because the original has several connections there. */
const REPEATED = / \d+$/;

const element = (tag: string, attributes: Element['attributes'], children: Element[] = []): Element => ({
  tag,
  attributes,
  children,
});
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What a module is, apart from its settings. The type of a composite also depends on how others use it. */
export function contentOf({ type }: Module, { definitions }: PipelineDescription): unknown {
  const definition = definitions?.[type];
  return definition ? { title: definition.title, pipeline: definition.pipeline } : type;
}

/** One action: makes the changes, and remembers them for the file. */
export class Action {
  /** For the file. */
  readonly operations: Element[] = [];
  /** The IDs of new modules, by our names. */
  readonly added = new Map<string, string>();
  private readonly parts: Map<string, Part>;
  private readonly ids: Map<string, string>;
  private readonly originals: Originals;
  private readonly report: (problem: string) => void;

  constructor(before: Named, originals: Originals, report: (problem: string) => void) {
    this.parts = new Map(before.parts);
    this.ids = new Map(before.ids);
    this.originals = originals;
    this.report = report;
  }

  /** What there is now. */
  get result(): Named {
    return { parts: this.parts, ids: this.ids };
  }

  /** @param shown - What the workflow is as a pipeline, with the names of the original. */
  reach(wanted: PipelineDescription, shown: PipelineDescription): void {
    const known = new Map(shown.modules.map((module) => [module.name, module]));
    const names = new Set(wanted.modules.map(({ name }) => name));
    for (const [name, id] of this.ids) if (!names.has(name)) this.removeModule(name, id);
    for (const module of wanted.modules) {
      const id = this.ids.get(module.name);
      const now = id === undefined ? undefined : known.get(moduleName(this.part('module', id).element, id));
      if (!now) this.addModule(module, wanted);
      else if (same(contentOf(module, wanted), contentOf(now, shown))) this.changeModule(id!, module, now);
      else if (this.originals.example(module.type) || !wanted.definitions?.[module.type]) {
        this.removeModule(module.name, id!);
        this.addModule(module, wanted);
      } else this.report(`${module.name} was changed inside. The file has it as it was before`);
    }
    this.connect(wanted);
  }

  private part(kind: string, id: string): Part {
    return this.parts.get(keyOf(kind, id))!;
  }

  private inside(kind: string, id: string): Part[] {
    const kinds = INSIDE[kind] ?? [];
    return [...this.parts.values()].filter((part) => part.owner === id && kinds.includes(part.kind));
  }

  private operate(tag: string, { what, ...ids }: Record<string, string>, content: Element[] = []): void {
    this.operations.push(element(tag, { id: this.originals.id('operation'), ...ids, what }, content));
  }

  private ownerOf(kind: string, owner: string): Record<string, string> {
    const ownerKind = Object.keys(INSIDE).find((each) => INSIDE[each].includes(kind));
    if (!ownerKind || !owner) return { parentObjId: '', parentObjType: '' };
    return { parentObjId: owner, parentObjType: this.part(ownerKind, owner).element.tag };
  }

  /** @returns The ID. */
  private add(source: Element, owner = '', wanted?: number): string {
    const kind = kindOf(source.tag);
    const id = this.originals.id(kind, wanted);
    const made = { ...source, attributes: { ...source.attributes, id } };
    this.operate('add', { objectId: id, ...this.ownerOf(kind, owner), what: source.tag }, [made]);
    this.parts.set(keyOf(kind, id), { kind, id, owner, element: made });
    return id;
  }

  private change({ kind, id: old, owner, element: before }: Part, attributes: Element['attributes']): void {
    const id = this.originals.id(kind);
    const made = { ...before, attributes: { ...before.attributes, ...attributes, id } };
    const ids = { newObjId: id, oldObjId: old, ...this.ownerOf(kind, owner), what: before.tag };
    this.operate('change', ids, [made]);
    this.parts.delete(keyOf(kind, old));
    this.parts.set(keyOf(kind, id), { kind, id, owner, element: made });
  }

  private remove({ kind, id, owner, element: { tag } }: Part): void {
    for (const part of this.inside(kind, id)) this.remove(part);
    this.operate('delete', { objectId: id, ...this.ownerOf(kind, owner), what: tag });
    this.parts.delete(keyOf(kind, id));
  }

  private removeModule(name: string, id: string): void {
    for (const connection of this.connections())
      if (connection.from.id === id || connection.to.id === id) this.remove(connection.part);
    this.remove(this.part('module', id));
    this.ids.delete(name);
  }

  private addModule(module: Module, { definitions, connections }: PipelineDescription): void {
    const { name, type, parameters, position } = module;
    const example = this.originals.example(type);
    if (!example && definitions?.[type]) {
      this.report(`${name} is not in the file, because VisTrails does not have this group or subworkflow`);
      return;
    }
    const source = example?.element ?? this.unknownModule(type);
    const [, start, number] = /^(.*) (\d+)$/.exec(name) ?? [];
    const id = this.add(source, '', start === source.attributes.name ? Number(number) : undefined);
    this.ids.set(name, id);
    this.added.set(name, id);
    const used = new Set(
      connections.flatMap(({ from, to }) => [from, to].filter((end) => end.module === name).map(({ port }) => port)),
    );
    const functions = new Set(Object.keys(parameters));
    for (const spec of example?.specs ?? [])
      if (used.has(spec.attributes.name) || functions.has(spec.attributes.name) || source.tag === 'module')
        this.add(spec, id);
    const title = definitions?.[type]?.title;
    if (title && title !== source.attributes.name) this.label([], id, title);
    this.changeModule(id, module, { name, type, parameters: {} });
    if (!position) this.report(`${name} has no position`);
  }

  private unknownModule(type: string): Element {
    const [name, version] = type.split('/');
    const at = name.lastIndexOf('.');
    this.report(`The file has no module ${type}, so VisTrails may not know it`);
    return element('module', {
      cache: '1',
      name: name.slice(at + 1),
      namespace: '',
      package: at < 0 ? '' : name.slice(0, at).replace(/^basic$/, BASIC),
      version: version ?? String(VERSION),
    });
  }

  private changeModule(id: string, wanted: Module, now: Module): void {
    const [given, old] = [wanted, now].map(({ parameters }) => parameters as Record<string, unknown>);
    for (const name of new Set([...Object.keys(old), ...Object.keys(given)]))
      if (!same(given[name], old[name])) this.set(id, wanted.type, name, given[name]);
    const { position } = wanted;
    if (!position || same(position, now.position)) return;
    const place = { x: String(position.x / SPREAD), y: String(-position.y / SPREAD) };
    const [location] = this.inside('module', id).filter(({ kind }) => kind === 'location');
    if (location) this.change(location, place);
    else this.add(element('location', { id: '', ...place }), id);
  }

  /** @param value - Without one, the parameter is removed. */
  private set(id: string, type: string, name: string, value: unknown): void {
    const inside = this.inside('module', id);
    const calls = byPosition(
      inside.filter(({ kind, element }) => kind === 'function' && element.attributes.name === name),
    );
    const known = this.originals.parametersOf(type, name);
    if (name === 'label' && !calls.length && !known) {
      this.label(inside, id, value);
      return;
    }
    const old = calls.map((call) => ({ call, parameters: byPosition(this.inside('function', call.id)) }));
    const examples = old.length ? old[0].parameters.map(({ element }) => element) : known;
    const wanted = value === undefined ? [] : callsOf(value, examples?.length, old.length);
    if (old.length === wanted.length && old.every(({ parameters }, i) => parameters.length === wanted[i].length)) {
      for (const [i, { parameters }] of old.entries())
        for (const [j, parameter] of parameters.entries())
          if (!same(valueOf(parameter.element), wanted[i][j])) this.change(parameter, { val: textOf(wanted[i][j]) });
      return;
    }
    for (const { call } of old) this.remove(call);
    let position = inside.filter(({ kind }) => kind === 'function').length - old.length;
    for (const values of wanted) {
      const call = this.add(element('function', { id: '', name, pos: String(position++) }), id);
      for (const [i, each] of values.entries()) {
        const { type = this.originals.parameterType(each), name = NO_DESCRIPTION } = examples?.[i]?.attributes ?? {};
        this.add(element('parameter', { alias: '', id: '', name, pos: String(i), type, val: textOf(each) }), call);
      }
    }
  }

  private label(inside: readonly Part[], id: string, value: unknown): void {
    const old = inside.find(({ kind, element }) => kind === 'annotation' && element.attributes.key === LABEL);
    if (value === undefined) {
      if (old) this.remove(old);
    } else if (old) this.change(old, { value: textOf(value) });
    else this.add(element('annotation', { id: '', key: LABEL, value: textOf(value) }), id);
  }

  private connections() {
    const all = [...this.parts.values()].filter(({ kind }) => kind === 'connection');
    return all.map((part) => {
      const [from, to] = ['source', 'destination'].map((type) => {
        const port = this.inside('connection', part.id).find(({ element }) => element.attributes.type === type);
        const { moduleId: id = '', name = '' } = port?.element.attributes ?? {};
        return { id, name };
      });
      return { part, from, to };
    });
  }

  private connect({ modules, connections }: PipelineDescription): void {
    const types = new Map(modules.map(({ name, type }) => [name, type]));
    const old = this.connections();
    const missing: Connection[] = [];
    const take = ({ from, to }: Connection, port: string) => {
      const [source, target] = [from, to].map(({ module }) => this.ids.get(module));
      const at = old.findIndex(
        (each) =>
          each.from.id === source && each.from.name === from.port && each.to.id === target && each.to.name === port,
      );
      if (at >= 0) old.splice(at, 1);
      return at >= 0;
    };
    // An input can really have a number, so exact names come first.
    const others = connections.filter((connection) => !take(connection, connection.to.port));
    for (const connection of others)
      if (!take(connection, connection.to.port.replace(REPEATED, ''))) missing.push(connection);
    for (const { part } of old) this.remove(part);
    for (const { from, to } of missing) {
      const [source, target] = [from, to].map(({ module }) => this.ids.get(module));
      if (source === undefined || target === undefined) continue;
      const [fromType, toType] = [from, to].map(({ module }) => types.get(module)!);
      const isKnown = this.originals.port(toType, 'destination', to.port);
      const port = isKnown ? to.port : to.port.replace(REPEATED, '');
      const start = this.originals.port(fromType, 'source', from.port);
      const end = this.originals.port(toType, 'destination', port);
      const id = this.add(element('connection', { id: '' }));
      this.add(this.port('source', source, from.port, start ?? end), id);
      this.add(this.port('destination', target, port, end ?? start), id);
    }
  }

  /** @param example - Has the type of the data. */
  private port(type: string, moduleId: string, name: string, example?: Element): Element {
    const { signature = `(${BASIC}:Variant)`, spec } = example?.attributes ?? {};
    const { name: title } = this.part('module', moduleId).element.attributes;
    const data: Record<string, string> = spec === undefined ? { signature } : { spec };
    return element('port', { id: '', moduleId, moduleName: title, name, ...data, type });
  }
}

/** The values of each call of a function.
 * @param count - How many values a call has, if the file says it.
 * @param calls - How many calls there were. */
function callsOf(value: unknown, count: number | undefined, calls: number): unknown[][] {
  if (count === 0 && value === true) return [[]];
  if (!Array.isArray(value)) return [[value]];
  if (count === undefined && calls === 0)
    return value.some(Array.isArray) ? value.map((each) => [each].flat()) : [value];
  if (count === 1) return value.map((each) => [each]);
  return value.every(Array.isArray) ? value : [value];
}

function textOf(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

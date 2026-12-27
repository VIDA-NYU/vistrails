/**
 * @module OriginalParts
 * What a file of the original VisTrails has, for new versions of it: which numbers are free, and what modules, functions and
 * ports look like there.
 */
import type { Module } from './description.ts';
import { kindOf, moduleName, type Part, type Parts } from './original-workflow.ts';
import type { Element } from './original-xml.ts';

export const BASIC = 'org.vistrails.vistrails.basic';
const OPERATIONS: readonly string[] = ['add', 'change', 'delete'];

/** A module that the file has, with the ports that someone gave it. */
interface Example {
  element: Element;
  specs: Element[];
}

/** What a file has, and which numbers are free. */
export class Originals {
  private readonly next = new Map<string, number>();
  private readonly examples = new Map<string, Example>();
  /** The parameters of a function, by the type of the module and the name. */
  private readonly functions = new Map<string, Element[]>();
  /** By module type, `source` or `destination`, and name. */
  private readonly ports = new Map<string, Element>();
  private readonly parameterTypes = new Map<string, string>();

  constructor(vistrail: Element) {
    for (const { tag, attributes, children } of vistrail.children) {
      if (tag === 'action') this.use('action', attributes.id);
      if (tag === 'actionAnnotation') this.use(tag, attributes.id);
      if (tag === 'action') this.use('session', attributes.session);
      for (const { tag: what, attributes: a } of children) {
        if (what === 'annotation') this.use(what, a.id);
        if (!OPERATIONS.includes(what)) continue;
        this.use('operation', a.id);
        this.use(kindOf(a.what), a.newObjId ?? a.objectId);
      }
    }
  }

  private use(kind: string, id = ''): void {
    if (Number(id) >= (this.next.get(kind) ?? 0)) this.next.set(kind, Number(id) + 1);
  }

  /** A number that nothing of its kind has. */
  id(kind: string, wanted?: number): string {
    const id = Math.max(this.next.get(kind) ?? 0, wanted ?? 0);
    this.next.set(kind, id + 1);
    return String(id);
  }

  /** Learn from a workflow of the file. */
  learn(parts: Parts, modules: readonly Module[]): void {
    const types = new Map(modules.map(({ name, type }) => [name, type]));
    const typesById = new Map<string, string>();
    const specs = new Map<string, Element[]>();
    const parameters = new Map<string, Part[]>();
    const add = <Any>(all: Map<string, Any[]>, owner: string, each: Any) =>
      void all.set(owner, [...(all.get(owner) ?? []), each]);
    for (const part of parts.values()) {
      if (part.kind === 'portSpec') add(specs, part.owner, part.element);
      if (part.kind === 'parameter') add(parameters, part.owner, part);
    }
    for (const { kind, id, element } of parts.values()) {
      if (kind !== 'module') continue;
      const type = types.get(moduleName(element, id))!;
      typesById.set(id, type);
      this.examples.set(type, { element, specs: specs.get(id) ?? [] });
    }
    for (const { kind, id, owner, element } of parts.values()) {
      const { name, type = '', moduleId } = element.attributes;
      if (kind === 'port') this.ports.set(`${typesById.get(moduleId)} ${type} ${name}`, element);
      if (kind === 'parameter') this.parameterTypes.set(type.split(':').at(-1)!, type);
      if (kind !== 'function') continue;
      const own = byPosition(parameters.get(id) ?? []).map(({ element }) => element);
      this.functions.set(`${typesById.get(owner)} ${name}`, own);
    }
  }

  example = (type: string) => this.examples.get(type);
  parametersOf = (type: string, name: string) => this.functions.get(`${type} ${name}`);
  port = (type: string, side: string, name: string) => this.ports.get(`${type} ${side} ${name}`);

  /** What the file calls a simple type. Older files have other names for the same package. */
  parameterType(value: unknown): string {
    const name = simpleTypeOf(value);
    const [known = `${BASIC}:`] = this.parameterTypes.values();
    const before = known.slice(0, known.indexOf(':') + 1);
    return this.parameterTypes.get(name) ?? before + name;
  }
}

export const byPosition = <Any extends { element: Element }>(parts: Any[]) =>
  parts.sort((a, b) => Number(a.element.attributes.pos) - Number(b.element.attributes.pos) || 0);

function simpleTypeOf(value: unknown): string {
  if (typeof value === 'boolean') return 'Boolean';
  if (typeof value !== 'number') return 'String';
  return Number.isInteger(value) ? 'Integer' : 'Float';
}

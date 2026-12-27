/**
 * @module OriginalXml
 * Reads and writes the XML in files of the original VisTrails: elements and attributes. Workers have no parser for it.
 */

export interface Element {
  tag: string;
  attributes: Record<string, string>;
  children: Element[];
  /** Where it is in the text: its start, the end of its first tag, and its end. */
  place?: [start: number, inside: number, end: number];
}

const NAMED: Readonly<Record<string, string>> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ' };
const TOKENS =
  /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|[^<]+/g;
const ATTRIBUTES = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** Put characters in the place of their names, such as `&lt;`. */
export function unescape(text: string): string {
  return text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, number, name) => {
    if (name) return NAMED[name] ?? all;
    const code = hex ? parseInt(hex, 16) : Number(number);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

/** @returns The elements at the top, because a log has several.
 * @throws If it is not complete. */
export function parseXml(text: string): Element[] {
  const top: Element = { tag: '', attributes: {}, children: [] };
  const open = [top];
  let end = 0;
  for (const match of text.matchAll(TOKENS)) {
    if (match.index !== end) break;
    end += match[0].length;
    const [, closes, tag, attributes, isEmpty] = match;
    if (tag === undefined) continue;
    if (closes) {
      const closed = open.pop()!;
      if (closed.tag !== tag || !open.length) throw Error(`Wrong end of ${tag}`);
      closed.place![2] = end;
      continue;
    }
    const element: Element = { tag, attributes: {}, children: [], place: [match.index, end, end] };
    for (const [, name, a, b] of attributes.matchAll(ATTRIBUTES)) element.attributes[name] = unescape(a ?? b);
    open.at(-1)!.children.push(element);
    if (!isEmpty) open.push(element);
  }
  if (end !== text.length || open.length !== 1) throw Error('The XML is not complete');
  return top.children;
}

/** What a value cannot have as it is. A line break would become a space. */
const SPECIAL = /[&<>"\n\r\t]/g;
/** XML has no way to write these. */
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[\0-\x08\x0b\x0c\x0e-\x1f]/g;

export const escape = (text: string) =>
  text.replace(FORBIDDEN, '').replace(SPECIAL, (character) => `&#${character.charCodeAt(0)};`);

export function toXml({ tag, attributes, children }: Element): string {
  const start = startTag(tag, attributes);
  return children.length ? `${start}>${children.map(toXml).join('')}</${tag}>` : `${start} />`;
}

/** Without its end, because an element can be empty. */
export const startTag = (tag: string, attributes: Element['attributes']) =>
  `<${tag}${Object.entries(attributes)
    .map(([name, value]) => ` ${name}="${escape(value)}"`)
    .join('')}`;

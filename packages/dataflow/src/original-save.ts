/**
 * @module OriginalSave
 * Adds new versions to a `.vt` file of the original VisTrails, so that VisTrails can open them.
 *
 * The text of the old file stays, and new actions come after it. So what we do not know, such as parameter explorations, is
 * still there. Only tags, notes and hidden branches can change, if someone changed them.
 */
import { contentId } from '@vistrails/history';
import type { PipelineDescription } from './description.ts';
import { Action, contentOf, type Named } from './original-actions.ts';
import { Originals } from './original-parts.ts';
import { moduleName, pipelineFrom, type WorkflowOptions } from './original-workflow.ts';
import { startTag, toXml, type Element } from './original-xml.ts';
import { FIRST, OLD_NOTES, readOriginal, VISTRAIL, type Known, type ReadOriginal } from './original.ts';
import { decode, encode, type FileBlob } from './platform.ts';
import { isLogged, type PipelineHistory, type Version } from './record.ts';
import { ZipReader, ZipWriter } from './zip.ts';

/** Says which of our versions an action is, so that it is not added twice. */
const SOURCE = '__vistrails_js__';
// eslint-disable-next-line no-control-regex
const NOT_ASCII = /[^\0-\x7f]/gu;
/** The first version with elements for tags, notes and hidden branches. */
const WITH_ANNOTATIONS = [1, 0, 2];

export interface SavedOriginal {
  /** What to save, with a name that ends in `.vt`. */
  file: FileBlob;
  /** What could not be written as it is. */
  problems: string[];
  /** Where the versions are in the file, by our ID. A program that runs the file needs this. */
  places: ReadonlyMap<string, OriginalPlace>;
}

/** What the original VisTrails calls a version and its modules. */
export interface OriginalPlace {
  number: number;
  /** The names of the modules, by their numbers in the file. */
  modules: ReadonlyMap<number, string>;
}

interface Written extends Named {
  number: string;
}

/** A change of the text. */
interface Edit {
  start: number;
  end: number;
  text: string;
}

/** What people say about a version. */
interface About {
  tag?: string;
  note?: string;
  isHidden: boolean;
}

/**
 * Write a history as a file of the original VisTrails.
 *
 * @param original - The file that the history started from. Everything in it stays. What this function returned works too,
 * and then only what is new since then is added.
 * @throws If it is not a file of the original VisTrails, or is damaged.
 */
export async function saveOriginal(original: FileBlob, history: PipelineHistory): Promise<SavedOriginal> {
  if (!(await ZipReader.isZip(original))) throw Error('This is not a .vt file');
  const zip = await ZipReader.open(original);
  if (!zip.has(VISTRAIL)) throw Error('This file is not from the original VisTrails');
  const read = await readOriginal(zip);
  const writer = new Writer(decode(await zip.read(VISTRAIL)), read);
  writer.write(history);
  const target = new ZipWriter();
  for (const name of zip.names) await target.add(name, name === VISTRAIL ? encode(writer.text) : await zip.read(name));
  return { file: target.finish(), problems: [...writer.problems], places: writer.places };
}

class Writer {
  readonly problems = new Set<string>();
  private readonly source: string;
  private readonly vistrail: Element;
  private readonly versions: ReadonlyMap<string, Known>;
  private readonly options: WorkflowOptions;
  private readonly originals: Originals;
  private readonly edits: Edit[] = [];
  private readonly added: string[] = [];
  /** Our versions in the file, by ID. */
  private readonly written = new Map<string, Written>();
  private readonly isOld: boolean;
  private session: string | undefined;

  constructor(source: string, { vistrail, versions, options }: ReadOriginal) {
    this.source = source;
    this.vistrail = vistrail;
    this.versions = versions;
    this.options = { ...options, report: () => {} };
    this.originals = new Originals(vistrail);
    this.isOld = isBefore(vistrail.attributes.version ?? '', WITH_ANNOTATIONS);
    for (const [number, { version, parts }] of versions) {
      this.originals.learn(parts, version.state.modules);
      const modules = [...parts.values()].filter(({ kind }) => kind === 'module');
      const ids = new Map(modules.map(({ element, id }) => [moduleName(element, id), id]));
      this.written.set(version.id, { number, parts, ids });
    }
    this.findOwn();
  }

  /** The file, with the changes. */
  get text(): string {
    const { place } = this.vistrail;
    const end = this.source.lastIndexOf('</', place![2]);
    const edits = [...this.edits, { start: end, end, text: this.added.map((line) => `  ${line}\n`).join('') }];
    let { source } = this;
    // From the end, so that the places before it stay right. What goes away at a place does so before something new is there.
    for (const { start, end, text } of edits.reverse().sort((a, b) => b.start - a.start || b.end - a.end))
      source = source.slice(0, start) + text + source.slice(end);
    return source;
  }

  get places(): Map<string, OriginalPlace> {
    return new Map(
      [...this.written].map(([version, { number, ids }]) => {
        const modules = new Map([...ids].map(([name, id]) => [Number(id), name]));
        return [version, { number: Number(number), modules }];
      }),
    );
  }

  write(history: PipelineHistory): void {
    for (const version of history.versions) {
      const known = this.written.get(version.id);
      const written = known ?? this.addVersion(version);
      const before = known && this.versions.get(known.number)?.version;
      this.annotate(written.number, before ? aboutOf(before) : { isHidden: false }, aboutOf(version));
    }
    const known = new Set([...this.versions.values()].map(({ version }) => version.id as string));
    const isNew = ({ from }: Version) =>
      Object.values(from).some((used) => 'step' in used && !known.has(used.step.id as string));
    if (history.steps.some((step) => !step.isVersion && (!isLogged(step) || isNew(step))))
      this.problems.add('Runs are not added to the log');
  }

  /** The versions that this wrote before. */
  private findOwn(): void {
    for (const { tag, attributes, children } of this.vistrail.children) {
      const own = children.find((each) => each.tag === 'annotation' && each.attributes.key === SOURCE);
      const known = tag === 'action' && this.versions.get(attributes.id);
      if (!own || !known) continue;
      const [id, ...added] = JSON.parse(own.attributes.value) as [string, ...[string, string][]];
      const before = this.byNumber(attributes.prevId);
      const ids = new Map([...(before?.ids ?? []), ...added].filter(([, id]) => known.parts.has(`module ${id}`)));
      this.written.set(id, { number: attributes.id, parts: known.parts, ids });
    }
  }

  /** The names that we use, if the version is one of ours. */
  private byNumber(number: string): Written | undefined {
    return [...this.written.values()].filter((each) => each.number === number).at(-1);
  }

  private addVersion(version: Version): Written {
    const { id, parent, state, label, who, when } = version;
    const before = (parent && this.written.get(parent.id)) ?? { number: FIRST, parts: new Map(), ids: new Map() };
    if (!parent && !state.modules.length) {
      const first = { ...before };
      this.written.set(id, first);
      return first;
    }
    const report = (problem: string) => void this.problems.add(problem);
    const action = new Action(before, this.originals, report);
    action.reach(state, pipelineFrom(before.parts, this.options));
    const number = this.originals.id('action', 1);
    const annotation = (key: string, value: string): Element => ({
      tag: 'annotation',
      attributes: { id: this.originals.id('annotation'), key, value },
      children: [],
    });
    this.session ??= this.originals.id('session');
    this.added.push(
      this.toXml({
        tag: 'action',
        attributes: {
          ...(when && { date: timeOf(when) }),
          id: number,
          prevId: before.number,
          session: this.session,
          user: who ?? '',
        },
        children: [
          ...(label ? [annotation('__description__', label)] : []),
          annotation(SOURCE, asciiJson([id, ...action.added])),
          ...action.operations,
        ],
      }),
    );
    const written = { number, ...action.result };
    this.written.set(id, written);
    if (state.groups?.length) report('Groups that only change the diagram are not in the file');
    if (!this.isEqual(written, state)) report(`"${label}" is not completely the same in the file`);
    return written;
  }

  /** Whether the file says the same as our version. */
  private isEqual({ parts, ids }: Named, state: PipelineDescription): boolean {
    const names = new Map([...ids].map(([name, id]) => [moduleName(parts.get(`module ${id}`)!.element, id), name]));
    const shown = pipelineFrom(parts, this.options);
    return summaryOf(shown, (name) => names.get(name) ?? name) === summaryOf(state, (name) => name);
  }

  private annotate(number: string, before: About, { tag, note, isHidden }: About): void {
    if (number === FIRST) return;
    if (tag && toAscii(tag) === before.tag) this.checkText(tag);
    else if (tag !== before.tag) this.say(number, '__tag__', tag);
    if (note !== before.note) this.say(number, '__notes__', note && htmlOf(note));
    if (isHidden !== before.isHidden) this.say(number, '__prune__', isHidden ? 'True' : undefined);
  }

  /** Say something about a version, in place of what was there. */
  private say(number: string, key: string, value: string | undefined): void {
    const { children } = this.vistrail;
    for (const { tag, attributes, place } of children) {
      const isOwn = tag === 'actionAnnotation' && attributes.actionId === number && attributes.key === key;
      if (isOwn || (tag === 'tag' && key === '__tag__' && attributes.id === number)) this.erase(place!);
    }
    const action = children.find(({ tag, attributes }) => tag === 'action' && attributes.id === number);
    if (action && key === '__notes__')
      for (const { tag, attributes, place } of action.children)
        if (tag === 'annotation' && OLD_NOTES.includes(attributes.key)) this.erase(place!);
    const wasHidden = key === '__prune__' && action?.attributes.prune === '1';
    if (action && key === '__prune__' && (this.isOld ? value : wasHidden)) {
      const [start, inside, end] = action.place!;
      const text = startTag('action', { ...action.attributes, prune: value ? '1' : '' });
      this.edits.push({ start, end: inside, text: inside === end ? `${text} />` : `${text}>` });
      return;
    }
    if (value === undefined) return;
    if (!this.isOld) {
      const attributes = { actionId: number, id: this.originals.id('actionAnnotation'), key, value };
      this.added.push(this.toXml({ tag: 'actionAnnotation', attributes, children: [] }));
    } else if (key === '__tag__')
      this.added.push(this.toXml({ tag: 'tag', attributes: { id: number, name: value }, children: [] }));
    else this.sayInside(number, action, key, value);
  }

  /** Before there were elements for it, an action had its notes. */
  private sayInside(number: string, action: Element | undefined, key: string, value: string): void {
    const attributes = { id: this.originals.id('annotation'), key, value };
    const note: Element = { tag: 'annotation', attributes, children: [] };
    if (action) {
      const [start, inside, end] = action.place!;
      if (inside === end) this.edits.push({ start, end, text: this.toXml({ ...action, children: [note] }) });
      else this.edits.push({ start: inside, end: inside, text: this.toXml(note) });
      return;
    }
    const at = this.added.findIndex((line) => line.startsWith('<action ') && line.includes(` id="${number}" prevId=`));
    this.added[at] =
      key === '__prune__'
        ? this.added[at].replace('<action ', '<action prune="1" ')
        : this.added[at].replace('</action>', () => `${this.toXml(note)}</action>`);
  }

  /** @param element - Is new. */
  private toXml(element: Element): string {
    const clean = ({ tag, attributes, children }: Element): Element => ({
      tag,
      attributes: Object.fromEntries(
        Object.entries(attributes).map(([name, value]) => {
          this.checkText(value);
          return [name, toAscii(value)];
        }),
      ),
      children: children.map(clean),
    });
    return toXml(clean(element));
  }

  private checkText(text: string): void {
    if (toAscii(text) !== text)
      this.problems.add('VisTrails can only read plain letters outside of notes, so others are replaced');
  }

  private erase([start, , end]: NonNullable<Element['place']>): void {
    this.edits.push({ start, end, text: '' });
  }
}

const aboutOf = ({ annotations: { label, note, isNamed, hidden } }: Version): About => ({
  tag: isNamed ? label : undefined,
  note,
  isHidden: hidden === true,
});

/** The same for equal workflows, with any order of their parts. */
function summaryOf(pipeline: PipelineDescription, nameOf: (name: string) => string): string {
  const { modules, connections } = pipeline;
  const byName = modules.map(({ parameters, position: at, ...module }) => [
    nameOf(module.name),
    {
      type: contentOf({ ...module, parameters }, pipeline),
      parameters,
      ...(at && { x: Math.round(at.x) + 0, y: Math.round(at.y) + 0 }),
    },
  ]);
  const lines = connections.map(({ from, to }) => {
    const port = to.port.replace(/ \d+$/, '');
    return JSON.stringify([nameOf(from.module), from.port, nameOf(to.module), port]);
  });
  return contentId(JSON.parse(JSON.stringify({ modules: Object.fromEntries(byName), lines: lines.sort() })));
}

function isBefore(version: string, other: readonly number[]): boolean {
  const parts = version.split('.').map(Number);
  const at = other.findIndex((part, i) => (parts[i] ?? 0) !== part);
  return at >= 0 && (parts[at] ?? 0) < other[at];
}

/** VisTrails has the time on the clock of the person, without a time zone. */
function timeOf(when: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  const day = [when.getFullYear(), two(when.getMonth() + 1), two(when.getDate())].join('-');
  return `${day} ${[when.getHours(), when.getMinutes(), when.getSeconds()].map(two).join(':')}`;
}

/** With other letters, VisTrails cannot open the file at all. */
const toAscii = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').replace(NOT_ASCII, '?');

const asciiJson = (value: unknown) =>
  JSON.stringify(value).replace(/[^\0-\x7f]/g, (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`);

/** Notes are HTML there. */
function htmlOf(note: string): string {
  const escaped = note.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return escaped
    .replace(NOT_ASCII, (letter) => `&#${letter.codePointAt(0)};`)
    .split('\n')
    .map((line) => `<p>${line}</p>`)
    .join('');
}

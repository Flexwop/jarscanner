import type { Code } from '../classfile/attributes';
import { parseClass, type ClassFile, type Member } from '../classfile/classFile';
import type { ConstantPool } from '../classfile/constantPool';
import { walkCode } from '../bytecode/instructions';
import { cutName, excerpt } from '../extract/excerpt';
import type { Limits } from '../limits';
import { JarIndex, type IndexedEntry } from './jarIndex';
import { ClassNames } from './classNames';
import { collectAddresses } from './addresses';
import { calledMethods, describeInstruction } from './listing';
import { classKind, fieldModifiers, methodModifiers } from './modifiers';
import type {
  CallTarget,
  ClassItem,
  CodePage,
  ContentsRequest,
  MemberItem,
  Page,
  Replies,
  RequestType,
  TextFile,
} from './protocol';
import type { RulePlaces } from '../rules/matchLog';
import { decodeText, isText, readableParts } from '../extract/text';
import { TextIndex, type FoundText } from './textIndex';

const perPage = 100;
const linesBefore = 10;
const maxListed = 20;
const maxParents = 100;
const maxTextShown = 100_000;
const maxFileSize = 1_000_000;
const maxFileBytes = 20_000_000;

export class JarContents {
  readonly index: JarIndex;
  readonly texts = new TextIndex();
  #sorted: { number: number; entry: IndexedEntry }[] | null = null;
  #names: ClassNames | null = null;
  #addresses: FoundText[] | null = null;
  #last: { number: number; classFile: ClassFile } | null = null;

  readonly isForComparison: boolean;
  places: ReadonlyMap<string, RulePlaces> = new Map();

  constructor(limits: Limits, isForComparison = false) {
    this.isForComparison = isForComparison;
    this.index = new JarIndex(limits);
  }

  forgetTexts(): void {
    this.texts.clear();
    this.#addresses = null;
    this.places = new Map();
  }

  // null: no class or can't be read. Rejects if the file is unreadable.
  async answer(request: ContentsRequest): Promise<Replies[RequestType] | null> {
    switch (request.type) {
      case 'entries':
        return this.#searchEntries(request.query.toLowerCase(), request.from);
      case 'texts':
        return this.#searchTexts(request.query.toLowerCase(), request.hidden, request.from);
      case 'addresses':
        return this.#searchAddresses(request.query.toLowerCase(), request.from);
      case 'class':
        if ('entry' in request) return this.#describeClass(request.entry, null);
        return 'owner' in request
          ? this.#findCalled(request, request.from)
          : this.#findClass(request.path, request.method);
      case 'text':
        return this.#readText(
          'entry' in request
            ? this.index.entries[request.entry]
            : this.index.entries.find(
                (entry) => entry.isText && cutName(entry.path) === request.path,
              ),
        );
      case 'members':
        return this.#listMembers(request.entry, request.members, request.from);
      case 'java': {
        const classFile = await this.#read(request.entry);
        const member = classFile?.methods[request.method];
        const code = member && codeOf(member);
        if (!classFile || !member || !code) return null;
        // loaded when somebody asks for it, to keep the worker small
        const { javaView } = await import('./javaView');
        return javaView(classFile, member, code);
      }
      case 'code':
        return this.#listCode(
          request.entry,
          request.method,
          'offset' in request ? { offset: request.offset } : { line: request.from },
        );
    }
  }

  #searchEntries(query: string, from: number): Replies['entries'] {
    this.#sorted ??= this.index.entries
      .map((entry, number) => ({ entry, number }))
      .sort((a, b) => (a.entry.path < b.entry.path ? -1 : a.entry.path > b.entry.path ? 1 : 0));
    const found = this.#sorted.filter(({ entry }) => entry.path.toLowerCase().includes(query));
    return pageOf(found, from, ({ number, entry: { path, entry, isClass, isText } }) => {
      return { entry: number, path: cutName(path), size: entry.size, isClass, isText };
    });
  }

  #searchTexts(query: string, hidden: boolean, from: number): Replies['texts'] {
    return pageOfTexts(this.texts.search(query, hidden), query, from, this.texts.incomplete);
  }

  async #searchAddresses(query: string, from: number): Promise<Replies['addresses']> {
    this.#addresses ??= collectAddresses([
      ...this.texts.search('', false),
      ...(await this.#textsOfFiles()),
    ]);
    const found = this.#addresses.filter(({ value }) => value.toLowerCase().includes(query));
    return pageOfTexts(found, query, from, this.texts.incomplete);
  }

  // configs and other files that are not classes
  async #textsOfFiles(): Promise<FoundText[]> {
    const found: FoundText[] = [];
    let left = maxFileBytes;
    for (const entry of this.index.entries) {
      if (!entry.isText || entry.entry.size > Math.min(left, maxFileSize)) continue;
      const bytes = await this.index.read(entry);
      if (!bytes) continue;
      left -= bytes.length;
      const value = isText(bytes) ? decodeText(bytes) : readableParts(bytes);
      const place = { hiding: null, from: undefined, method: null, offset: null, count: 1 };
      found.push({ value, entry, ...place });
    }
    return found;
  }

  async #read(number: number): Promise<ClassFile | null> {
    if (this.#last?.number === number) return this.#last.classFile;
    const entry = this.index.entries[number];
    const bytes = entry?.isClass ? await this.index.read(entry) : null;
    const parsed = bytes && parseClass(bytes);
    if (!parsed?.ok) return null;
    this.#last = { number, classFile: parsed.classFile };
    return parsed.classFile;
  }

  // paths can repeat, take the one with the method
  async #findClass(path: string, method: string | null): Promise<ClassItem | null> {
    let first: ClassItem | null = null;
    let tried = 0;
    for (const [number, entry] of this.index.entries.entries()) {
      if (!entry.isClass || cutName(entry.path) !== path) continue;
      const item = await this.#describeClass(number, method);
      if (item && (method === null || item.method !== null)) return item;
      first ??= item;
      tried += 1;
      if (tried >= maxListed) break;
    }
    return first;
  }

  // may be inherited
  async #findCalled({ owner, member }: CallTarget, from: number): Promise<ClassItem | null> {
    const start = this.#numberOf(owner, from);
    const queue = [start];
    const seen = new Set<number>();
    for (let number = queue.shift(); number !== undefined; number = queue.shift()) {
      if (number === null || seen.has(number)) continue;
      if (seen.size >= maxParents) break;
      seen.add(number);
      const item = await this.#describeClass(number, member);
      if (item && item.method !== null) return item;
      const classFile = item && (await this.#read(number));
      if (!classFile) continue;
      const { superName, interfaces } = classFile;
      for (const parent of superName === null ? interfaces : [superName, ...interfaces]) {
        queue.push(this.#numberOf(cutName(parent), number));
      }
    }
    return start === null ? null : this.#describeClass(start, null);
  }

  #numberOf(name: string, from: number): number | null {
    this.#names ??= new ClassNames(this.index.entries);
    return this.#names.find(name, this.index.entries[from]?.archive ?? 0);
  }

  async #readText(entry: IndexedEntry | undefined): Promise<TextFile | null> {
    const bytes = entry?.isText ? await this.index.read(entry) : null;
    if (!entry || !bytes) return null;
    const text = isText(bytes) ? decodeText(bytes) : readableParts(bytes);
    return { path: cutName(entry.path), text: text.slice(0, maxTextShown), total: text.length };
  }

  async #describeClass(number: number, method: string | null): Promise<ClassItem | null> {
    const classFile = await this.#read(number);
    if (!classFile) return null;
    const { attributes, interfaces, methods, superName } = classFile;
    const source = attributes.find((attribute) => attribute.kind === 'SourceFile');
    const found = methods.findIndex(
      ({ name, descriptor }) => method !== null && cutName(name + descriptor) === method,
    );
    return {
      ...{ entry: number, path: cutName(this.index.entries[number]?.path ?? '') },
      ...{ name: className(classFile.name), kind: classKind(classFile.flags) },
      parent: superName === null ? null : className(superName),
      interfaces: interfaces.slice(0, maxListed).map(className),
      major: classFile.version.major,
      sourceFile: source?.kind === 'SourceFile' ? cutName(source.value) : null,
      ...{ fields: classFile.fields.length, methods: methods.length },
      method: found < 0 ? null : found,
    };
  }

  async #listMembers(
    number: number,
    members: 'fields' | 'methods',
    from: number,
  ): Promise<Page<MemberItem> | null> {
    const classFile = await this.#read(number);
    if (!classFile) return null;
    return pageOf(classFile[members], from, (member, index) =>
      members === 'fields'
        ? describeField(member, index, classFile.pool)
        : describeMethod(member, index),
    );
  }

  async #listCode(
    number: number,
    index: number,
    start: { offset: number } | { line: number },
  ): Promise<CodePage | null> {
    const classFile = await this.#read(number);
    const member = classFile?.methods[index];
    if (!classFile || !member) return null;
    const code = codeOf(member);
    const offsets: number[] = [];
    const damagedAt = code && walkCode(code.code, (at) => offsets.push(at));
    // full page, so a short method is shown whole
    const lastStart = Math.max(0, offsets.length - perPage);
    const from =
      'line' in start
        ? start.line
        : clamp(offsets.findLastIndex((at) => at <= start.offset) - linesBefore, lastStart);
    const handlers = code?.handlers ?? [];
    return {
      ...pageOf(offsets, from, (at) => {
        const bytes = code?.code ?? none;
        const called = calledMethods(classFile, bytes, at)
          .map(({ owner, name, descriptor }) => ({
            ...{ owner: cutName(owner), member: cutName(name + descriptor) },
          }))
          .find(({ owner }) => this.#numberOf(owner, number) !== null);
        return { ...describeInstruction(classFile, bytes, at), target: called ?? null };
      }),
      ...{ method: describeMethod(member, index), damagedAt },
      handlers: handlers
        .slice(0, maxListed)
        .map(
          ({ start: first, end, handler, catchType }) =>
            `${first} to ${end}, continues at ${handler}: ${catchType === null ? 'anything' : className(catchType)}`,
        ),
      moreHandlers: Math.max(0, handlers.length - maxListed),
    };
  }
}

const none = new Uint8Array();
const clamp = (value: number, max: number) => Math.min(Math.max(0, value), max);
const className = (name: string) => cutName(name.replaceAll('/', '.'));

const codeOf = ({ attributes }: Member): Code | null =>
  attributes.find((attribute) => attribute.kind === 'Code') ?? null;

function describeMethod(member: Member, number: number): MemberItem {
  const code = codeOf(member);
  let instructions = 0;
  if (code) walkCode(code.code, () => (instructions += 1));
  return {
    ...{ number, modifiers: methodModifiers(member.flags), name: cutName(member.name) },
    ...{ descriptor: cutName(member.descriptor), detail: code && String(instructions) },
  };
}

function describeField(member: Member, number: number, pool: ConstantPool): MemberItem {
  const attribute = member.attributes.find(({ kind }) => kind === 'ConstantValue');
  const constant = attribute?.kind === 'ConstantValue' ? pool.at(attribute.constant) : undefined;
  let detail: string | null = null;
  if (constant?.tag === 'String') detail = excerpt(pool.utf8(constant.value));
  else if (constant && 'value' in constant) detail = String(constant.value);
  return {
    ...{ number, modifiers: fieldModifiers(member.flags), name: cutName(member.name) },
    ...{ descriptor: cutName(member.descriptor), detail },
  };
}

/** `query` in lower case */
export function pageOfTexts(
  texts: readonly FoundText[],
  query: string,
  from: number,
  incomplete: boolean,
): Replies['texts'] {
  const page = pageOf(texts, from, (text) => ({
    text: excerpt(text.value, Math.max(0, text.value.toLowerCase().indexOf(query))),
    ...{ hiding: text.hiding, from: text.from === undefined ? null : excerpt(text.from) },
    ...{ path: cutName(text.entry.path), method: text.method && cutName(text.method) },
    ...{ offset: text.offset, count: text.count },
  }));
  return { ...page, incomplete };
}

export function pageOf<Item, Shown>(
  all: readonly Item[],
  from: number,
  describe: (item: Item, index: number) => Shown,
): Page<Shown> {
  // numbers from the page, could be NaN
  const start = clamp(Math.floor(from) || 0, Math.max(0, all.length - 1));
  const items = all.slice(start, start + perPage).map((item, i) => describe(item, start + i));
  return { items, from: start, total: all.length };
}

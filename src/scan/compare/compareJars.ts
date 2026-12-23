import { parseClass } from '../classfile/classFile';
import type { JarContents } from '../contents/jarContents';
import type { IndexedEntry } from '../contents/jarIndex';
import type { FoundText } from '../contents/textIndex';
import { cutName } from '../extract/excerpt';
import { decodeText } from '../extract/text';
import type { Limits } from '../limits';
import type { Progress, ScanResult } from '../messages';
import { AddressLog } from './addresses';
import { compareClasses, isRebuilt } from './compareClasses';
import { compareFindings } from './compareFindings';
import { equalBytes } from './equalBytes';
import { compareStarts, isServiceFile } from './compareStarts';
import { pairEntries } from './pairEntries';
import {
  classChanges,
  fileChanges,
  type ChangedClass,
  type ChangedFile,
  type Difference,
  type FileChange,
} from './protocol';

export interface Scanned {
  result: ScanResult;
  contents: JarContents;
}

export interface Changes {
  classes: ChangedClass[];
  files: ChangedFile[];
  texts: FoundText[];
  textsIncomplete: boolean;
}

const maxMembers = 50;
const maxAllMembers = 200_000;

export async function compareJars(
  before: Scanned,
  after: Scanned,
  limits: Limits,
  onProgress: (progress: Progress) => void,
): Promise<{ difference: Difference; changes: Changes }> {
  const comparison = new JarComparison(before.contents, after.contents, limits, onProgress);
  await comparison.run();
  const { changes, same } = comparison;
  const findings = compareFindings(
    { findings: before.result.findings ?? [], contents: before.contents },
    { findings: after.result.findings ?? [], contents: after.contents },
    (path) => comparison.pathBefore(path),
  );
  const count = <Change extends string>(
    kinds: readonly Change[],
    items: readonly { change: Change }[],
  ) =>
    Object.fromEntries(
      kinds.map((kind) => [kind, items.filter(({ change }) => change === kind).length]),
    ) as Record<Change, number>;
  const difference: Difference = {
    ...{ findings, same },
    classes: count(classChanges, changes.classes),
    files: count(fileChanges, changes.files),
    initialisers: changes.classes.filter(hasInitialiser).length,
    ...(await compareStarts(before.contents.index, after.contents.index, comparison.services)),
    addresses: comparison.addresses.list(),
    texts: changes.texts.length,
  };
  return { difference, changes };
}

/** runs as soon as the class is used, a usual place for injected code */
export const hasInitialiser = ({ members }: ChangedClass) =>
  members[0]?.name === '<clinit>' && ['added', 'changed'].includes(members[0].change);

class JarComparison {
  readonly changes: Changes;
  readonly same = { classes: 0, files: 0 };
  readonly addresses = new AddressLog();
  // changed files in META-INF/services
  readonly services: { before: IndexedEntry | null; after: IndexedEntry | null }[] = [];
  readonly #before: JarContents;
  readonly #after: JarContents;
  readonly #limits: Limits;
  readonly #onProgress: (progress: Progress) => void;
  readonly #progress: Progress;
  readonly #totals = [{ bytes: 0 }, { bytes: 0 }] as const;
  readonly #numbers = [new Map<IndexedEntry, number>(), new Map<IndexedEntry, number>()] as const;
  readonly #archives: readonly [IndexedEntry[][], IndexedEntry[][]];
  // nested jar -> its path in the first file
  readonly #paths = new Map<string, string>();
  readonly #alone: { before: IndexedEntry[]; after: IndexedEntry[] } = { before: [], after: [] };
  #members = 0;

  constructor(
    before: JarContents,
    after: JarContents,
    limits: Limits,
    onProgress: (progress: Progress) => void,
  ) {
    this.#before = before;
    this.#after = after;
    this.#limits = limits;
    this.#onProgress = onProgress;
    this.#progress = { done: 0, total: after.index.entries.length, entry: '' };
    this.#archives = [groupArchives(before), groupArchives(after)];
    for (const [side, { index }] of [before, after].entries()) {
      for (const [number, entry] of index.entries.entries())
        this.#numbers[side]?.set(entry, number);
    }
    const texts = after.texts.missingFrom(before.texts);
    this.changes = {
      ...{ classes: [], files: [], texts },
      textsIncomplete: before.texts.incomplete || after.texts.incomplete,
    };
    for (const { value } of before.texts.search('', false)) this.addresses.addBefore(value);
    for (const { value, entry } of texts) this.addresses.addAfter(value, entry.path);
  }

  async run(): Promise<void> {
    await this.#compareArchives(0, 0);
    await this.#findMoved();
    for (const entry of this.#alone.before) await this.#addAlone(entry, null);
    for (const entry of this.#alone.after) await this.#addAlone(null, entry);
    const byPath = (a: { path: string }, b: { path: string }) =>
      a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
    this.changes.files.sort(byPath);
    this.changes.classes.sort(
      (a, b) => Number(hasInitialiser(b)) - Number(hasInitialiser(a)) || byPath(a, b),
    );
  }

  pathBefore(path: string): string {
    const moved = this.#paths.get(path);
    if (moved !== undefined) return moved;
    for (let at = path.lastIndexOf('!/'); at > 0; at = path.lastIndexOf('!/', at - 1)) {
      const known = this.#paths.get(path.slice(0, at));
      if (known !== undefined) return known + path.slice(at);
    }
    return path;
  }

  async #compareArchives(before: number, after: number): Promise<void> {
    const old = this.#archives[0][before] ?? [];
    for (const pair of pairEntries(old, this.#archives[1][after] ?? [])) {
      const { before: first, after: second } = pair;
      if (first && second) await this.#comparePair(first, second);
      else if (first) this.#alone.before.push(first);
      else if (pair.after) this.#alone.after.push(pair.after);
    }
  }

  async #comparePair(before: IndexedEntry, after: IndexedEntry): Promise<void> {
    this.#step(after);
    if (before.path !== after.path) this.#paths.set(after.path, before.path);
    const [first, second] = [await this.#read(0, before), await this.#read(1, after)];
    if (first && before.isText) this.addresses.addBefore(this.#textOf(first));
    if (second && after.isText) this.addresses.addAfter(this.#textOf(second), after.path);
    const isClass = before.isClass || after.isClass;
    const isEqual = first && second && equalBytes(first, second);
    if (isEqual) {
      this.#addSame(before, after);
      return;
    }
    if (isClass) return this.#addClass(before, after, first, second);
    this.#addFile(first && second ? 'changed' : 'unclear', before, after);
    if (isServiceFile(after.path)) this.services.push({ before, after });
    const archives = [this.#before.index.archiveIn(before), this.#after.index.archiveIn(after)];
    const [old, now] = archives;
    if (old !== undefined && now !== undefined) await this.#compareArchives(old, now);
  }

  #addSame(before: IndexedEntry, after: IndexedEntry): void {
    if (before.entry.name !== after.entry.name) {
      if (after.isClass) this.#pushClass('moved', before, after);
      else this.#addFile('moved', before, after);
    } else this.#countSame(after);
    for (const inner of this.#inside(1, after)) this.#countSame(inner, true);
  }

  #countSame(entry: IndexedEntry, withInside = false): void {
    if (entry.isClass) this.same.classes += 1;
    else if (!isFolder(entry)) this.same.files += 1;
    if (withInside) for (const inner of this.#inside(1, entry)) this.#countSame(inner, true);
  }

  #inside(side: 0 | 1, entry: IndexedEntry): IndexedEntry[] {
    const archive = (side === 0 ? this.#before : this.#after).index.archiveIn(entry);
    return archive === undefined ? [] : (this.#archives[side][archive] ?? []);
  }

  #countInside(side: 0 | 1, entry: IndexedEntry): number {
    const inside = this.#inside(side, entry);
    return inside.reduce((sum, inner) => sum + this.#countInside(side, inner), inside.length);
  }

  // The central directory only gives candidates, the bytes are compared.
  async #findMoved(): Promise<void> {
    const keyOf = ({ entry }: IndexedEntry) => `${entry.size} ${entry.crc32}`;
    const old = new Map(
      this.#alone.before
        .filter(({ entry }) => entry.size > 0)
        .map((entry) => [keyOf(entry), entry]),
    );
    const moved = new Set<IndexedEntry>();
    for (const entry of this.#alone.after) {
      const other = old.get(keyOf(entry));
      if (!other) continue;
      this.#step(entry);
      const [first, second] = [await this.#read(0, other), await this.#read(1, entry)];
      if (!first || !second || !equalBytes(first, second)) continue;
      old.delete(keyOf(entry));
      moved.add(other).add(entry);
      this.#paths.set(entry.path, other.path);
      this.#addSame(other, entry);
    }
    this.#alone.before = this.#alone.before.filter((entry) => !moved.has(entry));
    this.#alone.after = this.#alone.after.filter((entry) => !moved.has(entry));
  }

  async #addAlone(before: IndexedEntry | null, after: IndexedEntry | null): Promise<void> {
    const entry = after ?? before;
    if (!entry || isFolder(entry)) return;
    this.#step(entry);
    const change = after ? 'added' : 'removed';
    if (entry.isClass) return this.#pushClass(change, before, after);
    this.#addFile(change, before, after);
    if (isServiceFile(entry.path)) this.services.push({ before, after });
    if (!entry.isText) return;
    const bytes = await this.#read(after ? 1 : 0, entry);
    if (!bytes) return;
    if (after) this.addresses.addAfter(this.#textOf(bytes), entry.path);
    else this.addresses.addBefore(this.#textOf(bytes));
  }

  #addClass(
    before: IndexedEntry,
    after: IndexedEntry,
    first: Uint8Array | null,
    second: Uint8Array | null,
  ): void {
    const old = first && parseClass(first);
    const now = second && parseClass(second);
    const difference =
      old?.ok && now?.ok
        ? compareClasses(old.classFile, now.classFile, () => this.#onProgress(this.#progress))
        : null;
    if (!difference) return this.#pushClass('unclear', before, after);
    this.#pushClass(isRebuilt(difference) ? 'rebuilt' : 'changed', before, after, difference);
  }

  #pushClass(
    change: ChangedClass['change'],
    before: IndexedEntry | null,
    after: IndexedEntry | null,
    { parts, members }: Pick<ChangedClass, 'parts' | 'members'> = { parts: [], members: [] },
  ): void {
    const first = members.findIndex(({ name }) => name === '<clinit>');
    const sorted = first < 0 ? members : [...members.splice(first, 1), ...members];
    const kept = sorted.slice(0, this.#members < maxAllMembers ? maxMembers : 1);
    this.#members += kept.length;
    this.changes.classes.push({
      ...this.#describe(change, before, after),
      ...{ parts, members: kept, moreMembers: sorted.length - kept.length },
    });
  }

  #addFile(change: FileChange, before: IndexedEntry | null, after: IndexedEntry | null): void {
    if ((!before || isFolder(before)) && (!after || isFolder(after))) return;
    const isJar = [before && this.#before.index.archiveIn(before) !== undefined].concat(
      after && this.#after.index.archiveIn(after) !== undefined,
    );
    const only = isJar.some(Boolean) && change !== 'changed' ? (after ?? before) : null;
    this.changes.files.push({
      ...this.#describe(change, before, after),
      ...{ size: after?.entry.size ?? null, sizeBefore: before?.entry.size ?? null },
      isText: (after ?? before)?.isText ?? false,
      inside: only && this.#countInside(after ? 1 : 0, only),
    });
  }

  #describe<Change>(change: Change, before: IndexedEntry | null, after: IndexedEntry | null) {
    const path = (after ?? before)?.path ?? '';
    return {
      ...{ change, path: cutName(path) },
      was: before && before.path !== path ? cutName(before.path) : null,
      entry: after && (this.#numbers[1].get(after) ?? null),
      entryBefore: before && (this.#numbers[0].get(before) ?? null),
    };
  }

  #read(side: 0 | 1, entry: IndexedEntry): Promise<Uint8Array | null> {
    const { index } = side === 0 ? this.#before : this.#after;
    return index.read(entry, this.#totals[side], () => this.#onProgress(this.#progress));
  }

  #textOf(bytes: Uint8Array): string {
    return decodeText(bytes.subarray(0, this.#limits.textBytes));
  }

  #step({ path }: IndexedEntry): void {
    this.#progress.entry = path;
    this.#progress.done = Math.min(this.#progress.done + 1, this.#progress.total);
    this.#onProgress(this.#progress);
  }
}

const isFolder = ({ entry, isClass }: IndexedEntry) =>
  entry.name.endsWith('/') && entry.size === 0 && !isClass;

function groupArchives({ index }: JarContents): IndexedEntry[][] {
  const archives: IndexedEntry[][] = [];
  for (const entry of index.entries) (archives[entry.archive] ??= []).push(entry);
  return archives;
}

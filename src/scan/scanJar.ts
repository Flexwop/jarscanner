import {
  parseClass,
  previewMinor,
  type ClassFile,
  type ClassNote,
  type ClassVersion,
} from './classfile/classFile';
import type { StepBudget } from './bytecode/fold';
import { JarContents } from './contents/jarContents';
import type { IndexedEntry } from './contents/jarIndex';
import { readClassFacts, readSharedFacts, type ClassFacts, type Place } from './extract/classFacts';
import { detectFileType, headBytes } from './extract/fileType';
import { isPacked } from './extract/packed';
import { SharedValues } from './extract/sharedValues';
import { binaryName, decodeText, isText, pictureName, readableParts } from './extract/text';
import type { Finding } from './findings';
import { digest, hashFile, type Hashes } from './hash/hashFile';
import type { Limits } from './limits';
import type { Progress, ScanResult } from './messages';
import type { Descriptor, DescriptorFormat } from './metadata/descriptor';
import { parseManifest } from './metadata/manifest';
import { fillJarVersion } from './metadata/modsToml';
import { declaredJars, listsJars } from './metadata/nestedJars';
import { descriptorFormat, readDescriptor, unreadDescriptor } from './metadata/readDescriptor';
import { ProblemLog, type ProblemKind } from './problems';
import { RuleRun } from './rules/ruleRun';
import type { ReadClass } from './rules/secretRules';
import { checkSignature, signatureFile } from './signature/checkSignature';
import { BlobReader } from './zip/blobReader';
import { readDirectory } from './zip/centralDirectory';
import { findDirectory, type DirectoryLocation } from './zip/endRecord';
import { deflated, readEntryData, stored } from './zip/entryData';
import { encryptedFlag, findLocalEntry, locateData } from './zip/localHeader';

// java.util.zip.ZipFile returns "A.class/" when asked for "A.class", so classes can hide as
// folders
const classPattern = /\.class\/?$/;
// JarFile ignores case here
export const manifestPattern = /^META-INF\/MANIFEST\.MF\/?$/i;
// https://security.snyk.io/research/zip-slip-vulnerability, https://trojansource.codes/
const trickyPath = /(?:^|[\\/])\.\.(?:[\\/]|$)|^[\\/]|^[a-z]:|[\p{Cc}\u202a-\u202e\u2066-\u2069]/iu;
const maxDescriptors = 20;
const maxSigners = 10;
const archivePattern = /\.(jar|zip)\/?$/i;

/** Rejects only if the file is unreadable. Fills `contents` for later questions. */
export async function scanJar(
  file: Blob,
  limits: Limits,
  onProgress: (progress: Progress) => void,
  contents = new JarContents(limits),
): Promise<ScanResult> {
  const scan = new JarScan(limits, onProgress, contents);
  await scan.run(file);
  return scan.result;
}

class JarScan {
  readonly #limits: Limits;
  readonly #onProgress: (progress: Progress) => void;
  readonly #problems = new ProblemLog();
  readonly #total = { bytes: 0 };
  readonly #progress: Progress = { done: 0, total: 0, entry: '' };
  readonly #rules: RuleRun;
  readonly #contents: JarContents;
  readonly #shared = new SharedValues<IndexedEntry>();
  readonly #foldBudget: StepBudget;
  #complete = false;
  #findings: Finding[] | null = null;
  #hashes: Hashes | null = null;
  readonly #descriptors: Descriptor[] = [];
  #jarVersion: string | null = null;
  #entries = 0;
  #nestedArchives = 0;
  #nestedEntries = 0;
  #declaredArchives = 0;
  #classes = 0;
  #previewClasses = 0;
  #oldest: ClassVersion | null = null;
  #newest: ClassVersion | null = null;

  constructor(limits: Limits, onProgress: (progress: Progress) => void, contents: JarContents) {
    this.#limits = limits;
    this.#contents = contents;
    this.#rules = new RuleRun(limits);
    this.#foldBudget = { steps: limits.foldSteps };
    this.#onProgress = onProgress;
  }

  get result(): ScanResult {
    return {
      findings: this.#findings,
      hashes: this.#hashes,
      descriptors: this.#descriptors.map((d) => fillJarVersion(d, this.#jarVersion)),
      entries: this.#entries,
      nestedArchives: this.#nestedArchives,
      nestedEntries: this.#nestedEntries,
      declaredArchives: this.#declaredArchives,
      classes: this.#classes,
      previewClasses: this.#previewClasses,
      versions:
        this.#oldest && this.#newest ? { oldest: this.#oldest, newest: this.#newest } : null,
      problems: this.#problems.list(),
    };
  }

  async run(file: Blob): Promise<void> {
    if (file.size > this.#limits.fileBytes) {
      this.#problem('file-too-large', '');
      return;
    }
    await this.#readArchive(file, null, 0);
    this.#hashes = await hashFile(file, () => this.#onProgress(this.#progress));
    if (this.#entries > 0) {
      if (this.#hashes) this.#rules.addHashes('', this.#hashes);
      await this.#readAgain();
      if (this.#complete) await this.#readSignature();
      for (const descriptor of this.#descriptors) this.#rules.addDescriptor(descriptor);
      this.#findings = await this.#rules.finish(this.#descriptors, {
        complete: this.#complete,
        intact: this.#complete && this.#problems.list().length === 0,
        onProgress: () => this.#onProgress(this.#progress),
        fileName: file instanceof File ? file.name : '',
        readClass: this.#classReader(),
      });
      if (this.#contents.isForComparison) this.#contents.places = this.#rules.places();
    }
  }

  #problem(kind: ProblemKind, path: string, detail?: string): void {
    this.#problems.add(kind, path, detail);
    this.#rules.addProblem(kind, path);
  }

  // `container`: the entry this archive is in
  async #readArchive(file: Blob, container: IndexedEntry | null, depth: number): Promise<void> {
    const reader = new BlobReader(file);
    const archivePath = container?.path ?? '';
    const end = await findDirectory(reader);
    if (!end.ok) {
      const nested = depth > 0 && end.kind === 'not-a-zip';
      this.#problem(nested ? 'nested-not-a-zip' : end.kind, archivePath);
      return;
    }
    if (end.directory.base > 0 || end.directory.trailing > 0) {
      this.#problem('extra-data', archivePath);
    }

    const seen = this.#entries + this.#nestedEntries;
    const { entries, problem } = await readDirectory(reader, end.directory, {
      ...this.#limits,
      entries: this.#limits.entries - seen,
    });
    if (problem) this.#problem(problem, archivePath);
    if (depth === 0) {
      this.#entries = entries.length;
      this.#progress.total = entries.length;
    } else {
      this.#nestedArchives += 1;
      this.#nestedEntries += entries.length;
    }

    const names = new Set<string>();
    const ranges: DataRange[] = [];
    const jars: ArchiveJars = { declared: new Set(), withClasses: [] };
    for (const indexed of this.#contents.index.add(reader, container, entries)) {
      const { entry, path } = indexed;
      // duplicate folders are harmless
      if (names.has(entry.name) && !(entry.name.endsWith('/') && entry.size === 0))
        this.#problem('duplicate-name', path);
      names.add(entry.name);
      if (trickyPath.test(entry.name)) this.#problem('path-tricks', path);
      if (depth === 0) this.#progress.entry = entry.name;
      this.#onProgress(this.#progress);
      const described = this.#descriptors.length;
      const range = await this.#readEntry(reader, indexed, depth, jars);
      const format = this.#metadataFormat(path, depth);
      if (format && this.#descriptors.length === described) {
        this.#descriptors.push(unreadDescriptor(path, format));
      }
      if (range) ranges.push(range);
      if (depth === 0) this.#progress.done += 1;
      if (this.#total.bytes > this.#limits.totalBytes) return;
    }
    if (depth === 0) this.#complete = !problem;
    this.#checkOverlaps(ranges, end.directory);
    if (!problem && ranges.length === entries.length) {
      await this.#findUnlisted(reader, ranges, end.directory, archivePath);
    }
    if (!problem) this.#compareJars(jars, archivePath);
    if (depth === 0) {
      this.#rules.addTimes(
        entries
          .filter(({ name }) => classPattern.test(name))
          .map(({ name, time }) => ({ path: name, time })),
      );
    }
  }

  async #readEntry(
    reader: BlobReader,
    indexed: IndexedEntry,
    depth: number,
    jars: ArchiveJars,
  ): Promise<DataRange | null> {
    const { entry, path } = indexed;
    const isClass = classPattern.test(entry.name);
    if (isClass) this.#rules.addClassName(path);
    const local = await locateData(reader, entry);
    if (!local) {
      this.#problem('unreadable-entry', path, 'its data is outside the file');
      return null;
    }
    if (local.name !== entry.name) {
      this.#problem('renamed-entry', path, `at the data it is called ${local.name.slice(0, 300)}`);
    } else if (!local.matches) this.#problem('header-mismatch', path);
    const range = {
      path,
      start: entry.localHeader,
      end: local.start + entry.compressedSize,
    };

    if (entry.flags & encryptedFlag) {
      this.#problem('encrypted', path);
      return range;
    }
    if (entry.method !== stored && entry.method !== deflated) {
      this.#problem('unsupported-method', path, `method ${entry.method}`);
      return range;
    }

    const isArchive = archivePattern.test(entry.name);
    const format = this.#metadataFormat(path, depth);
    const inner = depth > 0 ? descriptorFormat(entry.name) : null;
    const isManifest = depth === 0 && manifestPattern.test(path);
    const read = (keep: number) =>
      readEntryData(reader, local.start, entry, {
        limits: this.#limits,
        maxBytes: isClass ? this.#limits.classBytes : this.#limits.entryBytes,
        total: this.#total,
        keep,
        onChunk: () => this.#onProgress(this.#progress),
      });
    const isPicture = pictureName.test(entry.name);
    const isList = listsJars(entry.name);
    const known =
      isPicture ||
      isList ||
      isClass ||
      isArchive ||
      isManifest ||
      format !== null ||
      inner !== null;
    const enough = binaryName.test(entry.name) ? headBytes : this.#limits.textBytes;
    let data = await read(known ? Infinity : enough);
    const type = data.status === 'complete' ? detectFileType(data.bytes) : null;
    // code under any name, so read all of it
    const isCode = type === 'class' || type === 'zip' || type === 'windows';
    if (data.status === 'complete' && !data.whole && isCode) {
      data = await read(Infinity);
    }
    this.#rules.addHuge(path, entry.size, entry.compressedSize);
    if (data.status === 'corrupt') {
      this.#problem('unreadable-entry', path, 'its compressed data is damaged');
      return range;
    }
    if (data.status === 'stopped') {
      this.#problem(data.kind, path);
      return range;
    }

    if (!data.matches) this.#problem('checksum', path);
    if (data.irregular) this.#problem('irregular-data', path);
    const { bytes } = data;
    this.#rules.addFile(path, type);
    if (isPicture) this.#rules.addPicture(path, bytes);
    this.#rules.addSerialized(path, bytes);
    if (type === 'windows') this.#rules.addWindowsProgram(path, bytes);
    if (data.whole && (type === 'zip' || type === 'windows')) {
      const hashes = await digest(bytes);
      if (hashes) this.#rules.addHashes(path, hashes);
    }
    if (type === null && isPacked(entry.name, bytes)) this.#rules.addPacked(path);
    if (isList && bytes.length <= this.#limits.metadataBytes) {
      const source = new TextDecoder().decode(bytes);
      for (const name of declaredJars(entry.name, source)) jars.declared.add(name);
    }
    if (isManifest) this.#readManifest(bytes, path);
    if (format) this.#readDescriptor(bytes, path, format);
    else if (inner) this.#rules.addDescriptor(this.#describe(bytes, path, inner));
    if (isClass || type === 'class') this.#readClass(bytes, indexed);
    else if (isArchive || type === 'zip') {
      if (this.#mayDescend(path, depth)) {
        const before = this.#classes;
        await this.#readArchive(new Blob([bytes]), indexed, depth + 1);
        if (this.#classes > before) jars.withClasses.push(entry.name);
      }
    } else if (isText(bytes)) {
      indexed.isText = true;
      this.#rules.addText(path, decodeText(bytes));
    } else if (type === null && !binaryName.test(entry.name)) {
      // the page has to be able to show a match
      indexed.isText = this.#rules.addText(path, readableParts(bytes));
    }
    return range;
  }

  // only the outer archive counts
  #metadataFormat(path: string, depth: number): DescriptorFormat | null {
    // duplicates are reported anyway, don't describe thousands of them
    return depth === 0 && this.#descriptors.length < maxDescriptors ? descriptorFormat(path) : null;
  }

  #readDescriptor(bytes: Uint8Array, path: string, format: DescriptorFormat): void {
    this.#descriptors.push(this.#describe(bytes, path, format));
  }

  #describe(bytes: Uint8Array, path: string, format: DescriptorFormat): Descriptor {
    return bytes.length > this.#limits.metadataBytes
      ? unreadDescriptor(path, format, 'It is too large to be read.')
      : readDescriptor(path, format, bytes);
  }

  #readManifest(bytes: Uint8Array, path: string): void {
    if (bytes.length > this.#limits.metadataBytes) return;
    const manifest = parseManifest(new TextDecoder().decode(bytes));
    this.#rules.addManifest(path, manifest);
    this.#jarVersion = manifest.get('implementation-version')?.trim().slice(0, 100) || null;
  }

  #mayDescend(path: string, depth: number): boolean {
    if (depth >= this.#limits.nestedDepth) {
      this.#problem('nested-too-deep', path);
      return false;
    }
    if (this.#nestedArchives >= this.#limits.nestedArchives) {
      this.#problem('too-many-nested', path);
      return false;
    }
    return true;
  }

  #readClass(bytes: Uint8Array, indexed: IndexedEntry): void {
    const { path } = indexed;
    indexed.isClass = true;
    const parsed = parseClass(bytes);
    if (!parsed.ok) {
      this.#problem('malformed-class', path, parsed.message);
      return;
    }
    const { version, notes } = parsed.classFile;
    this.#classes += 1;
    if (version.minor === previewMinor && version.major >= 56) this.#previewClasses += 1;
    if (!this.#oldest || isOlder(version, this.#oldest)) this.#oldest = version;
    if (!this.#newest || isOlder(this.#newest, version)) this.#newest = version;
    if (notes.length > 0) {
      this.#problem('unusual-class', path, describeNotes(parsed.classFile));
    }

    const facts = readClassFacts(parsed.classFile, this.#foldBudget);
    for (const place of facts.damaged) this.#problem('damaged-code', path, describe(place));
    if (facts.incomplete) this.#problem('class-too-complex', path);
    this.#rules.addClass(path, parsed.classFile, facts);
    this.#shared.add(indexed, facts);
    for (const text of facts.texts) this.#contents.texts.add(indexed, text);
  }

  // loaders only load the nested jars named in the metadata
  #compareJars({ declared, withClasses }: ArchiveJars, archivePath: string): void {
    const prefix = archivePath === '' ? '' : `${archivePath}!/`;
    for (const name of withClasses) {
      if (declared.has(name)) this.#declaredArchives += 1;
      else this.#rules.addUndeclaredJar(prefix + name);
    }
  }

  // second pass, only few jars are signed
  async #readSignature(): Promise<void> {
    const own = this.#contents.index.entries.filter(({ archive }) => archive === 0);
    const byName = new Map(own.map((indexed) => [indexed.entry.name, indexed]));
    const manifest = own.find(({ path }) => manifestPattern.test(path));
    const files = own.filter(({ path }) => signatureFile.test(path)).slice(0, maxSigners);
    if (!manifest || files.length === 0) return;
    const total = { bytes: 0 };
    const onChunk = () => this.#onProgress(this.#progress);
    const read = async (indexed: IndexedEntry | undefined) =>
      indexed && total.bytes < this.#limits.totalBytes
        ? this.#contents.index.read(indexed, total, onChunk)
        : null;
    const signed = await read(manifest);
    const signatures: { name: string; bytes: Uint8Array }[] = [];
    for (const file of files) {
      const bytes = await read(file);
      if (bytes) signatures.push({ name: file.path, bytes });
    }
    if (!signed || signatures.length === 0) return;
    const check = await checkSignature(signed, signatures, [...byName.keys()], (name) =>
      read(byName.get(name)),
    );
    this.#rules.addSignature(check);
  }

  // classes that use values from other classes
  async #readAgain(): Promise<void> {
    const total = { bytes: 0 };
    for (const indexed of this.#shared.readers(true)) {
      const facts = await this.#readShared(indexed, total);
      if (facts) this.#shared.improve(facts.writes);
    }
    for (const indexed of this.#shared.readers()) {
      const facts = await this.#readShared(indexed, total);
      if (!facts) continue;
      this.#rules.addSharedFacts(indexed.path, facts);
      for (const text of facts.texts) this.#contents.texts.add(indexed, text);
    }
    if (this.#shared.incomplete) this.#rules.addUnfinished();
  }

  #classReader(): (path: string) => Promise<ReadClass | null> {
    const classes = new Map<string, IndexedEntry>();
    for (const indexed of this.#contents.index.entries) {
      if (indexed.isClass && !classes.has(indexed.path)) classes.set(indexed.path, indexed);
    }
    const total = { bytes: 0 };
    const isShared = new Set(this.#shared.readers());
    return async (path) => {
      const indexed = classes.get(path);
      if (!indexed || total.bytes > this.#limits.flowBytes) return null;
      const onChunk = () => this.#onProgress(this.#progress);
      const bytes = await this.#contents.index.read(indexed, total, onChunk);
      const parsed = bytes && parseClass(bytes);
      if (!parsed?.ok) return null;
      return {
        classFile: parsed.classFile,
        facts: readClassFacts(parsed.classFile, this.#foldBudget),
        shared: isShared.has(indexed) ? await this.#readShared(indexed, total) : null,
      };
    };
  }

  async #readShared(indexed: IndexedEntry, total: { bytes: number }): Promise<ClassFacts | null> {
    if (this.#foldBudget.steps <= 0 || total.bytes > this.#limits.totalBytes) {
      this.#shared.incomplete = true;
      return null;
    }
    const onChunk = () => this.#onProgress(this.#progress);
    const bytes = await this.#contents.index.read(indexed, total, onChunk);
    const parsed = bytes && parseClass(bytes);
    if (!parsed?.ok) return null;
    return readSharedFacts(
      ...([parsed.classFile, this.#foldBudget, this.#shared] as const),
      (key, decrypts) => this.#shared.offers(key, decrypts),
    );
  }

  // local entries that the central directory doesn't list
  async #findUnlisted(
    reader: BlobReader,
    ranges: DataRange[],
    directory: DirectoryLocation,
    archivePath: string,
  ): Promise<void> {
    const prefix = archivePath === '' ? '' : `${archivePath}!/`;
    let end = 0;
    for (const { start, end: next } of [...ranges, { start: directory.start, end: Infinity }]) {
      const name = start > end ? await findLocalEntry(reader, end, start) : null;
      if (name !== null) this.#problem('unlisted-entry', prefix + name);
      end = Math.max(end, next);
    }
  }

  // overlapping entries: two readers see different files, and zip bombs
  #checkOverlaps(ranges: DataRange[], directory: DirectoryLocation): void {
    ranges.sort((a, b) => a.start - b.start);
    let previousEnd = 0;
    for (const { path, start, end } of ranges) {
      if (start < previousEnd || end > directory.start) this.#problem('overlap', path);
      previousEnd = Math.max(previousEnd, end);
    }
  }
}

interface ArchiveJars {
  // as declared, may not exist
  declared: Set<string>;
  withClasses: string[];
}

interface DataRange {
  path: string;
  start: number;
  end: number;
}

function describe({ method, offset }: Place): string {
  return offset === null ? `method ${method}` : `method ${method}, offset ${offset}`;
}

function describeNotes({ notes, version }: ClassFile): string {
  const texts: Record<ClassNote, string> = {
    'unknown-version': `class file version ${version.major}.${version.minor} is not a known one`,
    'invalid-utf8': 'has text that is not valid modified UTF-8',
    'bad-attribute': 'has an attribute that does not parse',
    'trailing-bytes': 'has bytes after its end',
  };
  return notes.map((note) => texts[note]).join(', ');
}

function isOlder(a: ClassVersion, b: ClassVersion): boolean {
  return a.major < b.major || (a.major === b.major && a.minor < b.minor);
}

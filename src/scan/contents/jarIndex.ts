import type { Limits } from '../limits';
import { BlobReader } from '../zip/blobReader';
import type { ZipEntry } from '../zip/centralDirectory';
import { deflated, readEntryData, stored } from '../zip/entryData';
import { encryptedFlag, locateData } from '../zip/localHeader';

export interface IndexedEntry {
  // e.g. `META-INF/jars/lib.jar!/com/example/A.class`
  path: string;
  entry: ZipEntry;
  // 0 is the file itself
  archive: number;
  // parsed as a class, whatever its name is
  isClass: boolean;
  isText: boolean;
}

/** Finds entries again after the scan. Only keeps the archives around the last entry it read. */
export class JarIndex {
  readonly entries: IndexedEntry[] = [];
  readonly #limits: Limits;
  // null for the file itself
  readonly #containers: (IndexedEntry | null)[] = [];
  readonly #archives = new Map<IndexedEntry, number>();
  #open: { archive: number; reader: BlobReader }[] = [];

  constructor(limits: Limits) {
    this.#limits = limits;
  }

  // the file itself (container null) has to come first
  add(reader: BlobReader, container: IndexedEntry | null, entries: ZipEntry[]): IndexedEntry[] {
    const archive = this.#containers.push(container) - 1;
    if (container) this.#archives.set(container, archive);
    else this.#open = [{ archive, reader }];
    const prefix = container ? `${container.path}!/` : '';
    const added = entries.map((entry) => ({
      ...{ path: prefix + entry.name, entry, archive, isClass: false, isText: false },
    }));
    // not push(...added), 100,000 arguments are too many
    for (const entry of added) this.entries.push(entry);
    return added;
  }

  // undefined if it's no archive or wasn't opened
  archiveIn(entry: IndexedEntry): number | undefined {
    return this.#archives.get(entry);
  }

  // `total` adds up over several calls
  async read(
    { entry, archive, isClass }: IndexedEntry,
    total = { bytes: 0 },
    onChunk: () => void = () => undefined,
  ): Promise<Uint8Array<ArrayBuffer> | null> {
    const reader = await this.#reader(archive, total, onChunk);
    if (!reader || entry.flags & encryptedFlag) return null;
    if (entry.method !== stored && entry.method !== deflated) return null;
    const local = await locateData(reader, entry);
    if (!local) return null;
    const data = await readEntryData(reader, local.start, entry, {
      ...{ limits: this.#limits, total, keep: Infinity, onChunk },
      maxBytes: isClass ? this.#limits.classBytes : this.#limits.entryBytes,
    });
    return data.status === 'complete' ? data.bytes : null;
  }

  async #reader(
    archive: number,
    total: { bytes: number },
    onChunk: () => void,
  ): Promise<BlobReader | null> {
    const open = this.#open.find((opened) => opened.archive === archive);
    if (open) return open.reader;
    const container = this.#containers[archive];
    if (!container) return null;
    const bytes = await this.read(container, total, onChunk);
    if (!bytes) return null;
    const reader = new BlobReader(new Blob([bytes]));
    const outer = this.#open.findIndex((opened) => opened.archive === container.archive);
    this.#open = [...this.#open.slice(0, outer + 1), { archive, reader }];
    return reader;
  }
}

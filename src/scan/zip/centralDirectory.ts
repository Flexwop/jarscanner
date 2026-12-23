import type { Limits } from '../limits';
import type { BlobReader } from './blobReader';
import type { DirectoryLocation } from './endRecord';
import { viewOf } from './littleEndian';
import { applyZip64 } from './zip64Extra';

// APPNOTE 4.3.12
const signature = 0x02014b50;
const headerBytes = 46;

export interface ZipEntry {
  name: string;
  flags: number;
  method: number;
  crc32: number;
  compressedSize: number;
  size: number;
  // MS-DOS date and time in one number (APPNOTE 4.4.6)
  time: number;
  // absolute position
  localHeader: number;
}

export interface DirectoryResult {
  entries: ZipEntry[];
  problem?: 'damaged-directory' | 'directory-too-large' | 'too-many-entries';
}

// Always UTF-8 like java.util.jar.JarFile, whatever flag bit 11 says. A BOM is part of the name.
const nameDecoder = new TextDecoder('utf-8', { ignoreBOM: true });

export function decodeName(bytes: Uint8Array<ArrayBuffer>): string {
  return nameDecoder.decode(bytes);
}

/** The entry count is ignored, like in Java. A file can declare 0 entries and still load. */
export async function readDirectory(
  reader: BlobReader,
  directory: DirectoryLocation,
  limits: Limits,
): Promise<DirectoryResult> {
  const entries: ZipEntry[] = [];
  if (directory.size > limits.directoryBytes) return { entries, problem: 'directory-too-large' };

  const end = directory.start + directory.size;
  let at = directory.start;
  while (at + headerBytes <= end) {
    if (entries.length >= limits.entries) return { entries, problem: 'too-many-entries' };
    const header = await reader.read(at, headerBytes);
    if (!header) return { entries, problem: 'damaged-directory' };
    const view = viewOf(header);
    if (view.getUint32(0, true) !== signature) return { entries, problem: 'damaged-directory' };
    const flags = view.getUint16(8, true);
    const method = view.getUint16(10, true);
    const time = view.getUint32(12, true);
    const crc32 = view.getUint32(16, true);
    const declared = [24, 20, 42].map((offset) => view.getUint32(offset, true));
    const nameLength = view.getUint16(28, true);
    const extraLength = view.getUint16(30, true);
    const commentLength = view.getUint16(32, true);

    const next = at + headerBytes + nameLength + extraLength + commentLength;
    const tail = await reader.read(at + headerBytes, nameLength + extraLength);
    if (!tail || next > end) return { entries, problem: 'damaged-directory' };
    const [size = 0, compressedSize = 0, offset = 0] = applyZip64(
      tail.subarray(nameLength),
      declared,
    );
    entries.push({
      name: decodeName(tail.subarray(0, nameLength)),
      flags,
      method,
      crc32,
      compressedSize,
      size,
      time,
      localHeader: directory.base + offset,
    });
    at = next;
  }
  return at === end ? { entries } : { entries, problem: 'damaged-directory' };
}

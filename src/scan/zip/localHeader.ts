import type { BlobReader } from './blobReader';
import { decodeName, type ZipEntry } from './centralDirectory';
import { readU64, viewOf } from './littleEndian';
import { applyZip64 } from './zip64Extra';

// APPNOTE 4.3.7 and 4.3.9
const signature = 0x04034b50;
const headerBytes = 30;
const descriptorSignature = 0x08074b50;

export const encryptedFlag = 1 << 0;
const descriptorFlag = 1 << 3;

export interface LocalData {
  // absolute position
  start: number;
  // local header and data descriptor agree with the central directory
  matches: boolean;
  // from the local header
  name: string;
}

/** null if there's no local header or the data leaves the file */
export async function locateData(reader: BlobReader, entry: ZipEntry): Promise<LocalData | null> {
  const header = await reader.read(entry.localHeader, headerBytes);
  if (!header) return null;
  const view = viewOf(header);
  if (view.getUint32(0, true) !== signature) return null;
  const flags = view.getUint16(6, true);
  const method = view.getUint16(8, true);
  const crc32 = view.getUint32(14, true);
  const declared = [view.getUint32(22, true), view.getUint32(18, true)];
  const nameLength = view.getUint16(26, true);
  const extraLength = view.getUint16(28, true);

  const tail = await reader.read(entry.localHeader + headerBytes, nameLength + extraLength);
  // the lengths here count, not the ones in the central directory
  const start = entry.localHeader + headerBytes + nameLength + extraLength;
  if (!tail || start + entry.compressedSize > reader.size) return null;

  const name = decodeName(tail.subarray(0, nameLength));
  const [size = 0, compressedSize = 0] = applyZip64(tail.subarray(nameLength), declared);
  const sameHeader =
    name === entry.name &&
    method === entry.method &&
    (flags & encryptedFlag) === (entry.flags & encryptedFlag);

  let sameSizes: boolean;
  if (flags & descriptorFlag) {
    // real values follow the data. Should be zeros, but some tools fill them in.
    const zeroOr = (value: number, expected: number) => value === 0 || value === expected;
    sameSizes =
      zeroOr(crc32, entry.crc32) &&
      zeroOr(size, entry.size) &&
      zeroOr(compressedSize, entry.compressedSize) &&
      (await descriptorMatches(reader, start + entry.compressedSize, entry));
  } else {
    sameSizes =
      crc32 === entry.crc32 && size === entry.size && compressedSize === entry.compressedSize;
  }
  return { start, matches: sameHeader && sameSizes, name };
}

/** ZipInputStream walks entries like this and never reads the central directory. */
export async function findLocalEntry(
  reader: BlobReader,
  position: number,
  end: number,
): Promise<string | null> {
  for (const descriptorBytes of [0, 12, 16, 20, 24]) {
    const at = position + descriptorBytes;
    if (at >= end) return null;
    const header = await reader.read(at, headerBytes);
    if (!header) return null;
    const view = viewOf(header);
    if (view.getUint32(0, true) !== signature) continue;
    const name = await reader.read(at + headerBytes, view.getUint16(26, true));
    if (name) return decodeName(name);
  }
  return null;
}

// optional signature and 4 or 8 byte sizes, nothing says which
async function descriptorMatches(reader: BlobReader, position: number, entry: ZipEntry) {
  const bytes = await reader.read(position, Math.min(24, reader.size - position));
  if (!bytes) return false;
  const view = viewOf(bytes);
  const matchesAt = (at: number, wide: boolean) => {
    if (at + (wide ? 20 : 12) > bytes.length || view.getUint32(at, true) !== entry.crc32) {
      return false;
    }
    return wide
      ? readU64(view, at + 4) === entry.compressedSize && readU64(view, at + 12) === entry.size
      : view.getUint32(at + 4, true) === entry.compressedSize &&
          view.getUint32(at + 8, true) === entry.size;
  };
  const signed = bytes.length >= 4 && view.getUint32(0, true) === descriptorSignature;
  return (
    matchesAt(0, false) ||
    matchesAt(0, true) ||
    (signed && (matchesAt(4, false) || matchesAt(4, true)))
  );
}

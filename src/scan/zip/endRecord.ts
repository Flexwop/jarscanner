import type { BlobReader } from './blobReader';
import { readU64, viewOf } from './littleEndian';

// APPNOTE.TXT 4.3.14 to 4.3.16, https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT
// Picks the same record as ZipFile.Source.findEND and initCEN in OpenJDK 25, so we see what the
// JVM loads.
const endSignature = 0x06054b50;
const endBytes = 22;
const maxCommentBytes = 0xffff;
const zip64LocatorSignature = 0x07064b50;
const zip64LocatorBytes = 20;
const zip64EndSignature = 0x06064b50;
const zip64EndBytes = 56;
const centralSignature = 0x02014b50;
const localSignature = 0x04034b50;

export interface DirectoryLocation {
  // absolute position
  start: number;
  size: number;
  // bytes in front of the archive, offsets are relative to this
  base: number;
  // bytes behind the end record and its comment
  trailing: number;
}

export type EndResult =
  | { ok: true; directory: DirectoryLocation }
  | { ok: false; kind: 'not-a-zip' | 'damaged-directory' };

async function hasSignature(reader: BlobReader, position: number, signature: number) {
  const bytes = await reader.read(position, 4);
  return bytes !== null && viewOf(bytes).getUint32(0, true) === signature;
}

export async function findDirectory(reader: BlobReader): Promise<EndResult> {
  const tailStart = Math.max(0, reader.size - endBytes - maxCommentBytes);
  const tail = await reader.read(tailStart, reader.size - tailStart);
  if (!tail) return { ok: false, kind: 'not-a-zip' };
  const view = viewOf(tail);

  for (let at = tail.length - endBytes; at >= 0; at--) {
    if (view.getUint32(at, true) !== endSignature) continue;
    let end = tailStart + at;
    let count = view.getUint16(at + 10, true);
    let size = view.getUint32(at + 12, true);
    let offset = view.getUint32(at + 16, true);
    const trailing = reader.size - end - endBytes - view.getUint16(at + 20, true);

    // Extra bytes behind the comment, or the signature by chance. Java accepts it if both other
    // signatures are in place.
    if (trailing !== 0) {
      const directory = end - size;
      const isRecord =
        (await hasSignature(reader, directory, centralSignature)) &&
        (await hasSignature(reader, directory - offset, localSignature));
      if (!isRecord) continue;
    }

    const zip64 = await readZip64End(reader, end);
    // Java only uses ZIP64 if it agrees with every field the plain record could hold
    if (
      zip64 &&
      (size === zip64.size || size === 0xffffffff) &&
      (offset === zip64.offset || offset === 0xffffffff) &&
      (count === zip64.count || count === 0xffff)
    ) {
      ({ end, count, size, offset } = zip64);
    }

    // ends where the end record starts, the declared offset only gives the base
    const start = end - size;
    const base = start - offset;
    if (start < 0 || base < 0) return { ok: false, kind: 'damaged-directory' };
    return { ok: true, directory: { start, size, base, trailing: Math.max(0, trailing) } };
  }
  return { ok: false, kind: 'not-a-zip' };
}

async function readZip64End(reader: BlobReader, plainEnd: number) {
  const locator = await reader.read(plainEnd - zip64LocatorBytes, zip64LocatorBytes);
  if (!locator || viewOf(locator).getUint32(0, true) !== zip64LocatorSignature) return null;
  const end = readU64(viewOf(locator), 8);
  const record = await reader.read(end, zip64EndBytes);
  if (!record || viewOf(record).getUint32(0, true) !== zip64EndSignature) return null;
  const view = viewOf(record);
  return { end, count: readU64(view, 32), size: readU64(view, 40), offset: readU64(view, 48) };
}

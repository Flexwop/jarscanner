import type { Limits } from '../limits';
import type { BlobReader } from './blobReader';
import type { ZipEntry } from './centralDirectory';
import { crc32 } from './crc32';

export const stored = 0;
export const deflated = 8;

// Deflate expands at most 1032:1 and the browser buffers a whole write, so this caps it at 4 MiB.
const pieceBytes = 4 * 1024;

export type EntryData =
  | {
      status: 'complete';
      bytes: Uint8Array<ArrayBuffer>;
      // whether `bytes` is everything
      whole: boolean;
      // size and CRC-32 match the central directory
      matches: boolean;
      // complete, but with extra bytes or no proper end
      irregular: boolean;
    }
  | { status: 'stopped'; kind: 'ratio' | 'entry-too-large' | 'total-too-large' }
  | { status: 'corrupt' };

interface ReadOptions {
  limits: Limits;
  maxBytes: number;
  // for the whole scan
  total: { bytes: number };
  // bytes to return, all are read and checked
  keep: number;
  onChunk: () => void;
}

/** Stops at the first limit it hits. */
export async function readEntryData(
  reader: BlobReader,
  start: number,
  entry: ZipEntry,
  { limits, maxBytes, total, keep, onChunk }: ReadOptions,
): Promise<EntryData> {
  const raw = pieces(reader, start, entry.compressedSize);
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  let kept = 0;
  let crc = 0;
  let failed = false;
  try {
    // some tools mark folders as deflated without any data
    const compressed = entry.method === deflated && entry.compressedSize > 0;
    for await (const chunk of compressed ? inflate(raw) : raw) {
      size += chunk.length;
      total.bytes += chunk.length;
      if (size > limits.ratioFromBytes && size > entry.compressedSize * limits.ratio) {
        return { status: 'stopped', kind: 'ratio' };
      }
      if (size > maxBytes) return { status: 'stopped', kind: 'entry-too-large' };
      if (total.bytes > limits.totalBytes) return { status: 'stopped', kind: 'total-too-large' };
      crc = crc32(chunk, crc);
      // stored chunks are views into the reader's window
      const part = chunk.slice(0, keep - kept);
      if (part.length > 0) chunks.push(part);
      kept += part.length;
      onChunk();
    }
  } catch (error) {
    // the file was moved or changed, not the entry's fault
    if (error instanceof DOMException) throw error;
    failed = true;
  }
  const matches = size === entry.size && crc === entry.crc32;
  // browsers reject bytes after the end of the stream, but only after handing out the data. Java
  // ignores them.
  if (failed && !matches) return { status: 'corrupt' };
  return {
    status: 'complete',
    bytes: join(chunks, kept),
    whole: kept === size,
    matches,
    irregular: failed,
  };
}

async function* pieces(reader: BlobReader, start: number, length: number) {
  for (let done = 0; done < length; done += pieceBytes) {
    const piece = await reader.read(start + done, Math.min(pieceBytes, length - done));
    if (!piece) throw new Error('entry data leaves the file');
    yield piece;
  }
}

async function* inflate(compressed: AsyncIterable<Uint8Array<ArrayBuffer>>) {
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  const output = stream.readable.getReader();
  const feeding = (async () => {
    for await (const piece of compressed) await writer.write(piece);
    await writer.close();
  })().catch((error: unknown) => writer.abort(error).catch(() => undefined));
  try {
    for (;;) {
      const { done, value } = await output.read();
      if (done) return;
      yield value;
    }
  } finally {
    // also runs if the caller stops early, the pending write fails then
    await output.cancel().catch(() => undefined);
    await feeding;
  }
}

function join(chunks: Uint8Array[], size: number): Uint8Array<ArrayBuffer> {
  const joined = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    joined.set(chunk, at);
    at += chunk.length;
  }
  return joined;
}

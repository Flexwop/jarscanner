export const binaryName =
  /\.(?:png|jpe?g|gif|ogg|wav|mp3|ttf|otf|nbt|schem|dll|so|dylib|jnilib)\/?$/i;

export const pictureName = /\.png\/?$/i;

const sampleBytes = 1024;
// compressed data has about 11 %
const maxControlShare = 0.02;
const minRun = 8;

const isControl = (byte: number) =>
  (byte < 0x20 && byte !== 0x09 && byte !== 0x0a && byte !== 0x0d) || byte === 0x7f;

/** A few control characters are fine, otherwise adding one would hide a file from the search. */
export function isText(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false;
  if (utf16(bytes)) return true;
  const sample = bytes.subarray(0, sampleBytes);
  const controls = sample.reduce((sum, byte) => sum + (isControl(byte) ? 1 : 0), 0);
  const allowed = sample.length < minRun ? 0 : Math.max(1, sample.length * maxControlShare);
  return controls <= allowed;
}

export function decodeText(bytes: Uint8Array): string {
  return new TextDecoder(utf16(bytes) ?? 'utf-8').decode(bytes);
}

// by BOM
function utf16(bytes: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le';
  return bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : null;
}

/** One run per line. NULs are dropped, so UTF-16 text is found too. */
export function readableParts(bytes: Uint8Array): string {
  const kept = new Uint8Array(bytes.length);
  let length = 0;
  let start = 0;
  for (const byte of bytes) {
    if (byte === 0) continue;
    if (byte >= 0x20 && byte < 0x7f) {
      kept[length++] = byte;
      continue;
    }
    // too short, take it back
    if (length - start < minRun) length = start;
    else kept[length++] = 0x0a;
    start = length;
  }
  if (length - start < minRun) length = start;
  return new TextDecoder().decode(kept.subarray(0, length));
}

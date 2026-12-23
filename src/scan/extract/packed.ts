// already compressed formats
const knownStarts: readonly (readonly number[])[] = [
  [0x1f, 0x8b], // gzip
  [0x42, 0x5a, 0x68], // bzip2
  [0xfd, 0x37, 0x7a, 0x58, 0x5a], // xz
  [0x28, 0xb5, 0x2f, 0xfd], // Zstandard
  [0x04, 0x22, 0x4d, 0x18], // LZ4
  [0x37, 0x7a, 0xbc, 0xaf], // 7z
  [0x50, 0x4b], // ZIP
  [0x89, 0x50, 0x4e, 0x47], // PNG
  [0xff, 0xd8, 0xff], // JPEG
  [0x47, 0x49, 0x46, 0x38], // GIF
  [0x4f, 0x67, 0x67, 0x53], // Ogg
  [0x66, 0x4c, 0x61, 0x43], // FLAC
  [0x52, 0x49, 0x46, 0x46], // WAV, WebP
  [0x49, 0x44, 0x33], // MP3
  [0x77, 0x4f, 0x46], // WOFF
  [0x25, 0x50, 0x44, 0x46], // PDF
];
// no magic bytes, or not at the start
const knownName = /\.(?:mp[34]|m4a|webm|aac|opus|lzma|br|nbt|avif|heic|ktx2?|basis)\/?$/i;
const sampleBytes = 4096;
// random data comes close to 8, code and tables stay below 7
const minEntropy = 7.8;

/** Compressed or encrypted data without a known header. `bytes`: at least the first 4096. */
export function isPacked(name: string, bytes: Uint8Array): boolean {
  if (bytes.length < sampleBytes || knownName.test(name)) return false;
  if (knownStarts.some((start) => start.every((byte, i) => bytes[i] === byte))) return false;
  const counts = new Uint32Array(256);
  for (const byte of bytes.subarray(0, sampleBytes)) counts[byte] = (counts[byte] ?? 0) + 1;
  let entropy = 0;
  for (const count of counts) {
    if (count > 0) entropy -= (count / sampleBytes) * Math.log2(count / sampleBytes);
  }
  return entropy >= minEntropy;
}

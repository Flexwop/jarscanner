import { toHex } from './hex';

// RFC 1321, https://www.rfc-editor.org/rfc/rfc1321. Not in WebCrypto, but some sites still list MD5.

// T[i], section 3.4
const sines = Int32Array.from({ length: 64 }, (_, i) =>
  Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32),
);
// rotations, each round repeats its four
const shifts = [
  [7, 12, 17, 22],
  [5, 9, 14, 20],
  [4, 11, 16, 23],
  [6, 10, 15, 21],
].flatMap((round) => [...round, ...round, ...round, ...round]);
// which of the 16 words each step adds
const words = Array.from({ length: 64 }, (_, i) => {
  if (i < 16) return i;
  if (i < 32) return (5 * i + 1) % 16;
  return (i < 48 ? 3 * i + 5 : 7 * i) % 16;
});

const stepBytes = 8 * 1024 * 1024;

/** `onStep` runs every 8 MiB, so the page doesn't think we hang */
export function md5(bytes: Uint8Array, onStep: () => void = () => undefined): string {
  const state = Int32Array.of(0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476);
  const wholeBlocks = bytes.length - (bytes.length % 64);
  for (let start = 0; start < wholeBlocks; start += stepBytes) {
    if (start > 0) onStep();
    addBlocks(state, bytes.subarray(start, Math.min(start + stepBytes, wholeBlocks)));
  }

  // 1 bit, zeros, length in bits as u64 (sections 3.1 and 3.2)
  const rest = bytes.subarray(wholeBlocks);
  const tail = new Uint8Array(rest.length < 56 ? 64 : 128);
  tail.set(rest);
  tail[rest.length] = 0x80;
  const view = new DataView(tail.buffer);
  view.setUint32(tail.length - 8, bytes.length * 8, true);
  view.setUint32(tail.length - 4, Math.floor(bytes.length / 2 ** 29), true);
  addBlocks(state, tail);

  const digest = new DataView(new ArrayBuffer(16));
  state.forEach((word, i) => digest.setInt32(i * 4, word, true));
  return toHex(digest.buffer);
}

function addBlocks(state: Int32Array, bytes: Uint8Array): void {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const block = new Int32Array(16);
  let [a0 = 0, b0 = 0, c0 = 0, d0 = 0] = state;
  for (let start = 0; start < bytes.length; start += 64) {
    for (let i = 0; i < 16; i++) block[i] = view.getInt32(start + i * 4, true);
    let [a, b, c, d] = [a0, b0, c0, d0];
    for (let i = 0; i < 64; i++) {
      let mixed: number;
      if (i < 16) mixed = (b & c) | (~b & d);
      else if (i < 32) mixed = (b & d) | (c & ~d);
      else if (i < 48) mixed = b ^ c ^ d;
      else mixed = c ^ (b | ~d);
      const sum = (a + mixed + (block[words[i] ?? 0] ?? 0) + (sines[i] ?? 0)) | 0;
      const shift = shifts[i] ?? 0;
      a = d;
      d = c;
      c = b;
      b = (b + ((sum << shift) | (sum >>> (32 - shift)))) | 0;
    }
    a0 = (a0 + a) | 0;
    b0 = (b0 + b) | 0;
    c0 = (c0 + c) | 0;
    d0 = (d0 + d) | 0;
  }
  state.set([a0, b0, c0, d0]);
}

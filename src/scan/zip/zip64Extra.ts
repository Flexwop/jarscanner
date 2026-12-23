import { readU64, viewOf } from './littleEndian';

const zip64Id = 0x0001;
const inExtra = 0xffffffff;

/**
 * Holds only the values that didn't fit, in this order (APPNOTE 4.5.3): uncompressed size,
 * compressed size, header offset.
 */
export function applyZip64(extra: Uint8Array, values: number[]): number[] {
  if (!values.includes(inExtra)) return values;
  const view = viewOf(extra);
  for (let at = 0; at + 4 <= extra.length;) {
    const blockEnd = at + 4 + view.getUint16(at + 2, true);
    if (blockEnd > extra.length) break;
    if (view.getUint16(at, true) === zip64Id) {
      let next = at + 4;
      return values.map((value) => {
        if (value !== inExtra || next + 8 > blockEnd) return value;
        next += 8;
        return readU64(view, next - 8);
      });
    }
    at = blockEnd;
  }
  return values;
}

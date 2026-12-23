// JVMS SE 26, chapter 6
// https://docs.oracle.com/javase/specs/jvms/se26/html/jvms-6.html
export const op = {
  ldc: 0x12,
  ldcW: 0x13,
  ldc2W: 0x14,
  tableswitch: 0xaa,
  lookupswitch: 0xab,
  getstatic: 0xb2,
  putstatic: 0xb3,
  invokevirtual: 0xb6,
  invokespecial: 0xb7,
  invokestatic: 0xb8,
  invokeinterface: 0xb9,
  invokedynamic: 0xba,
  new: 0xbb,
  wide: 0xc4,
} as const;

const iinc = 0x84;
const newarray = 0xbc;
const lastOpcode = 0xc9;

// incl. operands; the switches and `wide` are handled below
const lengths = new Uint8Array(lastOpcode + 1).fill(1);
function setLength(length: number, ...ranges: [first: number, last: number][]) {
  for (const [first, last] of ranges) lengths.fill(length, first, last + 1);
}
// bipush, ldc, loads and stores with an index, ret, newarray
setLength(
  2,
  [0x10, 0x10],
  [0x12, 0x12],
  [0x15, 0x19],
  [0x36, 0x3a],
  [0xa9, 0xa9],
  [newarray, newarray],
);
// sipush, ldc_w, ldc2_w, iinc, ifeq to jsr, getstatic to invokestatic, new, anewarray, checkcast,
// instanceof, ifnull, ifnonnull
setLength(3, [0x11, 0x11], [0x13, 0x14], [iinc, iinc], [0x99, 0xa8], [0xb2, 0xb8]);
setLength(3, [0xbb, 0xbb], [0xbd, 0xbd], [0xc0, 0xc1], [0xc6, 0xc7]);
// multianewarray
setLength(4, [0xc5, 0xc5]);
// invokeinterface, invokedynamic, goto_w, jsr_w
setLength(5, [0xb9, 0xba], [0xc8, 0xc9]);

export const u1 = (code: Uint8Array, at: number) => code[at] ?? 0;
export const u2 = (code: Uint8Array, at: number) => (u1(code, at) << 8) | u1(code, at + 1);
export const i2 = (code: Uint8Array, at: number) => (u2(code, at) << 16) >> 16;
export const i4 = (code: Uint8Array, at: number) => (u2(code, at) << 16) | u2(code, at + 2);

/** padded to a multiple of four */
export const switchStart = (at: number) => (at + 4) & ~3;

/** 0 if there is none or it's cut off */
export function instructionLength(code: Uint8Array, at: number): number {
  const opcode = code[at];
  if (opcode === undefined || opcode > lastOpcode) return 0;
  let length = lengths[opcode] ?? 0;
  if (opcode === op.wide) {
    const widened = u1(code, at + 1);
    const hasIndex = lengths[widened] === 2 && widened > op.ldc && widened !== newarray;
    if (widened !== iinc && !hasIndex) return 0;
    length = widened === iinc ? 6 : 4;
  } else if (opcode === op.tableswitch || opcode === op.lookupswitch) {
    const start = switchStart(at);
    const first = i4(code, start + 4);
    const rows = opcode === op.lookupswitch ? first * 2 : i4(code, start + 8) - first + 1;
    if (rows < 0) return 0;
    length = start - at + (opcode === op.lookupswitch ? 8 : 12) + rows * 4;
  }
  return at + length <= code.length ? length : 0;
}

/** Returns the offset of the first bad byte, or null. Always moves forward. */
export function walkCode(
  code: Uint8Array,
  visit: (at: number, opcode: number) => void,
): number | null {
  for (let at = 0; at < code.length;) {
    const length = instructionLength(code, at);
    if (length === 0) return at;
    visit(at, code[at] as number);
    at += length;
  }
  return null;
}

// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { instructionLength, walkCode } from './instructions';

function walk(...bytes: number[]) {
  const seen: [number, number][] = [];
  const end = walkCode(Uint8Array.from(bytes), (at, opcode) => seen.push([at, opcode]));
  return { seen, end };
}

// operand lengths by opcode, JVMS 6.5
const operands: Record<number, number[]> = {
  1: [0x10, 0x12, 0x15, 0x16, 0x17, 0x18, 0x19, 0x36, 0x37, 0x38, 0x39, 0x3a, 0xa9, 0xbc],
  2: [
    ...[0x11, 0x13, 0x14, 0x84],
    ...Array.from({ length: 0xa8 - 0x99 + 1 }, (_, i) => 0x99 + i),
    ...[0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xbb, 0xbd, 0xc0, 0xc1, 0xc6, 0xc7],
  ],
  3: [0xc5],
  4: [0xb9, 0xba, 0xc8, 0xc9],
};

describe('instructionLength', () => {
  it('knows every opcode of the specification and none beyond', () => {
    for (let opcode = 0; opcode <= 0xff; opcode++) {
      if ([0xaa, 0xab, 0xc4].includes(opcode)) continue;
      const count = Object.keys(operands).find((n) => operands[Number(n)]?.includes(opcode));
      const code = new Uint8Array(6);
      code[0] = opcode;
      const expected = opcode > 0xc9 ? 0 : 1 + Number(count ?? 0);
      expect(instructionLength(code, 0), `opcode ${opcode}`).toBe(expected);
    }
  });

  it('is 0 for an instruction that is cut off', () => {
    for (const bytes of [[0x10], [0x11, 0], [0xba, 0, 0, 0], [0xaa, 0, 0], [0xc4, 0x15, 0], []]) {
      expect(instructionLength(Uint8Array.from(bytes), 0)).toBe(0);
    }
  });
});

describe('walkCode', () => {
  it('skips the padding of a switch at every alignment', () => {
    for (let before = 0; before < 4; before++) {
      const nops = Array.from({ length: before }, () => 0);
      const padding = Array.from({ length: 3 - before }, () => 0xff);
      const table = [0, 0, 0, 9, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 9, 0, 0, 0, 9];
      const lookup = [0, 0, 0, 9, 0, 0, 0, 1, 0, 0, 0, 5, 0, 0, 0, 9];
      for (const [opcode, body] of [
        [0xaa, table],
        [0xab, lookup],
      ] as const) {
        const { seen, end } = walk(...nops, opcode, ...padding, ...body, 0xb1);
        expect(end).toBeNull();
        expect(seen.at(-1)).toEqual([4 + body.length, 0xb1]);
        expect(seen).toHaveLength(before + 2);
      }
    }
  });

  it('reads the long forms behind wide', () => {
    expect(walk(0xc4, 0x15, 1, 0, 0xc4, 0x84, 1, 0, 0, 5, 0xb1).seen.map(([at]) => at)).toEqual([
      ...[0, 4, 10],
    ]);
    expect(walk(0xc4, 0xb1, 0, 0).end).toBe(0);
  });

  it('stops at the first byte that is no instruction', () => {
    expect(walk(0, 0, 0xfe, 0)).toEqual({
      seen: [
        [0, 0],
        [1, 0],
      ],
      end: 2,
    });
    // claims 2^31 rows
    expect(walk(0xaa, 0, 0, 0, 0, 0, 0, 0, 0x80, 0, 0, 0, 0x7f, 0xff, 0xff, 0xff).end).toBe(0);
    expect(walk(0xab, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xff, 0xff, 0xff).end).toBe(0);
  });
});

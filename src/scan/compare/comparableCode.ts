import { i4, i2, op, switchStart, u1, u2, walkCode } from '../bytecode/instructions';
import type { Code } from '../classfile/attributes';
import type { ConstantSymbols, Symbols } from './symbols';

/** Independent of the constant pool order: constants by content, jumps by instruction count. */
export interface ComparableCode {
  units: number[];
  // per instruction: start in `units` and in the bytecode
  starts: number[];
  offsets: number[];
  handlersAt: number;
  // only finds candidates, equality is always checked
  sum: number;
}

const gotoW = 0xc8;
const jsrW = 0xc9;
// wide forms, depends on the size of the class
const narrow: Partial<Record<number, number>> = { [op.ldcW]: op.ldc, [gotoW]: 0xa7, [jsrW]: 0xa8 };
// no jump goes that far
const outside = 1 << 20;
const multianewarray = 0xc5;

const isJump = (opcode: number) =>
  (opcode >= 0x99 && opcode <= 0xa8) || (opcode >= 0xc6 && opcode <= jsrW);
// new, anewarray, checkcast, instanceof, and everything with a field or method
const usesConstant = (opcode: number) =>
  (opcode >= op.getstatic && opcode <= op.new) ||
  [op.ldcW, op.ldc2W, 0xbd, 0xc0, 0xc1, multianewarray].includes(opcode);

export function comparableCode(
  { code, handlers }: Code,
  constants: ConstantSymbols,
  symbols: Symbols,
): ComparableCode {
  const offsets: number[] = [];
  const end = walkCode(code, (at) => offsets.push(at));
  const numbers = new Int32Array(code.length + 1).fill(-1);
  for (const [number, offset] of offsets.entries()) numbers[offset] = number;
  numbers[code.length] = offsets.length;
  const units: number[] = [];
  const starts: number[] = [];
  // negative: offset where no instruction starts
  const place = (offset: number) => {
    const number = numbers[offset] ?? -1;
    return number < 0 ? -1 - offset : number;
  };

  for (const [number, at] of offsets.entries()) {
    const opcode = u1(code, at);
    const jump = (distance: number) => {
      const target = numbers[at + distance] ?? -1;
      // extra number, so it never equals a valid jump
      if (target < 0) units.push(outside, distance);
      else units.push(target - number);
    };
    starts.push(units.length);
    units.push(narrow[opcode] ?? opcode);
    if (opcode === op.ldc) units.push(constants.of(u1(code, at + 1)));
    else if (usesConstant(opcode)) {
      units.push(constants.of(u2(code, at + 1)));
      if (opcode === multianewarray) units.push(u1(code, at + 3));
    } else if (isJump(opcode)) jump(opcode >= gotoW ? i4(code, at + 1) : i2(code, at + 1));
    else if (opcode === op.tableswitch || opcode === op.lookupswitch) {
      const start = switchStart(at);
      const isTable = opcode === op.tableswitch;
      const first = i4(code, start + 4);
      const count = isTable ? i4(code, start + 8) - first + 1 : first;
      jump(i4(code, start));
      units.push(first, count);
      for (let row = 0; row < count; row++) {
        if (!isTable) units.push(i4(code, start + 8 + row * 8));
        jump(i4(code, start + 12 + row * (isTable ? 4 : 8)));
      }
    } else {
      const next = offsets[number + 1] ?? end ?? code.length;
      for (let operand = at + 1; operand < next; operand++) units.push(u1(code, operand));
    }
  }
  if (end !== null) for (const byte of code.subarray(end)) units.push(byte);
  const handlersAt = units.length;
  for (const { start, end: last, handler, catchType } of handlers) {
    const type = catchType === null ? -1 : symbols.of(catchType);
    units.push(place(start), place(last), place(handler), type);
  }
  let sum = 0;
  for (const unit of units) sum = (Math.imul(sum, 31) + unit) | 0;
  return { units, starts, offsets, handlersAt, sum };
}

export const isSameCode = (code: ComparableCode | null, other: ComparableCode | null) =>
  code === null || other === null
    ? code === other
    : code.units.length === other.units.length && differenceAt(code, other) === code.units.length;

/** null if only the handlers differ */
export function firstDifference(code: ComparableCode, other: ComparableCode): number | null {
  const at = differenceAt(code, other);
  if (at >= code.handlersAt) return null;
  return code.offsets[code.starts.findLastIndex((start) => start <= at)] ?? null;
}

function differenceAt({ units }: ComparableCode, other: ComparableCode): number {
  let at = 0;
  while (at < units.length && units[at] === other.units[at]) at += 1;
  return at;
}

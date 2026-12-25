// Splits the code of a method into blocks for javaView.ts: a block is entered at its start and
// left at its end.
import { i2, i4, instructionLength, op, switchStart, u1, walkCode } from '../bytecode/instructions';
import type { Code } from '../classfile/attributes';

/** The text is `yes` if it jumps and `no` if it doesn't. */
export type Condition = { yes: string; no: string } | { all: boolean; parts: Condition[] };

export interface Case {
  // null: default
  key: number | null;
  to: Block;
}

/** where it goes after its last statement; `next` is the block behind it in the code */
export type Exit =
  | { kind: 'next' }
  | { kind: 'goto'; to: Block }
  | { kind: 'if'; to: Block; condition: Condition }
  | { kind: 'switch'; cases: Case[]; subject: string }
  | { kind: 'end' };

export interface Statement {
  // of the instruction that ends it
  offset: number;
  text: string;
}

/** `t1 = value` at the end of a block, for a value that the next block finds on the stack */
export interface Handover {
  id: number;
  text: string;
  // the same for use inside a longer expression
  inner: string;
  // a boolean that isn't written as 0 or 1
  isFlag: boolean;
  choice?: Choice;
}

/** `condition ? yes : no`. The sides can be choices again. */
export interface Choice {
  condition: Condition;
  yes: string | Choice;
  no: string | Choice;
}

export interface Block {
  start: number;
  // offset of its last instruction
  end: number;
  next: Block | null;
  from: Set<Block>;
  exit: Exit;
  statements: Statement[];
  handovers: Handover[];
  // set if an exception can continue here
  catches: Set<string>;
  // blocks an exception can come from, and the other way round
  thrownFrom: Block[];
  throwsTo: Block[];
  // same number: covered by the same try blocks
  cover: number;
  isReached: boolean;
}

export interface Try {
  start: number;
  end: number;
  handler: number;
  type: string;
}

export interface Blocks {
  first: Block | null;
  // handlers that only give a lock back
  locks: Set<number>;
  tries: Try[];
  // offset of the first byte that is no instruction
  damagedAt: number | null;
  // jsr and ret, or a jump into the middle of an instruction: don't build anything from it
  isOdd: boolean;
}

const isBranch = (opcode: number) =>
  (opcode >= 0x99 && opcode <= 0xa6) || opcode === 0xc6 || opcode === 0xc7;
const isGoto = (opcode: number) => opcode === 0xa7 || opcode === 0xc8;
const isSwitch = (opcode: number) => opcode === op.tableswitch || opcode === op.lookupswitch;
const isEnd = (opcode: number) => (opcode >= 0xac && opcode <= 0xb1) || opcode === 0xbf;
const isSubroutine = (opcode: number) => opcode === 0xa8 || opcode === 0xa9 || opcode === 0xc9;

// constants, loads, stores, stack, iinc, goto and return. A try block can include them or not.
const neverThrows = (opcode: number) =>
  opcode <= 0x11 ||
  (opcode >= 0x15 && opcode <= 0x2d) ||
  (opcode >= 0x36 && opcode <= 0x4e) ||
  (opcode >= 0x57 && opcode <= 0x5f) ||
  opcode === 0x84 ||
  isGoto(opcode) ||
  (opcode >= 0xac && opcode <= 0xb1);

export function readBlocks({ code, handlers }: Code, nameOf: (type: string) => string): Blocks {
  const offsets: number[] = [];
  const index = new Map<number, number>();
  // target, and between which offsets the jumps to it are
  const targets = new Map<number, [first: number, last: number]>();
  let isOdd = false;
  const jump = (at: number, to: number) => {
    const known = targets.get(to);
    targets.set(to, known ? [known[0], at] : [at, at]);
  };
  const damagedAt = walkCode(code, (at, opcode) => {
    index.set(at, offsets.length);
    offsets.push(at);
    if (isBranch(opcode) || opcode === 0xa7) jump(at, at + i2(code, at + 1));
    else if (opcode === 0xc8) jump(at, at + i4(code, at + 1));
    else if (isSwitch(opcode)) for (const { to } of switchCases(code, at)) jump(at, to);
    isOdd ||= isSubroutine(opcode) || (opcode === op.wide && u1(code, at + 1) === 0xa9);
  });
  for (const to of targets.keys()) isOdd ||= !index.has(to);

  const total = offsets.at(-1) ?? 0;
  const starts = new Set(handlers.flatMap(({ start, handler }) => [start, handler]));
  const locks = new Set(
    handlers.map(({ handler }) => handler).filter((at) => onlyUnlocks(code, at)),
  );
  const tries: Try[] = [];
  const latest = new Map<string, Try>();
  for (const { start, end: declared, handler, catchType } of handlers) {
    if (!index.has(start) || !index.has(handler)) isOdd = true;
    // javac: what goes wrong while a lock is released starts the release again
    if (isOdd || start === handler || locks.has(handler)) continue;
    // `return call();` ends behind the return, not behind the call
    let end = declared;
    for (let i = index.get(end); i !== undefined; i = index.get(end)) {
      const opcode = u1(code, end);
      const jumps = targets.get(end);
      if (starts.has(end) || !neverThrows(opcode)) break;
      if (jumps && (jumps[0] < start || jumps[1] >= end)) break;
      end = offsets[i + 1] ?? total + 1;
      if (isGoto(opcode) || isEnd(opcode)) break;
    }
    // the same one goes on, a return in the middle is left out
    const type = catchType === null ? 'Throwable' : nameOf(catchType);
    const known = latest.get(`${handler} ${type}`);
    if (known?.end === start) known.end = end;
    else {
      const one = { start, end, handler, type };
      tries.push(one);
      latest.set(`${handler} ${type}`, one);
    }
  }

  const leaders = new Set([...targets.keys(), ...starts, ...tries.map(({ end }) => end), 0]);
  offsets.forEach((at, i) => {
    const opcode = u1(code, at);
    if (isBranch(opcode) || isGoto(opcode) || isSwitch(opcode) || isEnd(opcode))
      leaders.add(offsets[i + 1] ?? -1);
  });
  const blocks: Block[] = [];
  const byStart = new Map<number, Block>();
  for (const at of offsets) {
    const last = blocks.at(-1);
    if (last && !leaders.has(at)) {
      last.end = at;
      continue;
    }
    const block: Block = {
      ...{ start: at, end: at, next: null, from: new Set(), exit: { kind: 'next' } },
      ...{ statements: [], handovers: [], catches: new Set(), thrownFrom: [], throwsTo: [] },
      cover: 0,
      isReached: false,
    };
    if (last) last.next = block;
    blocks.push(block);
    byStart.set(at, block);
  }
  for (const block of blocks) block.exit = exitOf(code, block, byStart);
  if (cover(blocks, tries, byStart)) markReached(blocks[0]);
  else {
    isOdd = true;
    for (const block of blocks) block.isReached = true;
  }
  for (const block of blocks) {
    if (!block.isReached) continue;
    for (const to of successors(block)) to.from.add(block);
  }
  return { first: blocks[0] ?? null, locks, tries, damagedAt, isOdd };
}

// `synchronized` also gives the lock back when something is thrown: astore, aload, monitorexit,
// aload, athrow
function onlyUnlocks(code: Uint8Array, at: number): boolean {
  let names = '';
  while (names.length < 6) {
    const opcode = u1(code, at);
    const isLoad = opcode === 0x19 || (opcode >= 0x2a && opcode <= 0x2d);
    const isStore = opcode === 0x3a || (opcode >= 0x4b && opcode <= 0x4e);
    if (opcode === 0xbf) return names === 'slxl';
    if (!isLoad && !isStore && opcode !== 0xc3) return false;
    names += isLoad ? 'l' : isStore ? 's' : 'x';
    at += instructionLength(code, at) || 1;
  }
  return false;
}

function exitOf(code: Uint8Array, { end, next }: Block, byStart: Map<number, Block>): Exit {
  const opcode = u1(code, end);
  if (isEnd(opcode) || opcode === 0xa9) return { kind: 'end' };
  if (isSwitch(opcode)) {
    const cases = switchCases(code, end).flatMap(({ key, to }) => {
      const block = byStart.get(to);
      return block ? [{ key, to: block }] : [];
    });
    return { kind: 'switch', cases, subject: '' };
  }
  if (!isBranch(opcode) && !isGoto(opcode)) return { kind: next ? 'next' : 'end' };
  const to = byStart.get(end + (opcode === 0xc8 ? i4(code, end + 1) : i2(code, end + 1)));
  if (isGoto(opcode)) return to ? { kind: 'goto', to } : { kind: 'end' };
  return to ? { kind: 'if', to, condition: { yes: '', no: '' } } : { kind: 'next' };
}

/** only the ones that jump there, without exceptions */
export function successors({ exit, next }: Block): Block[] {
  if (exit.kind === 'end') return [];
  if (exit.kind === 'goto') return [exit.to];
  if (exit.kind === 'switch') return [...new Set(exit.cases.map(({ to }) => to))];
  const after = next ? [next] : [];
  return exit.kind === 'if' ? [...after, exit.to] : after;
}

// can be thousands of handlers over thousands of blocks
const maxCovered = 200_000;

function cover(blocks: Block[], tries: readonly Try[], byStart: Map<number, Block>): boolean {
  const limits = new Set(tries.flatMap(({ start, end }) => [start, end]));
  let number = 0;
  let covered = 0;
  for (const block of blocks) {
    if (limits.has(block.start)) number += 1;
    block.cover = number;
  }
  for (const { start, end, handler, type } of tries) {
    const target = byStart.get(handler);
    target?.catches.add(type);
    for (let at = byStart.get(start) ?? null; target && at && at.start < end; at = at.next) {
      covered += 1;
      if (covered > maxCovered) return false;
      target.thrownFrom.push(at);
      at.throwsTo.push(target);
    }
  }
  return true;
}

function markReached(first: Block | undefined): void {
  if (!first) return;
  const waiting = [first];
  for (let block = waiting.pop(); block; block = waiting.pop()) {
    if (block.isReached) continue;
    block.isReached = true;
    waiting.push(...block.throwsTo, ...successors(block));
  }
}

export function switchCases(code: Uint8Array, at: number): { key: number | null; to: number }[] {
  const start = switchStart(at);
  const isTable = u1(code, at) === op.tableswitch;
  const first = i4(code, start + 4);
  const count = isTable ? i4(code, start + 8) - first + 1 : first;
  const cases: { key: number | null; to: number }[] = Array.from({ length: count }, (_, i) =>
    isTable
      ? { key: first + i, to: at + i4(code, start + 12 + i * 4) }
      : { key: i4(code, start + 8 + i * 8), to: at + i4(code, start + 12 + i * 8) },
  );
  return [...cases, { key: null, to: at + i4(code, start) }];
}

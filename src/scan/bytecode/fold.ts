import type { Code } from '../classfile/attributes';
import type { ConstantPool } from '../classfile/constantPool';
import { concatenate, readRecipe } from './concat';
import {
  canDecode,
  changesNumbers,
  describeArguments,
  isFollowedField,
  type ClassContext,
} from './decoders';
import { parseDescriptor, slots, type MethodShape } from './descriptor';
import { i2, i4, instructionLength, op, switchStart, u1, u2 } from './instructions';
import { callTextMethod, construct, isBuilder } from './textMethods';
import {
  fromOf,
  hidingOf,
  isHiding,
  isKnown,
  NumberArray,
  sizeOf,
  TextObject,
  textOf,
  ValueArray,
  type Hiding,
  type Value,
} from './values';

export interface FoldedText {
  at: number;
  text: string;
  // null: only read from a static field
  hiding: Hiding | null;
  from: string | undefined;
  // `com/example/A.name`
  field?: string;
}

export interface Lookup extends FoldedText {
  // `forName` and `loadClass`
  isClass: boolean;
}

export interface FieldWrite {
  owner: string;
  name: string;
  // undefined: unknown, or not always the same
  value: Value;
}

interface FoldResult {
  texts: FoldedText[];
  lookups: Lookup[];
  // offsets of calls that decrypt with a known key or create one
  keys: ReadonlySet<number>;
  writes: ReadonlyMap<number, FieldWrite>;
  steps: number;
  // hit the step limit
  stopped: boolean;
}

// values popped and pushed
const constantEffects: Record<number, string> = {
  ...{ 0x01: '01', 0x09: '02', 0x0a: '02', 0x0b: '01', 0x0c: '01', 0x0d: '01' },
  ...{ 0x0e: '02', 0x0f: '02', 0x14: '02' },
};
// same for pop (0x57) to dcmpg (0x98)
const effects = (
  '10 20 00 00 00 00 00 00 00 ' + // pop, pop2, dup to swap
  '21 42 21 42 '.repeat(5) + // add, sub, mul, div, rem
  '11 22 11 22 ' + // neg
  '21 32 '.repeat(3) + // shifts
  '21 42 '.repeat(3) + // and, or, xor
  '00 12 11 12 21 21 22 11 12 12 21 22 21 11 11 11 ' + // iinc, conversions
  '41 21 21 41 41'
).split(' '); // comparisons

/** slots popped and pushed, as two digits */
export const stackEffect = (opcode: number): string =>
  constantEffects[opcode] ?? effects[opcode - 0x57] ?? '00';

/** dup to swap: slots taken from the top, and the order they go back in */
export const stackOrders = [
  '0 0',
  '0 1 0',
  '0 2 1 0',
  '1 0 1 0',
  '1 0 2 1 0',
  '1 0 3 2 1 0',
  '0 1',
].map((order) => order.split(' ').map(Number));

const maxArray = 65_535;
// boolean, char, byte, short, int (JVMS table 6.5.newarray-A)
const followedArrays = [4, 5, 8, 9, 10];

class State {
  stack: Value[] = [];
  locals: Value[] = [];
  statics = new Map<string, Value>();

  // objects referenced twice stay one object
  copy(): State {
    const copies = new Map<Value, Value>();
    const copyValue = (value: Value): Value => {
      if (typeof value !== 'object') return value;
      const known = copies.get(value);
      if (known) return known;
      // static arrays are shared between paths
      if (isArray(value) && value.shared) return value;
      const copy =
        value instanceof ValueArray
          ? new ValueArray(value.items.map(copyValue))
          : value instanceof NumberArray
            ? new NumberArray(value.items.slice(), value.hiding)
            : new TextObject(value.text, value.hiding);
      if (!(copy instanceof ValueArray)) copy.from = fromOf(value);
      if (copy instanceof TextObject && value instanceof TextObject) copy.spelled = value.spelled;
      copies.set(value, copy);
      return copy;
    };
    const state = new State();
    state.stack = this.stack.map(copyValue);
    state.locals = this.locals.map(copyValue);
    for (const [name, value] of this.statics) state.statics.set(name, copyValue(value));
    return state;
  }

  get size(): number {
    let size = 0;
    for (const values of [this.stack, this.locals, this.statics.values()]) {
      for (const value of values) size += sizeOf(value);
    }
    return size;
  }
}

/** shared by the whole scan */
export interface StepBudget {
  steps: number;
}

// about 1000 characters
const maxDecoderSteps = 50_000;
// decoders calling decoders
const maxDecoderDepth = 3;

/**
 * Finds texts a method builds from constants, e.g. `new String(new byte[] {...})`.
 * Interprets a small model of the bytecode, nothing from the file is executed. Takes both sides of
 * a branch if the condition isn't known. Decoder methods of the class are followed as well.
 */
export function foldTexts(
  { code, handlers }: Pick<Code, 'code' | 'handlers'>,
  context: ClassContext,
  maxSteps: number,
  budget: StepBudget,
): FoldResult {
  const run = new Folder(code, context, maxSteps, budget, 0);
  // pushed first, so they come last
  for (const { handler } of handlers) run.addHandler(handler);
  run.addStart();
  run.run();
  const { texts, lookups, keys, writes, steps, decoderStopped } = run;
  return { texts, lookups, keys, writes, steps, stopped: steps > maxSteps || decoderStopped };
}

export function foldStatics(code: Code, context: ClassContext, budget: StepBudget) {
  const maxSteps = Math.min(maxDecoderSteps, budget.steps);
  const run = new Folder(code.code, context, maxSteps, budget, 0);
  run.addStart();
  run.run();
  budget.steps -= run.steps;
  const values = new Map<string, Value>();
  for (const { owner, name, value } of run.writes.values()) {
    if (owner === context.name) values.set(name, values.has(name) ? undefined : value);
  }
  return values;
}

/** undefined if it can't be worked out */
export function runDecoder(
  code: Code,
  context: ClassContext,
  shape: MethodShape,
  args: readonly Value[],
  budget: StepBudget,
  depth = 1,
): { value: Known; stopped: boolean } {
  const maxSteps = Math.min(maxDecoderSteps, budget.steps);
  const run = new Folder(code.code, context, maxSteps, budget, depth);
  run.addStart(
    args.flatMap((arg, i) => (slots(shape.args[i] ?? '') === 2 ? [arg, undefined] : [arg])),
  );
  run.run();
  budget.steps -= run.steps;
  const stopped = run.steps > maxSteps || run.decoderStopped;
  // copy, it may be an item of a shared table
  const value = run.abandoned ? undefined : copyOf(run.result);
  if (run.decrypts && value) markDecrypted(value);
  return { value, stopped };
}

class Folder {
  readonly texts: FoldedText[] = [];
  readonly lookups: Lookup[] = [];
  readonly keys = new Set<number>();
  readonly writes = new Map<number, FieldWrite>();
  steps = 0;
  decoderStopped = false;
  result: Value;
  // a decoder hit an unknown condition
  abandoned = false;
  // saw math turned into characters, or a reversed text
  decrypts = false;
  #calculated = false;
  readonly #code: Uint8Array;
  readonly #context: ClassContext;
  readonly #pool: ConstantPool;
  readonly #maxSteps: number;
  readonly #budget: StepBudget;
  // 0: searching a method for texts, above that: running a decoder
  readonly #depth: number;
  readonly #queue: { at: number; state: State }[] = [];
  readonly #queued = new Set<number>();
  // which path reached an instruction first
  readonly #owner = new Map<number, number>();
  #state = new State();

  constructor(
    code: Uint8Array,
    context: ClassContext,
    maxSteps: number,
    budget: StepBudget,
    depth: number,
  ) {
    this.#code = code;
    this.#context = context;
    this.#pool = context.pool;
    this.#maxSteps = maxSteps;
    this.#budget = budget;
    this.#depth = depth;
  }

  addStart(locals: Value[] = []): void {
    this.#state = new State();
    this.#state.locals = locals;
    this.#enqueue(0);
  }

  addHandler(at: number): void {
    this.#state = new State();
    this.#push(undefined);
    this.#enqueue(at);
  }

  run(): void {
    for (let path = 0; this.steps <= this.#maxSteps; path++) {
      const next = this.#queue.pop();
      if (!next) return;
      this.#state = next.state;
      this.#follow(next.at, path);
    }
  }

  #follow(start: number, path: number): void {
    // per path: a second visit means a loop without a known end
    const undecided = new Set<number>();
    let at: number | null = start;
    while (at !== null && this.steps <= this.#maxSteps) {
      this.steps += 1;
      const owner = this.#owner.get(at);
      // another path was already here
      if (owner !== undefined && owner !== path) return;
      this.#owner.set(at, path);
      const length = instructionLength(this.#code, at);
      if (length === 0) return;
      const next = this.#step(at, at + length);
      if (typeof next === 'number') {
        at = next;
      } else if (this.#depth > 0) {
        this.abandoned = next.length > 0;
        return;
      } else {
        if (undecided.has(at)) return;
        undecided.add(at);
        for (const target of next.slice(1)) this.#enqueue(target);
        at = next[0] ?? null;
      }
    }
  }

  #enqueue(at: number): void {
    if (this.#queued.has(at)) return;
    this.#queued.add(at);
    this.steps += this.#state.size >> 3;
    this.#queue.push({ at, state: this.#state.copy() });
  }

  #pop(count = 1): Value {
    let value: Value;
    for (let i = 0; i < count; i++) value = this.#state.stack.pop();
    return value;
  }

  #popInt(): number | undefined {
    const value = this.#pop();
    return typeof value === 'number' ? value : undefined;
  }

  #push(...values: Value[]): void {
    this.#state.stack.push(...values);
  }

  #pushSlots(type: string, value?: Value): void {
    for (let i = 0; i < slots(type); i++) this.#push(value);
  }

  #step(at: number, after: number): number | number[] {
    const code = this.#code;
    const opcode = u1(code, at);
    if (opcode >= 0x02 && opcode <= 0x08) this.#push(opcode - 3);
    else if (opcode === 0x10) this.#push((u1(code, at + 1) << 24) >> 24);
    else if (opcode === 0x11) this.#push(i2(code, at + 1));
    else if (opcode === op.ldc) this.#pushConstant(u1(code, at + 1));
    else if (opcode === op.ldcW) this.#pushConstant(u2(code, at + 1));
    else if (opcode >= 0x15 && opcode <= 0x2d) this.#load(opcode, u1(code, at + 1));
    else if (opcode >= 0x36 && opcode <= 0x4e) this.#store(opcode, u1(code, at + 1));
    else if (opcode >= 0x2e && opcode <= 0x35) this.#loadItem(opcode);
    else if (opcode >= 0x4f && opcode <= 0x56) this.#storeItem(opcode);
    else if (opcode >= 0x59 && opcode <= 0x5f) this.#shuffle(opcode);
    else if (opcode >= 0x60 && opcode <= 0x93 && isIntMath(opcode)) this.#intMath(opcode);
    else if (opcode === 0x84) this.#increment(u1(code, at + 1), (u1(code, at + 2) << 24) >> 24);
    else if (opcode <= 0x98) this.#other(opcode);
    else if (opcode <= 0xa6 || opcode === 0xc6 || opcode === 0xc7) {
      return this.#branch(opcode, after, at + i2(code, at + 1));
    } else if (opcode === 0xa7) return at + i2(code, at + 1);
    else if (opcode === 0xc8) return at + i4(code, at + 1);
    else if (opcode === op.tableswitch || opcode === op.lookupswitch) return this.#switch(at);
    else if (opcode === 0xac || opcode === 0xb0) {
      this.result = this.#pop();
      return [];
    }
    // jsr, ret, other returns, athrow
    else if ((opcode >= 0xa8 && opcode <= 0xb1) || opcode === 0xbf || opcode === 0xc9) return [];
    else if (opcode <= 0xb5) this.#field(opcode, u2(code, at + 1), at);
    else if (opcode <= op.invokedynamic) this.#invoke(opcode, u2(code, at + 1), at);
    else if (opcode === op.new) this.#push(new TextObject());
    else if (opcode === 0xbc) this.#newArray(u1(code, at + 1));
    else if (opcode === 0xbe) {
      const array = this.#pop();
      this.#push(isArray(array) ? array.items.length : undefined);
    } else if (opcode === 0xbd) this.#newValueArray(u2(code, at + 1));
    else if (opcode === 0xc1) {
      this.#pop();
      this.#push(undefined);
    } else if (opcode === 0xc2 || opcode === 0xc3) this.#pop();
    else if (opcode === 0xc5) {
      this.#pop(u1(code, at + 3));
      this.#push(undefined);
    } else if (opcode === op.wide) this.#wide(at);
    return after;
  }

  #other(opcode: number): void {
    const effect = stackEffect(opcode);
    this.#pop(Number(effect[0]));
    for (let i = 0; i < Number(effect[1]); i++) this.#push(undefined);
  }

  #pushConstant(index: number): void {
    const constant = this.#pool.at(index);
    if (constant?.tag === 'String') this.#push(this.#pool.utf8(constant.value));
    else this.#push(constant?.tag === 'Integer' ? constant.value : undefined);
  }

  #load(opcode: number, operand: number): void {
    // with operand, then four short forms each
    const short = opcode - 0x1a;
    const type = short < 0 ? opcode - 0x15 : short >> 2;
    const index = short < 0 ? operand : short & 3;
    const value = this.#state.locals[index];
    if (type === 1 || type === 3) this.#push(undefined, undefined);
    else this.#push(value);
  }

  #store(opcode: number, operand: number): void {
    const short = opcode - 0x3b;
    const type = short < 0 ? opcode - 0x36 : short >> 2;
    const index = short < 0 ? operand : short & 3;
    const wide = type === 1 || type === 3;
    const value = this.#pop(wide ? 2 : 1);
    // a large sparse index would leave holes that map() skips
    while (this.#state.locals.length <= index + 1) this.#state.locals.push(undefined);
    this.#state.locals[index] = wide ? undefined : value;
    if (wide) this.#state.locals[index + 1] = undefined;
  }

  #increment(index: number, by: number): void {
    const value = this.#state.locals[index];
    if (typeof value === 'number') this.#state.locals[index] = (value + by) | 0;
    else if (index < this.#state.locals.length) this.#state.locals[index] = undefined;
  }

  #wide(at: number): void {
    const opcode = u1(this.#code, at + 1);
    const index = u2(this.#code, at + 2);
    if (opcode === 0x84) this.#increment(index, i2(this.#code, at + 4));
    else if (opcode <= 0x19) this.#load(opcode, index);
    else if (opcode <= 0x3a) this.#store(opcode, index);
  }

  #loadItem(opcode: number): void {
    const index = this.#popInt();
    const array = this.#pop();
    const item = isArray(array) && index !== undefined ? array.items[index] : undefined;
    if (opcode === 0x2f || opcode === 0x31) this.#push(undefined, undefined);
    else this.#push(item);
  }

  #storeItem(opcode: number): void {
    const value = this.#pop(opcode === 0x50 || opcode === 0x52 ? 2 : 1);
    const index = this.#popInt();
    const array = this.#pop();
    if (!isArray(array)) return;
    if (array.shared) this.abandoned = true;
    else if (index === undefined) array.items.fill(undefined);
    else if (array instanceof ValueArray) {
      // no nested tables, they could contain themselves
      const item = value instanceof ValueArray ? undefined : value;
      if (index >= 0 && index < array.items.length) array.items[index] = item;
    } else if (index >= 0 && index < array.items.length) {
      const narrow = opcode === 0x54 ? 24 : 16;
      let item = typeof value === 'number' ? value : undefined;
      if (item !== undefined && opcode === 0x55) item &= 0xffff;
      else if (item !== undefined && opcode !== 0x4f) item = (item << narrow) >> narrow;
      array.items[index] = item;
    }
  }

  #shuffle(opcode: number): void {
    const order = stackOrders[opcode - 0x59] ?? [];
    const top = Array.from({ length: Math.max(...order) + 1 }, () => this.#pop());
    this.#push(...order.map((depth) => top[depth]));
  }

  #intMath(opcode: number): void {
    this.#calculated ||= changesNumbers(opcode);
    this.decrypts ||= this.#calculated && (opcode === 0x91 || opcode === 0x92);
    const b = this.#popInt();
    if (opcode === 0x74 || opcode >= 0x91) {
      this.#push(b === undefined ? undefined : convert(opcode, b));
      return;
    }
    const a = this.#popInt();
    this.#push(a === undefined || b === undefined ? undefined : calculate(opcode, a, b));
  }

  #branch(opcode: number, after: number, target: number): number | number[] {
    const b = this.#pop();
    const two = opcode >= 0x9f && opcode <= 0xa6;
    const a = two ? this.#pop() : b;
    if (opcode <= 0xa4 && typeof a === 'number' && typeof b === 'number') {
      const met = compare((opcode - 0x99) % 6, a, two ? b : 0);
      return met ? target : after;
    }
    return [after, target];
  }

  #switch(at: number): number | number[] {
    const code = this.#code;
    const key = this.#popInt();
    const start = switchStart(at);
    const targets = new Map<number, number>();
    const first = i4(code, start + 4);
    if (u1(code, at) === op.tableswitch) {
      const count = i4(code, start + 8) - first + 1;
      for (let i = 0; i < count; i++) targets.set(first + i, at + i4(code, start + 12 + i * 4));
    } else {
      for (let i = 0; i < first; i++) {
        targets.set(i4(code, start + 8 + i * 8), at + i4(code, start + 12 + i * 8));
      }
    }
    this.steps += targets.size >> 3;
    const other = at + i4(code, start);
    if (key !== undefined) return targets.get(key) ?? other;
    return [other, ...new Set(targets.values())];
  }

  #newArray(type: number): void {
    const size = this.#popInt();
    if (size === undefined || size < 0 || size > maxArray || !followedArrays.includes(type)) {
      this.#push(undefined);
      return;
    }
    this.steps += size >> 3;
    this.#push(
      new NumberArray(
        Array.from({ length: size }, () => 0),
        'characters',
      ),
    );
  }

  #newValueArray(index: number): void {
    const size = this.#popInt();
    const constant = this.#pool.at(index);
    const type = constant?.tag === 'Class' ? this.#pool.utf8(constant.name) : '';
    const isFollowed = type === 'java/lang/String' || /^\[[BCI]$/.test(type);
    if (!isFollowed || size === undefined || size < 0 || size > maxArray) {
      this.#push(undefined);
      return;
    }
    this.steps += size >> 3;
    this.#push(new ValueArray(Array.from({ length: size }, () => undefined)));
  }

  #field(opcode: number, index: number, at: number): void {
    const { owner, name, descriptor } = this.#pool.member(index) ?? nowhere;
    const isOwn = owner === this.#context.name;
    // getstatic, putstatic, getfield, putfield
    if (opcode === 0xb3 || opcode === 0xb5) {
      const value = this.#pop(slots(descriptor));
      if (opcode === 0xb3 && (isOwn || isFollowedField(descriptor))) {
        this.writes.set(at, { owner, name, value: this.writes.has(at) ? undefined : value });
        if (isOwn) this.#state.statics.set(name, value);
      }
    }
    if (opcode >= 0xb4) this.#pop();
    if (opcode === 0xb4) this.#pushSlots(descriptor);
    if (opcode !== 0xb2) return;
    let value = isOwn
      ? (this.#state.statics.get(name) ?? this.#context.statics.get(name))
      : undefined;
    if (value === undefined && isFollowedField(descriptor)) {
      value = this.#context.shared?.field(owner, name);
      this.#report(at, value, `${owner}.${name}`);
    }
    this.#pushSlots(descriptor, value);
  }

  #invoke(opcode: number, index: number, at: number): void {
    const { owner, name, descriptor } = this.#pool.member(index) ?? nowhere;
    const shape = parseDescriptor(descriptor);
    if (!shape) return;
    const args = shape.args.map(() => undefined as Value);
    for (let i = args.length - 1; i >= 0; i--) args[i] = this.#pop(slots(shape.args[i] ?? ''));
    if (opcode === op.invokedynamic) {
      this.#pushSlots(shape.returns, this.#concatenate(index, args, shape.args, at));
      return;
    }
    const receiver = opcode === op.invokestatic ? undefined : this.#pop();

    if (name === '<init>') {
      if (owner === keyClass && isArray(args[0]) && isKnown(args[0])) this.keys.add(at);
      if (receiver instanceof TextObject && (owner === 'java/lang/String' || isBuilder(owner))) {
        construct(receiver, owner, args, shape.args);
        this.#report(at, receiver);
      }
      return;
    }
    const mayDecode =
      opcode === op.invokestatic && canDecode(descriptor) && !owner.startsWith('java/');
    if (
      mayDecode &&
      owner === this.#context.name &&
      this.#context.ciphers.has(name + descriptor) &&
      args.every(isKnown)
    ) {
      this.keys.add(at);
    }
    if (isLookup(owner, name)) this.#noteLookup(at, name, args);
    const known = mayDecode
      ? this.#decode(owner, name + descriptor, args, shape)
      : name === 'clone' && isArray(receiver)
        ? copyOf(receiver)
        : callTextMethod(owner, name, shape.args, receiver, args);
    if (known instanceof TextObject && shape.args[0] === 'C' && u1(this.#code, at - 1) === i2c) {
      noteSpelled(known);
    }
    if (name === 'reverse' && known !== undefined) this.decrypts = true;
    if (mayDecode || (known === undefined && !readsOnly(owner))) {
      // the callee may write into the array
      for (const arg of args) if (isArray(arg) && !arg.shared) arg.items.fill(undefined);
    }
    if (isArray(known)) this.steps += sizeOf(known) >> 3;
    if (known !== receiver) this.#report(at, known);
    this.#pushSlots(shape.returns, known);
  }

  #concatenate(index: number, args: Value[], types: string[], at: number): Value {
    const constant = this.#pool.at(index);
    if (constant?.tag !== 'InvokeDynamic') return undefined;
    const recipe = readRecipe(this.#pool, this.#context.bootstraps[constant.bootstrap]);
    const text = recipe && concatenate(recipe, args, types);
    if (text === null) return undefined;
    const hidden = args.find((arg) => (hidingOf(arg) ?? 'pieces') !== 'pieces');
    const joined = new TextObject(text, hidingOf(hidden) ?? 'pieces');
    joined.from = fromOf(hidden);
    this.#report(at, joined);
    return joined;
  }

  #decode(owner: string, member: string, args: Value[], shape: MethodShape): Value {
    if (this.#depth >= maxDecoderDepth || !args.every(isKnown)) return undefined;
    const own = owner === this.#context.name ? this.#context.decoders.get(member) : undefined;
    const found = own
      ? { code: own, context: this.#context }
      : this.#context.shared?.decoder(owner, member);
    if (!found) return undefined;
    const from = describeArguments(args, member.slice(member.indexOf('(')));
    const { code, context } = found;
    const depth = this.#depth + 1;
    const { value, stopped } = runDecoder(code, context, shape, args, this.#budget, depth);
    this.decoderStopped ||= stopped;
    for (const item of value instanceof ValueArray ? value.items : [value]) {
      // no arguments: the hidden form is in the method itself
      if (from !== '' && (item instanceof TextObject || item instanceof NumberArray)) {
        item.from ??= from;
      }
    }
    return value;
  }

  #noteLookup(at: number, method: string, args: Value[]): void {
    const name = args.find((arg) => textOf(arg) !== null);
    const text = textOf(name);
    const hiding = hidingOf(name);
    const isClass = method === 'forName' || method === 'loadClass';
    if (text !== null && isHiding(hiding))
      this.lookups.push({ at, text, hiding, from: fromOf(name), isClass });
  }

  #report(at: number, value: Value, field?: string): void {
    if (value instanceof ValueArray) {
      this.steps += value.items.length >> 3;
      for (const item of value.items) if (textOf(item) !== null) this.#report(at, item, field);
      return;
    }
    const text = textOf(value);
    if (text === null) return;
    this.steps += text.length >> 3;
    const place = { at, text, from: fromOf(value) };
    if (field === undefined) this.texts.push({ ...place, hiding: hidingOf(value) ?? 'pieces' });
    else this.texts.push({ ...place, hiding: hidingOf(value), field });
  }
}

const i2c = 0x92;
const minSpelled = 6;

// nobody writes `append((char) (21396 ^ 21498))` over and over by hand
function noteSpelled(text: TextObject): void {
  text.spelled += 1;
  if (text.spelled < minSpelled || text.spelled * 2 < (text.text?.length ?? 0)) return;
  if (text.hiding === 'pieces') text.hiding = 'characters';
}

const isArray = (value: Value): value is NumberArray | ValueArray =>
  value instanceof NumberArray || value instanceof ValueArray;

type Known = NumberArray | TextObject | ValueArray | undefined;

function markDecrypted(value: NonNullable<Known>): void {
  for (const item of value instanceof ValueArray ? value.items : [value]) {
    if (!(item instanceof TextObject || item instanceof NumberArray)) continue;
    item.hiding = 'method';
    item.from = undefined;
  }
}

function copyOf(value: Value): Known {
  if (value instanceof ValueArray) return new ValueArray(value.items.map(copyOf));
  if (value instanceof NumberArray) {
    const copy = new NumberArray(value.items.slice(), value.hiding);
    copy.from = value.from;
    return copy;
  }
  const text = textOf(value);
  if (text === null) return undefined;
  const copy = new TextObject(text, hidingOf(value) ?? 'pieces');
  copy.from = fromOf(value);
  return copy;
}

const isLookup = (owner: string, name: string) =>
  (owner === 'java/lang/Class' && /^(?:forName|get(?:Declared)?(?:Method|Field))$/.test(name)) ||
  (owner === 'java/lang/invoke/MethodHandles$Lookup' && name.startsWith('find')) ||
  name === 'loadClass';

export const keyClass = 'javax/crypto/spec/SecretKeySpec';

const nowhere = { owner: '', name: '', descriptor: '' };

const readsOnly = (owner: string) =>
  owner.startsWith('java/lang/String') || owner === 'java/io/PrintStream';

// iadd, isub, imul, idiv, irem, ineg, shifts, and/or/xor, i2b, i2c, i2s
const isIntMath = (opcode: number) =>
  opcode >= 0x91 || (opcode <= 0x77 ? (opcode & 3) === 0 : opcode <= 0x83 && (opcode & 1) === 0);

function convert(opcode: number, value: number): number {
  if (opcode === 0x74) return -value | 0;
  if (opcode === 0x91) return (value << 24) >> 24;
  return opcode === 0x92 ? value & 0xffff : (value << 16) >> 16;
}

function calculate(opcode: number, a: number, b: number): number | undefined {
  switch (opcode) {
    case 0x60:
      return (a + b) | 0;
    case 0x64:
      return (a - b) | 0;
    case 0x68:
      return Math.imul(a, b);
    case 0x6c:
      return b === 0 ? undefined : (a / b) | 0;
    case 0x70:
      return b === 0 ? undefined : (a % b) | 0;
    case 0x78:
      return a << b;
    case 0x7a:
      return a >> b;
    case 0x7c:
      return (a >>> b) | 0;
    case 0x7e:
      return a & b;
    case 0x80:
      return a | b;
    case 0x82:
      return a ^ b;
    default:
      return undefined;
  }
}

// eq, ne, lt, ge, gt, le, same order as the if instructions
function compare(condition: number, a: number, b: number): boolean {
  return [a === b, a !== b, a < b, a >= b, a > b, a <= b][condition] ?? false;
}

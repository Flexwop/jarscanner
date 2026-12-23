import type { ClassContext } from '../bytecode/decoders';
import { readRecipe } from '../bytecode/concat';
import { parseDescriptor, slots } from '../bytecode/descriptor';
import { stackEffect, stackOrders } from '../bytecode/fold';
import {
  i2,
  i4,
  instructionLength,
  op,
  switchStart,
  u1,
  u2,
  walkCode,
} from '../bytecode/instructions';
import type { Code } from '../classfile/attributes';
import type { MemberReference } from '../classfile/constantPool';

/**
 * Ids of the values a slot can hold, sorted. A value is a parameter, a constant, a new object, or
 * the result of a call or field.
 */
export type Slot = readonly number[];

export interface Call extends MemberReference {
  at: number;
  // receiver first, if any
  operands: Slot[];
  isStatic: boolean;
  // null: not followed
  result: number | null;
  // method behind a lambda, the operands are its captured values
  lambda?: MemberReference;
}

export interface FieldUse extends MemberReference {
  at: number;
  object: Slot;
  // null for reads
  value: Slot | null;
  result: number;
}

export interface MethodFlow {
  // incl. `this`
  params: number[];
  values: number;
  calls: Call[];
  fields: FieldUse[];
  constants: ReadonlyMap<number, number>;
  stored: (readonly [item: Slot, array: Slot])[];
  returned: Slot;
}

interface Frame {
  stack: Slot[];
  locals: Slot[];
}

const nothing: Slot = [];
// beyond this a slot says nothing useful
const maxInSlot = 24;
// average visits per instruction
const maxVisits = 30;
const accStatic = 0x0008;
const lambdaFactory = 'java/lang/invoke/LambdaMetafactory';

/**
 * Runs until nothing changes. Slots are merged where branches meet.
 * null: uses jsr/ret or is too large.
 */
export function readMethodFlow(
  { code, handlers }: Pick<Code, 'code' | 'handlers'>,
  flags: number,
  descriptor: string,
  context: Pick<ClassContext, 'name' | 'pool' | 'bootstraps'>,
): MethodFlow | null {
  const reader = new FlowReader(code, handlers, context);
  return reader.read((flags & accStatic) !== 0, descriptor);
}

class FlowReader {
  readonly #code: Uint8Array;
  readonly #handlers: Code['handlers'];
  readonly #context: Pick<ClassContext, 'name' | 'pool' | 'bootstraps'>;
  readonly #frames = new Map<number, Frame>();
  readonly #queue: number[] = [];
  // jump and handler targets, only these need a frame
  readonly #starts = new Set<number>();
  readonly #calls = new Map<number, Call>();
  readonly #fields = new Map<number, FieldUse>();
  readonly #constants = new Map<number, number>();
  readonly #made = new Map<number, number>();
  readonly #stored = new Map<number, [Slot, Slot]>();
  #values = 0;
  #returned: Slot = nothing;
  #frame: Frame = { stack: [], locals: [] };
  #isUnusual = false;
  #steps: number;

  constructor(
    code: Uint8Array,
    handlers: Code['handlers'],
    context: Pick<ClassContext, 'name' | 'pool' | 'bootstraps'>,
  ) {
    this.#code = code;
    this.#handlers = handlers;
    this.#context = context;
    this.#steps = maxVisits * code.length + 1000;
  }

  read(isStatic: boolean, descriptor: string): MethodFlow | null {
    const shape = parseDescriptor(descriptor);
    if (!shape) return null;
    const params: number[] = [];
    const locals: Slot[] = [];
    for (const type of isStatic ? shape.args : ['L;', ...shape.args]) {
      const param = this.#values++;
      params.push(param);
      locals.push([param]);
      if (slots(type) === 2) locals.push(nothing);
    }
    this.#findStarts();
    this.#join(0, { stack: [], locals });
    for (let start = this.#queue.pop(); start !== undefined; start = this.#queue.pop()) {
      const frame = this.#frames.get(start);
      if (!frame) continue;
      this.#frame = { stack: frame.stack.slice(), locals: frame.locals.slice() };
      for (let at: number | null = start; at !== null;) {
        this.#steps -= 1 + (this.#handlers.length >> 3);
        if (this.#steps < 0) return null;
        const length = instructionLength(this.#code, at);
        if (length === 0) break;
        this.#toHandlers(at);
        const goesOn = this.#step(at);
        if (this.#isUnusual) return null;
        const next: number = at + length;
        at = goesOn ? next : null;
        if (goesOn && this.#starts.has(next)) {
          this.#join(next, this.#frame);
          at = null;
        }
      }
    }
    return {
      ...{ params, values: this.#values, constants: this.#constants, returned: this.#returned },
      ...{ calls: [...this.#calls.values()], fields: [...this.#fields.values()] },
      stored: [...this.#stored.values()],
    };
  }

  #findStarts(): void {
    for (const { handler } of this.#handlers) this.#starts.add(handler);
    walkCode(this.#code, (at, opcode) => {
      for (const target of this.#targets(at, opcode)) this.#starts.add(target);
    });
  }

  #targets(at: number, opcode: number): number[] {
    const code = this.#code;
    if ((opcode >= 0x99 && opcode <= 0xa7) || opcode === 0xc6 || opcode === 0xc7)
      return [at + i2(code, at + 1)];
    if (opcode === 0xc8) return [at + i4(code, at + 1)];
    if (opcode !== op.tableswitch && opcode !== op.lookupswitch) return [];
    const start = switchStart(at);
    const isTable = opcode === op.tableswitch;
    const first = i4(code, start + 4);
    const count = isTable ? i4(code, start + 8) - first + 1 : first;
    const targets = new Set([at + i4(code, start)]);
    for (let i = 0; i < count; i++) {
      targets.add(at + i4(code, start + 12 + i * (isTable ? 4 : 8)));
    }
    return [...targets];
  }

  #join(at: number, { stack, locals }: Frame): void {
    this.#steps -= 1 + (locals.length >> 3);
    const known = this.#frames.get(at);
    if (!known) {
      this.#frames.set(at, { stack: stack.slice(), locals: locals.slice() });
      this.#queue.push(at);
      return;
    }
    const before = [known.stack, known.locals];
    const joined = [joinAll(known.stack, stack), joinAll(known.locals, locals)] as const;
    if (joined.every((slot, i) => slot === before[i])) return;
    this.#frames.set(at, { stack: joined[0], locals: joined[1] });
    this.#queue.push(at);
  }

  // any instruction in the range can throw
  #toHandlers(at: number): void {
    for (const { start, end, handler } of this.#handlers) {
      if (at < start || at >= end) continue;
      const caught = [this.#valueAt(-1 - handler)];
      this.#join(handler, { stack: [caught], locals: this.#frame.locals });
    }
  }

  #valueAt(at: number): number {
    let value = this.#made.get(at);
    if (value === undefined) {
      value = this.#values++;
      this.#made.set(at, value);
    }
    return value;
  }

  #pop(): Slot {
    return this.#frame.stack.pop() ?? nothing;
  }

  #popType(type: string): Slot {
    if (slots(type) === 2) this.#pop();
    return this.#pop();
  }

  #push(...values: Slot[]): void {
    this.#frame.stack.push(...values);
  }

  #pushType(type: string, value: Slot): void {
    if (type === 'V') return;
    this.#push(value);
    if (slots(type) === 2) this.#push(nothing);
  }

  #step(at: number): boolean {
    const code = this.#code;
    const opcode = u1(code, at);
    for (const target of this.#prepareJump(at, opcode)) this.#join(target, this.#frame);
    if (opcode >= 0x99 && opcode <= 0xa6) return true;
    if (opcode === 0xc6 || opcode === 0xc7) return true;
    if (opcode === 0xa7 || opcode === 0xc8 || opcode === op.tableswitch) return false;
    if (opcode === op.lookupswitch) return false;
    if (opcode === 0xa8 || opcode === 0xa9 || opcode === 0xc9) {
      this.#isUnusual = true;
      return false;
    }
    if (opcode >= 0xac && opcode <= 0xb1) {
      // long and double can't be a text or an object
      if (opcode === 0xac || opcode === 0xb0) this.#returned = join(this.#returned, this.#pop());
      return false;
    }
    if (opcode === 0xbf) return false;

    if (opcode === 0x01 || (opcode >= 0x02 && opcode <= 0x08)) this.#push(nothing);
    else if (opcode === 0x10 || opcode === 0x11) this.#push(nothing);
    else if (opcode === op.ldc || opcode === op.ldcW) {
      const value = this.#valueAt(at);
      this.#constants.set(at, value);
      this.#push([value]);
    } else if (opcode >= 0x15 && opcode <= 0x2d) this.#load(opcode, u1(code, at + 1));
    else if (opcode >= 0x36 && opcode <= 0x4e) this.#store(opcode, u1(code, at + 1));
    else if (opcode >= 0x2e && opcode <= 0x35) {
      this.#pop();
      const array = this.#pop();
      this.#push(array);
      if (opcode === 0x2f || opcode === 0x31) this.#push(nothing);
    } else if (opcode >= 0x4f && opcode <= 0x56) {
      if (opcode === 0x50 || opcode === 0x52) this.#pop();
      const item = this.#pop();
      this.#pop();
      const array = this.#pop();
      const [items, arrays] = this.#stored.get(at) ?? [nothing, nothing];
      this.#stored.set(at, [join(items, item), join(arrays, array)]);
    } else if (opcode >= 0x59 && opcode <= 0x5f) {
      const order = stackOrders[opcode - 0x59] ?? [];
      const top = Array.from({ length: Math.max(...order) + 1 }, () => this.#pop());
      this.#push(...order.map((depth) => top[depth] ?? nothing));
    } else if (opcode < 0x99) this.#calculate(opcode);
    else if (opcode <= 0xb5) this.#field(opcode, at);
    else if (opcode <= op.invokedynamic) this.#call(opcode, at);
    else if (opcode === op.new) this.#push([this.#valueAt(at)]);
    else if (opcode === 0xbc || opcode === 0xbd) {
      this.#pop();
      this.#push([this.#valueAt(at)]);
    } else if (opcode === 0xbe || opcode === 0xc1) {
      this.#pop();
      this.#push(nothing);
    } else if (opcode === 0xc2 || opcode === 0xc3) this.#pop();
    else if (opcode === 0xc5) {
      for (let i = u1(code, at + 3); i > 0; i--) this.#pop();
      this.#push([this.#valueAt(at)]);
    } else if (opcode === op.wide) {
      const widened = u1(code, at + 1);
      const index = u2(code, at + 2);
      if (widened <= 0x19) this.#load(widened, index);
      else if (widened <= 0x3a) this.#store(widened, index);
    }
    return true;
  }

  #prepareJump(at: number, opcode: number): number[] {
    const targets = this.#targets(at, opcode);
    if (targets.length === 0 || opcode === 0xa7 || opcode === 0xc8) return targets;
    this.#pop();
    if (opcode >= 0x9f && opcode <= 0xa6) this.#pop();
    return targets;
  }

  // characters are still followed through math
  #calculate(opcode: number): void {
    const [pops = 0, pushes = 0] = [...stackEffect(opcode)].map(Number);
    let value = nothing;
    for (let i = 0; i < pops; i++) value = join(value, this.#pop());
    // constants and comparisons carry no content
    const isKept = opcode >= 0x60 && opcode <= 0x93;
    for (let i = 0; i < pushes; i++) this.#push(isKept ? value : nothing);
  }

  #load(opcode: number, operand: number): void {
    const short = opcode - 0x1a;
    const type = short < 0 ? opcode - 0x15 : short >> 2;
    const index = short < 0 ? operand : short & 3;
    this.#push(this.#frame.locals[index] ?? nothing);
    if (type === 1 || type === 3) this.#push(nothing);
  }

  #store(opcode: number, operand: number): void {
    const short = opcode - 0x3b;
    const type = short < 0 ? opcode - 0x36 : short >> 2;
    const index = short < 0 ? operand : short & 3;
    if (type === 1 || type === 3) this.#pop();
    const value = this.#pop();
    const { locals } = this.#frame;
    while (locals.length <= index) locals.push(nothing);
    locals[index] = value;
  }

  #field(opcode: number, at: number): void {
    const member = this.#context.pool.member(u2(this.#code, at + 1));
    if (!member) {
      this.#isUnusual = true;
      return;
    }
    // getstatic, putstatic, getfield, putfield
    const isWrite = opcode === 0xb3 || opcode === 0xb5;
    const value = isWrite ? this.#popType(member.descriptor) : null;
    const object = opcode >= 0xb4 ? this.#pop() : nothing;
    const known = this.#fields.get(at);
    const result = this.#valueAt(at);
    this.#fields.set(at, {
      ...{ ...member, at, result },
      object: join(known?.object ?? nothing, object),
      value: value && join(known?.value ?? nothing, value),
    });
    if (!isWrite) this.#pushType(member.descriptor, [result]);
  }

  #call(opcode: number, at: number): void {
    const index = u2(this.#code, at + 1);
    const target =
      opcode === op.invokedynamic ? this.#dynamic(index) : this.#context.pool.member(index);
    const shape = target && parseDescriptor(target.descriptor);
    if (!shape) {
      this.#isUnusual = true;
      return;
    }
    const isStatic = opcode === op.invokestatic || opcode === op.invokedynamic;
    const operands: Slot[] = [];
    for (let i = shape.args.length - 1; i >= 0; i--) {
      operands.unshift(this.#popType(shape.args[i] ?? ''));
    }
    if (!isStatic) operands.unshift(this.#pop());
    const known = this.#calls.get(at);
    const isFollowed = shape.returns !== 'V' && slots(shape.returns) === 1;
    const result = isFollowed ? this.#valueAt(at) : null;
    this.#calls.set(at, {
      ...{ ...target, at, isStatic, result },
      operands: operands.map((operand, i) => join(known?.operands[i] ?? nothing, operand)),
    });
    this.#pushType(shape.returns, result === null ? nothing : [result]);
  }

  // string concatenation and lambdas, anything else is unknown
  #dynamic(index: number): (MemberReference & { lambda?: MemberReference }) | null {
    const { pool, bootstraps } = this.#context;
    const constant = pool.at(index);
    const named = pool.member(index);
    if (constant?.tag !== 'InvokeDynamic' || !named) return null;
    const bootstrap = bootstraps[constant.bootstrap];
    const handle = pool.at(bootstrap?.handle ?? 0);
    const owner =
      handle?.tag === 'MethodHandle' ? (pool.member(handle.reference)?.owner ?? '') : '';
    const call = { ...named, owner };
    if (owner !== lambdaFactory || readRecipe(pool, bootstrap)) return call;
    const implementation = pool.at(bootstrap?.arguments[1] ?? 0);
    const lambda =
      implementation?.tag === 'MethodHandle' ? pool.member(implementation.reference) : null;
    return lambda ? { ...call, lambda } : call;
  }
}

function join(a: Slot, b: Slot): Slot {
  if (a === b || b.length === 0) return a;
  if (a.length === 0) return b;
  if (a.length >= maxInSlot || b.every((value) => a.includes(value))) return a;
  return [...new Set([...a, ...b])].sort((x, y) => x - y).slice(0, maxInSlot);
}

// returns `a` itself if `b` adds nothing
function joinAll(a: Slot[], b: readonly Slot[]): Slot[] {
  let changed = b.length > a.length;
  const joined = Array.from({ length: Math.max(a.length, b.length) }, (_, i) => {
    const [before, other] = [a[i] ?? nothing, b[i] ?? nothing];
    const both = join(before, other);
    changed ||= both !== before;
    return both;
  });
  return changed ? joined : a;
}

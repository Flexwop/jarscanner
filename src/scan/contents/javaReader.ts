// Replays the operand stack of each block for javaView.ts and writes its statements down.
import { parseDescriptor } from '../bytecode/descriptor';
import { i2, instructionLength, op, u1, u2 } from '../bytecode/instructions';
import { readRecipe } from '../bytecode/concat';
import type { Code } from '../classfile/attributes';
import type { ClassFile, Member } from '../classfile/classFile';
import { excerpt } from '../extract/excerpt';
import { successors, type Block, type Condition } from './javaBlocks';

interface Value {
  text: string;
  // without the brackets that it needs inside a longer expression
  bare?: string;
  // long and double take two stack slots
  wide?: boolean;
  type?: string | undefined;
  // `new X` without its constructor call yet
  made?: string;
  compare?: [string, string];
  // can give something else, or do something, if it's written further down
  loose?: boolean;
  // variables in it
  reads?: readonly number[];
  // same on all copies that `dup` made
  copy?: symbol;
  // `new int[3]`, while it is filled
  array?: { type: string; size: number; items: string[] };
  // handed over from another block
  handover?: number;
}

const maxExpression = 400;
const maxStack = 200;
const maxReads = 8;
const unknown = '?';

const arrayTypes = ['boolean', 'char', 'float', 'double', 'byte', 'short', 'int', 'long'];
// opcode order: int, long, float, double
const casts = ['long', 'float', 'double', 'int', 'float', 'double', 'int', 'long', 'double'];
casts.push('int', 'long', 'float', 'byte', 'char', 'short');
const math = ['+', '-', '*', '/', '%'];
const bits = ['<<', '<<', '>>', '>>', '>>>', '>>>', '&', '&', '|', '|', '^', '^'];
const conditions = ['==', '!=', '<', '>=', '>', '<='];
const opposite = [1, 0, 3, 2, 5, 4];

const primitives: Record<string, string> = {
  ...{ B: 'byte', C: 'char', D: 'double', F: 'float', I: 'int', J: 'long', S: 'short' },
  ...{ Z: 'boolean', V: 'void' },
};

/**
 * Made up variables are numbered at the very end. Until then they are a number between two
 * characters that no text of the file can bring along: as it is, as a boolean, or compared with 0.
 */
export const marks = { plain: '\ue000', flag: '\ue002', isSet: '\ue003', isNotSet: '\ue004' };
const markEnd = '\ue001';
export const variable = (id: number, mark = marks.plain) => `${mark}${id}${markEnd}`;
export const variables = /([\ue000\ue002-\ue004])(\d+)\ue001/g;
const reserved = /[\ue000-\ue004]/g;
const clean = (text: string) => text.replace(reserved, '\ufffd');

/** never through the middle of a variable */
export function short(text: string, max = maxExpression): string {
  return text.length <= max ? text : excerpt(text, 0, max).replace(/[\ue000-\ue004]\d*…$/, '…');
}

export function simpleName(name: string): string {
  if (name.startsWith('[')) return typeName(name);
  return clean(name.split('/').pop() ?? name).replaceAll('$', '.');
}

function typeName(descriptor: string): string {
  const arrays = descriptor.lastIndexOf('[') + 1;
  const base = descriptor.slice(arrays);
  const name = base.startsWith('L') ? simpleName(base.slice(1, -1)) : (primitives[base] ?? base);
  return clean(name) + '[]'.repeat(arrays);
}

const quote = (text: string) => short(JSON.stringify(clean(excerpt(text, 0, maxExpression))));
const isWide = (type: string) => type === 'J' || type === 'D';
const bareText = ({ bare, text }: Value) => bare ?? text;
/** 0 and 1 where a boolean is expected */
const asFlag = (value: Value, type: string | undefined): string => {
  if (type !== 'Z') return bareText(value);
  if (value.text === '0' || value.text === '1') return String(value.text === '1');
  return value.handover === undefined ? bareText(value) : variable(value.handover, marks.flag);
};

const all = -1;
function readsOf(...values: Value[]): readonly number[] | undefined {
  const reads = new Set(values.flatMap((value) => value.reads ?? []));
  if (reads.size === 0) return undefined;
  return reads.size > maxReads || reads.has(all) ? [all] : [...reads];
}

const mix = (values: Value[], value: Value): Value => {
  const reads = readsOf(...values);
  const loose = value.loose || values.some((part) => part.loose);
  return { ...value, ...(loose && { loose }), ...(reads && { reads }) };
};

/** first the blocks that lead to a block, then the block itself, as far as there are no loops */
function inOrder(first: Block): Block[] {
  const done: Block[] = [];
  const seen = new Set([first]);
  const open = [{ block: first, next: [...first.throwsTo, ...successors(first)] }];
  for (let last = open.at(-1); last; last = open.at(-1)) {
    const next = last.next.shift();
    if (!next) {
      done.push(last.block);
      open.pop();
    } else if (!seen.has(next)) {
      seen.add(next);
      open.push({ block: next, next: [...next.throwsTo, ...successors(next)] });
    }
  }
  return done.reverse();
}

export class JavaReader {
  isComplete = true;
  readonly #classFile: ClassFile;
  readonly #code: Uint8Array;
  readonly #returnsFlag: boolean;
  readonly #names = new Map<number, string>();
  readonly #argumentTypes = new Map<number, string>();
  readonly #exits = new Map<Block, Value[]>();
  // variables for the stack at the start of a block that several others lead to
  readonly #entries = new Map<Block, (number | null)[]>();
  #count = 0;
  #stack: Value[] = [];
  #block: Block;
  #at = 0;

  constructor(classFile: ClassFile, member: Member, { code }: Code, first: Block) {
    this.#classFile = classFile;
    this.#code = code;
    this.#block = first;
    let slot = 0;
    if ((member.flags & 0x0008) === 0) this.#names.set(slot++, 'this');
    const shape = parseDescriptor(member.descriptor);
    this.#returnsFlag = shape?.returns === 'Z';
    shape?.args.forEach((type, i) => {
      this.#names.set(slot, `arg${i + 1}`);
      this.#argumentTypes.set(slot, type);
      slot += isWide(type) ? 2 : 1;
    });
    const order = inOrder(first);
    // the slot may be used again for something else
    for (const block of order) {
      this.#walk(block, (at, opcode) => {
        const isWidened = opcode === op.wide;
        const stores = isWidened ? u1(code, at + 1) : opcode;
        if (stores >= 0x36 && stores <= 0x3a) {
          this.#argumentTypes.delete(isWidened ? u2(code, at + 2) : u1(code, at + 1));
        } else if (stores >= 0x3b && stores <= 0x4e) {
          this.#argumentTypes.delete((stores - 0x3b) % 4);
        }
      });
    }
    for (const block of order) this.#read(block);
  }

  #walk({ start, end }: Block, visit: (at: number, opcode: number) => void): void {
    for (let at = start; at <= end;) {
      visit(at, u1(this.#code, at));
      at += Math.max(1, instructionLength(this.#code, at));
    }
  }

  #read(block: Block): void {
    this.#block = block;
    this.#at = block.start;
    this.#stack = this.#enter(block);
    this.#walk(block, (at, opcode) => {
      this.#at = at;
      try {
        this.#step(at, opcode);
      } catch {
        // a constant of the wrong kind
        this.isComplete = false;
        this.#emit('// this instruction could not be read');
      }
    });
    this.#leave(block);
  }

  #enter(block: Block): Value[] {
    if (block.catches.size > 0) return [{ text: 'caught' }];
    const known = [...block.from].flatMap((from) => {
      const stack = this.#exits.get(from);
      return stack ? [{ from, stack }] : [];
    });
    const [only] = known;
    if (!only) {
      if (block.from.size > 0) this.#entries.set(block, []);
      return [];
    }
    if (block.from.size === 1) return [...only.stack];
    const depth = Math.min(...known.map(({ stack }) => stack.length));
    if (known.some(({ stack }) => stack.length !== depth)) this.isComplete = false;
    const isEverything = known.length === block.from.size;
    const ids: (number | null)[] = [];
    const values = only.stack.slice(0, depth).map((value, i): Value => {
      const same = known.every(({ stack }) => stack[i]?.text === value.text && !stack[i]?.loose);
      if (isEverything && same) {
        ids.push(null);
        return value;
      }
      if (known.some(({ stack }) => stack[i]?.made !== undefined)) {
        this.isComplete = false;
        ids.push(null);
        return { text: unknown };
      }
      const id = ++this.#count;
      ids.push(id);
      const isFlag = known.every(({ stack }) => stack[i]?.type === 'Z');
      const { wide } = value;
      return {
        text: variable(id),
        handover: id,
        ...(wide && { wide }),
        ...(isFlag && { type: 'Z' }),
      };
    });
    this.#entries.set(block, ids);
    for (const { from, stack } of known) handOver(from, ids, stack);
    return values;
  }

  #leave(block: Block): void {
    const after = successors(block);
    const [next] = after;
    const copies = this.#stack.flatMap(({ copy }) => copy ?? []);
    if (
      after.length > 1 ||
      (next && (next.cover !== block.cover || next.catches.size > 0)) ||
      (next && next.from.size > 1 && new Set(copies).size < copies.length) ||
      this.#stack.some(isPartlyFilled)
    ) {
      this.#flush();
    }
    const stack = this.#stack.map(finished);
    this.#exits.set(block, stack);
    for (const to of after) {
      const ids = this.#entries.get(to);
      if (!ids) continue;
      if (ids.length !== stack.length) this.isComplete = false;
      const own = new Set(ids);
      const isMixed = stack.some(({ text }) =>
        [...text.matchAll(variables)].some(([, , id]) => own.has(Number(id))),
      );
      if (isMixed) this.isComplete = false;
      handOver(block, ids, stack);
    }
  }

  #emit(text: string): void {
    this.#flush();
    this.#line(text);
  }

  #line(text: string): void {
    this.#block.statements.push({ offset: this.#at, text });
  }

  /** Gives what is still on the stack a name, so that it stays in front of the next statement. */
  #flush(slot?: number): void {
    for (const value of [...this.#stack]) {
      const changes = slot !== undefined && value.reads?.some((r) => r === slot || r === all);
      if ((!value.loose && !changes) || !this.#stack.includes(value)) continue;
      const text = variable(++this.#count);
      const { array, copy, wide, type } = value;
      if (array && isPartlyFilled(value)) {
        this.#line(`${text} = new ${array.type}[${array.size}];`);
        array.items.forEach((item, i) => this.#line(`${text}[${i}] = ${item};`));
      } else this.#line(`${text} = ${bareText(finished(value))};`);
      const named = { text, ...(wide && { wide }), ...(type !== undefined && { type }) };
      this.#stack = this.#stack.map((other) =>
        other === value || (copy && other.copy === copy) ? { ...named } : other,
      );
    }
  }

  #push(value: Value): void {
    if (this.#stack.length < maxStack) {
      this.#stack.push({
        ...value,
        text: short(value.text),
        ...(value.bare !== undefined && { bare: short(value.bare) }),
      });
    } else this.isComplete = false;
  }

  #pop(): Value {
    const value = this.#stack.pop();
    if (!value) this.isComplete = false;
    return value ?? { text: unknown };
  }

  #isCopied = ({ copy }: Value) =>
    copy !== undefined && this.#stack.some((other) => other.copy === copy);

  /** a call that is on the stack twice must not show up twice */
  #use(): Value {
    const value = this.#pop();
    if (!(value.loose && this.#isCopied(value)) && !isPartlyFilled(value)) return finished(value);
    this.#stack.push(value);
    this.#flush();
    return this.#pop();
  }

  #binary(operator: string, wide: boolean): void {
    const right = this.#use();
    const left = this.#use();
    const bare = `${left.text} ${operator} ${right.text}`;
    this.#push(mix([left, right], { text: `(${bare})`, bare, wide }));
  }

  /** the values that fill one or two slots */
  #take(slots: number): Value[] {
    const top = this.#pop();
    return slots === 2 && !top.wide ? [this.#pop(), top] : [top];
  }

  #duplicate(slots: number, below: number): void {
    let copied = this.#take(slots);
    let skipped = below === 0 ? [] : this.#take(below);
    if (skipped.some(({ loose }) => loose) && copied.some(({ loose }) => loose)) {
      this.#stack.push(...skipped, ...copied);
      this.#flush();
      copied = this.#take(slots);
      skipped = this.#take(below);
    }
    copied = copied.map((value) => (value.loose ? { copy: Symbol(), ...value } : value));
    for (const value of [...copied, ...skipped, ...copied]) this.#push(value);
  }

  #local = (index: number) => this.#names.get(index) ?? `var${index}`;

  #load(index: number, wide: boolean): void {
    const type = this.#argumentTypes.get(index);
    const text = this.#local(index);
    this.#push({ text, wide, ...(type && { type }), ...(text !== 'this' && { reads: [index] }) });
  }

  #store(index: number): void {
    const value = this.#pop();
    const text = this.#local(index);
    const isShared = this.#isCopied(value);
    const rest = this.#stack;
    if (isShared) {
      // `(line = read()) != null`: the copy is the variable from now on
      this.#stack = rest.filter(({ copy }) => copy !== value.copy);
      if (this.#stack.length !== rest.length - 1 || rest.at(-1)?.copy !== value.copy) {
        this.#stack = [...rest, value];
        this.#assign(index, this.#use());
        return;
      }
    }
    this.#assign(index, value);
    if (isShared) {
      const { wide, type } = value;
      this.#push({ text, reads: [index], ...(wide && { wide }), ...(type && { type }) });
    }
  }

  #assign(index: number, value: Value): void {
    if (isPartlyFilled(value)) {
      this.#stack.push(value);
      this.#flush();
      value = this.#pop();
    }
    this.#flush(index);
    this.#emit(`${this.#local(index)} = ${bareText(finished(value))};`);
  }

  #storeItem(): void {
    const value = this.#use();
    const index = this.#use();
    const target = this.#pop();
    const { array } = target;
    if (array && this.#isCopied(target) && index.text === String(array.items.length)) {
      if (array.items.length < array.size) {
        array.items.push(asFlag(value, array.type === 'boolean' ? 'Z' : undefined));
        const reads = readsOf(target, value);
        this.#stack = this.#stack.map((other) =>
          other.copy === target.copy ? { ...other, ...(reads && { reads }) } : other,
        );
        return;
      }
    }
    this.#stack.push(target);
    const { text } = this.#use();
    this.#emit(`${text}[${bareText(index)}] = ${bareText(value)};`);
  }

  #newArray(type: string, size: Value): void {
    const text = `new ${type}[${bareText(size)}]`;
    const count = /^\d{1,5}$/.test(size.text) ? Number(size.text) : 0;
    const array = count > 0 && { array: { type, size: count, items: [] } };
    this.#push(mix([size], { text, loose: true, ...array }));
  }

  #jump(value: Condition): void {
    this.#flush();
    if (this.#block.exit.kind === 'if') this.#block.exit.condition = value;
  }

  /** compared with 0, `at` is the place in `conditions` */
  #test(at: number): Condition {
    const value = this.#use();
    const is = conditions[at] ?? unknown;
    const isNot = conditions[opposite[at] ?? 0] ?? unknown;
    const { compare, handover } = value;
    if (compare) {
      const [left, right] = compare;
      const [yes, no] = [`${left} ${is} ${right}`, `${left} ${isNot} ${right}`];
      // NaN is not smaller, equal or larger. The type says what the instruction makes of it.
      if (at <= 1 || value.type === undefined) return { yes, no };
      const isTaken = value.type === '>' ? at === 3 || at === 4 : at === 2 || at === 5;
      return isTaken ? { yes: `!(${no})`, no } : { yes, no: `!(${yes})` };
    }
    if (at <= 1) {
      const zero = at === 0;
      let pair = [`${value.text} == 0`, `${value.text} != 0`];
      if (handover !== undefined) {
        pair = [variable(handover, marks.isNotSet), variable(handover, marks.isSet)];
      } else if (value.type === 'Z') pair = [`!${value.text}`, bareText(value)];
      const [isZero = unknown, isOther = unknown] = pair;
      return zero ? { yes: isZero, no: isOther } : { yes: isOther, no: isZero };
    }
    return { yes: `${value.text} ${is} 0`, no: `${value.text} ${isNot} 0` };
  }

  #invoke(opcode: number, index: number): void {
    const { pool, name, superName } = this.#classFile;
    const target = pool.member(index);
    const called = target && parseDescriptor(target.descriptor);
    if (!target || !called) {
      this.isComplete = false;
      return;
    }
    const args = called.args.map(() => this.#use()).reverse();
    const list = args.map((value, i) => asFlag(value, called.args[i])).join(', ');
    const method = clean(target.name);
    const { returns } = called;
    let used = args;
    let expression: string;
    if (opcode === op.invokestatic) {
      expression = `${simpleName(target.owner)}.${method}(${list})`;
    } else if (opcode === op.invokedynamic) {
      expression = this.#dynamic(index, args, called.args) ?? `dynamic ${method}(${list})`;
    } else if (target.name === '<init>') {
      this.#construct(target.owner, args, list);
      return;
    } else {
      const receiver = this.#use();
      used = [receiver, ...args];
      let on = receiver.text;
      if (opcode === op.invokespecial && target.owner === superName) on = 'super';
      else if (opcode === op.invokespecial && target.owner !== name) {
        on = `${simpleName(target.owner)}.super`;
      }
      expression = `${on}.${method}(${list})`;
    }
    if (returns === 'V') this.#emit(`${short(expression)};`);
    else {
      const isJoined = opcode === op.invokedynamic && expression.includes(' + ');
      this.#push(
        mix(used, {
          ...(isJoined ? { text: `(${expression})`, bare: expression } : { text: expression }),
          ...{ loose: true, type: returns, wide: isWide(returns) },
        }),
      );
    }
  }

  #construct(owner: string, args: Value[], list: string): void {
    const receiver = this.#pop();
    if (receiver.made === undefined) {
      this.#emit(`${owner === this.#classFile.name ? 'this' : 'super'}(${short(list)});`);
      return;
    }
    const isIt = ({ made, text }: Value) => made === receiver.made && text === receiver.text;
    const text = short(`new ${simpleName(receiver.made)}(${list})`);
    if (!this.#stack.some(isIt)) {
      this.#emit(`${text};`);
      return;
    }
    const built = mix(args, { text, loose: true, copy: Symbol() });
    this.#stack = this.#stack.map((value) => (isIt(value) ? { ...built } : value));
  }

  /** string joining and lambdas */
  #dynamic(index: number, args: Value[], types: string[]): string | null {
    const { pool, attributes } = this.#classFile;
    const constant = pool.at(index);
    if (constant?.tag !== 'InvokeDynamic') return null;
    const table = attributes.find((attribute) => attribute.kind === 'BootstrapMethods');
    const bootstrap =
      table?.kind === 'BootstrapMethods' ? table.methods[constant.bootstrap] : undefined;
    const recipe = readRecipe(pool, bootstrap);
    if (recipe) {
      let arg = 0;
      let fixed = 0;
      const pieces: string[] = [];
      let literal = '';
      const flush = () => {
        if (literal !== '') pieces.push(quote(literal));
        literal = '';
      };
      for (const char of recipe.text ?? '\u0001'.repeat(types.length)) {
        if (char === '\u0001') {
          flush();
          pieces.push(args[arg++]?.text ?? unknown);
        } else if (char === '\u0002') literal += recipe.constants[fixed++] ?? unknown;
        else literal += char;
      }
      flush();
      // `1 + 2` would be a sum
      if (!pieces.slice(0, 2).some((piece) => piece.startsWith('"'))) pieces.unshift('""');
      return pieces.length > 1 ? pieces.join(' + ') : (pieces[0] ?? '""');
    }
    const handle = bootstrap?.arguments
      .map((argument) => pool.at(argument))
      .find((value) => value?.tag === 'MethodHandle');
    const method = handle?.tag === 'MethodHandle' ? pool.member(handle.reference) : null;
    if (!method) return null;
    const captured = args.map((value) => value.text).join(', ');
    return `${simpleName(method.owner)}::${clean(method.name)}${captured && ` /* with ${captured.replaceAll('*/', '* /')} */`}`;
  }

  #loadConstant(index: number): void {
    const { pool } = this.#classFile;
    const constant = pool.at(index);
    switch (constant?.tag) {
      case 'String':
        this.#push({ text: quote(pool.utf8(constant.value)) });
        break;
      case 'Integer':
      case 'Float':
        this.#push({ text: String(constant.value) });
        break;
      case 'Long':
      case 'Double':
        this.#push({ text: String(constant.value), wide: true });
        break;
      case 'Class':
        this.#push({ text: `${simpleName(pool.name(index))}.class` });
        break;
      default:
        this.isComplete = false;
        this.#push({ text: unknown });
    }
  }

  #field(opcode: number, index: number): void {
    const field = this.#classFile.pool.member(index);
    if (!field) {
      this.isComplete = false;
      return;
    }
    const value = opcode === 0xb3 || opcode === 0xb5 ? this.#use() : null;
    const isStatic = opcode <= op.putstatic;
    const object = isStatic ? { text: simpleName(field.owner) } : this.#use();
    const text = `${object.text}.${clean(field.name)}`;
    if (value) this.#emit(`${text} = ${asFlag(value, field.descriptor)};`);
    else {
      const type = field.descriptor;
      this.#push(mix([object], { text, type, wide: isWide(type), loose: true }));
    }
  }

  #cast(type: string, wide: boolean): void {
    const value = this.#use();
    const bare = `(${type}) ${value.text}`;
    this.#push(mix([value], { text: `(${bare})`, bare, wide }));
  }

  #step(at: number, opcode: number): void {
    const bytes = this.#code;
    const { pool } = this.#classFile;
    const next = () => u1(bytes, at + 1);
    const index = () => u2(bytes, at + 1);

    if (opcode === 0x00 || opcode === 0xa7 || opcode === 0xc8) return;
    if (opcode === 0x01) this.#push({ text: 'null' });
    else if (opcode <= 0x08) this.#push({ text: String(opcode - 3) });
    else if (opcode <= 0x0a) this.#push({ text: String(opcode - 9), wide: true });
    else if (opcode <= 0x0d) this.#push({ text: `${opcode - 11}.0f` });
    else if (opcode <= 0x0f) this.#push({ text: `${opcode - 14}.0`, wide: true });
    else if (opcode === 0x10) this.#push({ text: String((next() << 24) >> 24) });
    else if (opcode === 0x11) this.#push({ text: String(i2(bytes, at + 1)) });
    else if (opcode === op.ldc) this.#loadConstant(next());
    else if (opcode <= op.ldc2W) this.#loadConstant(index());
    else if (opcode <= 0x2d) {
      // xload and xload_n
      const kind = opcode <= 0x19 ? opcode - 0x15 : (opcode - 0x1a) >> 2;
      this.#load(opcode <= 0x19 ? next() : (opcode - 0x1a) % 4, kind === 1 || kind === 3);
    } else if (opcode <= 0x35) {
      const i = this.#use();
      const array = this.#use();
      const text = `${array.text}[${bareText(i)}]`;
      const wide = opcode === 0x2f || opcode === 0x31;
      this.#push(mix([array, i], { text, wide, loose: true }));
    } else if (opcode <= 0x4e) this.#store(opcode <= 0x3a ? next() : (opcode - 0x3b) % 4);
    else if (opcode <= 0x56) this.#storeItem();
    else if (opcode === 0x57 || opcode === 0x58) {
      for (const value of this.#take(opcode - 0x56).reverse()) {
        if (value.loose && value.text.includes('(') && !this.#isCopied(value)) {
          this.#emit(`${bareText(finished(value))};`);
        }
      }
    } else if (opcode <= 0x5e) {
      this.#duplicate(opcode <= 0x5b ? 1 : 2, opcode <= 0x5b ? opcode - 0x59 : opcode - 0x5c);
    } else if (opcode === 0x5f) {
      this.#flush();
      const top = this.#pop();
      const below = this.#pop();
      this.#push(top);
      this.#push(below);
    } else if (opcode <= 0x73) {
      this.#binary(math[(opcode - 0x60) >> 2] ?? unknown, (opcode - 0x60) % 2 === 1);
    } else if (opcode <= 0x77) {
      const value = this.#use();
      const bare = `-${value.text}`;
      this.#push(mix([value], { text: `(${bare})`, bare, wide: value.wide ?? false }));
    } else if (opcode <= 0x83) {
      this.#binary(bits[opcode - 0x78] ?? unknown, (opcode - 0x78) % 2 === 1);
    } else if (opcode === 0x84) this.#increase(next(), (u1(bytes, at + 2) << 24) >> 24);
    else if (opcode <= 0x93) {
      const type = casts[opcode - 0x85] ?? unknown;
      this.#cast(type, type === 'long' || type === 'double');
    } else if (opcode <= 0x98) {
      const right = this.#use();
      const left = this.#use();
      this.#push(
        mix([left, right], {
          text: `compare(${left.text}, ${right.text})`,
          compare: [left.text, right.text],
          // fcmpl and dcmpl take NaN for smaller, the others for larger
          ...(opcode > 0x94 && { type: opcode % 2 === 1 ? '<' : '>' }),
        }),
      );
    } else if (opcode <= 0x9e) this.#jump(this.#test(opcode - 0x99));
    else if (opcode <= 0xa6) {
      const right = this.#use();
      const left = this.#use();
      const kind = opcode <= 0xa4 ? opcode - 0x9f : opcode - 0xa5;
      const pair = [kind, opposite[kind] ?? 0].map(
        (i) => `${left.text} ${conditions[i] ?? unknown} ${right.text}`,
      );
      this.#jump({ yes: pair[0] ?? unknown, no: pair[1] ?? unknown });
    } else if (opcode === 0xa8 || opcode === 0xa9 || opcode === 0xc9) {
      this.#emit('// jsr or ret, not shown');
      this.isComplete = false;
    } else if (opcode === op.tableswitch || opcode === op.lookupswitch) {
      const subject = bareText(this.#use());
      this.#flush();
      if (this.#block.exit.kind === 'switch') this.#block.exit.subject = subject;
    } else if (opcode <= 0xb0) {
      this.#emit(`return ${asFlag(this.#use(), this.#returnsFlag ? 'Z' : undefined)};`);
    } else if (opcode === 0xb1) this.#emit('return;');
    else if (opcode <= 0xb5) this.#field(opcode, index());
    else if (opcode <= op.invokedynamic) this.#invoke(opcode, index());
    else if (opcode === op.new) {
      this.#push({ text: variable(++this.#count), made: pool.name(index()) });
    } else if (opcode === 0xbc) this.#newArray(arrayTypes[next() - 4] ?? unknown, this.#use());
    else if (opcode === 0xbd) this.#newArray(simpleName(pool.name(index())), this.#use());
    else if (opcode === 0xbe) {
      const array = this.#use();
      this.#push(mix([array], { text: `${array.text}.length` }));
    } else if (opcode === 0xbf) this.#emit(`throw ${bareText(this.#use())};`);
    else if (opcode === 0xc0) this.#cast(simpleName(pool.name(index())), false);
    else if (opcode === 0xc1) {
      const value = this.#use();
      const bare = `${value.text} instanceof ${simpleName(pool.name(index()))}`;
      this.#push(mix([value], { text: `(${bare})`, bare, type: 'Z' }));
    } else if (opcode === 0xc2) {
      this.#emit(`// synchronized on ${this.#use().text} from here`);
    } else if (opcode === 0xc3) {
      this.#use();
      this.#emit('// synchronized ends');
    } else if (opcode === 0xc5) {
      const sizes = Array.from({ length: u1(bytes, at + 3) }, () => this.#use()).reverse();
      const name = simpleName(pool.name(index()));
      const type = name.replaceAll('[]', '');
      const rest = '[]'.repeat(Math.max(0, (name.length - type.length) / 2 - sizes.length));
      const text = `new ${type}${sizes.map((size) => `[${bareText(size)}]`).join('')}${rest}`;
      this.#push(mix(sizes, { text, loose: true }));
    } else if (opcode === 0xc6 || opcode === 0xc7) {
      const { text } = this.#use();
      const pair = { yes: `${text} == null`, no: `${text} != null` };
      this.#jump(opcode === 0xc6 ? pair : { yes: pair.no, no: pair.yes });
    } else if (opcode === op.wide) {
      const widened = next();
      const slot = u2(bytes, at + 2);
      if (widened === 0x84) this.#increase(slot, i2(bytes, at + 4));
      else if (widened <= 0x19) this.#load(slot, widened === 0x16 || widened === 0x18);
      else if (widened <= 0x3a) this.#store(slot);
      else this.isComplete = false;
    }
  }

  #increase(index: number, by: number): void {
    this.#flush(index);
    const text = this.#local(index);
    this.#emit(by < 0 ? `${text} -= ${-by};` : `${text} += ${by};`);
  }
}

const isPartlyFilled = ({ array }: Value) =>
  array !== undefined && array.items.length > 0 && array.items.length < array.size;

function finished(value: Value): Value {
  const { array } = value;
  if (!array || array.items.length !== array.size) return value;
  const text = short(`new ${array.type}[] { ${array.items.join(', ')} }`);
  return { ...value, text, bare: text };
}

function handOver(from: Block, ids: readonly (number | null)[], stack: readonly Value[]): void {
  ids.forEach((id, i) => {
    const value = stack[i];
    if (id === null || value?.text === variable(id)) return;
    from.handovers.push({
      ...{ id, text: value ? bareText(value) : unknown, inner: value?.text ?? unknown },
      isFlag: value?.type === 'Z',
    });
  });
}

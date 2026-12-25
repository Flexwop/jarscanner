// Java-like text for one method. Not a decompiler: it replays the operand stack from top to
// bottom and keeps jumps as `goto`, so loops and blocks are not rebuilt.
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
import { parseDescriptor } from '../bytecode/descriptor';
import { readRecipe } from '../bytecode/concat';
import type { Code } from '../classfile/attributes';
import type { ClassFile, Member } from '../classfile/classFile';
import { excerpt } from '../extract/excerpt';
import type { JavaLine, JavaPage } from './protocol';

interface Value {
  text: string;
  // long and double take two stack slots
  wide?: boolean;
  type?: string | undefined;
  // `new X` without its constructor call yet
  made?: string;
  compare?: [string, string];
}

const maxLines = 3000;
const maxExpression = 400;
const maxStack = 200;
const unknown = '?';

const arrayTypes = ['boolean', 'char', 'float', 'double', 'byte', 'short', 'int', 'long'];
// opcode order: int, long, float, double
const casts = ['long', 'float', 'double', 'int', 'float', 'double', 'int', 'long', 'double'];
casts.push('int', 'long', 'float', 'byte', 'char', 'short');
const math = ['+', '-', '*', '/', '%'];
const bits = ['<<', '<<', '>>', '>>', '>>>', '>>>', '&', '&', '|', '|', '^', '^'];
const conditions = ['==', '!=', '<', '>=', '>', '<='];

const short = (text: string) => excerpt(text, 0, maxExpression);
const simple = (name: string): string =>
  name.startsWith('[') ? typeName(name) : (name.split('/').pop() ?? name).replaceAll('$', '.');

const primitives: Record<string, string> = {
  ...{ B: 'byte', C: 'char', D: 'double', F: 'float', I: 'int', J: 'long', S: 'short' },
  ...{ Z: 'boolean', V: 'void' },
};

function typeName(descriptor: string): string {
  const arrays = descriptor.lastIndexOf('[') + 1;
  const base = descriptor.slice(arrays);
  const name = base.startsWith('L') ? simple(base.slice(1, -1)) : (primitives[base] ?? base);
  return name + '[]'.repeat(arrays);
}

const quote = (text: string) => short(JSON.stringify(excerpt(text, 0, maxExpression)));
const isWide = (type: string) => type === 'J' || type === 'D';
const typed = (text: string, type: string): Value => ({ text, type, wide: isWide(type) });

export function javaView(classFile: ClassFile, member: Member, code: Code): JavaPage {
  const { pool } = classFile;
  const bytes = code.code;
  const lines: JavaLine[] = [];
  const stack: Value[] = [];
  let complete = true;
  let temporaries = 0;
  let offset = 0;

  const locals = new Map<number, string>();
  let slot = 0;
  if ((member.flags & 0x0008) === 0) locals.set(slot++, 'this');
  const shape = parseDescriptor(member.descriptor);
  shape?.args.forEach((type, i) => {
    locals.set(slot, `arg${i + 1}`);
    slot += isWide(type) ? 2 : 1;
  });
  const argumentTypes = new Map(shape?.args.map((type, i) => [`arg${i + 1}`, type]));
  const local = (index: number) => locals.get(index) ?? `var${index}`;

  const emit = (text: string) => {
    if (lines.length < maxLines) lines.push({ offset, text });
  };
  const push = (value: Value) => {
    if (stack.length < maxStack) stack.push({ ...value, text: short(value.text) });
    else complete = false;
  };
  const pop = (): Value => {
    const value = stack.pop();
    if (!value) complete = false;
    return value ?? { text: unknown };
  };
  const text = () => pop().text;
  const binary = (operator: string, wide: boolean) => {
    const right = text();
    push({ text: `(${text()} ${operator} ${right})`, wide });
  };
  /** a call or `new` that is copied must not show up twice */
  const keep = (value: Value): Value => {
    if (value.made !== undefined || !value.text.includes('(')) return value;
    temporaries += 1;
    emit(`t${temporaries} = ${value.text};`);
    return { ...value, text: `t${temporaries}` };
  };
  /** the values that fill one or two slots */
  const take = (slots: number): Value[] => {
    const top = pop();
    return slots === 2 && !top.wide ? [pop(), top] : [top];
  };
  const duplicate = (slots: number, below: number) => {
    const copied = take(slots).map(keep);
    const skipped = below === 0 ? [] : take(below);
    for (const value of [...copied, ...skipped, ...copied]) push(value);
  };

  const invoke = (opcode: number, index: number) => {
    const target = pool.member(index);
    const called = target && parseDescriptor(target.descriptor);
    if (!target || !called) {
      complete = false;
      return;
    }
    const args = called.args.map(() => pop()).reverse();
    const list = args
      .map((value, i) =>
        called.args[i] === 'Z' && (value.text === '0' || value.text === '1')
          ? String(value.text === '1')
          : value.text,
      )
      .join(', ');
    const { returns } = called;
    let expression: string;
    if (opcode === op.invokestatic) {
      expression = `${simple(target.owner)}.${target.name}(${list})`;
    } else if (opcode === op.invokedynamic) {
      expression = dynamic(index, args, called.args) ?? `dynamic ${target.name}(${list})`;
    } else {
      const receiver = pop();
      if (target.name === '<init>') {
        if (receiver.made === undefined) {
          const which = target.owner === classFile.name ? 'this' : 'super';
          emit(`${which}(${list});`);
          return;
        }
        const built = { text: short(`new ${simple(receiver.made)}(${list})`) };
        let isKept = false;
        stack.forEach((value, i) => {
          if (value.made !== receiver.made || value.text !== receiver.text) return;
          stack[i] = built;
          isKept = true;
        });
        if (!isKept) emit(`${built.text};`);
        return;
      }
      const isSuper = opcode === op.invokespecial && target.owner === classFile.superName;
      expression = `${isSuper ? 'super' : receiver.text}.${target.name}(${list})`;
    }
    if (returns === 'V') emit(`${short(expression)};`);
    else push(typed(expression, returns));
  };

  /** string joining and lambdas */
  const dynamic = (index: number, args: Value[], types: string[]): string | null => {
    const constant = pool.at(index);
    if (constant?.tag !== 'InvokeDynamic') return null;
    const table = classFile.attributes.find((attribute) => attribute.kind === 'BootstrapMethods');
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
      return pieces.join(' + ') || '""';
    }
    const handle = bootstrap?.arguments
      .map((argument) => pool.at(argument))
      .find((value) => value?.tag === 'MethodHandle');
    const method = handle?.tag === 'MethodHandle' ? pool.member(handle.reference) : null;
    if (!method) return null;
    const captured = args.map((value) => value.text).join(', ');
    return `${simple(method.owner)}::${method.name}${captured && ` /* with ${captured} */`}`;
  };

  const loadConstant = (index: number) => {
    const constant = pool.at(index);
    switch (constant?.tag) {
      case 'String':
        push({ text: quote(pool.utf8(constant.value)) });
        break;
      case 'Integer':
      case 'Float':
        push({ text: String(constant.value) });
        break;
      case 'Long':
      case 'Double':
        push({ text: String(constant.value), wide: true });
        break;
      case 'Class':
        push({ text: `${simple(pool.name(index))}.class` });
        break;
      default:
        push({ text: unknown });
    }
  };

  // where jumps and catch blocks land
  const jumps = new Set<number>();
  const catches = new Map<number, string>();
  const tries = new Set<number>();
  for (const { start, handler, catchType } of code.handlers) {
    tries.add(start);
    catches.set(handler, catchType === null ? 'anything' : simple(catchType));
  }
  walkCode(bytes, (at, opcode) => {
    if ((opcode >= 0x99 && opcode <= 0xa8) || opcode === 0xc6 || opcode === 0xc7) {
      jumps.add(at + i2(bytes, at + 1));
    } else if (opcode === 0xc8 || opcode === 0xc9) jumps.add(at + i4(bytes, at + 1));
    else if (opcode === op.tableswitch || opcode === op.lookupswitch) {
      for (const { to } of switchCases(bytes, at)) jumps.add(to);
    }
  });

  const step = (at: number, opcode: number) => {
    const next = () => u1(bytes, at + 1);
    const index = () => u2(bytes, at + 1);
    const jump = () => `goto L${at + i2(bytes, at + 1)};`;

    if (opcode === 0x00) return;
    if (opcode === 0x01) push({ text: 'null' });
    else if (opcode <= 0x08) push({ text: String(opcode - 3) });
    else if (opcode <= 0x0a) push({ text: String(opcode - 9), wide: true });
    else if (opcode <= 0x0d) push({ text: `${opcode - 11}.0f` });
    else if (opcode <= 0x0f) push({ text: `${opcode - 14}.0`, wide: true });
    else if (opcode === 0x10) push({ text: String((next() << 24) >> 24) });
    else if (opcode === 0x11) push({ text: String(i2(bytes, at + 1)) });
    else if (opcode === op.ldc) loadConstant(next());
    else if (opcode <= op.ldc2W) loadConstant(index());
    else if (opcode <= 0x2d) {
      // xload and xload_n
      const kind = opcode <= 0x19 ? opcode - 0x15 : (opcode - 0x1a) >> 2;
      const name = local(opcode <= 0x19 ? next() : (opcode - 0x1a) % 4);
      push({ text: name, wide: kind === 1 || kind === 3, type: argumentTypes.get(name) });
    } else if (opcode <= 0x35) {
      const i = text();
      push({ text: `${text()}[${i}]`, wide: opcode === 0x2f || opcode === 0x31 });
    } else if (opcode <= 0x4e) {
      const name = local(opcode <= 0x3a ? next() : (opcode - 0x3b) % 4);
      emit(`${name} = ${text()};`);
    } else if (opcode <= 0x56) {
      const value = text();
      const i = text();
      emit(`${text()}[${i}] = ${value};`);
    } else if (opcode === 0x57 || opcode === 0x58) {
      for (const value of take(opcode - 0x56).reverse()) {
        if (value.text.includes('(')) emit(`${value.text};`);
      }
    } else if (opcode <= 0x5e) {
      duplicate(opcode <= 0x5b ? 1 : 2, opcode <= 0x5b ? opcode - 0x59 : opcode - 0x5c);
    } else if (opcode === 0x5f) {
      const top = pop();
      const below = pop();
      push(top);
      push(below);
    } else if (opcode <= 0x73) {
      binary(math[(opcode - 0x60) >> 2] ?? unknown, (opcode - 0x60) % 2 === 1);
    } else if (opcode <= 0x77) {
      const value = pop();
      push({ ...value, text: `-${value.text}` });
    } else if (opcode <= 0x83) {
      binary(bits[opcode - 0x78] ?? unknown, (opcode - 0x78) % 2 === 1);
    } else if (opcode === 0x84) {
      emit(`${local(next())} += ${(u1(bytes, at + 2) << 24) >> 24};`);
    } else if (opcode <= 0x93) {
      const type = casts[opcode - 0x85] ?? unknown;
      push({ text: `(${type}) ${text()}`, wide: type === 'long' || type === 'double' });
    } else if (opcode <= 0x98) {
      const right = text();
      const left = text();
      push({ text: `compare(${left}, ${right})`, compare: [left, right] });
    } else if (opcode <= 0x9e) {
      const value = pop();
      const condition = conditions[opcode - 0x99] ?? unknown;
      let test = `${value.text} ${condition} 0`;
      if (value.compare) test = `${value.compare[0]} ${condition} ${value.compare[1]}`;
      else if (value.type === 'Z' && opcode <= 0x9a) {
        test = opcode === 0x99 ? `!${value.text}` : value.text;
      }
      emit(`if (${test}) ${jump()}`);
    } else if (opcode <= 0xa6) {
      const right = text();
      const condition = conditions[opcode <= 0xa4 ? opcode - 0x9f : opcode - 0xa5] ?? unknown;
      emit(`if (${text()} ${condition} ${right}) ${jump()}`);
    } else if (opcode === 0xa7) emit(jump());
    else if (opcode === 0xa8 || opcode === 0xa9 || opcode === 0xc9) {
      emit('// jsr or ret, not shown');
      complete = false;
    } else if (opcode === op.tableswitch || opcode === op.lookupswitch) {
      emit(`switch (${text()}) {`);
      for (const { key, to } of switchCases(bytes, at)) {
        emit(`  ${key === null ? 'default' : `case ${key}`}: goto L${to};`);
      }
      emit('}');
    } else if (opcode <= 0xb0) {
      const value = text();
      const isFlag = shape?.returns === 'Z' && (value === '0' || value === '1');
      emit(`return ${isFlag ? String(value === '1') : value};`);
    } else if (opcode === 0xb1) emit('return;');
    else if (opcode <= 0xb5) {
      const field = pool.member(index());
      if (!field) return;
      const value = opcode === 0xb3 || opcode === 0xb5 ? text() : null;
      const isStatic = opcode <= op.putstatic;
      const name = `${isStatic ? simple(field.owner) : text()}.${field.name}`;
      if (value === null) push(typed(name, field.descriptor));
      else emit(`${name} = ${value};`);
    } else if (opcode <= op.invokedynamic) invoke(opcode, index());
    else if (opcode === op.new) {
      temporaries += 1;
      push({ text: `new${temporaries}`, made: pool.name(index()) });
    } else if (opcode === 0xbc) {
      push({ text: `new ${arrayTypes[next() - 4] ?? unknown}[${text()}]` });
    } else if (opcode === 0xbd) push({ text: `new ${simple(pool.name(index()))}[${text()}]` });
    else if (opcode === 0xbe) push({ text: `${text()}.length` });
    else if (opcode === 0xbf) emit(`throw ${text()};`);
    else if (opcode === 0xc0) push({ text: `((${simple(pool.name(index()))}) ${text()})` });
    else if (opcode === 0xc1) {
      push({ text: `(${text()} instanceof ${simple(pool.name(index()))})`, type: 'Z' });
    } else if (opcode === 0xc2) emit(`// synchronized on ${text()} from here`);
    else if (opcode === 0xc3) {
      text();
      emit('// synchronized ends');
    } else if (opcode === 0xc5) {
      const sizes = Array.from({ length: u1(bytes, at + 3) }, text).reverse();
      const type = simple(pool.name(index())).replaceAll('[]', '');
      push({ text: `new ${type}${sizes.map((size) => `[${size}]`).join('')}` });
    } else if (opcode === 0xc6 || opcode === 0xc7) {
      emit(`if (${text()} ${opcode === 0xc6 ? '==' : '!='} null) ${jump()}`);
    } else if (opcode === 0xc8) emit(`goto L${at + i4(bytes, at + 1)};`);
    else if (opcode === op.wide) {
      const widened = next();
      const name = local(u2(bytes, at + 2));
      if (widened === 0x84) emit(`${name} += ${i2(bytes, at + 4)};`);
      else if (widened <= 0x19) {
        push({ text: name, wide: widened === 0x16 || widened === 0x18 });
      } else if (widened <= 0x3a) emit(`${name} = ${text()};`);
      else complete = false;
    }
  };

  const damagedAt = walkCode(bytes, (at, opcode) => {
    if (instructionLength(bytes, at) === 0 || lines.length >= maxLines) return;
    offset = at;
    // a value left over at a jump target (`a ? b : c`) is not followed
    if (jumps.has(at) || catches.has(at)) {
      if (stack.length > 0) complete = false;
      stack.length = 0;
    }
    if (tries.has(at)) emit('// try starts');
    if (jumps.has(at)) emit(`L${at}:`);
    const caught = catches.get(at);
    if (caught !== undefined) {
      emit(`// catch (${caught})`);
      push({ text: 'caught' });
    }
    try {
      step(at, opcode);
    } catch {
      // a constant of the wrong kind
      complete = false;
      emit('// this instruction could not be read');
    }
  });
  if (damagedAt !== null) complete = false;
  return { lines, complete, isCut: lines.length >= maxLines };
}

function switchCases(code: Uint8Array, at: number): { key: number | null; to: number }[] {
  const start = switchStart(at);
  const isTable = u1(code, at) === op.tableswitch;
  const first = i4(code, start + 4);
  const count = isTable ? i4(code, start + 8) - first + 1 : first;
  const cases: { key: number | null; to: number }[] = Array.from(
    { length: Math.max(0, Math.min(count, 100)) },
    (_, i) =>
      isTable
        ? { key: first + i, to: at + i4(code, start + 12 + i * 4) }
        : { key: i4(code, start + 8 + i * 8), to: at + i4(code, start + 12 + i * 8) },
  );
  return [...cases, { key: null, to: at + i4(code, start) }];
}

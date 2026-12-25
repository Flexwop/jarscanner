// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { codeClass, type CodeBuilder } from '../../test/codeBuilder';
import { i2, i4, instructionLength, switchStart } from '../bytecode/instructions';
import { parseClass } from '../classfile/classFile';
import { javaView } from './javaView';
import type { JavaLine } from './protocol';

// Makes up methods, runs their bytecode and the text of the Java view one after the other, and
// compares what they call and return. The only call is `T.t(int)`, which sometimes throws.

interface World {
  log: number[];
  call: (value: number) => number;
}
class Thrown extends Error {}
class Endless extends Error {}

function world(): World {
  const log: number[] = [];
  return {
    log,
    call(value) {
      log.push(value);
      if (log.length > 60) throw new Endless();
      if ((value * 7 + log.length) % 6 === 0) throw new Thrown();
      return (value * 3 + log.length) % 7;
    },
  };
}
type Handler = [start: number, end: number, at: number];

function runBytes(code: Uint8Array, handlers: Handler[], args: number[], { call }: World) {
  const locals = [...args];
  let stack: unknown[] = [];
  const pop = () => stack.pop() as number;
  let at = 0;
  for (let steps = 0; steps < 3000; steps++) {
    const opcode = code[at] ?? 0;
    let next = at + instructionLength(code, at);
    const jump = (isTaken: boolean) => {
      if (isTaken) next = at + i2(code, at + 1);
    };
    const tests = [
      (a: number, b: number) => a === b,
      (a: number, b: number) => a !== b,
      (a: number, b: number) => a < b,
      (a: number, b: number) => a >= b,
      (a: number, b: number) => a > b,
      (a: number, b: number) => a <= b,
    ];
    try {
      if (opcode >= 0x02 && opcode <= 0x08) stack.push(opcode - 3);
      else if (opcode === 0x10) stack.push(((code[at + 1] ?? 0) << 24) >> 24);
      else if (opcode === 0x15 || opcode === 0x19) stack.push(locals[code[at + 1] ?? 0]);
      else if (opcode === 0x36 || opcode === 0x3a) locals[code[at + 1] ?? 0] = pop();
      else if (opcode === 0x57) pop();
      else if (opcode === 0x59) stack.push(stack.at(-1));
      else if (opcode === 0x5a) {
        const [top, below] = [pop(), pop()];
        stack.push(top, below, top);
      } else if (opcode === 0x5f) stack.push(pop(), pop());
      else if (opcode === 0x60) stack.push(pop() + pop());
      else if (opcode === 0x64) stack.push(-pop() + pop());
      else if (opcode === 0x84) {
        const slot = code[at + 1] ?? 0;
        locals[slot] = (locals[slot] ?? 0) + (((code[at + 2] ?? 0) << 24) >> 24);
      } else if (opcode >= 0x99 && opcode <= 0x9e) jump(tests[opcode - 0x99]?.(pop(), 0) ?? false);
      else if (opcode >= 0x9f && opcode <= 0xa4) {
        const [b, a] = [pop(), pop()];
        jump(tests[opcode - 0x9f]?.(a, b) ?? false);
      } else if (opcode === 0xa7) jump(true);
      else if (opcode === 0xab) {
        const start = switchStart(at);
        const key = pop();
        next = at + i4(code, start);
        for (let i = 0; i < i4(code, start + 4); i++) {
          if (i4(code, start + 8 + i * 8) === key) next = at + i4(code, start + 12 + i * 8);
        }
      } else if (opcode === 0xac) return `returns ${pop()}`;
      else if (opcode === 0xb8) stack.push(call(pop()));
      else if (opcode === 0xbf) throw new Thrown();
      else throw new Error(`opcode ${opcode} at ${at}`);
    } catch (error) {
      if (!(error instanceof Thrown)) throw error;
      const handler = handlers.find(([start, end]) => at >= start && at < end);
      if (!handler) return 'throws';
      stack = [error];
      next = handler[2];
    }
    at = next;
  }
  throw new Endless();
}

function runText(lines: readonly JavaLine[], args: number[], { call }: World) {
  const texts = lines.map(({ text }) => text.replace(/^(?:loop|switch)\d+: /, ''));
  const names = lines.map(({ text }) => /^((?:loop|switch)\d+): /.exec(text)?.[1]);
  const scope: Record<string, unknown> = { T: { t: call } };
  for (let i = 0; i < 12; i++) scope[`var${i}`] = 0;
  args.forEach((value, i) => (scope[`arg${i + 1}`] = value));
  const known = new Map<string, (own: typeof scope) => unknown>();
  const run = (code: string): unknown => {
    // the text is made from the bytecode above
    const made =
      known.get(code) ??
      (new Function('scope', `with (scope) { ${code} }`) as (own: typeof scope) => unknown);
    known.set(code, made);
    return made(scope);
  };
  const test = (condition = '') => Boolean(run(`return (${condition});`));

  // all lines of one pair of brackets
  const groups: number[][] = [];
  const groupOf: number[][] = [];
  const open: number[][] = [];
  texts.forEach((text, at) => {
    if (text.startsWith('}')) {
      const group = open.at(-1) ?? [];
      group.push(at);
      groupOf[at] = group;
      if (!text.endsWith('{')) open.pop();
    } else if (text.endsWith('{')) {
      const group = [at];
      groups.push(group);
      open.push(group);
      groupOf[at] = group;
    }
  });
  expect(open).toEqual([]);
  const first = (group: number[]) => group[0] ?? 0;
  const last = (group: number[]) => group.at(-1) ?? 0;
  const around = (at: number) =>
    groups.filter((group) => first(group) < at && last(group) > at).reverse();
  const isLoop = (group: number[]) => /^(?:while|do)\b/.test(texts[first(group)] ?? '');
  const label = (name = '') => {
    const at = texts.indexOf(`${name}:`);
    if (at < 0) throw new Error(`no label ${name}`);
    return at;
  };
  function jump(at: number, text: string): number {
    const [, word, name] = /^(goto|break|continue) ?(\w+)?;$/.exec(text) ?? [];
    if (word === 'goto') return label(name);
    const group = around(at).find((one) =>
      name !== undefined
        ? names[first(one)] === name
        : isLoop(one) || (word === 'break' && texts[first(one)]?.startsWith('switch')),
    );
    if (!group) throw new Error(`${text} at ${at}`);
    if (word === 'break') return last(group) + 1;
    return texts[first(group)] === 'do {' ? last(group) : first(group);
  }
  function handlerOf(at: number): number | null {
    let nearest = -1;
    let handler: number | null = null;
    for (const group of groups) {
      if (texts[first(group)] !== 'try {' || at < first(group) || at > (group[1] ?? 0)) continue;
      if (first(group) > nearest) [nearest, handler] = [first(group), group[1] ?? 0];
    }
    texts.forEach((text, start) => {
      const name = /^\/\/ try, \w+ continues at (L\d+)$/.exec(text)?.[1];
      if (!name || start > at) return;
      const end = texts.indexOf(`// end of the try that continues at ${name}`, start);
      // several that start together: the first one counts
      let top = start;
      while (texts[top - 1]?.startsWith('// try, ')) top -= 1;
      const isNearer = top > nearest || (top === nearest && handler === null);
      if (at < end && isNearer) [nearest, handler] = [top, label(name)];
    });
    return handler;
  }

  let at = 0;
  for (let steps = 0; steps < 12_000; steps++) {
    const text = texts[at];
    if (text === undefined) throw new Error('ran past the end');
    const group = groupOf[at];
    try {
      const single = /^if \((.*)\) ((?:goto|break|continue)[^;]*;)$/.exec(text);
      const [, condition] = /^(?:\} else )?(?:if|while) \((.*)\) \{$/.exec(text) ?? [];
      if (single) at = test(single[1]) ? jump(at, single[2] ?? '') : at + 1;
      else if (/^(?:goto|break|continue)\b/.test(text)) at = jump(at, text);
      else if (/^(?:\/\/|L\d+:$|case |default:$|try \{$|do \{$)/.test(text)) at += 1;
      else if (group && text.startsWith('while')) at = test(condition) ? at + 1 : last(group) + 1;
      else if (group && text.startsWith('switch')) {
        const key = run(`return ${text.slice(7, -1)};`);
        const depth = (lines[at]?.depth ?? 0) + 1;
        const inside = texts.flatMap((one, i) =>
          i > at && i < last(group) && lines[i]?.depth === depth ? [[one, i] as const] : [],
        );
        const isIt = (one: string) =>
          one.startsWith('case ') && one.slice(5, -1).split(', ').includes(String(key));
        const found =
          inside.find(([one]) => isIt(one)) ?? inside.find(([one]) => one === 'default:');
        at = found ? found[1] : last(group) + 1;
      } else if (group && first(group) === at) {
        let branch = 0;
        let isIn = test(condition);
        while (!isIn) {
          branch += 1;
          const other = texts[group[branch] ?? 0] ?? '';
          const [, next] = /^\} else if \((.*)\) \{$/.exec(other) ?? [];
          isIn = next === undefined || test(next);
        }
        at = (group[branch] ?? 0) + 1;
      } else if (group) {
        const [, until] = /^\} while \((.*)\);$/.exec(text) ?? [];
        const isAgain = until === undefined ? isLoop(group) : test(until);
        at = isAgain ? first(group) : last(group) + 1;
      } else if (text.startsWith('return ')) return `returns ${String(run(text))}`;
      else if (text.startsWith('throw ')) throw new Thrown();
      else {
        run(text);
        at += 1;
      }
    } catch (error) {
      if (!(error instanceof Thrown)) throw error;
      const handler = handlerOf(at);
      if (handler === null) return 'throws';
      const [, name = 'caught'] = /^\} catch \(.* (\w+)\) \{$/.exec(texts[handler] ?? '') ?? [];
      scope[name] = error;
      at = handler + 1;
    }
  }
  throw new Endless();
}

/** always the same numbers for the same start */
function dice(seed: number) {
  let state = seed * 2654435761 + 1;
  return (sides: number) => {
    state = Math.imul(state ^ (state >>> 15), 2246822519) + 3266489917;
    state ^= state >>> 13;
    return (state >>> 0) % sides;
  };
}

/** a method like a compiler makes it, with a few jumps bent if `bends` */
class Writer {
  readonly handlers: Handler[] = [];
  // places where the stack is empty, and jumps that can go to any of them
  readonly #places: number[] = [];
  readonly #jumps: number[] = [];
  readonly #code: CodeBuilder;
  readonly #roll: (sides: number) => number;
  #left: number;

  constructor(code: CodeBuilder, roll: (sides: number) => number, bends: boolean) {
    this.#code = code;
    this.#roll = roll;
    this.#left = 6 + roll(30);
    this.#block(3, null, null);
    code.op(0x10, 77, 0xac);
    if (!bends) return;
    for (let i = roll(3); i >= 0; i--) {
      const jump = this.#jumps[roll(this.#jumps.length || 1)];
      const place = this.#places[roll(this.#places.length || 1)];
      if (jump !== undefined && place !== undefined) this.#aim(jump, place);
    }
  }

  get #at() {
    return this.#code.bytes.length;
  }
  #jump(opcode: number, isFree = false): number {
    const at = this.#at;
    if (isFree) this.#jumps.push(at);
    this.#code.op(opcode, 0, 0);
    return at;
  }
  #aim(jump: number, to = this.#at): void {
    this.#code.bytes[jump + 1] = ((to - jump) >> 8) & 0xff;
    this.#code.bytes[jump + 2] = (to - jump) & 0xff;
  }

  #value(depth: number): void {
    const kind = this.#roll(depth > 0 ? 9 : 3);
    const slot = this.#roll(6);
    if (kind === 0) this.#code.op(0x10, this.#roll(9) - 2);
    else if (kind <= 2) this.#code.op(0x15, slot);
    else if (kind <= 4) {
      this.#value(depth - 1);
      this.#code.callStatic('T', 't', '(I)I');
    } else if (kind <= 6) {
      this.#value(depth - 1);
      this.#value(depth - 1);
      if (this.#roll(4) === 0) this.#code.op(0x5f);
      this.#code.op(kind === 5 ? 0x60 : 0x64);
    } else if (kind === 7) {
      // `x++` inside an expression, or `(x = y)`
      if (this.#roll(2) === 0) this.#code.op(0x15, slot, 0x84, slot, 1);
      else {
        this.#value(depth - 1);
        this.#code.op(0x59, 0x36, slot);
      }
    } else {
      const no = this.#test(depth - 1, false);
      const isFlag = this.#roll(2) === 0;
      if (isFlag) this.#code.op(0x04);
      else this.#value(depth - 1);
      const end = this.#jump(0xa7);
      for (const jump of no) this.#aim(jump);
      if (isFlag) this.#code.op(0x03);
      else this.#value(depth - 1);
      this.#aim(end);
    }
  }

  /** returns the jumps that are taken if the condition is not `when` */
  #test(depth: number, when: boolean): number[] {
    const kind = this.#roll(depth > 0 ? 4 : 2);
    if (kind === 0) {
      this.#value(Math.max(0, depth));
      return [this.#jump(0x99 + this.#roll(6))];
    }
    if (kind === 1) {
      this.#value(Math.max(0, depth - 1));
      this.#value(Math.max(0, depth - 1));
      return [this.#jump(0x9f + this.#roll(6))];
    }
    if (kind === 2) return [...this.#test(depth - 1, when), ...this.#test(depth - 1, when)];
    // `a || b`: the first one jumps over the second
    const over = this.#test(depth - 1, !when);
    const out = this.#test(depth - 1, when);
    for (const jump of over) this.#aim(jump);
    return out;
  }

  #block(depth: number, stop: number[] | null, again: number[] | null): void {
    for (let i = 1 + this.#roll(3); i > 0 && this.#left > 0; i--) {
      this.#places.push(this.#at);
      this.#statement(depth, stop, again);
    }
  }

  #statement(depth: number, stop: number[] | null, again: number[] | null): void {
    this.#left -= 1;
    const kind = this.#roll(depth > 0 ? 12 : 5);
    if (kind <= 2) {
      this.#value(2);
      this.#code.op(0x36, this.#roll(6));
    } else if (kind === 3) {
      this.#value(2);
      this.#code.op(0x57);
    } else if (kind === 4) {
      if (stop && this.#roll(2) === 0) stop.push(this.#jump(0xa7, true));
      else if (again) again.push(this.#jump(0xa7, true));
      else if (this.#roll(4) === 0) {
        this.#value(1);
        this.#code.op(0xac);
      }
    } else if (kind <= 7) {
      const no = this.#test(2, true);
      this.#block(depth - 1, stop, again);
      const hasElse = this.#roll(2) === 0;
      const end = hasElse ? this.#jump(0xa7, true) : null;
      for (const jump of no) this.#aim(jump);
      if (end !== null) {
        this.#block(depth - 1, stop, again);
        this.#aim(end);
      }
    } else if (kind <= 9) this.#loop(depth);
    else if (kind === 10) this.#switch(depth, again);
    else this.#try(depth, stop, again);
  }

  #loop(depth: number): void {
    const [out, back]: [number[], number[]] = [[], []];
    const kind = this.#roll(3);
    const late = kind === 2 ? this.#jump(0xa7) : null;
    const start = this.#at;
    if (kind === 0) out.push(...this.#test(2, true));
    this.#block(depth - 1, out, back);
    for (const jump of back) this.#aim(jump);
    if (late !== null) this.#aim(late);
    if (kind === 0) this.#aim(this.#jump(0xa7), start);
    else for (const jump of this.#test(1, false)) this.#aim(jump, start);
    for (const jump of out) this.#aim(jump);
  }

  #switch(depth: number, again: number[] | null): void {
    this.#value(1);
    const at = this.#at;
    const { bytes } = this.#code;
    const count = 1 + this.#roll(4);
    this.#code.op(0xab, ...Array<number>(switchStart(at) - at - 1).fill(0));
    const table = this.#at;
    this.#code.op(...Array<number>(8 + count * 8).fill(0));
    const write = (place: number, value: number) => {
      for (let i = 0; i < 4; i++) bytes[place + i] = (value >> (24 - i * 8)) & 0xff;
    };
    write(table + 4, count);
    const out: number[] = [];
    for (let i = 0; i < count; i++) {
      write(table + 8 + i * 8, i - 1);
      write(table + 12 + i * 8, this.#at - at);
      if (this.#roll(4) > 0) this.#block(depth - 1, out, again);
      if (this.#roll(4) > 0) out.push(this.#jump(0xa7));
    }
    write(table, this.#at - at);
    if (this.#roll(2) === 0) this.#block(depth - 1, out, again);
    for (const jump of out) this.#aim(jump);
  }

  #try(depth: number, stop: number[] | null, again: number[] | null): void {
    const start = this.#at;
    this.#block(depth - 1, stop, again);
    const end = this.#at;
    // `finally` puts code between the try block and the handler
    const isFinally = this.#roll(3) === 0;
    if (isFinally) this.#block(0, null, null);
    const over = this.#jump(0xa7);
    if (end > start) this.handlers.push([start, end, this.#at]);
    this.#code.op(0x3a, 8);
    this.#block(isFinally ? 0 : depth - 1, stop, again);
    if (isFinally || this.#roll(3) === 0) this.#code.op(0x19, 8, 0xbf);
    this.#aim(over);
  }
}

function compare(seed: number, bends: boolean): { hasGoto: boolean; ran: string } {
  let handlers: Handler[] = [];
  const parsed = parseClass(
    codeClass('a/Main', {
      'static run(III)I': (code) => {
        ({ handlers } = new Writer(code, dice(seed), bends));
        for (const [start, end, at] of handlers) code.catching(start, end, at, 'a/E');
      },
    }),
  );
  if (!parsed.ok) throw new Error('no class');
  const member = parsed.classFile.methods[0];
  const code = member?.attributes.find((attribute) => attribute.kind === 'Code');
  if (!member || !code) throw new Error('no code');
  const { lines, complete } = javaView(parsed.classFile, member, code);
  const text = lines.map((line) => '  '.repeat(line.depth) + line.text).join('\n');
  expect(complete, text).toBe(true);
  let ran = '';
  for (const args of [
    [0, 1, 2],
    [3, 0, -1],
    [1, 5, 4],
  ]) {
    const [bytecode, java] = [world(), world()];
    const outcome = (run: () => string) => {
      try {
        return run();
      } catch (error) {
        if (error instanceof Endless) return 'does not end';
        if (error instanceof Error) error.message += ` in ${seed}\n${text}`;
        throw error;
      }
    };
    const expected = outcome(() =>
      runBytes(code.code, handlers, [...args, 0, 0, 0, 0, 0, 0], bytecode),
    );
    const actual = outcome(() => runText(lines, args, java));
    expect({ actual, log: java.log }, `${seed}\n${text}`).toEqual({
      ...{ actual: expected, log: bytecode.log },
    });
    ran += expected;
  }
  return { hasGoto: /goto L\d+;/.test(text), ran };
}

describe('the text of the Java view does what the bytecode does', () => {
  const count = 400;
  it('for code like that of a compiler, nearly always without a goto', () => {
    const results = Array.from({ length: count }, (_, seed) => compare(seed, false));
    expect(results.filter(({ hasGoto }) => hasGoto).length).toBeLessThan(count * 0.15);
    for (const outcome of ['returns', 'throws', 'does not end']) {
      expect(results.some(({ ran }) => ran.includes(outcome))).toBe(true);
    }
  });

  it('for code that jumps anywhere', () => {
    for (let seed = 0; seed < count; seed++) compare(seed, true);
  });

  it('and never fails for bytes that are no method', () => {
    for (let seed = 0; seed < 3000; seed++) {
      const roll = dice(seed);
      const parsed = parseClass(
        codeClass('a/Main', {
          'run(IJLjava/lang/Object;)Z': (code) => {
            code.text('a').callStatic('T', 't', '(I)I').create('a/B').literal('a/C');
            const size = 5 + roll(200);
            const limit = roll(2) === 0 ? 202 : 256;
            for (let i = 0; i < size; i++) code.op(roll(3) === 0 ? roll(8) : roll(limit));
            for (let i = roll(4); i > 0; i--)
              code.catching(roll(size), roll(size), roll(size), null);
          },
        }),
      );
      if (!parsed.ok) throw new Error('no class');
      const member = parsed.classFile.methods[0];
      const code = member?.attributes.find((attribute) => attribute.kind === 'Code');
      if (member && code)
        expect(() => javaView(parsed.classFile, member, code), `${seed}`).not.toThrow();
    }
  });
});

// Writes the blocks of a method as if, while, switch and try for javaView.ts. The order of the
// code stays as it is. A part only gets brackets if nothing jumps into its middle, and a jump that
// does not fit into the brackets stays a `goto`. So the brackets never say more than the jumps do.
import {
  successors,
  type Block,
  type Case,
  type Condition,
  type Exit,
  type Try,
} from './javaBlocks';
import { negate, settleHandovers, showCondition } from './javaReduce';

export interface ShapedLine {
  // -1: only brackets
  offset: number;
  text: string;
  depth: number;
  // number of the block that starts here, for a label
  label?: number;
}

const maxDepth = 30;
// for looking at the jumps into a part
const maxSteps = 5_000_000;
const maxKeys = 100;

// a loop or a switch, `again` and `after` are numbers of blocks
interface Loop {
  isLoop: boolean;
  again: number | null;
  after: number;
  line: ShapedLine;
  name: string;
}

interface IfPlan {
  condition: Condition;
  // first block behind the brackets, and behind those of `else`
  behind: number;
  end: number | null;
  follow: number;
}

export class JavaShape {
  readonly lines: ShapedLine[] = [];
  // blocks that a goto needs a label for
  readonly labels = new Set<number>();
  readonly #blocks: readonly Block[];
  readonly #index: ReadonlyMap<Block, number>;
  readonly #maxLines: number;
  readonly #isFlat: boolean;
  // the try blocks that start or end in front of a block
  readonly #starts = new Map<number, Try[]>();
  readonly #ends = new Map<number, Try[]>();
  // handlers of a single range, only those can become a `catch`
  readonly #simple = new Set<number>();
  readonly #ranges: [start: number, end: number][] = [];
  // last block that jumps back to it, or -1
  readonly #backFrom: number[];
  // first and last block that leads to it, exceptions included
  readonly #reach: [first: number, last: number][];
  readonly #loops: Loop[] = [];
  // already have their brackets
  readonly #openLoops = new Set<number>();
  readonly #openTries = new Set<Try>();
  readonly #catches = new Set<number>();
  // handlers that were written before the code in front of them, and the block behind them
  readonly #skips = new Map<number, number>();
  readonly #skipsBack = new Map<number, number>();
  readonly #labelled = new Set<number>();
  #steps = 0;
  #names = 0;

  constructor(blocks: readonly Block[], tries: readonly Try[], isFlat: boolean, maxLines: number) {
    this.#blocks = blocks;
    this.#isFlat = isFlat;
    this.#maxLines = maxLines;
    this.#index = new Map(blocks.map((block, i) => [block, i]));
    blocks.forEach(settleHandovers);
    this.#backFrom = blocks.map(() => -1);
    this.#reach = blocks.map(({ from, thrownFrom }, i) => {
      let [first, last] = [i, i];
      for (const block of from) {
        const at = this.#numberOf(block);
        first = Math.min(first, at);
        last = Math.max(last, at);
        if (at >= i) this.#backFrom[i] = Math.max(this.#backFrom[i] ?? -1, at);
      }
      for (const block of thrownFrom) {
        // joined ones are gone
        const at = this.#index.get(block);
        if (at === undefined) continue;
        first = Math.min(first, at);
        last = Math.max(last, at);
      }
      return [first, last];
    });
    this.#readTries(tries);
    this.#write(0, blocks.length, blocks.length, 0);
    this.#endTries(blocks.length, 0);
  }

  #readTries(tries: readonly Try[]): void {
    const ranges = new Map<number, string>();
    for (const one of tries) {
      const [start, end] = [this.#from(one.start), this.#from(one.end)];
      // nothing in it is ever run
      if (start >= end || this.#blocks[this.#from(one.handler)]?.start !== one.handler) continue;
      this.#ranges.push([start, end]);
      const range = `${start} ${end}`;
      if (!ranges.has(one.handler)) this.#simple.add(one.handler);
      else if (ranges.get(one.handler) !== range) this.#simple.delete(one.handler);
      ranges.set(
        one.handler,
        ranges.has(one.handler) && !this.#simple.has(one.handler) ? '' : range,
      );
      for (const [map, at] of [
        [this.#starts, start],
        [this.#ends, end],
      ] as const) {
        const known = map.get(at);
        if (known) known.push(one);
        else map.set(at, [one]);
      }
    }
  }

  /** the blocks next to it in what is written */
  #behind(i: number): number {
    let next = i + 1;
    for (let to = this.#skips.get(next); to !== undefined; to = this.#skips.get(next)) next = to;
    return next;
  }
  #before(i: number): number {
    let last = i;
    for (let to = this.#skipsBack.get(last); to !== undefined; to = this.#skipsBack.get(last)) {
      last = to;
    }
    return last - 1;
  }

  #numberOf = (block: Block): number => this.#index.get(block) ?? this.#blocks.length;

  /** the first block at or behind an offset */
  #from(offset: number): number {
    let [low, high] = [0, this.#blocks.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((this.#blocks[middle]?.start ?? 0) < offset) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  #line(text: string, depth: number, offset = -1): ShapedLine {
    const line = { offset, text, depth };
    if (!this.#isFull()) this.lines.push(line);
    return line;
  }

  #isFull = () => this.lines.length > this.#maxLines;

  #label(i: number, depth: number): void {
    if (this.#labelled.has(i)) return;
    this.#labelled.add(i);
    this.lines.push({ offset: -1, text: '', depth, label: i });
  }

  /**
   * Nothing outside leads into the blocks from `start` up to `end`. To the first one may lead
   * what is in `entries`, or anything if there are none.
   */
  #isClosed(start: number, end: number, entries: readonly number[] | null): boolean {
    this.#steps += end - start;
    if (this.#steps > maxSteps) return false;
    for (let i = this.#behind(start); i < end; i = this.#behind(i)) {
      const [first, last] = this.#reach[i] ?? [-1, -1];
      if (first < start || last >= end) return false;
    }
    if (!entries) return true;
    const block = this.#blocks[start];
    if (!block || block.catches.size > 0) return false;
    this.#steps += block.from.size;
    return [...block.from].every((from) => {
      const at = this.#numberOf(from);
      return (at >= start && at < end) || entries.includes(at);
    });
  }

  /**
   * The blocks from `start` up to `end`. `follow` comes next when they are through. That is not
   * always the block behind them.
   */
  #write(start: number, end: number, follow: number, depth: number): void {
    for (let i = start; i < end && !this.#isFull();) i = this.#writeAt(i, end, follow, depth);
  }

  // all of these return where to go on, or null if the code doesn't have that shape

  #writeAt(i: number, end: number, follow: number, depth: number): number {
    const block = this.#blocks[i];
    if (!block) return end;
    this.#endTries(i, depth);
    const mayNest = !this.#isFlat && depth < maxDepth;
    const loopEnd = mayNest ? this.#loopEnd(i, end) : null;
    const tried = mayNest ? this.#writeTry(i, end, follow, depth, loopEnd ?? 0) : null;
    if (tried !== null) return tried;
    this.#label(i, depth);
    if (loopEnd !== null) return this.#writeLoop(i, loopEnd, end, follow, depth);
    this.#startTries(i, depth);
    this.#writeStatements(i, depth);
    const { exit } = block;
    const next =
      !mayNest || exit.kind === 'next' || exit.kind === 'end'
        ? null
        : exit.kind === 'if'
          ? this.#writeIf(i, end, follow, depth)
          : exit.kind === 'goto'
            ? this.#writeLateWhile(i, end, follow, depth)
            : this.#writeSwitch(i, end, follow, depth);
    if (next !== null) return next;
    this.#writeExit(exit, i, end, follow, depth);
    return this.#behind(i);
  }

  #writeStatements(i: number, depth: number): void {
    const { catches, statements } = this.#blocks[i] ?? { catches: new Set(), statements: [] };
    if (catches.size > 0 && !this.#catches.has(i)) {
      this.#line(`// catch (${[...catches].join(' | ')} caught)`, depth);
    }
    for (const { offset, text } of statements) {
      if (!this.#isCaught(i, text)) this.#line(text, depth, offset);
    }
  }

  #writeExit(exit: Exit, i: number, end: number, follow: number, depth: number): void {
    const offset = this.#blocks[i]?.end ?? 0;
    const behind = this.#behind(i);
    const isLast = behind >= end;
    if (exit.kind === 'end') return;
    if (exit.kind === 'switch') {
      this.#writeJumpTable(exit.cases, exit.subject, depth, offset);
      return;
    }
    if (exit.kind === 'goto') {
      const to = this.#numberOf(exit.to);
      if (to !== (isLast ? follow : behind)) this.#line(this.#jump(to), depth, offset);
      return;
    }
    if (exit.kind === 'if') {
      const jump = this.#jump(this.#numberOf(exit.to));
      this.#line(`if (${showCondition(exit.condition)}) ${jump}`, depth, offset);
    }
    if (isLast && behind !== follow) this.#line(this.#jump(behind), depth, offset);
  }

  #jump(to: number): string {
    for (const loop of this.#loops.toReversed()) {
      const word = to === loop.again ? 'continue' : to === loop.after ? 'break' : null;
      if (!word) continue;
      // `break` alone also leaves a switch, `continue` doesn't
      const inner = this.#loops.findLast(({ isLoop }) => word === 'break' || isLoop);
      if (inner === loop) return `${word};`;
      if (loop.name === '') {
        this.#names += 1;
        loop.name = `${loop.isLoop ? 'loop' : 'switch'}${this.#names}`;
        loop.line.text = `${loop.name}: ${loop.line.text}`;
      }
      return `${word} ${loop.name};`;
    }
    this.labels.add(to);
    return `goto L${this.#blocks[to]?.start ?? '?'};`;
  }

  #planIf(i: number, end: number, follow: number): IfPlan | null {
    const exit = this.#blocks[i]?.exit;
    if (exit?.kind !== 'if') return null;
    const to = this.#numberOf(exit.to);
    const behind = to === follow ? end : to;
    const inside = this.#behind(i);
    if (behind <= inside || behind > end || (behind === end && to !== follow)) return null;
    if (!this.#isClosed(inside, behind, [i])) return null;
    const plan = { condition: negate(exit.condition), behind };
    const last = this.#blocks[this.#before(behind)]?.exit;
    if (last?.kind !== 'goto') return { ...plan, end: null, follow: to };
    const leaves = this.#numberOf(last.to);
    const other = leaves === follow ? end : leaves;
    const fits = other > behind && (other < end || leaves === follow);
    return fits && this.#isClosed(behind, other, [i])
      ? { ...plan, end: other, follow: leaves }
      : { ...plan, end: null, follow: to };
  }

  #writeIf(i: number, end: number, follow: number, depth: number): number | null {
    let plan = this.#planIf(i, end, follow);
    for (let word = 'if'; plan; word = '} else if') {
      const inside = this.#behind(i);
      // nothing but the way past `else`
      const isEmpty: boolean =
        plan.end !== null && inside === this.#before(plan.behind) && this.#isPlain(inside);
      const condition: Condition = isEmpty ? negate(plan.condition) : plan.condition;
      this.#line(`${word} (${showCondition(condition)}) {`, depth, this.#blocks[i]?.end);
      if (isEmpty && plan.end !== null) {
        this.#write(plan.behind, plan.end, plan.follow, depth + 1);
        i = plan.end;
        break;
      }
      this.#write(inside, plan.behind, plan.follow, depth + 1);
      i = plan.behind;
      if (plan.end === null) break;
      const nested = this.#isPlain(i) ? this.#planIf(i, plan.end, plan.follow) : null;
      if (nested && (nested.end ?? nested.behind) === plan.end) {
        plan = nested;
        continue;
      }
      this.#line('} else {', depth);
      this.#write(i, plan.end, plan.follow, depth + 1);
      i = plan.end;
      break;
    }
    if (!plan) return null;
    this.#line('}', depth);
    return i;
  }

  // Only decides where to go on.
  #isPlain(i: number): boolean {
    const { statements, catches } = this.#blocks[i] ?? {};
    if (statements?.length !== 0 || catches?.size !== 0 || this.#backFrom[i] !== -1) return false;
    return !this.#starts.has(i) && !this.#ends.has(i);
  }

  /** the first block behind a loop that starts at `i` */
  #loopEnd(i: number, end: number): number | null {
    let last = this.#backFrom[i] ?? -1;
    if (last < 0 || last >= end || this.#openLoops.has(i)) return null;
    // loops inside it, whose end can go straight to the start of this one
    for (let at = i + 1; at <= last; at++) last = Math.max(last, this.#backFrom[at] ?? -1);
    this.#steps += last - i;
    // `while (a) { if (b) continue; return; }`
    const exit = this.#blocks[i]?.exit;
    const out = exit?.kind === 'if' ? this.#numberOf(exit.to) : -1;
    if (out > last + 1 && out <= end && this.#isClosed(i, out, null)) return out;
    return last < end && this.#isClosed(i, last + 1, null) ? last + 1 : null;
  }

  #inLoop(again: number | null, after: number, line: ShapedLine, write: () => void): void {
    this.#loops.push({ isLoop: !line.text.startsWith('switch'), again, after, line, name: '' });
    write();
    this.#loops.pop();
  }

  #writeLoop(i: number, last: number, end: number, follow: number, depth: number): number {
    const tail = last - 1;
    const after = last < end ? last : follow;
    this.#openLoops.add(i);
    const { exit } = this.#blocks[i] ?? {};
    const { exit: back, from } = this.#blocks[tail] ?? {};
    const isFree = this.#blocks[i]?.catches.size === 0 && !this.#starts.has(i);
    if (isFree && !this.#hasStatements(i) && exit?.kind === 'if' && last > i + 1) {
      if (this.#numberOf(exit.to) === after) {
        const text = `while (${showCondition(negate(exit.condition))}) {`;
        const line = this.#line(text, depth, this.#blocks[i]?.end);
        this.#inLoop(i, after, line, () => this.#write(i + 1, last, i, depth + 1));
        this.#line('}', depth);
        return last;
      }
    }
    // the only jump back is at the end
    const isDo = back?.kind === 'if' && this.#numberOf(back.to) === i && last === after;
    const canTest =
      from &&
      this.#blocks[tail]?.catches.size === 0 &&
      !this.#starts.has(tail) &&
      !this.#ends.has(tail);
    const jumpsBack = [...(this.#blocks[i]?.from ?? [])].filter((b) => this.#numberOf(b) >= i);
    if (isDo && isFree && jumpsBack.length === 1 && (canTest || tail === i)) {
      const again = this.#hasStatements(tail) ? null : tail;
      this.#inLoop(again, after, this.#line('do {', depth), () => {
        if (tail > i) this.#write(i, tail, tail, depth + 1);
        this.#label(tail, depth + 1);
        this.#writeStatements(tail, depth + 1);
      });
      this.#line(`} while (${showCondition(back.condition)});`, depth, this.#blocks[tail]?.end);
      return last;
    }
    const line = this.#line('while (true) {', depth);
    this.#inLoop(i, after, line, () => this.#write(i, last, i, depth + 1));
    this.#line('}', depth);
    return last;
  }

  #hasStatements = (i: number) => this.#blocks[i]?.statements.length !== 0;

  /** Some compilers put the condition of a loop behind its body and jump there first. */
  #writeLateWhile(i: number, end: number, follow: number, depth: number): number | null {
    const { exit } = this.#blocks[i] ?? {};
    const to = exit?.kind === 'goto' ? this.#numberOf(exit.to) : -1;
    const body = i + 1;
    const test = this.#blocks[to];
    if (to <= body || to >= end || this.#backFrom[body] !== to || this.#hasStatements(to)) {
      return null;
    }
    if (test?.exit.kind !== 'if' || this.#numberOf(test.exit.to) !== body) return null;
    if (test.catches.size > 0 || this.#starts.has(to) || this.#ends.has(to)) return null;
    const [first, last] = this.#reach[to] ?? [-1, -1];
    if (first < i || last > to || !this.#isClosed(body, to, [to])) return null;
    // where the line behind the brackets goes
    const after = to + 1;
    const text = `while (${showCondition(test.exit.condition)}) {`;
    const line = this.#line(text, depth, test.end);
    this.#inLoop(to, after, line, () => this.#write(body, to, to, depth + 1));
    this.#line('}', depth);
    if (after >= end && after !== follow) this.#line(this.#jump(after), depth, test.end);
    return to + 1;
  }

  /**
   * Where the last of several parts ends that all continue at the same place. `first` is where it
   * starts, `ends` the blocks behind the others.
   */
  #commonEnd(first: number, ends: readonly number[], end: number, follow: number): number {
    for (const at of ends) {
      const exit = this.#blocks[at - 1]?.exit;
      const to = exit?.kind === 'goto' ? this.#numberOf(exit.to) : -1;
      if (to === follow) return end;
      if (to > first && to < end) return to;
    }
    // nothing continues, so up to the first place that only something else can lead to
    let furthest = first;
    for (let i = first; i < end; i++) {
      const block = this.#blocks[i];
      if (!block || i > furthest || this.#steps > maxSteps) return i;
      if (block.exit.kind === 'next' || block.exit.kind === 'if')
        furthest = Math.max(furthest, i + 1);
      for (const to of successors(block)) {
        const at = this.#numberOf(to);
        if (at < end) furthest = Math.max(furthest, at);
      }
      this.#steps += 1 + block.throwsTo.length;
    }
    return end;
  }

  #writeSwitch(i: number, end: number, follow: number, depth: number): number | null {
    const exit = this.#blocks[i]?.exit;
    if (exit?.kind !== 'switch' || this.#steps > maxSteps) return null;
    const keys = this.#byTarget(exit.cases);
    let targets = [...keys.keys()].sort((a, b) => a - b);
    // a missing default goes straight to the end
    const outside = targets.filter((at) => at <= i || at >= end);
    if (outside.some((at) => at !== follow)) return null;
    targets = targets.filter((at) => at > i && at < end);
    const last = targets.at(-1);
    if (last === undefined || targets[0] !== this.#behind(i)) return null;
    let stop = end;
    if (outside.length === 0) {
      const isEmpty = targets.length > 1 && keys.get(last)?.includes(null);
      const ends = targets.slice(1);
      const jumpsToLast = ends.some((at) => {
        const back = this.#blocks[at - 1]?.exit;
        return back?.kind === 'goto' && this.#numberOf(back.to) === last;
      });
      stop = isEmpty && jumpsToLast ? last : this.#commonEnd(last, ends, end, follow);
    }
    const bodies = targets.filter((at) => at < stop);
    const inner = stop < end ? stop : follow;
    if (!this.#isClosed(i, stop, null)) return null;
    const parts = bodies.map((at, k) => [at, bodies[k + 1] ?? stop] as const);
    if (!parts.every(([from, to]) => this.#isClosed(from, to, null))) return null;
    const line = this.#line(`switch (${exit.subject}) {`, depth, this.#blocks[i]?.end);
    this.#inLoop(null, inner, line, () => {
      for (const [from, to] of parts) {
        this.#cases(keys.get(from) ?? [], depth + 1);
        const back = this.#blocks[this.#before(to)]?.exit;
        const breaks = to !== stop && back?.kind === 'goto' && this.#numberOf(back.to) === inner;
        this.#write(from, to, to === stop || breaks ? inner : to, depth + 2);
        if (breaks) this.#line('break;', depth + 2);
      }
      const others = (keys.get(inner) ?? []).filter((key) => key !== null);
      if (others.length > 0) {
        this.#cases(others, depth + 1);
        this.#line('break;', depth + 2);
      }
    });
    this.#line('}', depth);
    return stop;
  }

  #cases(keys: readonly (number | null)[], depth: number): void {
    const numbers = keys.filter((key) => key !== null);
    const more = numbers.length > maxKeys ? ` /* and ${numbers.length - maxKeys} more */` : '';
    if (numbers.length > 0) {
      this.#line(`case ${numbers.slice(0, maxKeys).join(', ')}${more}:`, depth);
    }
    if (keys.includes(null)) this.#line('default:', depth);
  }

  #writeJumpTable(cases: readonly Case[], subject: string, depth: number, offset: number): void {
    const line = this.#line(`switch (${subject}) {`, depth, offset);
    // nothing in it falls out at the end
    this.#inLoop(null, -1, line, () => {
      for (const [at, keys] of this.#byTarget(cases)) {
        this.#cases(keys, depth + 1);
        this.#line(this.#jump(at), depth + 2);
      }
    });
    this.#line('}', depth);
  }

  #byTarget(cases: readonly Case[]): Map<number, (number | null)[]> {
    const keys = new Map<number, (number | null)[]>();
    for (const { key, to } of cases) {
      const at = this.#numberOf(to);
      const known = keys.get(at);
      if (known) known.push(key);
      else keys.set(at, [key]);
    }
    return keys;
  }

  #isSimple = (one: Try) => !this.#isFlat && this.#simple.has(one.handler);

  #writeTry(i: number, end: number, follow: number, depth: number, loopEnd: number): number | null {
    const waiting = (this.#starts.get(i) ?? []).filter(
      (one) => !this.#openTries.has(one) && this.#isSimple(one),
    );
    if (waiting.length === 0) return null;
    const last = Math.max(...waiting.map((one) => this.#from(one.end)));
    if (last < loopEnd || last >= end || !this.#isClosed(i, last, null)) return null;
    const tries = waiting.filter((one) => this.#from(one.end) === last);
    const handlers = [...new Set(tries.map((one) => this.#from(one.handler)))];
    const [first = last] = handlers;
    if (first < last || handlers.some((at, k) => k > 0 && at <= (handlers[k - 1] ?? 0))) {
      return null;
    }
    const final = handlers.at(-1) ?? last;
    if (final >= end || handlers.some((at) => this.#blocks[at]?.from.size !== 0)) return null;
    const stop = this.#commonEnd(final, handlers, end, follow);
    const parts = handlers.map((at, k) => [at, handlers[k + 1] ?? stop] as const);
    if (!parts.every(([from, to]) => this.#isClosed(from, to, null))) return null;
    // Code between a try block and its handler runs after the try block. It can only be written
    // behind the handler if that never gets there.
    const hasGap = first > last;
    if (hasGap && !(this.#neverLeaves(first, stop) && this.#isBare(i, last, first, stop)))
      return null;
    const inner = hasGap ? last : stop < end ? stop : follow;
    for (const one of tries) this.#openTries.add(one);
    this.#label(i, depth);
    this.#line('try {', depth);
    this.#write(i, last, inner, depth + 1);
    this.#endTries(last, depth + 1);
    for (const [from, to] of parts) {
      const types = tries.filter((one) => this.#from(one.handler) === from).map(({ type }) => type);
      this.#catches.add(from);
      const name = caughtAs.exec(this.#blocks[from]?.statements[0]?.text ?? '')?.[1] ?? 'caught';
      this.#line(`} catch (${[...new Set(types)].join(' | ')} ${name}) {`, depth);
      this.#write(from, to, inner, depth + 1);
    }
    this.#line('}', depth);
    if (hasGap) {
      this.#skips.set(first, stop);
      this.#skipsBack.set(stop, first);
    }
    return hasGap ? last : stop;
  }

  /** No other try block has a part of the gap from `last` to `first`, or it has everything. */
  #isBare(i: number, last: number, first: number, stop: number): boolean {
    this.#steps += this.#ranges.length;
    return this.#ranges.every(
      ([start, end]) => end <= last || start >= first || (start <= i && end >= stop),
    );
  }

  #neverLeaves(from: number, to: number): boolean {
    this.#steps += to - from;
    return this.#blocks.slice(from, to).every((block, i) => {
      if (this.#skips.has(from + i)) return false;
      if (block.exit.kind === 'next' && from + i + 1 >= to) return false;
      if (block.exit.kind === 'if' && from + i + 1 >= to) return false;
      return successors(block).every((next) => {
        const at = this.#numberOf(next);
        return at >= from && at < to;
      });
    });
  }

  // already the name in `catch (IOException var1)`
  #isCaught = (i: number, text: string) => this.#catches.has(i) && caughtAs.test(text);

  // what has no brackets is only named
  #startTries(i: number, depth: number): void {
    for (const one of this.#starts.get(i) ?? []) {
      if (this.#openTries.has(one)) continue;
      const at = this.#from(one.handler);
      this.labels.add(at);
      this.#line(`// try, ${one.type} continues at L${one.handler}`, depth);
    }
  }

  #endTries(i: number, depth: number): void {
    for (const one of this.#ends.get(i) ?? []) {
      if (this.#openTries.has(one)) continue;
      this.#openTries.add(one);
      this.#line(`// end of the try that continues at L${one.handler}`, depth);
    }
  }
}

const caughtAs = /^(\w+) = caught;$/;

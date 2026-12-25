// Joins blocks for javaView.ts where the result means the same: `a && b`, `a ? b : c`, and a
// block that only one other leads to.
import { successors, type Block, type Choice, type Condition, type Handover } from './javaBlocks';
import { marks, short, variable, variables } from './javaReader';

const maxParts = 40;
const maxCondition = 1000;

export function negate(condition: Condition): Condition {
  if ('yes' in condition) return { yes: condition.no, no: condition.yes };
  return { all: !condition.all, parts: condition.parts.map(negate) };
}

export function showCondition(condition: Condition): string {
  if ('yes' in condition) return condition.yes;
  const parts = condition.parts.map((part) => {
    const text = showCondition(part);
    return 'yes' in part ? text : `(${text})`;
  });
  return short(parts.join(condition.all ? ' && ' : ' || '), maxCondition);
}

const size = (condition: Condition): number =>
  'yes' in condition ? 1 : condition.parts.reduce((sum, part) => sum + size(part), 0);

function join(all: boolean, ...sides: Condition[]): Condition {
  return {
    all,
    parts: sides.flatMap((side) => ('parts' in side && side.all === all ? side.parts : [side])),
  };
}

/** Works on the blocks themselves. Returns those that are used, in the order of the code. */
export function reduceBlocks(first: Block): Block[] {
  const blocks: Block[] = [];
  for (let block: Block | null = first; block; block = block.next) blocks.push(block);
  const uses = countUses(blocks);
  const gone = new Set<Block>();
  for (const block of blocks.toReversed()) {
    if (gone.has(block) || !block.isReached) continue;
    while (joinConditions(block, gone) || joinChoice(block, gone) || joinNext(block, uses, gone));
  }
  return blocks.filter((block) => block.isReached && !gone.has(block));
}

function countUses(blocks: readonly Block[]): Map<string, number> {
  const uses = new Map<string, number>();
  const count = (text: string) => {
    for (const [, , id = ''] of text.matchAll(variables)) uses.set(id, (uses.get(id) ?? 0) + 1);
  };
  for (const { statements, handovers, exit } of blocks) {
    for (const { text } of [...statements, ...handovers]) count(text);
    // before anything is joined, it's one part
    if (exit.kind === 'if' && 'yes' in exit.condition) count(exit.condition.yes);
    if (exit.kind === 'switch') count(exit.subject);
  }
  return uses;
}

// the block behind it, if nothing else leads there
function only(block: Block | null, from: Block): Block | null {
  return block?.from.size === 1 &&
    block.from.has(from) &&
    block.cover === from.cover &&
    block.catches.size === 0
    ? block
    : null;
}

function remove(block: Block, before: Block, gone: Set<Block>): void {
  gone.add(block);
  before.next = block.next;
  for (const to of successors(block)) to.from.delete(block);
}

const lead = (block: Block) => {
  for (const to of successors(block)) to.from.add(block);
};

/** `if (a) goto x; if (b) goto x;` */
function joinConditions(block: Block, gone: Set<Block>): boolean {
  const { exit, next } = block;
  if (exit.kind !== 'if' || !next || block.handovers.length > 0) return false;
  const second = only(next, block);
  if (!second || second === exit.to || second.exit.kind !== 'if') return false;
  if (second.statements.length > 0 || second.handovers.length > 0) return false;
  const [a, b] = [exit.condition, second.exit.condition];
  if (size(a) + size(b) > maxParts) return false;
  let condition: Condition;
  if (second.exit.to === exit.to) condition = join(false, a, b);
  else if (second.next === exit.to) condition = join(true, negate(a), b);
  else return false;
  const { to } = second.exit;
  remove(second, block, gone);
  exit.to.from.delete(block);
  block.exit = { kind: 'if', to, condition };
  block.end = second.end;
  lead(block);
  return true;
}

/** `if (a) { t1 = b; } else { t1 = c; }` */
function joinChoice(block: Block, gone: Set<Block>): boolean {
  const { exit, next } = block;
  if (exit.kind !== 'if') return false;
  const no = only(next, block);
  const yes = no && only(no.next, block);
  if (!no || !yes || exit.to !== yes || no.exit.kind !== 'goto') return false;
  const target = no.exit.to;
  if (yes.exit.kind === 'goto' ? yes.exit.to !== target : yes.exit.kind !== 'next') return false;
  if (yes.exit.kind === 'next' && yes.next !== target) return false;
  if (yes.statements.length > 0 || no.statements.length > 0) return false;
  const [first, second] = [no.handovers[0], yes.handovers[0]];
  if (no.handovers.length !== 1 || yes.handovers.length !== 1) return false;
  if (!first || !second || first.id !== second.id) return false;
  const isFlag = first.isFlag || second.isFlag;
  const [a, b] = [first, second].map(({ text, choice }) => {
    if (isFlag && (text === '0' || text === '1')) return String(text === '1');
    return choice ?? text;
  });
  const choice = { condition: negate(exit.condition), yes: a ?? '', no: b ?? '' };
  remove(no, block, gone);
  remove(yes, block, gone);
  block.exit = yes.next === target ? { kind: 'next' } : { kind: 'goto', to: target };
  block.end = yes.end;
  block.handovers.push({ id: first.id, ...written(choice), isFlag });
  lead(block);
  return true;
}

function showChoice({ condition, yes, no }: Choice): string {
  const [a, b] = [yes, no].map((side) =>
    typeof side === 'string' ? side : `(${showChoice(side)})`,
  );
  return short(`${showCondition(condition)} ? ${a} : ${b}`, maxCondition);
}

function written(choice: Choice): Pick<Handover, 'text' | 'inner' | 'choice'> {
  const text = showChoice(choice);
  return { text, inner: `(${text})`, choice };
}

/** the block behind it, with the last value written where it is used */
function joinNext(block: Block, uses: ReadonlyMap<string, number>, gone: Set<Block>): boolean {
  const { exit, next, handovers } = block;
  if (exit.kind !== 'next' && !(exit.kind === 'goto' && exit.to === next)) return false;
  const second = only(next, block);
  if (!second) return false;
  const last = handovers.at(-1);
  const isPlaced = last && uses.get(String(last.id)) === 1 && place(last, second);
  if (isPlaced) handovers.pop();
  settleHandovers(block);
  remove(second, block, gone);
  block.statements.push(...second.statements);
  block.handovers = second.handovers;
  block.exit = second.exit;
  block.end = second.end;
  lead(block);
  return true;
}

export function settleHandovers(block: Block): void {
  for (const { id, text } of block.handovers) {
    block.statements.push({ offset: block.end, text: `${variable(id)} = ${text};` });
  }
  block.handovers = [];
}

// Only in what comes first, or something else would happen before it.
function place(handover: Handover, { statements, handovers, exit }: Block): boolean {
  const [statement] = statements;
  const [value] = handovers;
  if (statement) {
    const text = insert(statement.text, handover);
    if (text !== null) statement.text = text;
    return text !== null;
  }
  if (value?.choice) {
    const condition = insertFirst(value.choice.condition, handover);
    if (condition) Object.assign(value, written({ ...value.choice, condition }));
    return condition !== null;
  }
  if (value) {
    const isAll = value.text === variable(handover.id);
    const text = insert(value.text, handover);
    const inner = insert(value.inner, handover);
    if (text === null || inner === null) return false;
    const isFlag = value.isFlag || (isAll && handover.isFlag);
    const { choice } = handover;
    Object.assign(value, { text, inner, isFlag }, isAll && choice && { choice });
    return true;
  }
  if (exit.kind === 'switch') {
    const text = insert(exit.subject, handover);
    if (text !== null) exit.subject = text;
    return text !== null;
  }
  if (exit.kind !== 'if') return false;
  const condition = insertFirst(exit.condition, handover);
  if (condition) exit.condition = condition;
  return condition !== null;
}

function insertFirst(condition: Condition, handover: Handover): Condition | null {
  if ('parts' in condition) {
    const [first, ...rest] = condition.parts;
    const changed = first && insertFirst(first, handover);
    return changed ? { ...condition, parts: [changed, ...rest] } : null;
  }
  const { id, choice, inner, isFlag } = handover;
  const isSet = condition.yes === variable(id, marks.isSet);
  if (isSet || condition.yes === variable(id, marks.isNotSet)) {
    let is: Condition = isFlag
      ? { yes: inner, no: `!${inner}` }
      : { yes: `${inner} != 0`, no: `${inner} == 0` };
    if (choice) is = asCondition(choice) ?? is;
    return isSet ? is : negate(is);
  }
  const [yes, no] = [insert(condition.yes, handover), insert(condition.no, handover)];
  return yes === null || no === null ? null : { yes, no };
}

/** `a ? 1 : 0` is just `a`, and `a ? 1 : b` is `a || b` */
function asCondition({ condition, yes, no }: Choice): Condition | null {
  const [a, b] = [yes, no].map((side) => {
    if (typeof side !== 'string') return asCondition(side);
    return side === '1' || side === 'true' ? true : side === '0' || side === 'false' ? false : null;
  });
  if (a === null || a === undefined || b === null || b === undefined) return null;
  if (typeof a === 'boolean' && typeof b === 'boolean') {
    return a === b ? null : a ? condition : negate(condition);
  }
  if (typeof a === 'boolean') {
    if (typeof b === 'boolean') return null;
    return a ? join(false, condition, b) : join(true, negate(condition), b);
  }
  if (typeof b !== 'boolean') return null;
  return b ? join(false, negate(condition), a) : join(true, condition, a);
}

const standsAlone = /(?:^|[([]|, |[^=!<>]= |return |throw )$/;

/** null if the variable isn't in the text */
function insert(text: string, { id, text: value, inner, choice }: Handover): string | null {
  for (const mark of [marks.plain, marks.flag]) {
    const name = variable(id, mark);
    const at = text.indexOf(name);
    if (at < 0) continue;
    const [before, after] = [text.slice(0, at), text.slice(at + name.length)];
    const condition = mark === marks.flag && choice ? asCondition(choice) : null;
    const isAlone = standsAlone.test(before.slice(-10)) && /^(?:$|[)\],;])/.test(after);
    const shown = condition ? showCondition(condition) : value;
    const isShort = condition && 'yes' in condition && !/[ =]/.test(shown);
    const wrapped = condition ? (isShort ? shown : `(${shown})`) : inner;
    return short(before + (isAlone ? shown : wrapped) + after, maxCondition);
  }
  return null;
}

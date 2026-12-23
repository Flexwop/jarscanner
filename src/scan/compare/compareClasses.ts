import type { ClassFile } from '../classfile/classFile';
import { cutName } from '../extract/excerpt';
import { firstDifference, isSameCode } from './comparableCode';
import { comparableClass, type ComparableMember } from './comparableClass';
import { classParts, type ClassPart, type MemberChange } from './protocol';
import { NotComparable, Symbols, type Rename } from './symbols';

export interface ClassDifference {
  parts: ClassPart[];
  members: MemberChange[];
}

type Pair = [before: ComparableMember | null, after: ComparableMember | null];

// also change when the same source is compiled for a newer Java
const byCompiler: readonly ClassPart[] = ['version', 'nesting'];

export const isRebuilt = ({ parts, members }: ClassDifference) =>
  members.length === 0 && parts.every((part) => byCompiler.includes(part));

/** null if they can't be compared */
export function compareClasses(
  before: ClassFile,
  after: ClassFile,
  onProgress: () => void = () => undefined,
): ClassDifference | null {
  try {
    const difference = compare(before, after, onProgress);
    // parts that didn't parse aren't compared, so don't claim they are equal
    const isOdd = before.notes.length + after.notes.length > 0;
    return isOdd && isRebuilt(difference) ? null : difference;
  } catch (error) {
    if (error instanceof NotComparable) return null;
    throw error;
  }
}

function compare(before: ClassFile, after: ClassFile, onProgress: () => void): ClassDifference {
  const symbols = new Symbols();
  let old = comparableClass(before, symbols, onProgress);
  let now = comparableClass(after, symbols, onProgress);
  let methods = pairMembers(old.methods, now.methods);
  if ([...old.methods, ...now.methods].some(({ name }) => symbols.isNumbered(name))) {
    // rename to the first class, to notice calls of another lambda
    const names = new Map(
      methods.flatMap(([first, second]) => (first && second ? [[second.exact, first.exact]] : [])),
    );
    const exact: Rename = (name, descriptor) => symbols.member(symbols.of(name), descriptor);
    old = comparableClass(before, symbols, onProgress, exact);
    now = comparableClass(after, symbols, onProgress, (name, descriptor) => {
      const symbol = exact(name, descriptor);
      return names.get(symbol) ?? symbols.of(`new ${symbol}`);
    });
    methods = samePairs(methods, old.methods, now.methods);
  }
  return {
    parts: classParts.filter((part) => old.parts[part] !== now.parts[part]),
    members: [
      ...changesOf(methods, false),
      ...changesOf(pairMembers(old.fields, now.fields), true),
    ],
  };
}

const exactOf = ({ exact }: ComparableMember) => exact;
const looseOf = ({ loose }: ComparableMember) => loose;
const isSame = (a: ComparableMember, b: ComparableMember) =>
  a.declared === b.declared && isSameCode(a.code, b.code);

function pairMembers(before: ComparableMember[], after: ComparableMember[]): Pair[] {
  const pairs: Pair[] = [];
  const left = groupBy(before, looseOf);
  for (const [key, group] of groupBy(after, looseOf)) {
    const others = left.get(key) ?? [];
    left.delete(key);
    for (const pair of pairGroup(others, group)) pairs.push(pair);
  }
  for (const group of left.values()) for (const member of group) pairs.push([member, null]);
  return pairs;
}

// first match wins
const rules: readonly ((member: ComparableMember) => string)[] = [
  ({ exact, declared, code }) => `${exact} ${declared} ${code?.sum}`,
  ({ declared, code }) => `${declared} ${code?.sum}`,
  ({ exact }) => String(exact),
  () => '',
];

function pairGroup(before: ComparableMember[], after: ComparableMember[]): Pair[] {
  const pairs: Pair[] = [];
  let [old, now] = [before, after];
  for (const rule of rules) {
    const groups = groupBy(old, rule);
    const paired = new Set<ComparableMember>();
    now = now.filter((member) => {
      const other = groups.get(rule(member))?.shift();
      if (!other) return true;
      pairs.push([other, member]);
      paired.add(other);
      return false;
    });
    old = old.filter((member) => !paired.has(member));
  }
  return [
    ...pairs,
    ...now.map((member): Pair => [null, member]),
    ...old.map((member): Pair => [member, null]),
  ];
}

function samePairs(pairs: Pair[], before: ComparableMember[], after: ComparableMember[]): Pair[] {
  const old = groupBy(before, exactOf);
  const now = groupBy(after, exactOf);
  const next = (groups: Map<number, ComparableMember[]>, member: ComparableMember | null) =>
    (member && groups.get(member.exact)?.shift()) ?? null;
  return pairs.map(([first, second]) => [next(old, first), next(now, second)]);
}

function changesOf(pairs: Pair[], isField: boolean): MemberChange[] {
  return pairs.flatMap(([before, after]): MemberChange[] => {
    const member = after ?? before;
    if (!member || (before && after && isSame(before, after))) return [];
    const isDeclared = before && after && isSameCode(before.code, after.code);
    const change = !before ? 'added' : !after ? 'removed' : isDeclared ? 'declared' : 'changed';
    const codes = before?.code && after?.code ? ([before.code, after.code] as const) : null;
    return [
      {
        ...{ change, isField, name: cutName(member.name), descriptor: cutName(member.descriptor) },
        was: before && before.name !== member.name ? cutName(before.name) : null,
        offset: codes && firstDifference(codes[1], codes[0]),
        offsetBefore: codes && firstDifference(codes[0], codes[1]),
      },
    ];
  });
}

function groupBy<Item, Key>(items: Item[], keyFor: (item: Item) => Key): Map<Key, Item[]> {
  const groups = new Map<Key, Item[]>();
  for (const item of items) {
    const key = keyFor(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

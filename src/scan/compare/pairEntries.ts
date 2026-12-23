import type { IndexedEntry } from '../contents/jarIndex';

export type EntryPair =
  | { before: IndexedEntry; after: IndexedEntry }
  | { before: IndexedEntry; after: null }
  | { before: null; after: IndexedEntry };

const nestedJar = /\.jar\/?$/i;
// `lib-1.2.3+build.jar` -> `lib`, but `api-v1-3.0.jar` -> `api-v1`
const withoutVersion = (name: string) => name.replace(/[-_+ ]\d.*$/, '');

export function pairEntries(
  before: readonly IndexedEntry[],
  after: readonly IndexedEntry[],
): EntryPair[] {
  const pairs: EntryPair[] = [];
  const old = byName(before);
  const added: IndexedEntry[] = [];
  for (const [key, entry] of byName(after)) {
    const other = old.get(key);
    old.delete(key);
    if (other) pairs.push({ before: other, after: entry });
    else added.push(entry);
  }
  const removed = [...old.values()];

  // nested jars have their version in the name, so they'd be all new otherwise
  const newJars = onlyOnes(added);
  for (const [key, entry] of onlyOnes(removed)) {
    const other = newJars.get(key);
    if (!entry || !other) continue;
    pairs.push({ before: entry, after: other });
    removed.splice(removed.indexOf(entry), 1);
    added.splice(added.indexOf(other), 1);
  }
  return [
    ...pairs,
    ...removed.map((entry) => ({ before: entry, after: null })),
    ...added.map((entry) => ({ before: null, after: entry })),
  ];
}

// duplicate names get a number, so both are compared
function byName(entries: readonly IndexedEntry[]): Map<string, IndexedEntry> {
  const known = new Map<string, IndexedEntry>();
  const times = new Map<string, number>();
  for (const entry of entries) {
    const { name } = entry.entry;
    const time = times.get(name) ?? 0;
    times.set(name, time + 1);
    known.set(`${time} ${name}`, entry);
  }
  return known;
}

// null if several share a name
function onlyOnes(entries: readonly IndexedEntry[]): Map<string, IndexedEntry | null> {
  const jars = new Map<string, IndexedEntry | null>();
  for (const entry of entries) {
    if (!nestedJar.test(entry.entry.name)) continue;
    const key = withoutVersion(entry.entry.name);
    jars.set(key, jars.has(key) ? null : entry);
  }
  return jars;
}

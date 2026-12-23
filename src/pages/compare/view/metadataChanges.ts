import type { CompareResult } from '../../../scan/compare/protocol';
import type { ScanResult } from '../../../scan/messages';
import { distinct } from '../../scanner/Facts';
import { formatNames } from '../../scanner/formatNames';
import { describeVersions } from '../../scanner/javaVersion';

export interface MetadataChange {
  name: string;
  before: string;
  after: string;
}

const none = 'none';

export function metadataChanges([before, after]: CompareResult['results']): MetadataChange[] {
  const rows = (result: ScanResult): [name: string, value: string][] => {
    const mods = result.descriptors.flatMap((descriptor) => descriptor.mods);
    return [
      ['Type', distinct(result.descriptors.map(({ format }) => formatNames[format]))],
      ['Name', distinct(mods.map((mod) => mod.name))],
      ['Id', distinct(mods.map((mod) => mod.id))],
      ['Version', distinct(mods.map((mod) => mod.version))],
      ['Authors', distinct(mods.flatMap((mod) => mod.authors))],
      ['Compiled for', describeVersions(result.versions)],
    ];
  };
  const other = rows(after);
  return rows(before).flatMap(([name, value], index) => {
    const next = other[index]?.[1] ?? '';
    return value === next ? [] : [{ name, before: value || none, after: next || none }];
  });
}

export interface ListChange {
  change: 'added' | 'removed';
  kind: string;
  target: string;
}

export function startChanges({ results, difference }: CompareResult): ListChange[] {
  const declared = compareLists(
    ...pairOf(results, (mod) =>
      mod.entrypoints.map(({ kind, target }) => ({ kind: `entry point ${kind}`, target })),
    ),
  );
  const all: ListChange[] = [...declared, ...(difference?.starts ?? [])];
  return [
    ...all.filter(({ change }) => change === 'added'),
    ...all.filter(({ change }) => change === 'removed'),
  ];
}

export function dependencyChanges(results: CompareResult['results']): ListChange[] {
  return compareLists(
    ...pairOf(results, (mod) =>
      mod.dependencies.map(({ relation, id, versions }) => ({
        ...{ kind: relation, target: versions === null ? id : `${id} ${versions}` },
      })),
    ),
  );
}

type Line = Omit<ListChange, 'change'>;
type Mod = ScanResult['descriptors'][number]['mods'][number];

const pairOf = ([before, after]: CompareResult['results'], list: (mod: Mod) => Line[]) => {
  const all = ({ descriptors }: ScanResult) =>
    descriptors.flatMap(({ mods }) => mods).flatMap(list);
  return [all(before), all(after)] as const;
};

function compareLists(before: readonly Line[], after: readonly Line[]): ListChange[] {
  const keyOf = ({ kind, target }: Line) => JSON.stringify([kind, target]);
  const missing = (lines: readonly Line[], others: readonly Line[]) => {
    const known = new Set(others.map(keyOf));
    // files for several loaders name the same class more than once
    return [...new Map(lines.map((line) => [keyOf(line), line])).values()].filter(
      (line) => !known.has(keyOf(line)),
    );
  };
  return [
    ...missing(after, before).map((line): ListChange => ({ change: 'added', ...line })),
    ...missing(before, after).map((line): ListChange => ({ change: 'removed', ...line })),
  ];
}

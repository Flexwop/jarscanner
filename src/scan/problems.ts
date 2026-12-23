export const problemKinds = [
  'file-too-large',
  'not-a-zip',
  'damaged-directory',
  'directory-too-large',
  'too-many-entries',
  'extra-data',
  'encrypted',
  'unsupported-method',
  'unreadable-entry',
  'irregular-data',
  'ratio',
  'entry-too-large',
  'total-too-large',
  'nested-too-deep',
  'too-many-nested',
  'nested-not-a-zip',
  'header-mismatch',
  'renamed-entry',
  'unlisted-entry',
  'checksum',
  'duplicate-name',
  'path-tricks',
  'overlap',
  'malformed-class',
  'unusual-class',
  'damaged-code',
  'class-too-complex',
] as const;

export type ProblemKind = (typeof problemKinds)[number];

export interface Problem {
  kind: ProblemKind;
  count: number;
  // empty path: the whole file
  examples: { path: string; detail?: string }[];
}

const maxExamples = 20;
const maxPathLength = 300;

/** grouped by kind, 100,000 bad entries would be too many otherwise */
export class ProblemLog {
  readonly #byKind = new Map<ProblemKind, Problem>();

  add(kind: ProblemKind, path: string, detail?: string): void {
    const problem = this.#byKind.get(kind) ?? { kind, count: 0, examples: [] };
    this.#byKind.set(kind, problem);
    problem.count += 1;
    if (problem.examples.length < maxExamples) {
      const short = path.length > maxPathLength ? `${path.slice(0, maxPathLength)}…` : path;
      problem.examples.push(detail === undefined ? { path: short } : { path: short, detail });
    }
  }

  list(): Problem[] {
    return problemKinds.flatMap((kind) => this.#byKind.get(kind) ?? []);
  }
}

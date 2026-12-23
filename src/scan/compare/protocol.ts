import type { ContentsRequest, Page, Replies } from '../contents/protocol';
import type { Evidence, Severity } from '../findings';
import type { ScanResult } from '../messages';

/** the first file is the original or older one */
export interface CompareRequest {
  type: 'compare';
  files: [before: File, after: File];
}

export type Side = 0 | 1;

export interface CompareResult {
  results: [before: ScanResult, after: ScanResult];
  // all bytes equal, the second wasn't scanned
  isSame: boolean;
  // null if they're the same or one couldn't be read
  difference: Difference | null;
}

export interface Difference {
  // same order as the findings of the second file
  findings: FindingChange[];
  classes: Record<ClassChange, number>;
  files: Record<FileChange, number>;
  same: { classes: number; files: number };
  initialisers: number;
  manifest: { name: string; before: string | null; after: string | null }[];
  starts: StartChange[];
  addresses: { items: NewAddress[]; total: number };
  texts: number;
}

export interface FindingChange {
  id: string;
  // severity in the first file, null if it didn't match there
  was: Severity | null;
  places: Evidence[];
  newPlaces: number;
  gonePlaces: number;
  // false: not all places were kept, so some may be in both files
  isComplete: boolean;
}

export interface StartChange {
  change: 'added' | 'removed';
  // `main-class`, or a path in META-INF/services
  kind: string;
  target: string;
}

export interface NewAddress {
  address: string;
  path: string;
}

export const fileChanges = ['changed', 'added', 'removed', 'moved', 'unclear'] as const;
export type FileChange = (typeof fileChanges)[number];
/** rebuilt: other bytes, same code */
export const classChanges = [...fileChanges, 'rebuilt'] as const;
export type ClassChange = (typeof classChanges)[number];

export const classParts = [
  ...(['version', 'nesting', 'kind', 'parent', 'interfaces'] as const),
  ...(['annotations', 'attributes'] as const),
] as const;
export type ClassPart = (typeof classParts)[number];

/** declared: only flags or annotations differ */
export const memberChanges = ['added', 'removed', 'changed', 'declared'] as const;

export interface MemberChange {
  change: (typeof memberChanges)[number];
  isField: boolean;
  name: string;
  descriptor: string;
  // old name if the compiler renumbered it
  was: string | null;
  // first instruction that differs
  offset: number | null;
  offsetBefore: number | null;
}

interface ChangedEntry<Change> {
  change: Change;
  path: string;
  was: string | null;
  // entry numbers, to open it
  entry: number | null;
  entryBefore: number | null;
}

export interface ChangedClass extends ChangedEntry<ClassChange> {
  parts: ClassPart[];
  members: MemberChange[];
  moreMembers: number;
}

export interface ChangedFile extends ChangedEntry<FileChange> {
  size: number | null;
  sizeBefore: number | null;
  isText: boolean;
  inside: number | null;
}

/** main: everything but rebuilt */
export type ClassFilter = ClassChange | 'main' | 'initialiser';

export type ChangesRequest =
  | { type: 'changed-classes'; query: string; filter: ClassFilter; from: number }
  | { type: 'changed-files'; query: string; from: number }
  | { type: 'new-texts'; query: string; from: number };

export interface ChangesReplies {
  'changed-classes': Page<ChangedClass>;
  'changed-files': Page<ChangedFile>;
  'new-texts': Replies['texts'];
}

export type AnyRequest = ContentsRequest | ChangesRequest;
export type AnyReplies = Replies & ChangesReplies;

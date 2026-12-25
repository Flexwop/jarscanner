import type { Evidence, Severity } from '../findings';
import type { ProblemKind } from '../problems';
import type { SignatureCheck } from '../signature/checkSignature';
import { baseSeverity } from './classRules';
import type { RuleId } from './catalogue';
import { folderOf, type Match } from './match';

function match(id: RuleId, path: string, found: string, severity = baseSeverity(id)): Match {
  const evidence: Evidence = {
    ...{ path, kind: 'file', found, method: null, offset: null, hiding: null },
  };
  return { id, severity, evidence };
}

// decides what a loader or Java does
const matters =
  /\.class\/?$|(?:^|!\/)(?:META-INF\/(?![^/]*\.(?:properties|txt|md)$)[^/]+|[^/]+\.(?:json|yml|info))$/;

// no build tool does these; everything else is just damage or our limits
const problemRules: Partial<
  Record<ProblemKind, { id: RuleId; severity?: Severity; found: string }>
> = {
  'unlisted-entry': { id: 'ZIP-002', found: 'not in the list of entries' },
  // other sizes may just be a sloppy tool
  'renamed-entry': { id: 'ZIP-002', found: 'has another name in front of its data' },
  'header-mismatch': {
    ...{ id: 'ZIP-002', severity: 'medium' },
    found: 'size, checksum or method differ',
  },
  'duplicate-name': { id: 'ZIP-003', found: 'the name is there more than once' },
  'extra-data': { id: 'ZIP-004', severity: 'low', found: 'data before or after the archive' },
  overlap: { id: 'ZIP-004', found: 'shares its data with another entry' },
  'path-tricks': { id: 'ZIP-005', found: 'an unusual path' },
  encrypted: { id: 'ZIP-006', found: 'encrypted' },
  'unsupported-method': { id: 'ZIP-006', found: 'packed in a way Java cannot read' },
};

export function matchProblem(kind: ProblemKind, path: string): Match | null {
  const rule = problemRules[kind];
  if (!rule) return null;
  const isJar = kind === 'unlisted-entry' && path.endsWith('.jar');
  if (isJar || matters.test(path)) return match(rule.id, path, rule.found, rule.severity);
  // leftovers of a build tool
  const minor: Partial<Record<ProblemKind, Severity>> = {
    'duplicate-name': 'low',
    'unlisted-entry': 'medium',
  };
  return match(rule.id, path, rule.found, minor[kind] ?? rule.severity);
}

// Texts of one letter get this small, hardly anything else does.
const hugeBytes = 32 * 1024 * 1024;
const hugeRatio = 200;

export function matchHuge(path: string, size: number, packed: number): Match[] {
  if (size < hugeBytes || size < packed * hugeRatio) return [];
  const MiB = (bytes: number) => Math.round(bytes / 1024 / 1024);
  return [match('ZIP-008', path, `${MiB(size)} MB packed into ${Math.ceil(packed / 1024)} kB`)];
}

/** hasList: the loader has a list for nested jars */
// Windows can't create a folder with one of these names, so tools fail on it
const reserved = /(?:^|\/)(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])\//i;

export const matchReservedName = (path: string): Match | null =>
  reserved.test(path) ? match('ZIP-007', path, 'folder with a reserved name of Windows') : null;

export const matchUndeclared = (path: string, hasList: boolean): Match =>
  match('FILE-004', path, 'jar that the metadata does not name', hasList ? 'low' : 'info');

export function matchSignature({ signers, changed, added }: SignatureCheck): Match[] {
  return [
    ...signers.map((name) => match('SIG-001', `META-INF/${name}.SF`, 'signature')),
    ...changed.map((path) => match('SIG-002', path, 'changed after signing')),
    ...added.map((path) => match('SIG-002', path, 'added after signing')),
  ];
}

export interface DatedClass {
  path: string;
  time: number;
}

const minClasses = 20;
const maxLate = 3;
const maxLateShare = 0.02;
const day = 86_400;
const isGenerated = /^META-INF\/|(?:^|\/)(?:module|package)-info\.class$/;

/**
 * A few classes at least a day newer than the rest, in packages that also have older ones. Bundled
 * libraries have different dates too, but their own packages.
 */
export function matchTimes(classes: readonly DatedClass[]): Match[] {
  const sorted = classes
    .filter(({ path }) => !isGenerated.test(path))
    .map(({ path, time }) => ({ path, seconds: secondsOf(time) }))
    .sort((a, b) => a.seconds - b.seconds);
  if (sorted.length < minClasses) return [];
  const most = Math.max(maxLate, Math.floor(sorted.length * maxLateShare));
  for (let first = sorted.length - most; first < sorted.length; first++) {
    const before = sorted[first - 1]?.seconds ?? 0;
    if ((sorted[first]?.seconds ?? 0) - before <= day) continue;
    const packages = new Set(sorted.slice(0, first).map(({ path }) => folderOf(path)));
    const late = sorted.slice(first);
    if (!late.every(({ path }) => packages.has(folderOf(path)))) return [];
    return late.map(({ path, seconds }) =>
      match('TIME-001', path, `from ${dateOf(seconds)}, all others until ${dateOf(before)}`),
    );
  }
  return [];
}

// no time zone, only good for differences
function secondsOf(time: number): number {
  const date = time >>> 16;
  const [year, month, dayOfMonth] = [1980 + (date >> 9), (date >> 5) & 15, date & 31];
  const [hour, minute, second] = [(time >> 11) & 31, (time >> 5) & 63, (time & 31) * 2];
  return Date.UTC(year, month - 1, dayOfMonth, hour, minute, second) / 1000;
}

const dateOf = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10);

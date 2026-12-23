import type { ClassVersion } from './classfile/classFile';
import type { AnyRequest, CompareRequest, CompareResult, Side } from './compare/protocol';
import { evidenceKinds, hidings, links, severities, type Evidence, type Finding } from './findings';
import type { Hashes } from './hash/hashFile';
import { descriptorFormats, type DeclaredMod, type Descriptor } from './metadata/descriptor';
import { problemKinds, type Problem } from './problems';

export interface ScanRequest {
  type: 'scan';
  file: File;
}

export interface ContentsQuestion {
  type: 'contents';
  id: number;
  question: AnyRequest;
  // the first file if missing
  side?: Side;
}

export type WorkerRequest = ScanRequest | CompareRequest | ContentsQuestion;

export interface Progress {
  // entries of the outer archive
  done: number;
  total: number;
  // shown if the scan hangs here
  entry: string;
  // comparison: 0 and 1 scan the files, 2 compares them
  step?: number;
}

export interface ScanResult {
  // null: nothing could be read, not the same as no match
  findings: Finding[] | null;
  descriptors: Descriptor[];
  // lower-case hex, null if too large or not supported
  hashes: Hashes | null;
  entries: number;
  nestedArchives: number;
  nestedEntries: number;
  // nested jars the loader is told to load
  declaredArchives: number;
  classes: number;
  previewClasses: number;
  // null without classes
  versions: { oldest: ClassVersion; newest: ClassVersion } | null;
  problems: Problem[];
}

export type WorkerMessage =
  | ({ type: 'progress' } & Progress)
  | { type: 'result'; result: ScanResult }
  | { type: 'compared'; result: CompareResult }
  // internal: bug in the scanner
  | { type: 'failed'; reason: 'unreadable-file' | 'internal' };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** The worker handles hostile input, so check what it sends before rendering it. */
export function isWorkerMessage(
  value: unknown,
): value is Exclude<WorkerMessage, { type: 'compared' }> {
  if (!isObject(value)) return false;
  switch (value.type) {
    case 'progress':
      return (
        typeof value.done === 'number' &&
        typeof value.total === 'number' &&
        typeof value.entry === 'string' &&
        (value.step === undefined || typeof value.step === 'number')
      );
    case 'result':
      return isScanResult(value.result);
    case 'failed':
      return value.reason === 'unreadable-file' || value.reason === 'internal';
    default:
      return false;
  }
}

export function isScanResult(value: unknown): value is ScanResult {
  if (!isObject(value)) return false;
  const { findings, hashes, descriptors, versions, problems } = value;
  const counts = [
    'entries',
    'nestedArchives',
    'nestedEntries',
    'declaredArchives',
    'classes',
    'previewClasses',
  ];
  return (
    counts.every((key) => typeof value[key] === 'number') &&
    (findings === null || (Array.isArray(findings) && findings.every(isFinding))) &&
    (hashes === null || isHashes(hashes)) &&
    Array.isArray(descriptors) &&
    descriptors.every(isDescriptor) &&
    (versions === null ||
      (isObject(versions) && isVersion(versions.oldest) && isVersion(versions.newest))) &&
    Array.isArray(problems) &&
    problems.every(isProblem)
  );
}

// strict, we build a link from them
function isHashes(value: unknown): value is Hashes {
  const isHex = (hash: unknown, length: number) =>
    typeof hash === 'string' && hash.length === length && /^[0-9a-f]+$/.test(hash);
  return (
    isObject(value) && isHex(value.sha256, 64) && isHex(value.sha1, 40) && isHex(value.md5, 32)
  );
}

function isDescriptor(value: unknown): value is Descriptor {
  return (
    isObject(value) &&
    (descriptorFormats as readonly unknown[]).includes(value.format) &&
    typeof value.path === 'string' &&
    isTextOrNull(value.error) &&
    typeof value.shortened === 'boolean' &&
    (value.otherLoader === undefined || typeof value.otherLoader === 'boolean') &&
    Array.isArray(value.mods) &&
    value.mods.every(isMod)
  );
}

function isMod(value: unknown): value is DeclaredMod {
  if (!isObject(value)) return false;
  const { authors, entrypoints, dependencies } = value;
  return (
    [value.id, value.name, value.version, value.description].every(isTextOrNull) &&
    Array.isArray(authors) &&
    authors.every((author) => typeof author === 'string') &&
    Array.isArray(entrypoints) &&
    entrypoints.every(
      (e) => isObject(e) && typeof e.kind === 'string' && typeof e.target === 'string',
    ) &&
    Array.isArray(dependencies) &&
    dependencies.every(
      (d) =>
        isObject(d) &&
        typeof d.relation === 'string' &&
        typeof d.id === 'string' &&
        isTextOrNull(d.versions),
    )
  );
}

const isTextOrNull = (value: unknown) => value === null || typeof value === 'string';

function isVersion(value: unknown): value is ClassVersion {
  return isObject(value) && typeof value.major === 'number' && typeof value.minor === 'number';
}

function isProblem(value: unknown): value is Problem {
  return (
    isObject(value) &&
    (problemKinds as readonly unknown[]).includes(value.kind) &&
    typeof value.count === 'number' &&
    isPlaces(value.examples)
  );
}

function isFinding(value: unknown): value is Finding {
  return (
    isObject(value) &&
    typeof value.id === 'string' &&
    (severities as readonly unknown[]).includes(value.severity) &&
    typeof value.count === 'number' &&
    Array.isArray(value.evidence) &&
    value.evidence.every(isEvidence) &&
    (value.unreached === undefined || typeof value.unreached === 'boolean') &&
    (value.link === undefined || (links as readonly unknown[]).includes(value.link))
  );
}

export function isEvidence(value: unknown): value is Evidence {
  return (
    isObject(value) &&
    typeof value.path === 'string' &&
    (evidenceKinds as readonly unknown[]).includes(value.kind) &&
    typeof value.found === 'string' &&
    isTextOrNull(value.method) &&
    (value.offset === null || typeof value.offset === 'number') &&
    (value.hiding === null || (hidings as readonly unknown[]).includes(value.hiding)) &&
    (value.from === undefined || typeof value.from === 'string') &&
    (value.field === undefined || typeof value.field === 'string') &&
    (value.report === undefined || typeof value.report === 'string') &&
    (value.rule === undefined || typeof value.rule === 'string') &&
    (value.way === undefined ||
      (Array.isArray(value.way) && value.way.every((step) => typeof step === 'string')))
  );
}

function isPlaces(value: unknown): value is Problem['examples'] {
  return (
    Array.isArray(value) &&
    value.every(
      (place) =>
        isObject(place) &&
        typeof place.path === 'string' &&
        (place.detail === undefined || typeof place.detail === 'string'),
    )
  );
}

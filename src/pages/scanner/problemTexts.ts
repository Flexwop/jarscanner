import { defaultLimits } from '../../scan/limits';
import type { ProblemKind } from '../../scan/problems';
import { count, formatBytes, formatNumber } from './numbers';

/** the codes shown next to each problem */
export const problemCodes = {
  'ZIP-001': 'The file is not a ZIP archive. Every .jar is one, so Java cannot load it.',
  'ZIP-002':
    'A ZIP names every entry twice: at the entry and in a list at the end. Here the two differ, or an entry is missing in the list. Programs that read from the start then see something else than those that use the list. Java can do both.',
  'ZIP-003': 'Two entries have the same name. Which one is used depends on the program.',
  'ZIP-004':
    'There is data outside the listed entries, or entries share the same bytes. Some installers are built this way; mods and plugins normally are not.',
  'ZIP-005':
    'The name of an entry leads out of its folder, starts at the root of a drive or has invisible characters. A program that unpacks it without checking writes to a place nobody expects. Java itself only looks names up and does not unpack them.',
  'ZIP-006':
    'An entry is encrypted or uses a compression method Java does not support. Java normally refuses to open an archive with such an entry.',
  'ZIP-007': 'A small entry unpacks to a huge amount of data. Reading it was stopped.',
  'ZIP-008':
    'The unpacked data does not have the size or checksum the archive states. A broken download is the usual reason. Java loads such classes without a warning.',
  'SCAN-001': 'A limit of this scanner was reached. The part behind it was not read.',
  'SCAN-002': 'Part of the archive is damaged and could not be read.',
  'CLASS-001': 'A .class entry does not follow the class file format and could not be read.',
  'CLASS-002':
    'A class file was read but has something unusual: an unknown version, broken text, a broken attribute or extra bytes.',
  'CLASS-003':
    'A method has bytes that are not instructions. Java refuses to run it. The rest of the class was checked.',
} as const;

interface ProblemText {
  code: keyof typeof problemCodes;
  // error: something wasn't read. warning: read, but looks wrong.
  level: 'error' | 'warning';
  text: (count: number) => string;
}

const entries = (n: number) => count(n, 'entry', 'entries');
const wasWere = (n: number) => (n === 1 ? 'was' : 'were');
const limits = defaultLimits;

export const problemTexts: Record<ProblemKind, ProblemText> = {
  'file-too-large': {
    code: 'SCAN-001',
    level: 'error',
    text: () => `The file is larger than ${formatBytes(limits.fileBytes)}. It was not read.`,
  },
  'not-a-zip': {
    code: 'ZIP-001',
    level: 'error',
    text: () => 'This is not a ZIP archive, so it is not a .jar.',
  },
  'damaged-directory': {
    code: 'SCAN-002',
    level: 'error',
    text: () => 'The list of entries is damaged. Entries after the damage were not read.',
  },
  'directory-too-large': {
    code: 'SCAN-001',
    level: 'error',
    text: () =>
      `The list of entries is larger than ${formatBytes(limits.directoryBytes)}. It was not read.`,
  },
  'too-many-entries': {
    code: 'SCAN-001',
    level: 'error',
    text: () =>
      `There are more than ${formatNumber(limits.entries)} entries. The rest was not read.`,
  },
  'extra-data': {
    code: 'ZIP-004',
    level: 'warning',
    text: () => 'There is data before or after the archive.',
  },
  encrypted: {
    code: 'ZIP-006',
    level: 'error',
    text: (n) => `${entries(n)} ${wasWere(n)} not read: encrypted.`,
  },
  'unsupported-method': {
    code: 'ZIP-006',
    level: 'error',
    text: (n) => `${entries(n)} ${wasWere(n)} not read: unsupported compression.`,
  },
  'unreadable-entry': {
    code: 'SCAN-002',
    level: 'error',
    text: (n) => `${entries(n)} could not be read.`,
  },
  'irregular-data': {
    code: 'ZIP-004',
    level: 'warning',
    text: (n) => `${entries(n)} with extra bytes behind the compressed data.`,
  },
  ratio: {
    code: 'ZIP-007',
    level: 'error',
    text: (n) =>
      `${entries(n)} not read to the end: unpacks to more than ${formatNumber(limits.ratio)} times its size.`,
  },
  'entry-too-large': {
    code: 'SCAN-001',
    level: 'error',
    text: (n) =>
      `${entries(n)} not read to the end: larger than ${formatBytes(limits.entryBytes)}, or ${formatBytes(limits.classBytes)} for a class.`,
  },
  'total-too-large': {
    code: 'SCAN-001',
    level: 'error',
    text: () =>
      `The scan stopped after unpacking ${formatBytes(limits.totalBytes)}. The rest was not read.`,
  },
  'nested-too-deep': {
    code: 'SCAN-001',
    level: 'error',
    text: (n) =>
      `${count(n, 'archive')} not opened: nested more than ${limits.nestedDepth} levels deep.`,
  },
  'too-many-nested': {
    code: 'SCAN-001',
    level: 'error',
    text: (n) =>
      `${count(n, 'archive')} not opened: more than ${formatNumber(limits.nestedArchives)} inside this file.`,
  },
  'nested-not-a-zip': {
    code: 'ZIP-001',
    level: 'warning',
    text: (n) => `${entries(n)} named .jar or .zip but not a ZIP archive.`,
  },
  'header-mismatch': {
    code: 'ZIP-002',
    level: 'warning',
    text: (n) => `${entries(n)} described in two different ways.`,
  },
  'renamed-entry': {
    code: 'ZIP-002',
    level: 'warning',
    text: (n) => `${entries(n)} with another name in front of the data than in the list.`,
  },
  'unlisted-entry': {
    code: 'ZIP-002',
    level: 'error',
    text: (n) =>
      `${entries(n)} in the file but not in its list of entries. ${n === 1 ? 'It was' : 'They were'} not read.`,
  },
  checksum: {
    code: 'ZIP-008',
    level: 'warning',
    text: (n) => `${entries(n)} with a wrong size or checksum.`,
  },
  'duplicate-name': {
    code: 'ZIP-003',
    level: 'warning',
    text: (n) => `${entries(n)} with a name that was already used.`,
  },
  'path-tricks': {
    code: 'ZIP-005',
    level: 'warning',
    text: (n) => `${entries(n)} with a name that leads somewhere else or hides characters.`,
  },
  overlap: {
    code: 'ZIP-004',
    level: 'warning',
    text: (n) => `${entries(n)} overlapping other data in the archive.`,
  },
  'malformed-class': {
    code: 'CLASS-001',
    level: 'error',
    text: (n) => `${count(n, 'class file')} could not be read.`,
  },
  'unusual-class': {
    code: 'CLASS-002',
    level: 'warning',
    text: (n) => `${count(n, 'class file')} with an unusual structure.`,
  },
  'damaged-code': {
    code: 'CLASS-003',
    level: 'error',
    text: (n) => `${count(n, 'method')} could not be read.`,
  },
  'class-too-complex': {
    code: 'SCAN-001',
    level: 'error',
    text: (n) => `${count(n, 'class file')} not checked to the end: too many instructions.`,
  },
};

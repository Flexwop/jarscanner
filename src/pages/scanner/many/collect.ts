import { maxFiles } from './maxFiles';
import type { Selection } from './selection';

export interface PickedFile {
  file: File;
  folder: string;
}

export interface Picked {
  files: PickedFile[];
  others: number;
  unreadable: number;
  isCut: boolean;
}

// in case someone drops a whole drive
const maxSeen = 50_000;
// launchers disable a mod by appending `.disabled`
const scannedName = /\.(?:jar|zip|mrpack|litemod)(?:\.disabled)?$/i;

/** folders are filtered by name, picked files are not */
export async function collectFiles({ files, entries }: Selection): Promise<Picked> {
  const picked: Picked = { files: [], others: 0, unreadable: 0, isCut: false };
  if (entries.length > 0) await walk(entries, picked);
  else {
    for (const file of files) {
      // undefined in browsers without folder support
      const path = file.webkitRelativePath || '';
      add(picked, file, path.slice(0, path.lastIndexOf('/') + 1), path !== '');
    }
  }
  return { ...picked, files: withoutSharedFolder(picked.files) };
}

function withoutSharedFolder(files: PickedFile[]): PickedFile[] {
  const [first = ''] = files[0]?.folder.split('/') ?? [];
  const shared = `${first}/`;
  if (first === '' || !files.every(({ folder }) => folder.startsWith(shared))) return files;
  return files.map(({ file, folder }) => ({ file, folder: folder.slice(shared.length) }));
}

function add(picked: Picked, file: File, folder: string, isFromFolder: boolean): void {
  if (isFromFolder && !scannedName.test(file.name)) picked.others += 1;
  else if (picked.files.length >= maxFiles) picked.isCut = true;
  else picked.files.push({ file, folder });
}

async function walk(entries: readonly FileSystemEntry[], picked: Picked): Promise<void> {
  const queue = [...entries];
  for (const [index, entry] of queue.entries()) {
    if (picked.isCut) return;
    if (index >= maxSeen) {
      picked.isCut = true;
      return;
    }
    const folder = entry.fullPath.slice(1, entry.fullPath.lastIndexOf('/') + 1);
    try {
      if (isFolder(entry)) for (const inner of await readFolder(entry)) queue.push(inner);
      else if (isFile(entry)) {
        if (folder !== '' && !scannedName.test(entry.name)) picked.others += 1;
        else add(picked, await openFile(entry), folder, false);
      }
    } catch {
      picked.unreadable += 1;
    }
  }
}

const isFolder = (entry: FileSystemEntry): entry is FileSystemDirectoryEntry => entry.isDirectory;
const isFile = (entry: FileSystemEntry): entry is FileSystemFileEntry => entry.isFile;

const openFile = (entry: FileSystemFileEntry) =>
  new Promise<File>((resolve, reject) => entry.file(resolve, reject));

async function readFolder(folder: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = folder.createReader();
  const all: FileSystemEntry[] = [];
  while (all.length < maxSeen) {
    // max 100 per call, empty at the end
    const some = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (some.length === 0) break;
    all.push(...some);
  }
  return all;
}

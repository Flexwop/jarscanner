import { describe, expect, it } from 'vitest';
import { collectFiles } from './collect';
import { maxFiles } from './maxFiles';
import { droppedSelection, isSingleFile } from './selection';

const file = (name: string, folder?: string) => {
  const made = new File(['x'], name);
  if (folder !== undefined) {
    Object.defineProperty(made, 'webkitRelativePath', { value: `${folder}/${name}` });
  }
  return made;
};

type Tree = { [name: string]: Tree | 'file' | 'broken' };

// `readEntries` returns batches, like in browsers
function entry(name: string, tree: Tree | 'file' | 'broken', parent = ''): FileSystemEntry {
  const fullPath = `${parent}/${name}`;
  if (tree === 'file' || tree === 'broken') {
    const open = (done: (file: File) => void, fail: () => void) =>
      tree === 'file' ? done(file(name)) : fail();
    return { ...{ name, fullPath, isFile: true, isDirectory: false }, file: open } as never;
  }
  const createReader = () => {
    const inner = Object.entries(tree).map(([child, value]) => entry(child, value, fullPath));
    return { readEntries: (done: (some: FileSystemEntry[]) => void) => done(inner.splice(0, 2)) };
  };
  return { ...{ name, fullPath, isFile: false, isDirectory: true }, createReader } as never;
}

const names = ({ files }: Awaited<ReturnType<typeof collectFiles>>) =>
  files.map(({ file: { name }, folder }) => folder + name);

describe('collectFiles', () => {
  it('takes picked files whatever they are called', async () => {
    const picked = await collectFiles({ files: [file('a.jar'), file('b.txt')], entries: [] });
    expect(names(picked)).toEqual(['a.jar', 'b.txt']);
    expect(picked).toMatchObject({ others: 0, unreadable: 0, isCut: false });
  });

  it('takes only mods, plugins and packs of a chosen folder', async () => {
    const files = ['a.jar', 'b.JAR.disabled', 'c.mrpack', 'options.txt', 'jar'].map((name) =>
      file(name, 'mods/old'),
    );
    const picked = await collectFiles({ files, entries: [] });
    expect(names(picked)).toEqual(['old/a.jar', 'old/b.JAR.disabled', 'old/c.mrpack']);
    expect(picked.others).toBe(2);
  });

  it('goes through a dropped folder and counts what cannot be opened', async () => {
    const mods = { 'a.jar': 'file', 'x.txt': 'file', sub: { 'b.jar': 'file', 'c.jar': 'broken' } };
    const entries = [entry('mods', mods as Tree), entry('single.bin', 'file')];
    const picked = await collectFiles({ files: [], entries });
    expect(names(picked)).toEqual(['single.bin', 'mods/a.jar', 'mods/sub/b.jar']);
    expect(picked).toMatchObject({ others: 1, unreadable: 1 });
  });

  it('stops at the most files that are scanned at once', async () => {
    const files = Array.from({ length: maxFiles + 1 }, (_, i) => file(`${i}.jar`));
    const picked = await collectFiles({ files, entries: [] });
    expect(picked.files).toHaveLength(maxFiles);
    expect(picked.isCut).toBe(true);
  });
});

describe('droppedSelection', () => {
  const drop = (files: File[], entries: FileSystemEntry[]) =>
    droppedSelection({
      files,
      items: entries.map((dropped) => ({ webkitGetAsEntry: () => dropped })),
    } as never);

  it('tells one file from one folder', () => {
    expect(isSingleFile(drop([file('a.jar')], [entry('a.jar', 'file')]))).toBe(true);
    // folders are in `files` too, but can't be read there
    expect(isSingleFile(drop([file('mods')], [entry('mods', {})]))).toBe(false);
  });
});

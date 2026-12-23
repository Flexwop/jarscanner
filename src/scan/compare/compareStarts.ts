import type { IndexedEntry, JarIndex } from '../contents/jarIndex';
import { cutName } from '../extract/excerpt';
import { classAttributes } from '../graph/entryPoints';
import { parseManifest } from '../metadata/manifest';
import { manifestPattern } from '../scanJar';
import type { Difference, StartChange } from './protocol';

const servicePath = /(?:^|!\/)META-INF\/services\/[^/]+$/;
export const isServiceFile = (path: string) => servicePath.test(path);

const maxShown = 100;
const maxBytes = 1024 * 1024;

type Changed = { before: IndexedEntry | null; after: IndexedEntry | null };

export async function compareStarts(
  before: JarIndex,
  after: JarIndex,
  services: readonly Changed[],
): Promise<Pick<Difference, 'manifest' | 'starts'>> {
  const manifests = [await readManifest(before), await readManifest(after)] as const;
  const names = [...new Set(manifests.flatMap((attributes) => [...attributes.keys()]))];
  const manifest = names.flatMap((name) => {
    const [first, second] = manifests.map((attributes) => attributes.get(name) ?? null);
    if (first === second) return [];
    return [{ name: cutName(name), before: cut(first), after: cut(second) }];
  });
  const starts = manifest.flatMap(({ name, before: first, after: second }): StartChange[] => {
    if (!classAttributes.includes(name)) return [];
    return [...startsOf(name, second, 'added'), ...startsOf(name, first, 'removed')];
  });
  for (const service of services.slice(0, maxShown)) {
    const old = await readService(before, service.before);
    const now = await readService(after, service.after);
    const kind = cutName((service.after ?? service.before)?.path ?? '');
    for (const target of now) {
      if (!old.has(target)) starts.push({ change: 'added', kind, target });
    }
    for (const target of old) {
      if (!now.has(target)) starts.push({ change: 'removed', kind, target });
    }
  }
  return { manifest: manifest.slice(0, maxShown), starts: starts.slice(0, maxShown) };
}

const cut = (text: string | null | undefined) => (text == null ? null : cutName(text));

const startsOf = (kind: string, target: string | null, change: StartChange['change']) =>
  target === null ? [] : [{ change, kind, target }];

async function readText(index: JarIndex, entry: IndexedEntry | null | undefined): Promise<string> {
  const bytes = entry && (await index.read(entry));
  return bytes ? new TextDecoder().decode(bytes.subarray(0, maxBytes)) : '';
}

async function readManifest(index: JarIndex): Promise<Map<string, string>> {
  const entry = index.entries.find(
    ({ archive, path }) => archive === 0 && manifestPattern.test(path),
  );
  return parseManifest(await readText(index, entry));
}

// one class name per line, `#` starts a comment
async function readService(index: JarIndex, entry: IndexedEntry | null): Promise<Set<string>> {
  const lines = (await readText(index, entry)).split('\n', 1000);
  return new Set(
    lines.map((line) => cutName((line.split('#', 1)[0] ?? '').trim())).filter(Boolean),
  );
}

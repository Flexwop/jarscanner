import type { DeclaredMod } from './descriptor';
import { parseJson } from './json';
import { field, pairs, text } from './values';

/** https://support.modrinth.com/en/articles/8802351-modrinth-modpack-format-mrpack */
export function readMrpack(source: string): { mods: DeclaredMod[]; error: string | null } {
  const { value: root, error } = parseJson(source);
  const name = text(field(root, 'name'));
  if (name === null) return { mods: [], error: error ?? 'It has no name.' };
  const pack: DeclaredMod = {
    ...{ id: null, name, version: text(field(root, 'versionId')) },
    description: text(field(root, 'summary')),
    ...{ authors: [], entrypoints: [] },
    dependencies: pairs(field(root, 'dependencies')).map(([id, versions]) => ({
      ...{ relation: 'needs', id, versions: text(versions) },
    })),
  };
  return { mods: [pack], error: null };
}

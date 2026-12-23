import type { DeclaredMod, Dependency } from './descriptor';
import { parseJson } from './json';
import { field, list, pairs, text, texts, type Parsed } from './values';

// https://docs.fabricmc.net/develop/loader/fabric-mod-json
// and V1ModMetadataParser.java of Fabric Loader

const relations = ['depends', 'recommends', 'suggests', 'conflicts', 'breaks'];

export function readFabric(source: string): { mods: DeclaredMod[]; error: string | null } {
  const { value: root, error }: Parsed = parseJson(source);
  const id = text(field(root, 'id'));
  if (id === null) return { mods: [], error: error ?? 'It has no mod id.' };
  const mod: DeclaredMod = {
    id,
    name: text(field(root, 'name')),
    version: text(field(root, 'version')),
    description: text(field(root, 'description')),
    authors: list(field(root, 'authors')).flatMap(
      (author) => text(author) ?? text(field(author, 'name')) ?? [],
    ),
    entrypoints: pairs(field(root, 'entrypoints')).flatMap(([kind, targets]) =>
      readTargets(targets).map((target) => ({ kind, target })),
    ),
    dependencies: relations.flatMap((relation) =>
      pairs(field(root, relation)).map(([id, versions]): Dependency => ({
        relation,
        id,
        // any one of the ranges is enough
        versions: texts(versions).join(' or ') || null,
      })),
    ),
  };
  // the first format had other keys, still has to work for the entry points
  const old = field(root, 'schemaVersion') !== 1;
  return {
    mods: [mod],
    error: old ? 'schemaVersion is not 1, so entry points and dependencies may be missing.' : null,
  };
}

/** text or `{ adapter, value }` */
export function readTargets(value: unknown): string[] {
  return list(value).flatMap((target) => text(target) ?? text(field(target, 'value')) ?? []);
}

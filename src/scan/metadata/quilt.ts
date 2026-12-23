import type { DeclaredMod, Dependency } from './descriptor';
import { readTargets } from './fabric';
import { parseJson } from './json';
import { field, list, pairs, text, texts } from './values';

// Fields: Quilt RFC 0002,
// https://github.com/QuiltMC/rfcs/blob/main/specification/0002-quilt.mod.json.md

export function readQuilt(source: string): { mods: DeclaredMod[]; error: string | null } {
  const { value: root, error } = parseJson(source);
  const loader = field(root, 'quilt_loader');
  const id = text(field(loader, 'id'));
  if (id === null) return { mods: [], error: error ?? 'It has no mod id.' };
  const metadata = field(loader, 'metadata');
  const plugins = readTargets(field(loader, 'plugins'));
  const mod: DeclaredMod = {
    id,
    name: text(field(metadata, 'name')),
    version: text(field(loader, 'version')),
    description: text(field(metadata, 'description')),
    // Quilt only has contributors with roles
    authors: pairs(field(metadata, 'contributors')).map(([name, roles]) => {
      const known = texts(roles).join(', ');
      return known ? `${name} (${known})` : name;
    }),
    entrypoints: [
      ...pairs(field(loader, 'entrypoints')).flatMap(([kind, targets]) =>
        readTargets(targets).map((target) => ({ kind, target })),
      ),
      ...plugins.map((target) => ({ kind: 'plugins', target })),
    ],
    dependencies: ['depends', 'breaks'].flatMap((relation) =>
      // can be a list of alternatives
      list(field(loader, relation))
        .flatMap(list)
        .flatMap((entry) => readDependency(relation, entry)),
    ),
  };
  return { mods: [mod], error: null };
}

function readDependency(relation: string, entry: unknown): Dependency[] {
  const id = text(entry) ?? text(field(entry, 'id'));
  if (id === null) return [];
  const optional = field(entry, 'optional') === true;
  return [
    {
      relation: optional ? `${relation}, optional` : relation,
      id,
      versions: readVersions(field(entry, 'versions')),
    },
  ];
}

function readVersions(value: unknown): string | null {
  const all = field(value, 'all');
  const joined = all === undefined ? ' or ' : ' and ';
  // can be nested further, but mods only use one level
  const conditions = list(all ?? field(value, 'any') ?? value).map((item) => text(item) ?? '…');
  return conditions.join(joined) || null;
}

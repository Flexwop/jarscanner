import type { DeclaredMod, Dependency } from './descriptor';
import { parseJson } from './json';
import { field, list, text, texts } from './values';

// https://docs.papermc.io/velocity/dev/velocity-plugin-json, SerializedPluginDescription.java

export function readVelocity(source: string): { mods: DeclaredMod[]; error: string | null } {
  const { value: root, error } = parseJson(source);
  const id = text(field(root, 'id'));
  if (id === null) return { mods: [], error: error ?? 'It has no plugin id.' };
  const main = text(field(root, 'main'));
  const mod: DeclaredMod = {
    id,
    name: text(field(root, 'name')),
    version: text(field(root, 'version')),
    description: text(field(root, 'description')),
    authors: texts(field(root, 'authors')),
    entrypoints: main === null ? [] : [{ kind: 'main', target: main }],
    dependencies: list(field(root, 'dependencies')).flatMap((entry): Dependency[] => {
      const dependency = text(field(entry, 'id'));
      if (dependency === null) return [];
      const relation = field(entry, 'optional') === true ? 'optional' : 'required';
      return [{ relation, id: dependency, versions: null }];
    }),
  };
  return { mods: [mod], error: null };
}

import type { DeclaredMod } from './descriptor';
import { parseJson } from './json';
import { field, list, text, texts } from './values';

// https://docs.minecraftforge.net/en/1.12.x/gettingstarted/structuring/
// Forge also accepts an object with the list in `modList` (MetadataCollection.java).

export function readMcmodInfo(source: string): { mods: DeclaredMod[]; error: string | null } {
  const { value: root, error } = parseJson(source);
  const mods = list(field(root, 'modList') ?? root).map((mod): DeclaredMod => ({
    id: text(field(mod, 'modid')),
    name: text(field(mod, 'name')),
    version: text(field(mod, 'version')),
    description: text(field(mod, 'description')),
    authors: texts(field(mod, 'authorList')),
    // annotated with @Mod, not declared here
    entrypoints: [],
    dependencies: ['requiredMods', 'dependencies', 'dependants'].flatMap((relation) =>
      texts(field(mod, relation)).map((id) => ({ relation, id, versions: null })),
    ),
  }));
  return { mods, error };
}

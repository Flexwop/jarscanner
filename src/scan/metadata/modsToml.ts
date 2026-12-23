import { maxMods, type DeclaredMod, type Dependency, type Descriptor } from './descriptor';
import { parseToml } from './toml';
import { field, list, text } from './values';

// https://docs.minecraftforge.net/en/latest/gettingstarted/modfiles/
// https://docs.neoforged.net/docs/gettingstarted/modfiles (`type` instead of `mandatory`)
// Entry points are the @Mod classes, not declared here.

export function readModsToml(
  source: string,
  format: 'forge' | 'neoforge',
): { mods: DeclaredMod[]; error: string | null; otherLoader: boolean } {
  const { value: root, error } = parseToml(source);
  const relation = format === 'forge' ? forgeRelation : neoForgeRelation;
  // One more than we show, to notice the cut. Each mod searches the dependencies by id, a file
  // full of equal ids would take billions of steps.
  const listed = list(field(root, 'mods')).slice(0, maxMods + 1);
  const mods = listed.map((mod): DeclaredMod => {
    const id = text(field(mod, 'modId'));
    const authors = text(field(mod, 'authors'));
    return {
      id,
      name: text(field(mod, 'displayName')),
      version: text(field(mod, 'version')),
      description: text(field(mod, 'description')),
      authors: authors === null ? [] : [authors],
      entrypoints: [],
      dependencies: list(field(field(root, 'dependencies'), id ?? '')).flatMap(
        (entry): Dependency[] => {
          const dependency = text(field(entry, 'modId'));
          if (dependency === null) return [];
          const versions = text(field(entry, 'versionRange'));
          return [{ relation: relation(entry), id: dependency, versions }];
        },
      ),
    };
  });
  // `lowcodefml`: data files only, `kotlinforforge`: Kotlin
  const otherLoader = (text(field(root, 'modLoader')) ?? 'javafml') !== 'javafml';
  return { mods, error, otherLoader };
}

const forgeRelation = (entry: unknown) =>
  field(entry, 'mandatory') === 'false' ? 'optional' : 'required';

const neoForgeRelation = (entry: unknown) => text(field(entry, 'type')) ?? 'required';

/** `${file.jarVersion}` means the version from the manifest */
export function fillJarVersion(descriptor: Descriptor, version: string | null): Descriptor {
  const toml = descriptor.format === 'forge' || descriptor.format === 'neoforge';
  if (!toml || version === null) return descriptor;
  const mods = descriptor.mods.map((mod) => ({
    ...mod,
    version: mod.version?.replaceAll('${file.jarVersion}', () => version) ?? null,
  }));
  return { ...descriptor, mods };
}

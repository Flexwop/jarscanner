import type { Severity } from '../findings';
import type { Descriptor, DescriptorFormat } from '../metadata/descriptor';
import type { Match } from './match';

export interface JarContents {
  descriptors: readonly Descriptor[];
  // without `.class` and the path of nested archives
  classes: ReadonlySet<string>;
  // incl. nested jars
  hasModAnnotation: boolean;
}

// Forge entry points are annotated instead
const named: readonly DescriptorFormat[] = [
  ...(['fabric', 'quilt', 'bukkit', 'paper', 'bungee', 'velocity'] as const),
];

const hasCustomKeys: readonly DescriptorFormat[] = ['fabric', 'quilt'];
// Bundled by Fabric Loader since 0.15, so mods may name its classes
// (https://github.com/LlamaLad7/MixinExtras). Quilt mods are set up the same way.
const fromLoader = /^com\/llamalad7\/mixinextras\//;

// any other key is for another mod that may not be installed
const loaderKeys = [
  ...['main', 'client', 'server', 'preLaunch'],
  ...['init', 'client_init', 'server_init', 'pre_launch'],
];

/** META-002 */
export function matchEntrypoints({ descriptors, classes, hasModAnnotation }: JarContents): Match[] {
  return descriptors.flatMap(({ format, path, mods, otherLoader }) => {
    // NeoForge accepts a mod without one (FMLJavaModLanguageProvider.loadMod)
    if (format === 'forge') {
      if (otherLoader || hasModAnnotation || mods.length === 0) return [];
      return [match(path, 'No class has the @Mod annotation', 'low')];
    }
    if (!named.includes(format)) return [];
    const missing = mods
      .flatMap((mod) => mod.entrypoints)
      // names that were cut for display can't be looked up
      .filter(({ kind }) => !hasCustomKeys.includes(format) || loaderKeys.includes(kind))
      .filter(({ target }) => !target.endsWith('…') && !classes.has(className(target)))
      .filter(
        ({ target }) => !hasCustomKeys.includes(format) || !fromLoader.test(className(target)),
      );
    return missing.map(({ kind, target }) => match(path, `${kind}: ${target}`));
  });
}

// `com.example.Main::init`
const className = (target: string) => (target.split('::')[0] ?? '').replaceAll('.', '/');

function match(path: string, found: string, severity: Severity = 'medium'): Match {
  return {
    ...{ id: 'META-002', severity },
    evidence: { path, kind: 'metadata', found, method: null, offset: null, hiding: null },
  };
}

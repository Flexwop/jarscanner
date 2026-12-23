import { descriptorNames, shorten, type Descriptor, type DescriptorFormat } from './descriptor';
import { readFabric } from './fabric';
import { readMcmodInfo } from './mcmodInfo';
import { readModsToml } from './modsToml';
import { readMrpack } from './mrpack';
import { readPluginYml } from './pluginYml';
import { readQuilt } from './quilt';
import { readVelocity } from './velocity';

type Reader = (source: string) => Pick<Descriptor, 'mods' | 'error' | 'otherLoader'>;

const names = new Map(Object.entries(descriptorNames));

const readers: Record<DescriptorFormat, Reader> = {
  fabric: readFabric,
  quilt: readQuilt,
  forge: (source) => readModsToml(source, 'forge'),
  neoforge: (source) => readModsToml(source, 'neoforge'),
  'legacy-forge': readMcmodInfo,
  bukkit: (source) => readPluginYml(source, 'bukkit'),
  paper: (source) => readPluginYml(source, 'paper'),
  bungee: (source) => readPluginYml(source, 'bungee'),
  velocity: readVelocity,
  mrpack: readMrpack,
};

/** Java finds `plugin.yml/` as `plugin.yml` too */
export function descriptorFormat(path: string): DescriptorFormat | null {
  return names.get(path.replace(/\/$/, '')) ?? null;
}

/** damaged, encrypted or too large */
export function unreadDescriptor(
  path: string,
  format: DescriptorFormat,
  error = 'It could not be read from the archive.',
): Descriptor {
  return { format, path, mods: [], error, shortened: false };
}

export function readDescriptor(
  path: string,
  format: DescriptorFormat,
  bytes: Uint8Array,
): Descriptor {
  // invalid UTF-8 becomes U+FFFD, like in the loaders
  const { mods, error, otherLoader } = readers[format](new TextDecoder().decode(bytes));
  const described = mods.filter(
    (mod) => mod.id !== null || mod.name !== null || mod.entrypoints[0],
  );
  return {
    format,
    path,
    ...shorten(described),
    ...(otherLoader && { otherLoader }),
    error:
      error ?? (described.length === 0 ? 'It does not describe a mod, plugin or modpack.' : null),
  };
}

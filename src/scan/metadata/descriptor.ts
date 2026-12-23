export const descriptorFormats = [
  'fabric',
  'quilt',
  'forge',
  'neoforge',
  'legacy-forge',
  'bukkit',
  'paper',
  'bungee',
  'velocity',
  'mrpack',
] as const;

export type DescriptorFormat = (typeof descriptorFormats)[number];

/** case-sensitive */
export const descriptorNames = {
  'fabric.mod.json': 'fabric',
  'quilt.mod.json': 'quilt',
  'META-INF/mods.toml': 'forge',
  'META-INF/neoforge.mods.toml': 'neoforge',
  'mcmod.info': 'legacy-forge',
  'plugin.yml': 'bukkit',
  'paper-plugin.yml': 'paper',
  'bungee.yml': 'bungee',
  'velocity-plugin.json': 'velocity',
  'modrinth.index.json': 'mrpack',
} as const satisfies Record<string, DescriptorFormat>;

export interface Entrypoint {
  kind: string;
  // class name, `Class::member` is possible for Fabric and Quilt
  target: string;
}

export interface Dependency {
  // `depends`, `softdepend`, `optional`, ...
  relation: string;
  id: string;
  versions: string | null;
}

/** null: not declared */
export interface DeclaredMod {
  id: string | null;
  name: string | null;
  version: string | null;
  description: string | null;
  authors: string[];
  entrypoints: Entrypoint[];
  dependencies: Dependency[];
}

export interface Descriptor {
  format: DescriptorFormat;
  path: string;
  mods: DeclaredMod[];
  error: string | null;
  shortened: boolean;
  // Forge: loader for something other than Java classes
  otherLoader?: boolean;
}

export const maxMods = 50;
const maxItems = 100;
const maxText = 300;
const maxDescription = 2000;

/** limits what the page has to draw */
export function shorten(mods: DeclaredMod[]): Pick<Descriptor, 'mods' | 'shortened'> {
  let shortened = false;
  function text<T extends string | null>(value: T, max = maxText): T | string {
    if (value === null || value.length <= max) return value;
    shortened = true;
    return `${value.slice(0, max)}…`;
  }
  function items<T>(all: T[], max = maxItems): T[] {
    if (all.length > max) shortened = true;
    return all.slice(0, max);
  }
  const short = items(mods, maxMods).map((mod) => ({
    id: text(mod.id),
    name: text(mod.name),
    version: text(mod.version),
    description: text(mod.description, maxDescription),
    authors: items(mod.authors).map((author) => text(author)),
    entrypoints: items(mod.entrypoints).map(({ kind, target }) => ({
      kind: text(kind),
      target: text(target),
    })),
    dependencies: items(mod.dependencies).map(({ relation, id, versions }) => ({
      relation: text(relation),
      id: text(id),
      versions: text(versions),
    })),
  }));
  return { mods: short, shortened };
}

import type { DeclaredMod, Dependency } from './descriptor';
import { field, pairs, text, texts } from './values';
import { parseYaml } from './yaml';

type PluginFormat = 'bukkit' | 'paper' | 'bungee';

// bukkit: https://docs.papermc.io/paper/dev/plugin-yml, PluginDescriptionFile.java
// paper: https://docs.papermc.io/paper/dev/getting-started/paper-plugins, PaperPluginMeta.java
// bungee: PluginDescription.java, reads bungee.yml, else plugin.yml
// `libraries` are Maven coordinates the server downloads.
const formats: Record<PluginFormat, { classes: string[]; needs: string[] }> = {
  bukkit: {
    classes: ['main', 'paper-plugin-loader'],
    // the last two are BungeeCord's
    needs: ['depend', 'softdepend', 'loadbefore', 'libraries', 'depends', 'softDepends'],
  },
  paper: { classes: ['main', 'bootstrapper', 'loader'], needs: [] },
  bungee: { classes: ['main'], needs: ['depends', 'softDepends', 'libraries'] },
};

const common = ['name', 'version', 'description', 'author', 'authors', 'dependencies'];

export function readPluginYml(
  source: string,
  format: PluginFormat,
): { mods: DeclaredMod[]; error: string | null } {
  const { classes, needs } = formats[format];
  const { value: root, error } = parseYaml(source, [...common, ...classes, ...needs]);
  const name = text(field(root, 'name'));
  const main = text(field(root, 'main'));
  if (name === null && main === null) {
    return { mods: [], error: error ?? 'It has neither a name nor a main class.' };
  }
  const mod: DeclaredMod = {
    id: null,
    name,
    version: text(field(root, 'version')),
    description: text(field(root, 'description')),
    authors: [...texts(field(root, 'author')), ...texts(field(root, 'authors'))],
    entrypoints: classes.flatMap((kind) =>
      texts(field(root, kind)).map((target) => ({ kind, target })),
    ),
    dependencies:
      format === 'paper'
        ? paperDependencies(field(root, 'dependencies'))
        : needs.flatMap((relation) =>
            texts(field(root, relation)).map((id) => ({ relation, id, versions: null })),
          ),
  };
  return { mods: [mod], error };
}

// `dependencies: { bootstrap | server: { Name: { load, required, join-classpath } } }`
function paperDependencies(value: unknown): Dependency[] {
  return pairs(value).flatMap(([phase, plugins]) =>
    pairs(plugins).map(([id, options]) => {
      const optional = /^(?:false|no|off)$/i.test(text(field(options, 'required')) ?? '');
      return { relation: `${phase}, ${optional ? 'optional' : 'required'}`, id, versions: null };
    }),
  );
}

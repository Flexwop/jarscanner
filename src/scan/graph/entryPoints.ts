import type { Descriptor } from '../metadata/descriptor';
import type { GraphClass, GraphClasses } from './graphClasses';
import type { Resolver } from './resolve';

export const modAnnotation =
  /^L(?:net\/minecraftforge\/fml|cpw\/mods\/fml|net\/neoforged\/fml)\/common\/Mod;$/;

// Forge and NeoForge mods and event subscribers
// (https://docs.minecraftforge.net/en/latest/concepts/events/), mixins
// (https://wiki.fabricmc.net/tutorial:mixin_introduction) and plugins for other mods (@JeiPlugin)
const entryAnnotation =
  /^Lorg\/spongepowered\/asm\/mixin\/Mixin;$|EventBusSubscriber;$|(?:Plugin|Entrypoint)\w*;$/i;
// named in the mixin config, which we don't read
const mixinPlugin = 'org/spongepowered/asm/mixin/extensibility/IMixinConfigPlugin';

// loaders ask for these at startup, e.g. cpw.mods.modlauncher.api.ITransformationService
const loaderService =
  /(?:^|\/)META-INF\/services\/(?:cpw\.mods|net\.(?:minecraftforge|neoforged|fabricmc)|org\.(?:quiltmc|spongepowered))\./;

/** classes started by Java or old Forge */
export const classAttributes = [
  ...['main-class', 'premain-class', 'agent-class', 'launcher-agent-class'],
  ...['fmlcoreplugin', 'tweakclass', 'mixinconnector'],
];

export interface Roots {
  methods: number[];
  // Services alone don't count: a bundled database driver is one, and a program outside could
  // still start the code by name.
  saysStart: boolean;
}

export class EntryPoints {
  // `com/example/Main`, or `com/example/Main::init`
  readonly #names = new Set<string>();
  readonly #services = new Set<string>();
  // not all were read, more may be reachable
  incomplete = false;

  addDescriptor({ mods, error, shortened }: Descriptor): void {
    this.incomplete ||= shortened || (error !== null && mods.length === 0);
    for (const { target } of mods.flatMap((mod) => mod.entrypoints)) add(this.#names, target);
  }

  addManifest(attributes: ReadonlyMap<string, string>): void {
    for (const name of classAttributes) add(this.#names, attributes.get(name) ?? '');
  }

  // one class name per line, `#` starts a comment (ServiceLoader)
  addServices(path: string, source: string): void {
    const names = loaderService.test(path) ? this.#names : this.#services;
    for (const line of source.split('\n', maxServices)) add(names, line.split('#', 1)[0] ?? '');
  }

  // all methods of the class, the names differ by loader
  roots(graph: GraphClasses, resolver: Resolver): Roots {
    const roots: number[] = [];
    const start = (index: number) => {
      for (const at of resolver.line(index)) {
        for (const method of resolver.everyMethod(at)) roots.push(method);
      }
    };
    for (const [index, declared] of graph.classes.entries()) {
      if (isAnnotated(declared) || declared.parents.includes(mixinPlugin)) start(index);
    }
    const startAll = (names: ReadonlySet<string>) => {
      for (const name of names) {
        const [owner = '', member] = name.split('::');
        for (const index of resolver.classes(owner)) {
          if (member === undefined) start(index);
          else roots.push(...membersNamed(graph, resolver.everyMethod(index), member));
        }
      }
    };
    startAll(this.#names);
    const saysStart = roots.length > 0;
    startAll(this.#services);
    return { methods: roots, saysStart };
  }
}

function add(names: Set<string>, name: string): void {
  const trimmed = name.trim();
  if (trimmed) names.add(trimmed.replaceAll('.', '/'));
}

const maxServices = 1000;

const isAnnotated = ({ annotations }: GraphClass) =>
  annotations.some((type) => modAnnotation.test(type) || entryAnnotation.test(type));

function membersNamed(graph: GraphClasses, methods: number[], member: string): number[] {
  return methods.filter((method) => {
    const name = graph.name(method);
    return name.startsWith('<') || name.startsWith(`${member}(`);
  });
}

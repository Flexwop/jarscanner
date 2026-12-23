import { parseJson } from './json';
import { field, list, text } from './values';

// Fabric: https://docs.fabricmc.net/develop/loader/fabric-mod-json
// Quilt: https://github.com/QuiltMC/rfcs/blob/main/specification/0002-quilt.mod.json.md
// Forge, NeoForge: ContainedJarMetadataSerializer.java in https://github.com/neoforged/JarJar
const readers: Record<string, (root: unknown) => (string | null)[]> = {
  'fabric.mod.json': (root) => list(field(root, 'jars')).map((jar) => text(field(jar, 'file'))),
  'quilt.mod.json': (root) =>
    list(field(field(root, 'quilt_loader'), 'jars')).map(
      (jar) => text(jar) ?? text(field(jar, 'file')),
    ),
  'META-INF/jarjar/metadata.json': (root) =>
    list(field(root, 'jars')).map((jar) => text(field(jar, 'path'))),
};

export const listsJars = (name: string) => Object.hasOwn(readers, name.replace(/\/$/, ''));

export function declaredJars(name: string, source: string): string[] {
  const read = listsJars(name) ? readers[name.replace(/\/$/, '')] : undefined;
  if (!read) return [];
  return read(parseJson(source).value).flatMap((path) => path?.replace(/^\/+/, '') ?? []);
}

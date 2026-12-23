import type { ByteReader } from './byteReader';
import type { ConstantPool } from './constantPool';

interface PackageTargets {
  package: string;
  flags: number;
  // empty: every module
  to: string[];
}

export interface ModuleInfo {
  name: string;
  flags: number;
  version: string | null;
  requires: { name: string; flags: number; version: string | null }[];
  exports: PackageTargets[];
  opens: PackageTargets[];
  uses: string[];
  provides: { service: string; with: string[] }[];
}

/** JVMS 4.7.25 */
export function readModule(reader: ByteReader, pool: ConstantPool): ModuleInfo {
  const text = (index: number) => pool.utf8(index);
  const moduleName = () => pool.name(reader.u2(), 'Module');
  const className = () => pool.name(reader.u2());
  const packages = () =>
    reader.table(reader.u2(), 6, () => ({
      package: pool.name(reader.u2(), 'Package'),
      flags: reader.u2(),
      to: reader.table(reader.u2(), 2, moduleName),
    }));

  // property order matters, it is the order in the file
  return {
    name: moduleName(),
    flags: reader.u2(),
    version: pool.optional(reader.u2(), text),
    requires: reader.table(reader.u2(), 6, () => ({
      name: moduleName(),
      flags: reader.u2(),
      version: pool.optional(reader.u2(), text),
    })),
    exports: packages(),
    opens: packages(),
    uses: reader.table(reader.u2(), 2, className),
    provides: reader.table(reader.u2(), 4, () => ({
      service: className(),
      with: reader.table(reader.u2(), 2, className),
    })),
  };
}

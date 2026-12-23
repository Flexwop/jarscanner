import { parseDescriptor } from '../../scan/bytecode/descriptor';

const primitives: Record<string, string> = {
  ...{ B: 'byte', C: 'char', D: 'double', F: 'float' },
  ...{ I: 'int', J: 'long', S: 'short', Z: 'boolean' },
};

/** `run(Ljava/lang/String;[I)V` -> `run(String, int[])` */
export function methodName(method: string): string {
  const start = method.indexOf('(');
  const shape = start < 0 ? null : parseDescriptor(method.slice(start));
  if (!shape) return method;
  return `${method.slice(0, start)}(${shape.args.map(typeName).join(', ')})`;
}

/** `com/example/Main.run()V` -> `Main.run()` */
export function shortMethod(method: string): string {
  const start = method.indexOf('(');
  const name = start < 0 ? method : method.slice(0, start);
  return `${name.slice(name.lastIndexOf('/') + 1)}()`;
}

/** `[I` -> `int[]` */
export function typeName(type: string): string {
  const element = type.replace(/^\[+/, '');
  const name = primitives[element] ?? element.slice(1, -1).split('/').at(-1) ?? element;
  return name + '[]'.repeat(type.length - element.length);
}

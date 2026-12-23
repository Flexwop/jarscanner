export interface MethodShape {
  // e.g. `[B` or `Ljava/lang/String;`
  args: string[];
  returns: string;
}

/** JVMS 4.3.3 */
export function parseDescriptor(descriptor: string): MethodShape | null {
  const type = /(?:\[*(?:[BCDFIJSZ]|L[^;]*;))/y;
  if (!descriptor.startsWith('(')) return null;
  const args: string[] = [];
  let at = 1;
  while (descriptor[at] !== ')') {
    type.lastIndex = at;
    const arg = type.exec(descriptor)?.[0];
    // JVM limit
    if (arg === undefined || args.length > 255) return null;
    args.push(arg);
    at += arg.length;
  }
  return { args, returns: descriptor.slice(at + 1) };
}

/** long and double take two */
export function slots(type: string): number {
  if (type === 'V') return 0;
  return type === 'J' || type === 'D' ? 2 : 1;
}

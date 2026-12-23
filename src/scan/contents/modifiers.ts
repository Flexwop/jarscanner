// JVMS SE 26, tables 4.1-B, 4.5-A and 4.6-A
type Flags = readonly (readonly [flag: number, word: string])[];

const access: Flags = [
  [0x0001, 'public'],
  [0x0002, 'private'],
  [0x0004, 'protected'],
  [0x0008, 'static'],
  [0x0010, 'final'],
];
const fieldFlags: Flags = [
  ...access,
  [0x0040, 'volatile'],
  [0x0080, 'transient'],
  [0x1000, 'synthetic'],
];
const methodFlags: Flags = [
  ...access,
  [0x0020, 'synchronized'],
  [0x0100, 'native'],
  [0x0400, 'abstract'],
  [0x1000, 'synthetic'],
];

const words = (flags: number, names: Flags) =>
  names.flatMap(([flag, word]) => (flags & flag ? word : [])).join(' ');

export const fieldModifiers = (flags: number) => words(flags, fieldFlags);
export const methodModifiers = (flags: number) => words(flags, methodFlags);

export function classKind(flags: number): string {
  if (flags & 0x8000) return 'module';
  const isInterface = (flags & 0x0200) !== 0;
  const noun = flags & 0x2000 ? 'annotation' : isInterface ? 'interface' : 'class';
  const isEnum = (flags & 0x4000) !== 0;
  const modifiers = words(flags, [
    [0x0001, 'public'],
    [0x0010, 'final'],
    // implied for interfaces
    ...(isInterface ? [] : ([[0x0400, 'abstract']] as const)),
  ]);
  return `${modifiers} ${isEnum && !isInterface ? 'enum' : noun}`.trim();
}

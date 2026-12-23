import type { Attribute } from '../classfile/attributes';
import type { ClassFile, Member } from '../classfile/classFile';
import { comparableCode, type ComparableCode } from './comparableCode';
import type { ClassPart } from './protocol';
import { ConstantSymbols, type Rename, type Symbols } from './symbols';

export interface ComparableMember {
  name: string;
  descriptor: string;
  // `loose` leaves out the number of a lambda
  exact: number;
  loose: number;
  declared: number;
  code: ComparableCode | null;
}

export interface ComparableClass {
  parts: Record<ClassPart, number>;
  fields: ComparableMember[];
  methods: ComparableMember[];
}

// debug info, or derived from the code
const ignored = [
  ...['Code', 'SourceFile', 'BootstrapMethods', 'MethodParameters'],
  ...['SourceDebugExtension', 'LineNumberTable', 'LocalVariableTable'],
];

// depends on the Java version of the compiler
const nesting = ['InnerClasses', 'EnclosingMethod', 'NestHost', 'NestMembers'];

const nameOf = (attribute: Attribute) =>
  attribute.kind === 'other' || attribute.kind === 'malformed' ? attribute.name : attribute.kind;

/** two builds of the same source should come out equal */
export function comparableClass(
  classFile: ClassFile,
  symbols: Symbols,
  onProgress: () => void,
  rename: Rename = (name, descriptor) => symbols.member(symbols.loose(name), descriptor),
): ComparableClass {
  const { pool, attributes } = classFile;
  const bootstraps = attributes.flatMap((attribute) =>
    attribute.kind === 'BootstrapMethods' ? attribute.methods : [],
  );
  const constants = new ConstantSymbols(
    symbols,
    { name: classFile.name, pool, bootstraps },
    rename,
  );

  const describe = (attribute: Attribute): number => {
    if (attribute.kind === 'ConstantValue') return constants.of(attribute.constant);
    if (attribute.kind === 'EnclosingMethod') {
      const method = attribute.nameAndType === 0 ? 0 : constants.of(attribute.nameAndType);
      return symbols.of(`EnclosingMethod ${symbols.of(attribute.owner)} ${method}`);
    }
    if ('classes' in attribute) {
      const classes = attribute.classes.map((item) => symbols.ofParsed(item));
      return symbols.of(`${attribute.kind} ${classes.sort((a, b) => a - b).join(' ')}`);
    }
    return symbols.ofParsed(attribute);
  };
  // sorted, compilers differ in the order
  const describeAll = (list: readonly Attribute[], isWanted: (name: string) => boolean): number =>
    symbols.of(
      list
        .filter((attribute) => !ignored.includes(nameOf(attribute)) && isWanted(nameOf(attribute)))
        .map(describe)
        .sort((a, b) => a - b)
        .join(' '),
    );
  const all = () => true;
  const isAnnotation = (attribute: string) => attribute.includes('Annotations');
  const isNesting = (attribute: string) => nesting.includes(attribute);

  const describeMember = (member: Member): ComparableMember => {
    onProgress();
    const code = member.attributes.find((attribute) => attribute.kind === 'Code');
    const { name, descriptor } = member;
    return {
      ...{ name, descriptor, exact: symbols.member(symbols.of(name), descriptor) },
      loose: symbols.member(symbols.loose(name), descriptor),
      declared: symbols.of(`${member.flags} ${describeAll(member.attributes, all)}`),
      code: code ? comparableCode(code, constants, symbols) : null,
    };
  };

  return {
    parts: {
      version: symbols.ofParsed(classFile.version),
      kind: symbols.ofParsed(classFile.flags),
      parent: symbols.ofParsed(classFile.superName),
      interfaces: symbols.ofParsed(classFile.interfaces),
      annotations: describeAll(attributes, isAnnotation),
      nesting: describeAll(attributes, isNesting),
      attributes: describeAll(attributes, (name) => !isAnnotation(name) && !isNesting(name)),
    },
    fields: classFile.fields.map(describeMember),
    methods: classFile.methods.map(describeMember),
  };
}

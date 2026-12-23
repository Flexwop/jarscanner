import { i2, i4, instructionLength, op, switchStart, u1, u2 } from '../bytecode/instructions';
import type { MemberReference } from '../classfile/constantPool';
import type { ClassFile } from '../classfile/classFile';
import { excerpt } from '../extract/excerpt';
import type { CodeLine } from './protocol';

// 0x00 to 0xc9, JVMS SE 26, 6.5 and 7
const names = (
  'nop aconst_null iconst_m1 iconst_0 iconst_1 iconst_2 iconst_3 iconst_4 iconst_5 lconst_0 ' +
  'lconst_1 fconst_0 fconst_1 fconst_2 dconst_0 dconst_1 bipush sipush ldc ldc_w ldc2_w iload ' +
  'lload fload dload aload iload_0 iload_1 iload_2 iload_3 lload_0 lload_1 lload_2 lload_3 ' +
  'fload_0 fload_1 fload_2 fload_3 dload_0 dload_1 dload_2 dload_3 aload_0 aload_1 aload_2 ' +
  'aload_3 iaload laload faload daload aaload baload caload saload istore lstore fstore dstore ' +
  'astore istore_0 istore_1 istore_2 istore_3 lstore_0 lstore_1 lstore_2 lstore_3 fstore_0 ' +
  'fstore_1 fstore_2 fstore_3 dstore_0 dstore_1 dstore_2 dstore_3 astore_0 astore_1 astore_2 ' +
  'astore_3 iastore lastore fastore dastore aastore bastore castore sastore pop pop2 dup dup_x1 ' +
  'dup_x2 dup2 dup2_x1 dup2_x2 swap iadd ladd fadd dadd isub lsub fsub dsub imul lmul fmul dmul ' +
  'idiv ldiv fdiv ddiv irem lrem frem drem ineg lneg fneg dneg ishl lshl ishr lshr iushr lushr ' +
  'iand land ior lor ixor lxor iinc i2l i2f i2d l2i l2f l2d f2i f2l f2d d2i d2l d2f i2b i2c i2s ' +
  'lcmp fcmpl fcmpg dcmpl dcmpg ifeq ifne iflt ifge ifgt ifle if_icmpeq if_icmpne if_icmplt ' +
  'if_icmpge if_icmpgt if_icmple if_acmpeq if_acmpne goto jsr ret tableswitch lookupswitch ' +
  'ireturn lreturn freturn dreturn areturn return getstatic putstatic getfield putfield ' +
  'invokevirtual invokespecial invokestatic invokeinterface invokedynamic new newarray ' +
  'anewarray arraylength athrow checkcast instanceof monitorenter monitorexit wide ' +
  'multianewarray ifnull ifnonnull goto_w jsr_w'
).split(' ');

// JVMS table 6.5.newarray-A, starts at 4
const arrayTypes = ['boolean', 'char', 'float', 'double', 'byte', 'short', 'int', 'long'];
const maxOperands = 1000;
const maxCases = 50;
const maxArguments = 10;

type Constants = Pick<ClassFile, 'pool' | 'attributes'>;

/** like `javap -c`, but with the constants filled in */
export function describeInstruction(
  classFile: Constants,
  code: Uint8Array,
  offset: number,
): Omit<CodeLine, 'target'> {
  const opcode = u1(code, offset);
  const isWide = opcode === op.wide;
  const instruction = isWide
    ? `${names[u1(code, offset + 1)] ?? ''}_w`
    : (names[opcode] ?? String(opcode));
  const operands = isWide
    ? describeWide(code, offset)
    : describeOperands(classFile, code, offset, opcode);
  return { offset, instruction, operands: excerpt(operands, 0, maxOperands) };
}

export function calledMethods(
  { pool, attributes }: Constants,
  code: Uint8Array,
  offset: number,
): MemberReference[] {
  const opcode = u1(code, offset);
  if (opcode < op.invokevirtual || opcode > op.invokedynamic) return [];
  const index = u2(code, offset + 1);
  const constant = pool.at(index);
  let members = [pool.member(index)];
  if (constant?.tag === 'InvokeDynamic') {
    const bootstraps = attributes.find((attribute) => attribute.kind === 'BootstrapMethods');
    const bootstrap =
      bootstraps?.kind === 'BootstrapMethods' ? bootstraps.methods[constant.bootstrap] : undefined;
    const handles = bootstrap
      ? [...bootstrap.arguments.slice(0, maxArguments), bootstrap.handle]
      : [];
    members = handles.map((argument) => {
      const value = pool.at(argument);
      return value?.tag === 'MethodHandle' ? pool.member(value.reference) : null;
    });
  }
  return members.filter((member) => member !== null);
}

function describeWide(code: Uint8Array, at: number): string {
  const index = String(u2(code, at + 2));
  return u1(code, at + 1) === 0x84 ? `${index}, ${i2(code, at + 4)}` : index;
}

function describeOperands(
  classFile: Constants,
  code: Uint8Array,
  at: number,
  opcode: number,
): string {
  const constant = (index: number) => describeConstant(classFile, index);
  if (opcode === 0x10) return String((u1(code, at + 1) << 24) >> 24);
  if (opcode === 0x11) return String(i2(code, at + 1));
  if (opcode === op.ldc) return constant(u1(code, at + 1));
  if (opcode === op.ldcW || opcode === op.ldc2W) return constant(u2(code, at + 1));
  if (opcode === 0x84) return `${u1(code, at + 1)}, ${(u1(code, at + 2) << 24) >> 24}`;
  if (opcode === op.tableswitch || opcode === op.lookupswitch) return describeSwitch(code, at);
  if (opcode === 0xbc) return arrayTypes[u1(code, at + 1) - 4] ?? String(u1(code, at + 1));
  if (opcode === 0xc5) return `${constant(u2(code, at + 1))}, ${u1(code, at + 3)}`;
  if (opcode === 0xc8 || opcode === 0xc9) return String(at + i4(code, at + 1));
  switch (instructionLength(code, at)) {
    case 2:
      return String(u1(code, at + 1));
    case 3:
      // jumps
      return opcode < op.getstatic || opcode >= 0xc6
        ? String(at + i2(code, at + 1))
        : constant(u2(code, at + 1));
    case 5:
      return constant(u2(code, at + 1));
    default:
      return '';
  }
}

function describeSwitch(code: Uint8Array, at: number): string {
  const start = switchStart(at);
  const isTable = u1(code, at) === op.tableswitch;
  const first = i4(code, start + 4);
  const count = isTable ? i4(code, start + 8) - first + 1 : first;
  const cases = Array.from({ length: Math.min(count, maxCases) }, (_, i) =>
    isTable
      ? `${first + i}: ${at + i4(code, start + 12 + i * 4)}`
      : `${i4(code, start + 8 + i * 8)}: ${at + i4(code, start + 12 + i * 8)}`,
  );
  if (count > maxCases) cases.push(`${count - maxCases} more`);
  return [...cases, `default: ${at + i4(code, start)}`].join(', ');
}

function describeConstant(classFile: Constants, index: number, depth = 0): string {
  const { pool, attributes } = classFile;
  const constant = pool.at(index);
  switch (constant?.tag) {
    case 'String':
      return `String ${excerpt(pool.utf8(constant.value), 0, maxOperands)}`;
    case 'Integer':
      return `int ${constant.value}`;
    case 'Long':
      return `long ${constant.value}`;
    case 'Float':
      return `float ${constant.value}`;
    case 'Double':
      return `double ${constant.value}`;
    case 'Class':
      return `class ${pool.name(index)}`;
    case 'MethodType':
      return pool.utf8(constant.descriptor);
    case 'MethodHandle':
      return describeMember(pool.member(constant.reference));
    case 'Dynamic':
    case 'InvokeDynamic': {
      const name = describeMember(pool.member(index));
      const bootstraps = attributes.find(({ kind }) => kind === 'BootstrapMethods');
      const bootstrap =
        bootstraps?.kind === 'BootstrapMethods' ? bootstraps.methods[constant.bootstrap] : null;
      // its arguments can include itself
      if (!bootstrap || depth > 1) return name;
      const args = bootstrap.arguments
        .slice(0, maxArguments)
        .map((argument) => describeConstant(classFile, argument, depth + 1));
      const more = bootstrap.arguments.length > maxArguments ? ', …' : '';
      const handle = pool.at(bootstrap.handle);
      const chooser = handle?.tag === 'MethodHandle' ? pool.member(handle.reference) : null;
      return `${name}, chosen by ${chooser?.owner}.${chooser?.name}(${args.join(', ')}${more})`;
    }
    case undefined:
      return `constant ${index}, which does not exist`;
    default:
      return describeMember(pool.member(index));
  }
}

function describeMember(
  member: { owner: string; name: string; descriptor: string } | null,
): string {
  if (!member) return '';
  const owner = member.owner ? `${member.owner}.` : '';
  return `${owner}${member.name}:${member.descriptor}`;
}

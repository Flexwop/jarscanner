import { op, u2, walkCode } from '../bytecode/instructions';
import type { ClassFile } from '../classfile/classFile';
import { factOfCall } from './callRules';
import { baseSeverity } from './classRules';
import type { RuleId } from './catalogue';
import type { FactId, Match } from './match';

// ACC_BRIDGE and ACC_SYNTHETIC
const madeByCompiler = 0x1040;
// `_` and 32 hexadecimal digits
const fractureiserName = /^_[0-9a-f]{32}$/;
const serious: readonly (FactId | null)[] = [
  ...(['EXEC-001', 'NET-001', 'LOAD-002', 'NATIVE-001'] as const),
  ...(['url-loader', 'loads-plugin'] as const),
];

/** NATIVE-007, the package that JNIC adds */
export const matchNativeTool = (path: string, className: string): Match[] =>
  /^dev\/jnic\/(?:.*\/)?JNICLoader$/.test(className)
    ? [
        {
          ...{ id: 'NATIVE-007', severity: baseSeverity('NATIVE-007') },
          evidence: {
            ...{ path, kind: 'file', found: 'loader of the tool JNIC', method: null, offset: null },
            hiding: null,
          },
        },
      ]
    : [];

/** OBF-007 and OBF-008 */
export function matchMethods(path: string, { methods, pool }: ClassFile): Match[] {
  return methods.flatMap(({ name, descriptor, flags, attributes }): Match[] => {
    const at = (id: RuleId, found: string, offset: number | null, kind: 'method' | 'call') => ({
      ...{ id, severity: baseSeverity(id) },
      evidence: { path, kind, found, method: name + descriptor, offset, hiding: null },
    });
    const matches: Match[] = [];
    if (fractureiserName.test(name)) matches.push(at('OBF-008', name, null, 'method'));
    if ((flags & madeByCompiler) !== madeByCompiler) return matches;
    const code = attributes.find((attribute) => attribute.kind === 'Code');
    if (code?.kind !== 'Code') return matches;
    walkCode(code.code, (offset, opcode) => {
      if (matches.some(({ id }) => id === 'OBF-007')) return;
      if (opcode < op.invokevirtual || opcode > op.invokeinterface) return;
      const called = pool.member(u2(code.code, offset + 1));
      // a real one passes everything on to the method it stands for
      if (!called || called.name === name || !serious.includes(factOfCall(called))) return;
      const found = `${called.owner.replaceAll('/', '.')}.${called.name}`;
      matches.push(at('OBF-007', found, offset, 'call'));
    });
    return matches;
  });
}

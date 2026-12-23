import { op, u1, walkCode } from '../bytecode/instructions';
import type { ClassFile } from '../classfile/classFile';
import { baseSeverity } from './classRules';
import type { Match } from './match';

const managers = ['javax/net/ssl/X509TrustManager', 'javax/net/ssl/X509ExtendedTrustManager'];
const athrow = 0xbf;

/** NET-011: checkServerTrusted neither calls anything nor throws, so it accepts everything */
export function matchTrust(path: string, classFile: ClassFile): Match[] {
  const { superName, interfaces, methods } = classFile;
  if (![superName, ...interfaces].some((name) => name !== null && managers.includes(name))) {
    return [];
  }
  return methods.flatMap(({ name, descriptor, attributes }): Match[] => {
    if (name !== 'checkServerTrusted') return [];
    const code = attributes.find((attribute) => attribute.kind === 'Code');
    if (code?.kind !== 'Code') return [];
    let checks = false;
    walkCode(code.code, (at) => {
      const opcode = u1(code.code, at);
      checks ||= opcode === athrow || (opcode >= op.invokevirtual && opcode <= op.invokedynamic);
    });
    if (checks) return [];
    return [
      {
        ...{ id: 'NET-011', severity: baseSeverity('NET-011') },
        evidence: {
          ...{
            path,
            kind: 'method',
            found: 'accepts every certificate',
            method: name + descriptor,
          },
          ...{ offset: 0, hiding: null },
        },
      },
    ];
  });
}

import type { MemberItem } from '../../../scan/contents/protocol';
import { parseDescriptor } from '../../../scan/bytecode/descriptor';
import { methodName, typeName } from '../methodName';

/** `private static String d(String)` */
export function methodSignature({ modifiers, name, descriptor }: MemberItem): string {
  const returns = parseDescriptor(descriptor)?.returns ?? '';
  // constructors have no return type in source
  const type = name.startsWith('<') ? '' : returns === 'V' ? 'void' : typeName(returns);
  return [modifiers, type, methodName(name + descriptor)].filter(Boolean).join(' ');
}

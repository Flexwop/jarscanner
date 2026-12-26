import { op, u1, u2, walkCode } from '../bytecode/instructions';
import type { Code } from '../classfile/attributes';
import type { ClassFile } from '../classfile/classFile';
import type { ConstantPool, MemberReference } from '../classfile/constantPool';
import type { ClassFacts } from '../extract/classFacts';
import { excerpt } from '../extract/excerpt';
import type { FactId, Match } from './match';

// https://jd.papermc.io/paper/
const playerEvent =
  /^\(L(?:org\/bukkit\/event\/player\/(?:(?:Async)?PlayerChat|PlayerCommandPreprocess|Player(?:Join|Login|Quit|Move|Interact|DropItem|EditBook))Event|io\/papermc\/paper\/event\/player\/Async(?:Server)?ChatEvent);\)V$/;
// PluginMessageListener
const pluginMessage = '(Ljava/lang/String;Lorg/bukkit/entity/Player;[B)V';
const chatEvent = /Chat(?:Event);\)V$/;
const playerText = /(?:Chat|PlayerCommandPreprocess)Event;\)V$/;

interface Step {
  at: number;
  opcode: number;
  call: MemberReference | null;
  text: string | null;
}

/** BACK-001 to BACK-004 */
export function matchServer(path: string, classFile: ClassFile, facts: ClassFacts): Match[] {
  // rules out nearly every class
  if (!facts.references.some(({ owner }) => owner.startsWith('org/bukkit/'))) return [];
  return classFile.methods.flatMap(({ name, descriptor, attributes }): Match[] => {
    const code = attributes.find((attribute) => attribute.kind === 'Code');
    if (code?.kind !== 'Code') return [];
    const steps = readSteps(code, classFile.pool);
    const at = (id: FactId, { at: offset, call, text }: Step): Match => ({
      ...{ id, severity: 'info' },
      evidence: {
        ...{ path, kind: call ? 'call' : 'text', method: name + descriptor, offset, hiding: null },
        found: call ? `${call.owner.replaceAll('/', '.')}.${call.name}` : excerpt(text ?? ''),
      },
    });
    const matches: Match[] = [];
    const operator = givesOperator(steps);
    if (operator) matches.push(at('gives-operator', operator));
    const command = steps.find(({ call }) => call?.name === 'dispatchCommand');
    if (command && steps.some(({ call }) => call?.name === 'getConsoleSender')) {
      matches.push(at('console-command', command));
    }
    const first = steps[0];
    if (first && name === 'onPluginMessageReceived' && descriptor === pluginMessage) {
      const message = { ...at('plugin-message', first) };
      message.evidence = { ...message.evidence, kind: 'method', found: '' };
      matches.push(message);
    }
    if (!first || !playerEvent.test(descriptor)) return matches;
    const event = { ...at('player-event', first) };
    event.evidence = { ...event.evidence, kind: 'method', found: '' };
    matches.push(event);
    // player text can carry a hidden trigger straight into the console
    if (playerText.test(descriptor)) {
      const handler = { ...at('chat-handler', first) };
      handler.evidence = { ...handler.evidence, kind: 'method', found: '' };
      matches.push(handler);
    }
    const secret = comparedText(steps);
    if (secret) matches.push(at(chatEvent.test(descriptor) ? 'chat-secret' : 'fixed-name', secret));
    return matches;
  });
}

function readSteps({ code }: Code, pool: ConstantPool): Step[] {
  const steps: Step[] = [];
  walkCode(code, (at, opcode) => {
    const isCall = opcode >= op.invokevirtual && opcode <= op.invokeinterface;
    const constant =
      opcode === op.ldc
        ? pool.at(u1(code, at + 1))
        : opcode === op.ldcW
          ? pool.at(u2(code, at + 1))
          : undefined;
    steps.push({
      ...{ at, opcode },
      call: isCall ? pool.member(u2(code, at + 1)) : null,
      text: constant?.tag === 'String' ? pool.utf8(constant.value) : null,
    });
  });
  return steps;
}

const iconst1 = 0x04;

// `setOp(true)`. Plugins often do it for a moment and take it back in the same method.
function givesOperator(steps: readonly Step[]): Step | null {
  const calls = steps.filter(({ call }) => call?.name === 'setOp' && call.descriptor === '(Z)V');
  const [only] = calls;
  if (!only || calls.length > 1) return null;
  return steps[steps.indexOf(only) - 1]?.opcode === iconst1 ? only : null;
}

const compares = /^(?:equals|equalsIgnoreCase|startsWith|contains|areEqual)(?:\$default)?$/;
const ofTexts = /^(?:java\/lang\/String|kotlin\/(?:text\/StringsKt\w*|jvm\/internal\/Intrinsics))$/;
// calls between the text and the comparison, `"text".equals(event.getMessage())`
const reads = /^(?:getMessage|getName|getPlayer|getUniqueId|toString|message|originalMessage)$/;
const isNameOrSecret = (text: string) => text.length >= 3 && !/\s$/.test(text);

// text that a player's name or message is compared with
function comparedText(steps: readonly Step[]): Step | null {
  for (const [index, step] of steps.entries()) {
    if (step.text === null || !isNameOrSecret(step.text)) continue;
    for (const { call } of steps.slice(index + 1, index + 6)) {
      if (!call) continue;
      if (compares.test(call.name) && ofTexts.test(call.owner)) return step;
      if (call.owner === 'java/util/UUID' && call.name === 'fromString') return step;
      if (!reads.test(call.name)) break;
    }
  }
  return null;
}

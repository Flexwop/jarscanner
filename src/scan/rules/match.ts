import type { Evidence, Severity } from '../findings';
import type { CallFact } from './callRules';
import type { RuleId } from './catalogue';

/** rules, and facts that only count as part of a combined finding */
export type FactId =
  | RuleId
  | CallFact
  // NET-001 without methods that read their own jar
  | 'connects'
  | 'opens-socket'
  | 'program-name'
  | 'jar-name'
  // `javaw.exe`
  | 'java-program'
  // LOAD-002 from bytes, without URLClassLoader
  | 'defines'
  // archive in memory
  | 'memory-archive'
  // CRED-001 in a class that doesn't sign in with it
  | 'takes-token'
  // not a well-known library repository
  | 'web-address'
  // or a pattern that finds one
  | 'wallet-address'
  // command that gives money or rights to a named player
  | 'gives-away'
  // where a launcher keeps mods or instances
  | 'launcher-folder'
  // see spreadRules.ts
  | 'writes-into-walk'
  // see serverRules.ts
  | 'player-event'
  // chat message or typed command
  | 'chat-handler'
  | 'gives-operator'
  | 'console-command'
  | 'chat-secret'
  | 'fixed-name'
  // sent by the game of a player, not only by a proxy
  | 'plugin-message'
  // hidden address, program or class name
  | 'hidden-name';

export interface Match {
  id: FactId;
  // before the context is taken into account
  severity: Severity;
  evidence: Evidence;
}

/** `com/example/A$1.class` -> `com/example/A.class` */
export function classUnit(path: string): string {
  return path.replace(/\$[^/]*\.class$/, '.class');
}

export function folderOf(path: string): string {
  return path.slice(0, path.lastIndexOf('/') + 1);
}

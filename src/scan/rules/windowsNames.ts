import type { Severity } from '../findings';

interface WindowsNames {
  id:
    | 'EXEC-013'
    | 'EXEC-024'
    | 'CRED-018'
    | 'CRED-019'
    | 'CRED-035'
    | 'PERSIST-018'
    | 'DEF-013'
    | 'DEF-025';
  names: readonly string[];
  // if weaker than the rule itself
  severity?: Severity;
}

/** functions of Windows that tell enough alone, as a call or as a text */
export const windowsNames: readonly WindowsNames[] = [
  {
    id: 'EXEC-013',
    names: [
      ...['NtUnmapViewOfSection', 'ZwUnmapViewOfSection', 'SetThreadContext'],
      ...['NtQueueApcThread', 'QueueUserAPC'],
    ],
  },
  { id: 'EXEC-024', names: ['BlockInput', 'LockWorkStation'] },
  { id: 'CRED-018', names: ['VaultGetItem', 'VaultEnumerateItems'] },
  { id: 'CRED-019', names: ['MiniDumpWriteDump'], severity: 'medium' },
  { id: 'CRED-035', names: ['CredUIPromptForWindowsCredentials'], severity: 'medium' },
  { id: 'PERSIST-018', names: ['RtlSetProcessIsCritical'] },
  { id: 'DEF-013', names: ['AmsiScanBuffer', 'EtwEventWrite'] },
  { id: 'DEF-025', names: ['NtLoadDriver', 'ZwLoadDriver'] },
];

/** only together in one class */
export const windowsPairs: readonly {
  id: 'EXEC-012' | 'SPY-011' | 'SPY-012';
  names: readonly RegExp[];
}[] = [
  { id: 'EXEC-012', names: [/^VirtualAlloc$/, /^(?:CreateThread|VirtualProtect)$/] },
  { id: 'SPY-011', names: [/^GetForegroundWindow$/, /^GetWindowText[AW]?$/] },
  { id: 'SPY-012', names: [/^BitBlt$/, /^(?:GetDIBits|CreateCompatibleBitmap)$/] },
];

const byName = new Map(windowsNames.flatMap((entry) => entry.names.map((name) => [name, entry])));

/** `CredUIPromptForWindowsCredentialsW` too */
export const findWindowsName = (name: string): WindowsNames | undefined =>
  byName.get(name) ?? byName.get(name.replace(/[AW]$/, ''));

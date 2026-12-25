import { isBareAddress } from '../rules/publicAddress';

const kinds: readonly (readonly [RegExp, string])[] = [
  [/discord(?:app)?\.com\/api\/(?:v\d{1,2}\/)?webhooks\//i, 'Discord webhook'],
  [/api\.telegram\.org\/bot/i, 'Telegram bot'],
  [
    /\b(?:pastebin\.com|rentry\.(?:co|org)|hastebin\.com|paste\.ee|dpaste\.(?:com|org))\//i,
    'Paste site',
  ],
  [/\b(?:gofile\.io|catbox\.moe|0x0\.st)\b/i, 'Free file host'],
  [/^stratum\+/i, 'Mining pool'],
  [/\/\/\d{1,3}(?:\.\d{1,3}){3}(?![\w.])/, 'IP address'],
];

/** A label for addresses of a kind that stealers use, or null. */
export function addressKind(address: string): string | null {
  if (isBareAddress(address)) return 'IP address';
  return kinds.find(([pattern]) => pattern.test(address))?.[1] ?? null;
}

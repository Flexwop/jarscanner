// In memory unless the visitor wants to keep it. Storage can throw, e.g. in private windows.
const name = 'virustotal-key';
let inMemory = '';

export interface KnownKey {
  key: string;
  isRemembered: boolean;
}

export function knownKey(): KnownKey {
  try {
    const stored = localStorage.getItem(name);
    if (stored) return { key: stored, isRemembered: true };
  } catch {
    // no storage, the key in memory is all there is
  }
  return { key: inMemory, isRemembered: false };
}

/** false if it couldn't be saved */
export function keepKey({ key, isRemembered }: KnownKey): boolean {
  inMemory = key;
  try {
    if (isRemembered) localStorage.setItem(name, key);
    else localStorage.removeItem(name);
    return true;
  } catch {
    return !isRemembered;
  }
}

export const forgetKey = () => void keepKey({ key: '', isRemembered: false });

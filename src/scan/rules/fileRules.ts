import type { Severity } from '../findings';
import type { FileType } from '../extract/fileType';
import { baseSeverity } from './classRules';
import type { RuleId } from './catalogue';
import type { Match } from './match';

const names: Record<FileType, string> = {
  windows: 'Windows program or library',
  linux: 'Linux program or library',
  macos: 'macOS program or library',
  class: 'Java class file',
  zip: 'ZIP archive',
  script: 'script',
};

// nobody expects code in these
const mediaName =
  /\.(?:png|jpe?g|gif|bmp|ico|webp|svg|ogg|wav|mp3|flac|ttf|otf|txt|md|json5?|mcmeta|lang|properties|ya?ml|toml|cfg|conf|ini|xml|html|css|csv|mcfunction|snbt)\/?$/i;
// some libraries call their Windows build .so too
const libraryName = /\.(?:dll|so|dylib|jnilib)\/?$/i;
// kotlinx.coroutines
const coroutinesProbe = /(?:^|\/)DebugProbesKt\.bin$/;
const windowsScript = /\.(?:ps1|vbs|vbe|wsf|hta|scr|lnk)\/?$/i;
const otherScript = /\.(?:bat|cmd|sh|command)\/?$/i;

const archiveOf = (path: string) => path.slice(0, path.lastIndexOf('!/') + 1);

/** NATIVE-005 */
export function matchPacked(paths: readonly string[], matches: readonly Match[]): Match[] {
  const loading = new Set(
    matches.filter(({ id }) => id === 'NATIVE-001').map(({ evidence }) => archiveOf(evidence.path)),
  );
  return paths
    .filter((path) => loading.has(archiveOf(path)))
    .map((path) => ({
      ...{ id: 'NATIVE-005', severity: baseSeverity('NATIVE-005') },
      evidence: {
        ...{ path, kind: 'file', found: 'data that is compressed or encrypted' },
        ...{ method: null, offset: null, hiding: null },
      },
    }));
}

// imported functions, or looked up by name
// https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#the-idata-section
const tellingImports: readonly [pattern: RegExp, what: string][] = [
  [/(?<!\w)CryptUnprotectData\0/, 'CryptUnprotectData, which decrypts saved passwords'],
  [/(?<!\w)Cred(?:Enumerate|Read)[AW]\0/, 'CredRead, which reads the sign-ins that Windows keeps'],
  [/(?<!\w)SetWindowsHookEx[AW]\0/, 'SetWindowsHookEx, which sees every key'],
  [/(?<!\w)URLDownloadToFile[AW]\0/, 'URLDownloadToFile, which downloads a file'],
];

/** NATIVE-006 */
export function matchWindowsProgram(path: string, bytes: Uint8Array): Match[] {
  // one character per byte
  const content = new TextDecoder('latin1').decode(bytes);
  return tellingImports
    .filter(([pattern]) => pattern.test(content))
    .map(([, found]) => ({
      ...{ id: 'NATIVE-006', severity: baseSeverity('NATIVE-006') },
      evidence: { path, kind: 'file', found, method: null, offset: null, hiding: null },
    }));
}

// https://docs.oracle.com/en/java/javase/25/docs/specs/serialization/protocol.html
export function matchStoredKey(path: string, bytes: Uint8Array): Match[] {
  if (bytes[0] !== 0xac || bytes[1] !== 0xed) return [];
  const content = new TextDecoder('latin1').decode(bytes);
  if (!content.includes('java.security.KeyRep') || !content.includes('PRIVATE')) return [];
  const found = 'a private key, stored as a Java object';
  return [
    {
      ...{ id: 'FILE-006', severity: baseSeverity('FILE-006') },
      evidence: { path, kind: 'file', found, method: null, offset: null, hiding: null },
    },
  ];
}

export function matchFile(path: string, type: FileType | null): Match[] {
  const matches: Match[] = [];
  const add = (id: RuleId, found: string, severity: Severity = baseSeverity(id)) =>
    matches.push({
      ...{ id, severity },
      evidence: { path, kind: 'file', found, method: null, offset: null, hiding: null },
    });

  // a script template may be a .txt
  const isTemplate = type === 'script' && /\.(?:txt|md)\/?$/i.test(path);
  if (type !== null && mediaName.test(path) && !isTemplate) add('FILE-002', names[type]);
  if (type === 'windows') {
    add('NATIVE-003', names.windows, libraryName.test(path) ? 'low' : undefined);
  }
  if (type === 'linux' || type === 'macos') add('NATIVE-004', names[type]);
  if (type === 'class' && !/\.class\/?$/.test(path)) {
    add('FILE-003', names.class, coroutinesProbe.test(path) ? 'low' : undefined);
  }
  if (windowsScript.test(path)) add('FILE-001', 'script or shortcut for Windows', 'high');
  else if (otherScript.test(path)) add('FILE-001', 'script');
  if (/\.py[wcd]?\/?$/i.test(path)) add('FILE-007', 'Python code');
  return matches;
}

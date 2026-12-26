import type { MemberReference } from '../classfile/constantPool';
import { commandSenders, sessionTokens } from './gameNames';

/** upper case: rule ids. The rest only counts together with something else, see chains.ts. */
export type CallFact =
  | 'EXEC-001'
  | 'EXEC-003'
  | 'LOAD-002'
  | 'NET-001'
  | 'NET-002'
  | 'NATIVE-001'
  | 'CRED-001'
  | 'SPY-001'
  | 'SPY-002'
  | 'SPY-004'
  | 'SPY-003'
  | 'SPY-006'
  | 'SPY-007'
  | 'SPY-009'
  | 'CRED-008'
  | 'sets-clipboard'
  | 'loads-plugin'
  | 'reads-objects'
  // network data from the other side
  | 'reads-packet'
  | 'url-loader'
  | 'opens-archive'
  | 'reads-memory'
  | 'walks'
  | 'reads-archive'
  | 'writes-archive'
  // path of its own jar
  | 'own-jar'
  | 'LOAD-007'
  | 'sends-command'
  | 'reads-pixels'
  // script engines
  | 'runs-script'
  | 'silences-log'
  | 'uses-cipher'
  | 'encrypts'
  | 'EXEC-014'
  // writes into a program that it started
  | 'feeds-process'
  | 'writes';

// `owner.name`, or `owner.*`
const calls: Record<string, CallFact> = {
  'java/lang/Runtime.exec': 'EXEC-001',
  'java/lang/ProcessBuilder.start': 'EXEC-001',
  'java/lang/ProcessBuilder.startPipeline': 'EXEC-001',

  'java/lang/Process.getOutputStream': 'feeds-process',

  'java/awt/Desktop.open': 'EXEC-003',
  'java/awt/Desktop.edit': 'EXEC-003',
  'java/awt/Desktop.browse': 'EXEC-003',

  'java/net/ServerSocket.<init>': 'NET-002',
  'java/nio/channels/ServerSocketChannel.open': 'NET-002',
  'com/sun/net/httpserver/HttpServer.create': 'NET-002',

  ...Object.fromEntries(sessionTokens.map((name) => [name, 'CRED-001' as const])),
  ...Object.fromEntries(commandSenders.map((name) => [name, 'sends-command' as const])),

  'java/awt/datatransfer/Clipboard.getContents': 'SPY-001',
  'java/awt/datatransfer/Clipboard.getData': 'SPY-001',
  'java/awt/datatransfer/Clipboard.setContents': 'sets-clipboard',
  'java/awt/Robot.createScreenCapture': 'SPY-002',
  'java/awt/Robot.createMultiResolutionScreenCapture': 'SPY-002',
  'java/awt/Robot.keyPress': 'SPY-007',
  'java/awt/Robot.mousePress': 'SPY-007',
  'java/awt/Robot.mouseMove': 'SPY-007',
  'java/lang/ProcessHandle.allProcesses': 'SPY-004',

  'org/jnativehook/GlobalScreen.registerNativeHook': 'SPY-003',
  'com/github/kwhat/jnativehook/GlobalScreen.registerNativeHook': 'SPY-003',
  // kristian/system-hook
  'lc/kra/system/keyboard/GlobalKeyboardHook.<init>': 'SPY-003',
  'com/github/sarxos/webcam/Webcam.getDefault': 'SPY-006',
  'com/github/sarxos/webcam/Webcam.getWebcams': 'SPY-006',
  'org/opencv/videoio/VideoCapture.<init>': 'SPY-006',
  'org/bytedeco/javacv/OpenCVFrameGrabber.<init>': 'SPY-006',

  'javax/sound/sampled/TargetDataLine.open': 'SPY-009',
  'javax/sound/sampled/TargetDataLine.read': 'SPY-009',
  'javax/sound/sampled/AudioSystem.getTargetDataLine': 'SPY-009',

  'javax/script/ScriptEngine.eval': 'runs-script',
  'groovy/lang/GroovyShell.evaluate': 'runs-script',
  'groovy/lang/GroovyShell.parse': 'runs-script',
  'org/mozilla/javascript/Context.evaluateString': 'runs-script',
  'org/mozilla/javascript/Context.evaluateReader': 'runs-script',

  'java/util/logging/Logger.setUseParentHandlers': 'silences-log',

  'javax/crypto/Cipher.doFinal': 'uses-cipher',
  'javax/crypto/CipherInputStream.<init>': 'uses-cipher',
  'javax/crypto/CipherOutputStream.<init>': 'encrypts',

  'javax/tools/ToolProvider.getSystemJavaCompiler': 'EXEC-014',

  'org/bukkit/plugin/PluginManager.loadPlugin': 'loads-plugin',
  'org/bukkit/plugin/PluginLoader.loadPlugin': 'loads-plugin',

  'java/io/ObjectInputStream.readObject': 'reads-objects',
  'java/io/ObjectInputStream.readUnshared': 'reads-objects',

  'java/lang/invoke/MethodHandles$Lookup.defineClass': 'LOAD-002',
  'java/lang/invoke/MethodHandles$Lookup.defineHiddenClass': 'LOAD-002',
  'java/lang/invoke/MethodHandles$Lookup.defineHiddenClassWithClassData': 'LOAD-002',
  'sun/misc/Unsafe.defineClass': 'LOAD-002',
  'sun/misc/Unsafe.defineAnonymousClass': 'LOAD-002',
  'jdk/internal/misc/Unsafe.defineClass': 'LOAD-002',

  'com/sun/tools/attach/VirtualMachine.loadAgent': 'LOAD-007',
  'com/sun/tools/attach/VirtualMachine.loadAgentLibrary': 'LOAD-007',
  'com/sun/tools/attach/VirtualMachine.loadAgentPath': 'LOAD-007',
  'java/security/CodeSource.getLocation': 'own-jar',

  'java/util/jar/JarInputStream.<init>': 'opens-archive',
  'java/util/zip/ZipInputStream.<init>': 'opens-archive',
  'java/io/ByteArrayInputStream.<init>': 'reads-memory',

  'java/io/File.listFiles': 'walks',
  'java/nio/file/Files.walk': 'walks',
  'java/nio/file/Files.walkFileTree': 'walks',
  'java/nio/file/Files.find': 'walks',
  'java/nio/file/Files.newDirectoryStream': 'walks',
  'java/util/jar/JarFile.<init>': 'reads-archive',
  'java/util/zip/ZipFile.<init>': 'reads-archive',
  'java/util/jar/JarOutputStream.<init>': 'writes-archive',
  'java/util/zip/ZipOutputStream.<init>': 'writes-archive',
  'java/awt/image/BufferedImage.getRGB': 'reads-pixels',
  'java/awt/image/BufferedImage.getRaster': 'reads-pixels',
  'java/awt/image/BufferedImage.getData': 'reads-pixels',

  'java/net/URLClassLoader.<init>': 'url-loader',
  'java/net/URLClassLoader.newInstance': 'url-loader',

  'java/net/URL.openConnection': 'NET-001',
  'java/net/URL.openStream': 'NET-001',
  'java/net/URL.getContent': 'NET-001',
  'java/net/http/HttpClient.send': 'NET-001',
  'java/net/http/HttpClient.sendAsync': 'NET-001',
  'java/net/Socket.<init>': 'NET-001',
  'java/net/Socket.connect': 'NET-001',
  'java/net/DatagramSocket.<init>': 'NET-001',
  'java/nio/channels/SocketChannel.open': 'NET-001',
  'javax/net/ssl/SSLSocketFactory.createSocket': 'NET-001',
  'javax/net/SocketFactory.createSocket': 'NET-001',

  'java/lang/System.load': 'NATIVE-001',
  'java/lang/System.loadLibrary': 'NATIVE-001',
  'java/lang/Runtime.load': 'NATIVE-001',
  'java/lang/Runtime.loadLibrary': 'NATIVE-001',

  'java/io/FileOutputStream.<init>': 'writes',
  'java/io/RandomAccessFile.<init>': 'writes',
  'java/nio/file/Files.copy': 'writes',
  'java/nio/file/Files.write': 'writes',
  'java/nio/file/Files.newOutputStream': 'writes',
  'java/nio/file/Files.newByteChannel': 'writes',
  'java/nio/channels/FileChannel.open': 'writes',
  'java/net/http/HttpResponse$BodyHandlers.ofFile': 'writes',
};
const known = new Map(Object.entries(calls));

// Loaders call these on themselves, so the owner is their own class. Match by parameters.
const defineClass =
  /^\((?:Ljava\/lang\/String;)?(?:\[BII|Ljava\/nio\/ByteBuffer;)(?:Ljava\/security\/(?:ProtectionDomain|CodeSource);)?\)Ljava\/lang\/Class;$/;

// Windows API. The Java interface can have any name, the functions can't.
const windowsFunctions: Record<string, CallFact> = {
  SetWindowsHookEx: 'SPY-003',
  GetAsyncKeyState: 'SPY-003',
  CryptUnprotectData: 'CRED-008',
  cryptUnprotectData: 'CRED-008',
  CredEnumerate: 'CRED-008',
};
const windowsFunction = new RegExp(`^(${Object.keys(windowsFunctions).join('|')})[AW]?$`);
// Netty's, and the game's wrapper
const packet =
  /^io\/netty\/buffer\/ByteBuf(?:InputStream)?$|^net\/minecraft\/(?:network\/(?:PacketBuffer|FriendlyByteBuf)|class_2540)$/;

export function factOfCall({ owner, name, descriptor }: MemberReference): CallFact | null {
  const [, windows = ''] = windowsFunction.exec(name) ?? [];
  if (windows) return windowsFunctions[windows] ?? null;
  if (packet.test(owner) && /^(?:<init>|read|get|array)/.test(name)) return 'reads-packet';
  if (name === 'defineClass' && defineClass.test(descriptor)) return 'LOAD-002';
  return known.get(`${owner}.${name}`) ?? null;
}

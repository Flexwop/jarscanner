import type { Indicator } from '../indicator';
import {
  attack,
  bombay,
  blurry,
  fractureiser,
  javadoc,
  silentnet,
  stargazers,
  weedhack,
  zelix,
  mythStealer,
  jrat,
} from './sources';

export const codeIndicators = [
  {
    id: 'EXEC-001',
    severity: 'low',
    title: 'Starts other programs',
    looksFor:
      'Calls to Runtime.exec, ProcessBuilder.start or ProcessBuilder.startPipeline, or one of these class names as a hidden text.',
    why: 'A program started this way runs outside the game with all rights of your user account. Attacks use it to run what they downloaded.',
    legitimateUses:
      'Opening a folder or a link in the file manager or browser, restarting a server with its start script, asking the system for hardware details, running tools such as git or ffmpeg.',
    evidence: ['call', 'text'],
    sources: [
      javadoc('java.base/java/lang/Runtime'),
      javadoc('java.base/java/lang/ProcessBuilder'),
      stargazers,
      weedhack,
    ],
  },
  {
    id: 'EXEC-002',
    severity: 'low',
    title: 'Names a command shell or script host',
    looksFor:
      'The names cmd, powershell, /bin/sh, sh -c and osascript. Medium: wscript, cscript, mshta, regsvr32, cmstp, rundll32 (except for opening a link), and PowerShell options that hide the window, run encoded text, skip its script policy, ask for administrator rights or run downloaded text.',
    why: 'These programs come with the system and run any command given to them. Attacks use them to install themselves without a file that looks suspicious.',
    legitimateUses:
      'Reading hardware details, finding folders of the user, restarting a server, showing a notification on macOS. Small libraries that do this are part of many mods.',
    evidence: ['text'],
    sources: [weedhack, attack('T1059', 'Command and Scripting Interpreter')],
  },
  {
    id: 'EXEC-004',
    added: '2026-12-24',
    severity: 'medium',
    title: 'Has a command that downloads a script and runs it',
    looksFor:
      'A text in which irm, iwr, Invoke-RestMethod, Invoke-WebRequest, curl or wget is piped into iex, Invoke-Expression or a shell, or in which iex runs what is downloaded.',
    why: 'What runs is not in the file and can be changed at any time. A mod that starts programs and has this command is High (CHAIN-008).',
    legitimateUses:
      'A message that tells an administrator which command installs a tool. The mod only shows it.',
    evidence: ['text'],
    sources: [bombay, attack('T1059.001', 'PowerShell')],
  },
  {
    id: 'EXEC-005',
    added: '2026-12-24',
    severity: 'medium',
    title: 'Closes your browser or Discord',
    looksFor: 'A taskkill command for Chrome, Edge, Firefox, Brave, Opera or Discord.',
    why: 'A running browser locks its files. Stealers close it first and then copy them.',
    legitimateUses: 'Hardly any. A mod has no reason to close other programs.',
    evidence: ['text'],
    sources: [attack('T1539', 'Steal Web Session Cookie')],
  },
  {
    id: 'EXEC-006',
    added: '2026-12-24',
    severity: 'medium',
    title: 'Turns off or restarts the computer',
    looksFor: 'A shutdown command with a time, for Windows or Linux.',
    why: 'It stops everything on the computer, not only the game.',
    legitimateUses: 'Server plugins that restart the machine on a schedule.',
    evidence: ['text'],
    sources: [attack('T1529', 'System Shutdown/Reboot')],
  },
  {
    id: 'EXEC-007',
    added: '2026-12-25',
    severity: 'medium',
    title: 'Starts Java without the check of its classes',
    looksFor: 'The options -noverify, -Xverify:none and -XX:-BytecodeVerification.',
    why: 'Java checks every class before it runs it. Without the check it also runs broken code that analysis tools cannot read.',
    legitimateUses: 'Old start scripts that wanted a faster start.',
    evidence: ['text'],
    sources: [mythStealer],
  },
  {
    id: 'EXEC-008',
    added: '2026-12-25',
    severity: 'medium',
    title: 'Names the Windows functions that put code into another program',
    looksFor: 'CreateRemoteThread or WriteProcessMemory in a text.',
    why: 'With them code runs inside another program, for example inside your browser, and reads what it keeps.',
    legitimateUses: 'Mods that hook into games or overlays through native code.',
    evidence: ['text'],
    sources: [silentnet, attack('T1055', 'Process Injection')],
  },
  {
    id: 'EXEC-003',
    severity: 'info',
    title: 'Opens files or web pages with the usual program',
    looksFor: 'Calls to Desktop.open, Desktop.edit or Desktop.browse.',
    why: 'The system decides which program opens the file. Used on a downloaded program or script, it starts it.',
    legitimateUses: 'Buttons that open a folder, a settings file or a website.',
    evidence: ['call'],
    sources: [javadoc('java.desktop/java/awt/Desktop')],
  },
  {
    id: 'LOAD-001',
    severity: 'high',
    title: 'Loads classes from a web address',
    looksFor:
      'A URLClassLoader, an http or https address and a URL made from a text, all in the same method, also when the name of the class loader or the address is hidden. If they are in different methods of the same class, or no URL is made from a text there, it counts as Medium.',
    why: 'The code that runs is not in the file you scanned. Whoever controls the address can change it at any time, for every player at once.',
    legitimateUses:
      'Plugins that download their libraries when they start. An address of a well-known library repository, such as Maven Central, therefore counts one step less.',
    evidence: ['call', 'text'],
    sources: [fractureiser, javadoc('java.base/java/net/URLClassLoader')],
  },
  {
    id: 'LOAD-002',
    severity: 'low',
    title: 'Loads or creates classes while it runs',
    looksFor:
      'A URLClassLoader, or calls to defineClass of ClassLoader, SecureClassLoader, MethodHandles.Lookup or Unsafe, to defineHiddenClass or to defineAnonymousClass.',
    why: 'The classes can come from anywhere, for example decrypted or downloaded, and may not be among those this scan has read.',
    legitimateUses:
      'Script engines, event systems and serialisers that write small classes to be faster, and plugins that load their own libraries. Many large mods and plugins include such a library.',
    evidence: ['call'],
    sources: [
      javadoc('java.base/java/lang/ClassLoader'),
      javadoc('java.base/java/lang/invoke/MethodHandles.Lookup'),
      weedhack,
      attack('T1620', 'Reflective Code Loading'),
    ],
  },
  {
    id: 'LOAD-003',
    severity: 'medium',
    title: 'Loads classes from an archive in memory',
    looksFor:
      'A JarInputStream or ZipInputStream over a ByteArrayInputStream, and a call that makes a class from bytes (defineClass and the like, see LOAD-002) in the same class or a few calls away. High if it also leads to an address from NET-005, NET-006, NET-008, NET-009 or NET-013 or to a hidden address or name.',
    why: 'An archive that never becomes a file leaves nothing on the disk to look at. WeedHack unpacks its next stage like this.',
    legitimateUses:
      'Rare. The database H2 loads an older version of itself this way to convert its files.',
    evidence: ['call', 'text'],
    combines: ['LOAD-002', 'NET-005', 'NET-006', 'NET-009', 'NET-013'],
    sources: [weedhack, stargazers, attack('T1620', 'Reflective Code Loading')],
  },
  {
    id: 'LOAD-004',
    severity: 'low',
    title: 'Loads a class by a hidden name',
    looksFor:
      'Class.forName or loadClass with a name that was built from single characters, encoded with Base64 or decrypted by a method of the file. Medium: the class belongs to Java itself. Names that are not known, for example because they are put together while the code runs, are not reported: about half of all mods have one.',
    why: 'Code normally names the classes it needs. Hiding the name keeps you from seeing which one is used.',
    legitimateUses:
      'Finding a library under its usual name although a build tool renames it, and mods whose author used an obfuscator. Neither has a reason to hide a class of Java.',
    evidence: ['text'],
    sources: [fractureiser, javadoc('java.base/java/lang/Class')],
  },
  {
    id: 'LOAD-005',
    severity: 'low',
    title: 'Writes a .jar file and loads it',
    looksFor:
      'One method that leads in a few calls to writing a file, a name ending in .jar and a URLClassLoader. High if it also leads to a hidden address or name.',
    why: 'The code in the new file was not part of what you scanned.',
    legitimateUses:
      'Plugins that unpack or download their libraries and load them, databases above all, and profilers.',
    evidence: ['call', 'text'],
    combines: ['LOAD-002'],
    sources: [fractureiser, javadoc('java.base/java/net/URLClassLoader')],
  },
  {
    id: 'LOAD-006',
    severity: 'medium',
    title: 'Can make code from the pixels of a picture',
    looksFor:
      'Reading the pixels of a BufferedImage, and a call that makes a class from bytes (see LOAD-002) in the same class or a few calls away.',
    why: 'Code in a picture is not found by a check that only opens class files. The picture can also be downloaded.',
    legitimateUses: 'Libraries for pictures that also create small classes to be faster.',
    evidence: ['call'],
    combines: ['LOAD-002'],
    sources: [
      attack('T1027.003', 'Steganography'),
      javadoc('java.desktop/java/awt/image/BufferedImage'),
    ],
  },
  {
    id: 'LOAD-007',
    severity: 'low',
    title: 'Loads an agent into a running Java program',
    looksFor: 'Calls of loadAgent, loadAgentLibrary or loadAgentPath of VirtualMachine.',
    why: 'An agent can change every class of the program it is loaded into, also those of the game.',
    legitimateUses:
      'Libraries that change classes, such as Javassist and Byte Buddy, which are part of many plugins, and tools that measure speed or memory.',
    evidence: ['call'],
    sources: [
      javadoc('jdk.attach/com/sun/tools/attach/VirtualMachine'),
      javadoc('java.instrument/java/lang/instrument/package-summary', 'java.lang.instrument'),
    ],
  },
  {
    id: 'LOAD-008',
    added: '2026-12-23',
    severity: 'medium',
    title: 'Can download a plugin and start it',
    looksFor:
      'In a plugin, one method that leads in a few calls to a network connection, to writing a file and to loadPlugin of the server. High if it also leads to an address from NET-005, NET-006, NET-008, NET-009 or NET-013, to a hidden address or name, or if every certificate is accepted (NET-011).',
    why: 'The new plugin can do anything on the server and was not part of what you scanned. Blurry, a plugin from 2023, installed its second part this way.',
    legitimateUses: 'Plugins that manage or update other plugins.',
    evidence: ['call', 'text'],
    combines: ['NET-001'],
    sources: [
      blurry,
      {
        title: 'Paper API: PluginManager',
        url: 'https://jd.papermc.io/paper/1.21.11/org/bukkit/plugin/PluginManager.html',
      },
    ],
  },
  {
    id: 'DESER-001',
    added: '2026-12-23',
    severity: 'low',
    title: 'Makes Java objects from what it is sent',
    looksFor:
      'readObject of ObjectInputStream in a method that also reads the buffer of a packet, or one call away from such a method.',
    why: 'This is a weakness, not an attack: the sender chooses which objects are made, and with the right ones runs code on the other side. In 2023, servers and their players were attacked through mods that do this (BleedingPipe).',
    legitimateUses:
      'Many mods for Minecraft 1.7.10 to 1.12.2 were written like this. Look for an update; the finding matters most on a server that others can join.',
    evidence: ['call'],
    sources: [
      {
        title: 'MMPA: Bleeding Pipe (July 2023)',
        url: 'https://blog.mmpa.info/posts/bleeding-pipe/',
      },
      javadoc('java.base/java/io/ObjectInputStream'),
    ],
  },
  {
    id: 'REFL-001',
    severity: 'low',
    title: 'Looks up a method or field by a hidden name',
    looksFor:
      'getMethod, getField and their variants in Class, or a find method of MethodHandles.Lookup, with a name that was built from single characters, encoded with Base64 or decrypted by a method of the file. Medium: a name such as exec, defineClass, loadClass, openStream or invoke.',
    why: 'The call does not appear in the code. Neither a reader nor a rule for that method sees it. Obfuscators offer this to hide which parts of Java are used.',
    legitimateUses: 'Paid plugins and mods whose author used an obfuscator.',
    evidence: ['text'],
    sources: [zelix, fractureiser, javadoc('java.base/java/lang/Class')],
  },
  {
    id: 'REFL-002',
    severity: 'medium',
    title: 'Calls are chosen by a method of the file',
    looksFor:
      'An invokedynamic instruction whose bootstrap method, which decides what is called, is not one of Java, Groovy or Scala.',
    why: 'What the code calls is only decided while it runs, so the other rules cannot see it. Obfuscators replace ordinary calls this way.',
    legitimateUses:
      'Mods or libraries whose author used an obfuscator, and languages other than Java that bring their own way to call methods.',
    evidence: ['call'],
    sources: [zelix, javadoc('java.base/java/lang/invoke/package-summary', 'java.lang.invoke')],
  },
  {
    id: 'NATIVE-001',
    severity: 'info',
    title: 'Loads native libraries',
    looksFor: 'Calls to System.load, System.loadLibrary, Runtime.load or Runtime.loadLibrary.',
    why: 'Native code is not Java. This scan cannot look into it, and Java cannot restrict it.',
    legitimateUses: 'Voice chat, video and audio, databases, Discord status, faster compression.',
    evidence: ['call'],
    sources: [javadoc('java.base/java/lang/System'), fractureiser, weedhack],
  },
  {
    id: 'NATIVE-002',
    severity: 'info',
    title: 'Has methods made of native code',
    looksFor:
      'Methods marked native, whose code is in a native library. Medium: the method a loader calls first is native, such as onInitialize or onEnable.',
    why: 'This scan cannot look into them. Some tools turn whole Java methods into native code to keep them from being read.',
    legitimateUses:
      'The Java side of every native library: databases, voice chat, compression, access to the operating system. The first method of a mod or plugin has no reason to be native.',
    evidence: ['method'],
    sources: [weedhack, attack('T1027', 'Obfuscated Files or Information')],
  },
  {
    id: 'OBF-001',
    severity: 'low',
    title: 'Text built from single characters',
    looksFor:
      'Text of 4 or more characters made in one method from an array of bytes or characters with known values, or of 6 or more that are calculated and added one by one, also after simple arithmetic such as XOR with a fixed number. The text is worked out and checked against all other rules.',
    why: 'Written like this, an address or a class name cannot be found by searching the file. The code added by fractureiser hid all its texts this way, and SilentNet calculates every character.',
    legitimateUses:
      'The bStats library, part of most plugins, checks its own package name this way, because build tools would change a normal text. Other libraries do the same.',
    evidence: ['text'],
    sources: [fractureiser, silentnet, attack('T1027', 'Obfuscated Files or Information')],
  },
  {
    id: 'OBF-002',
    severity: 'low',
    title: 'Text encoded with Base64 or otherwise unreadable',
    looksFor:
      'Base64 of 16 or more characters or hexadecimal digits of 24 or more that decode to readable text, and text with characters in it that nobody sees. What it says is checked against all other rules.',
    why: 'Base64 is no protection, but it hides an address or a command from a quick look and from a simple search.',
    legitimateUses: 'Keys, skins, small data files and items stored as text.',
    evidence: ['text'],
    sources: [stargazers, javadoc('java.base/java/util/Base64')],
  },
  {
    id: 'OBF-003',
    severity: 'low',
    title: 'Text decrypted by a method of the file',
    looksFor:
      'Calls of a static method that gets text, bytes, characters or numbers with known values and calculates another text of 4 or more characters from them: with XOR, addition or shifts, by turning the text around, or with Base64. The method is followed step by step, and the result is checked against all other rules.',
    why: 'Every text of the class is unreadable in the file and only appears while the code runs. Tools that protect code against copying do this, and so do attacks.',
    legitimateUses:
      'Paid plugins and mods whose author used an obfuscator. What counts is what the texts say.',
    evidence: ['text'],
    sources: [fractureiser, stargazers, attack('T1027', 'Obfuscated Files or Information')],
  },
  {
    id: 'OBF-004',
    severity: 'low',
    title: 'Decrypts with a key that is in the file',
    looksFor:
      'A key (SecretKeySpec) made from known bytes or text, or a call with known texts to a static method that decrypts text with Cipher. The scan does not decrypt the data, so no other rule has seen what is in it.',
    why: 'Everyone can read this key, so it protects nothing. It only keeps the content from being found by searching the file.',
    legitimateUses:
      'Licence checks of paid plugins, encrypted settings, and protocols with a fixed key.',
    evidence: ['call'],
    sources: [
      javadoc('java.base/javax/crypto/Cipher'),
      weedhack,
      attack('T1140', 'Deobfuscate/Decode Files or Information'),
    ],
  },
  {
    id: 'OBF-005',
    severity: 'low',
    title: 'Class names were made unreadable',
    looksFor:
      'At least 20 classes, half of them with names of one or two characters, with names that Java source code cannot use, or with names made of look-alikes such as I, l and 1. Jars inside the jar are not counted.',
    why: 'Names say what code is for. Without them it takes much longer to see what a mod does.',
    legitimateUses:
      'Paid plugins, and mods that were made smaller with ProGuard or R8. Many closed mods do this.',
    evidence: ['metadata'],
    sources: [fractureiser, stargazers, attack('T1027', 'Obfuscated Files or Information')],
  },
  {
    id: 'OBF-006',
    added: '2026-12-25',
    severity: 'medium',
    title: 'Class names are extremely long',
    looksFor: 'At least three classes with names of 100 characters or more.',
    why: 'Nobody types such names. They make lists of files and tools hard to use.',
    legitimateUses: 'Generated code can have long names, rarely this long.',
    evidence: ['metadata'],
    sources: [jrat],
  },
  {
    id: 'SCAN-003',
    severity: 'low',
    title: 'Hidden text not worked out',
    looksFor:
      'A method that builds text from an array or from Base64 and needs more steps than this scan spends on one method.',
    why: 'There may be text in it that no rule has seen. A long calculation can be there to get past checks like this one.',
    legitimateUses: 'Compression, encryption and tables that are computed when a class is loaded.',
    evidence: ['method'],
    sources: [attack('T1027', 'Obfuscated Files or Information')],
  },
  {
    id: 'SCAN-004',
    severity: 'low',
    title: 'Not all calls were followed',
    looksFor:
      'More methods or calls than this scan follows. Combinations are then searched in the same class or package, and nothing counts less for being unreachable. Also if following a sign-in (CHAIN-001) took more steps than the scan spends on it.',
    why: 'The scan cannot say which parts of the code belong together. Very large numbers of methods can be there to get past checks like this one.',
    legitimateUses: 'Files that contain several hundred libraries.',
    evidence: ['file'],
    sources: [attack('T1027', 'Obfuscated Files or Information')],
  },
] as const satisfies readonly Indicator[];

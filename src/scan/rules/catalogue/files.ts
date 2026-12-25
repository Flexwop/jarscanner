import type { Indicator } from '../indicator';
import { attack, fractureiser, silentnet, stargazers, weedhack, javadoc, jrat } from './sources';

const peFormat = {
  title: 'Microsoft: PE format',
  url: 'https://learn.microsoft.com/en-us/windows/win32/debug/pe-format',
};
const jarSpecification = {
  title: 'JAR File Specification',
  url: 'https://docs.oracle.com/en/java/javase/25/docs/specs/jar/jar.html',
};

const fabricMetadata = {
  title: 'Fabric: fabric.mod.json',
  url: 'https://docs.fabricmc.net/develop/loader/fabric-mod-json',
};
const pluginMetadata = {
  title: 'Paper: plugin.yml',
  url: 'https://docs.papermc.io/paper/dev/plugin-yml/',
};
const forgeMetadata = {
  title: 'Forge: mod files',
  url: 'https://docs.minecraftforge.net/en/latest/gettingstarted/modfiles/',
};

export const fileIndicators = [
  {
    id: 'NATIVE-003',
    severity: 'medium',
    title: 'Contains a Windows program',
    looksFor:
      'Entries that start with the MZ and PE signatures. Files named like a library (.dll, .so) count as Low, because many mods bring some.',
    why: 'It is not Java and this scan cannot look into it. A library only runs when Java code loads it. A program can be started on its own.',
    legitimateUses:
      'Native libraries for voice chat, audio, video and databases. Programs (.exe) are rare; a few mods bring ffmpeg or a small helper.',
    evidence: ['file'],
    sources: [fractureiser, weedhack, peFormat],
  },
  {
    id: 'NATIVE-004',
    severity: 'low',
    title: 'Contains a Linux or macOS program or library',
    looksFor: 'Entries that start with the signature of an ELF or Mach-O file.',
    why: 'It is not Java and this scan cannot look into it.',
    legitimateUses: 'Native libraries for voice chat, audio, video and databases.',
    evidence: ['file'],
    sources: [
      { title: 'Linux manual: elf(5)', url: 'https://man7.org/linux/man-pages/man5/elf.5.html' },
    ],
  },
  {
    id: 'NATIVE-005',
    severity: 'medium',
    title: 'Contains packed data next to code that loads native libraries',
    looksFor:
      'An entry of 4 kB or more whose first bytes look like chance, as compressed or encrypted data does, and that is not of a known compressed format. Only in an archive whose code also loads native libraries (NATIVE-001).',
    why: 'It can be a native library that is only unpacked while the code runs. Nothing shows what kind of file it is. WeedHack kept its Windows library like this.',
    legitimateUses:
      'Data in a format of the mod itself. None of the ordinary files tried has this.',
    evidence: ['file'],
    sources: [weedhack, attack('T1027.002', 'Software Packing')],
  },
  {
    id: 'NATIVE-006',
    added: '2026-12-23',
    severity: 'medium',
    title: 'Contains a Windows program that can read passwords, keys or downloads',
    looksFor:
      'In a program or library for Windows, the names of the functions CryptUnprotectData, CredRead, CredEnumerate, SetWindowsHookEx or URLDownloadToFile. Nothing else in it is looked at.',
    why: 'These functions decrypt what Windows and browsers keep, see every key, or fetch a file. The library of fractureiser took sign-ins from Windows. A library for sound or graphics does not need them.',
    legitimateUses:
      'Libraries that show a web browser or watch the keyboard for shortcuts. A packed library can hide the names.',
    evidence: ['file'],
    sources: [fractureiser, peFormat],
  },
  {
    id: 'FILE-001',
    severity: 'medium',
    title: 'Contains a script for the command line',
    looksFor:
      'Entries named .bat, .cmd, .ps1, .vbs, .vbe, .wsf, .hta, .scr, .lnk, .sh or .command. The formats for Windows other than .bat and .cmd count as High. In a modpack, outside its jars, each counts one step less.',
    why: 'Minecraft and Java never run these files. They are only useful to code that starts them.',
    legitimateUses:
      'Start scripts in server tools and modpacks, and build scripts that were packed by mistake.',
    evidence: ['file'],
    sources: [weedhack, attack('T1059', 'Command and Scripting Interpreter')],
  },
  {
    id: 'FILE-002',
    severity: 'high',
    title: 'File is not what its name says',
    looksFor:
      'A program, class file, archive or script by its first bytes with the name of a picture, sound, font, text or settings file.',
    why: 'Nobody gives a program the name of a picture by accident. It keeps people and simple checks from noticing it.',
    legitimateUses: 'Mistakes when a file was renamed.',
    evidence: ['file'],
    sources: [attack('T1036.008', 'Masquerade File Type'), peFormat],
  },
  {
    id: 'FILE-003',
    severity: 'medium',
    title: 'Class file under another name',
    looksFor:
      'An entry that starts like a class file but is not named .class. It is read like any other class. DebugProbesKt.bin, a part of kotlinx.coroutines, counts as Low.',
    why: 'Java does not load it by itself, so the code has to do it. This keeps the class out of tools that only open .class files.',
    legitimateUses: 'Libraries that load a helper into a separate class loader.',
    evidence: ['file'],
    sources: [
      {
        title: 'JVM Specification, 4.1',
        url: 'https://docs.oracle.com/javase/specs/jvms/se26/html/jvms-4.html',
      },
    ],
  },
  {
    id: 'FILE-005',
    severity: 'medium',
    title: 'Picture that carries other data',
    looksFor:
      'A PNG file with 1 kB or more of an archive, a program or packed data behind its end or in a part that neither the standard nor a common drawing program uses. Low: what is behind the end is the rest of an older picture.',
    why: 'The picture looks normal when you open it. SilentNet downloads its next part inside a picture like this.',
    legitimateUses:
      'Drawing programs that keep their own data in the picture, and programs that save a picture over a larger one without shortening the file.',
    evidence: ['file'],
    sources: [
      silentnet,
      attack('T1027.009', 'Embedded Payloads'),
      { title: 'W3C: PNG specification', url: 'https://www.w3.org/TR/png-3/' },
    ],
  },
  {
    id: 'FILE-006',
    added: '2026-12-25',
    severity: 'medium',
    title: 'Carries a private key',
    looksFor: 'An entry that is a private key, written out as a Java object.',
    why: 'Code with its own private key can unlock things that were encrypted for it. JRat hid its settings this way.',
    legitimateUses: 'Hardly any. A mod does not need to ship a private key.',
    evidence: ['file'],
    sources: [jrat],
  },
  {
    id: 'FS-002',
    severity: 'medium',
    title: 'Can rewrite other .jar files',
    looksFor:
      'One method that goes through the files of a folder, has a name ending in .jar, and reads and writes archives, all of it in itself or one call away. Without the reading, or if it takes up to three calls, it counts as Low.',
    why: 'fractureiser copied itself into every mod and plugin it found, so removing one file did not end it.',
    legitimateUses:
      'Backups, tools for modpacks, and loaders and plugins that change the names in other jars for another version of the game.',
    evidence: ['call', 'text'],
    sources: [fractureiser, attack('T1080', 'Taint Shared Content')],
  },
  {
    id: 'FS-003',
    severity: 'medium',
    title: 'Can copy itself into other launchers',
    looksFor:
      'One method that leads in a few calls to the place of its own .jar file (CodeSource.getLocation), to the folder of a launcher such as .minecraft, PrismLauncher, MultiMC or CurseForge, and to code that goes through the files of a folder and writes files. Without going through a folder it counts as Low.',
    why: 'A copy in every instance keeps running after the first one was removed.',
    legitimateUses:
      'Mods that install themselves into the folder of the game after a double click; most of them count as Low.',
    evidence: ['call', 'text'],
    sources: [
      javadoc('java.base/java/security/CodeSource'),
      attack('T1080', 'Taint Shared Content'),
    ],
  },
  {
    id: 'META-010',
    severity: 'medium',
    title: 'Has a package named almost like that of a loader',
    looksFor:
      'Own classes in a package that differs in one or two letters from net.fabricmc, net.minecraftforge, net.neoforged, org.quiltmc, org.bukkit and other packages of the game, loaders and servers.',
    why: 'In a list of classes or in an error message it looks like a part of the loader. All classes of SilentNet are in net.fabric.',
    legitimateUses: 'Add-ons whose author picked a similar name.',
    evidence: ['metadata'],
    sources: [silentnet, attack('T1036.005', 'Match Legitimate Resource Name or Location')],
  },
  {
    id: 'IOC-001',
    severity: 'high',
    title: 'Matches an indicator published in a report',
    looksFor:
      'Contracts, addresses, file names and packages from the reports in the table at the end of this page. The other rules do not depend on this list.',
    why: 'Researchers found this exact text in harmful files. It says that this file has something in common with them, not that it is one of them.',
    legitimateUses: 'Mods that warn of these files or look for them.',
    evidence: ['text', 'file'],
    sources: [silentnet, weedhack, stargazers, fractureiser],
  },
  {
    id: 'IOC-002',
    added: '2026-12-25',
    severity: 'high',
    title: 'Is a file that was named in a report',
    looksFor:
      'The SHA-256 or SHA-1 of the file, of a jar or a Windows program in it, compared with those at the end of this page.',
    why: 'Researchers described exactly this file.',
    legitimateUses: 'None. A report can be wrong, so read it.',
    evidence: ['file'],
    sources: [stargazers, fractureiser, weedhack],
  },
  {
    id: 'META-002',
    severity: 'medium',
    title: 'Declared entry point is missing',
    looksFor:
      'A class that the metadata names as the start of the mod or plugin but that is not in the file (Fabric, Quilt, Bukkit, Paper, BungeeCord, Velocity). Classes of MixinExtras are left out, because Fabric Loader brings them. For Forge, Low: no class has the @Mod annotation.',
    why: 'The file cannot work as the mod or plugin it says it is. It may be broken, or it may only look like a mod.',
    legitimateUses:
      'Failed builds, jars that contain only a part of a mod, mods that name a class of another library or of the loader, and Forge mods that start through a service instead.',
    evidence: ['metadata'],
    sources: [fabricMetadata, pluginMetadata, forgeMetadata],
  },
  {
    id: 'META-001',
    severity: 'info',
    title: 'Does not say that it is a mod or plugin',
    looksFor:
      'Classes, but none of the metadata files of a loader or server and no @Mod annotation.',
    why: 'A loader would ignore the file or treat it as a library. If you were told that it is a mod, something is wrong.',
    legitimateUses: 'Libraries, tools, installers, and very old mods.',
    evidence: ['metadata'],
    sources: [fabricMetadata, pluginMetadata, forgeMetadata],
  },
  {
    id: 'META-003',
    severity: 'info',
    title: 'Made for several loaders or servers',
    looksFor: 'More than one metadata file, for example for Fabric and for Forge.',
    why: 'Each of them can start different code. Compare what they declare.',
    legitimateUses: 'Many mods and plugins put all versions into one file.',
    evidence: ['metadata'],
    sources: [fabricMetadata, forgeMetadata],
  },
  {
    id: 'META-007',
    severity: 'low',
    title: 'Can also be started by a double click',
    looksFor: 'Metadata of a mod or plugin, and a Main-Class in the manifest that is in the file.',
    why: 'Started like this, the code runs as an ordinary program, without the game. The first stage of WeedHack worked both ways.',
    legitimateUses:
      'A window that says where to put the file, an installer, a command line version, or a template that set the attribute.',
    evidence: ['metadata'],
    sources: [weedhack, jarSpecification],
  },
  {
    id: 'META-009',
    severity: 'medium',
    title: 'Is a mod or plugin but never uses the game',
    looksFor:
      'Metadata of a mod or plugin, entry points that lead to a network connection and to loading classes or starting a program, and no use of a class of Minecraft, the server or another mod in the code they lead to. Classes that every mod needs to be started do not count. High if one method also leads to all parts of CHAIN-002.',
    why: 'What is left is a program that uses the mod loader to be started. The first part of the fake mods that Check Point and McAfee describe is made like this.',
    legitimateUses:
      'Mods that only download something for other mods, such as ffmpeg, a library or an update.',
    evidence: ['call'],
    combines: ['NET-001', 'EXEC-001', 'LOAD-002'],
    sources: [stargazers, weedhack],
  },
  {
    id: 'MAN-001',
    severity: 'medium',
    title: 'Can change the code of other classes as a Java agent',
    looksFor: 'Premain-Class, Agent-Class or Launcher-Agent-Class in META-INF/MANIFEST.MF.',
    why: 'An agent can rewrite every class of the running program, including the game and other mods.',
    legitimateUses: 'Mod loaders, profilers and libraries that patch the game early.',
    evidence: ['metadata'],
    sources: [
      {
        title: 'Java API: java.lang.instrument',
        url: 'https://docs.oracle.com/en/java/javase/25/docs/api/java.instrument/java/lang/instrument/package-summary.html',
      },
      jarSpecification,
    ],
  },
  {
    id: 'MAN-002',
    severity: 'info',
    title: 'Asks for access to the inside of Java',
    looksFor: 'Add-Opens, Add-Exports or Enable-Native-Access in META-INF/MANIFEST.MF.',
    why: 'They open parts of Java that are closed for good reasons. They only work if the file itself is started as a program.',
    legitimateUses: 'Installers, servers and tools that include libraries which need it.',
    evidence: ['metadata'],
    sources: [jarSpecification],
  },
  {
    id: 'MAN-003',
    severity: 'medium',
    title: 'Loads classes from outside its folder',
    looksFor: 'A Class-Path in META-INF/MANIFEST.MF with a web address or an absolute path.',
    why: 'Java adds these places to the classes of the program. What is there is not in the file you scanned.',
    legitimateUses:
      'Libraries from Linux packages, which name files in /usr/share/java, and jars built for one computer by mistake.',
    evidence: ['metadata'],
    sources: [jarSpecification],
  },
  {
    id: 'NAME-001',
    severity: 'medium',
    title: 'The file name is misleading',
    looksFor:
      'A second ending before .jar, such as .pdf.jar or .png.jar, many spaces before the ending, or characters that turn the direction of the text.',
    why: 'Many systems hide the last ending, so the file looks like a document or a picture.',
    legitimateUses: 'Mistakes when a file was renamed.',
    evidence: ['metadata'],
    sources: [
      attack('T1036.007', 'Double File Extension'),
      { title: 'Trojan Source: text direction', url: 'https://trojansource.codes/' },
    ],
  },
] as const satisfies readonly Indicator[];

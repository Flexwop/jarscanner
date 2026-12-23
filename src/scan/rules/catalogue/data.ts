import type { Indicator } from '../indicator';
import { attack, blurry, fractureiser, javadoc, silentnet, stargazers, weedhack } from './sources';

const none = 'No common use in a mod or plugin is known.';

export const dataIndicators = [
  {
    id: 'CRED-001',
    severity: 'low',
    title: 'Reads the sign-in token of the running game',
    looksFor:
      'Calls of getAccessToken or getSessionId of the class User (Session in older Forge versions and in Yarn). Mods for Fabric and for Forge 1.7.10 to 1.20.4 have numbered names in their place, such as method_1674, func_148254_d or m_92547_, which count as a call or as text. Also getAccessToken or accessToken as text next to the name of the class Minecraft, User or Session, and the launcher option --accessToken.',
    why: 'With this token, someone else can join servers as you until it expires. It is what most attacks on Minecraft players are after.',
    legitimateUses:
      'Mods that show or upload capes and skins, sign in to a service with your Minecraft account, or switch accounts. They hand the token to joinServer, which only talks to Mojang. What matters is where else it goes, which CHAIN-001 follows.',
    evidence: ['call', 'text'],
    sources: [
      stargazers,
      weedhack,
      {
        title: 'Mojang: version files with name mappings',
        url: 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json',
      },
      {
        title: 'Yarn: class Session in Minecraft 1.21.11',
        url: 'https://maven.fabricmc.net/docs/yarn-1.21.11+build.3/net/minecraft/client/session/Session.html',
      },
      {
        title: 'MCPConfig: names in Forge mods',
        url: 'https://github.com/MinecraftForge/MCPConfig',
      },
    ],
  },
  {
    id: 'CRED-002',
    severity: 'high',
    title: 'Names account files of Minecraft launchers',
    looksFor:
      'launcher_accounts.json, launcher_msa_credentials.bin, microsoft_accounts.json, or accounts.json together with the folder of a launcher (Lunar, Feather, LabyMod, Prism, PolyMC, MultiMC, Technic).',
    why: 'These files hold the login of your Minecraft and Microsoft account. A mod gets its session from the game and does not need them.',
    legitimateUses: 'Account switchers and tools that import accounts from another launcher.',
    evidence: ['text'],
    sources: [fractureiser, stargazers],
  },
  {
    id: 'CRED-003',
    severity: 'high',
    title: 'Names the storage of the Discord app',
    looksFor:
      'The folder Local Storage together with leveldb or with the folder of Discord, Discord Canary, Discord PTB or Lightcord, the sign dQw4w9WgXcQ: in front of an encrypted token, or the address at which Discord lists how an account pays.',
    why: 'Discord keeps the token there that signs you in. With it, someone else can use your account without a password.',
    legitimateUses: `${none} Discord status displays talk to the running app and do not read its files.`,
    evidence: ['text'],
    sources: [stargazers, fractureiser],
  },
  {
    id: 'CRED-004',
    severity: 'high',
    title: 'Names password or cookie files of web browsers',
    looksFor:
      'Login Data, key3.db, key4.db, logins.json, cookies.sqlite, or the folder User Data together with a profile, Local State, Cookies or Web Data.',
    why: 'These files hold saved passwords and the cookies that keep you signed in on websites.',
    legitimateUses: `${none} Mods with a built-in browser keep their own files in the game folder.`,
    evidence: ['text'],
    sources: [fractureiser, attack('T1555.003', 'Credentials from Web Browsers')],
  },
  {
    id: 'CRED-005',
    severity: 'high',
    title: 'Names files of cryptocurrency wallets',
    looksFor:
      'wallet.dat, exodus.wallet, the data folders of Electrum, Ethereum, Exodus or Atomic, or the browser extension number of MetaMask.',
    why: 'Whoever copies these files can try to empty the wallet.',
    legitimateUses: none,
    evidence: ['text'],
    sources: [
      stargazers,
      fractureiser,
      {
        title: 'Chrome Web Store: MetaMask, for its extension number',
        url: 'https://chromewebstore.google.com/detail/metamask/nkbihfbeogaeaoehlefnkodbefgpgknn',
      },
    ],
  },
  {
    id: 'CRED-006',
    severity: 'high',
    title: 'Names account files of other programs',
    looksFor:
      'The tdata folder of Telegram Desktop, loginusers.vdf of Steam, or recentservers.xml and sitemanager.xml of FileZilla.',
    why: 'They hold sign-ins or passwords of programs that have nothing to do with Minecraft.',
    legitimateUses: none,
    evidence: ['text'],
    sources: [stargazers],
  },
  {
    id: 'CRED-007',
    added: '2026-12-23',
    severity: 'medium',
    title: 'Hands your sign-in to another program',
    looksFor:
      'The token of the running game (CRED-001) or what is read from an account file (CRED-002 to CRED-006) becomes part of a command (ProcessBuilder or Runtime.exec). It is followed as for CHAIN-001.',
    why: 'What the other program does with it cannot be seen in this file. SilentNet hands the session of the game to a downloaded Python script this way.',
    legitimateUses: 'Mods and launchers that start the game again with the same account.',
    evidence: ['call', 'text'],
    combines: ['CRED-001', 'EXEC-001'],
    sources: [silentnet, javadoc('java.base/java/lang/ProcessBuilder')],
  },
  {
    id: 'CRED-008',
    added: '2026-12-23',
    severity: 'medium',
    title: 'Reads passwords that Windows keeps',
    looksFor:
      'Calls of CryptUnprotectData or CredEnumerate, whatever class declares them, or CryptUnprotectData and ProtectedData::Unprotect as text. The library JNA does not count, because it only offers these functions to others. Neither does CredRead, which a program uses to get a password of its own by name.',
    why: 'Browsers, Discord and launchers encrypt what they store with a key that Windows gives to every program of the same user. These functions open it. fractureiser took Microsoft accounts from the store of Windows itself.',
    legitimateUses:
      'Mods and launchers that keep a key or an account of their own encrypted on Windows. Names of files from a browser or of Discord in the same mod (CRED-003, CRED-004) make the difference.',
    evidence: ['call', 'text'],
    sources: [
      fractureiser,
      {
        title: 'Microsoft: CryptUnprotectData',
        url: 'https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptunprotectdata',
      },
      attack('T1555.004', 'Windows Credential Manager'),
    ],
  },
  {
    id: 'SPY-001',
    severity: 'low',
    title: 'Reads the clipboard',
    looksFor:
      'Calls to getContents or getData of the clipboard of the operating system (java.awt.datatransfer.Clipboard). Mods that use the clipboard through the game do not match.',
    why: 'People copy passwords and wallet addresses. A part of fractureiser replaced copied wallet addresses with its own.',
    legitimateUses: 'Paste buttons in editors and settings screens.',
    evidence: ['call'],
    sources: [javadoc('java.datatransfer/java/awt/datatransfer/Clipboard'), fractureiser],
  },
  {
    id: 'SPY-002',
    severity: 'medium',
    title: 'Takes pictures of the screen',
    looksFor: 'Calls to createScreenCapture or createMultiResolutionScreenCapture of Robot.',
    why: 'This sees everything on the screen, not only the game.',
    legitimateUses:
      'Rare: colour pickers and tools that record the screen. Screenshot mods use the picture of the game instead.',
    evidence: ['call'],
    sources: [javadoc('java.desktop/java/awt/Robot'), stargazers],
  },
  {
    id: 'SPY-003',
    added: '2026-12-23',
    severity: 'medium',
    title: 'Listens to the keyboard outside the game',
    looksFor:
      'Calls that start the library JNativeHook, or SetWindowsHookEx and GetAsyncKeyState of Windows as a call or text. The libraries themselves do not count.',
    why: 'It sees every key, also passwords in a browser. Recording keys is among what WeedHack sells to its customers.',
    legitimateUses:
      'Mods with keys that work while the game is in the background, such as those for music or recording. The game itself tells a mod about keys only while its window is in front.',
    evidence: ['call', 'text'],
    sources: [
      weedhack,
      {
        title: 'JNativeHook: what it does',
        url: 'https://github.com/kwhat/jnativehook',
      },
      attack('T1056.001', 'Keylogging'),
    ],
  },
  {
    id: 'SPY-004',
    severity: 'low',
    title: 'Lists the running programs',
    looksFor: 'Calls to ProcessHandle.allProcesses, or the commands tasklist, wmic process or ps.',
    why: 'Attacks look for tools that could watch them, and stop if they find one.',
    legitimateUses:
      'Finding out whether the game or a helper program is still running, and libraries that read hardware details.',
    evidence: ['call', 'text'],
    sources: [javadoc('java.base/java/lang/ProcessHandle'), stargazers],
  },
  {
    id: 'SPY-005',
    added: '2026-12-23',
    severity: 'high',
    title: 'Can swap wallet addresses in the clipboard',
    looksFor:
      'One method that leads in a few calls to reading the clipboard of the system, to writing it, and to an address of a Bitcoin or Ethereum wallet or a pattern that finds one.',
    why: 'You copy the address of the person you want to pay and paste another one. fractureiser did this, and a transfer cannot be taken back.',
    legitimateUses: none,
    evidence: ['call', 'text'],
    combines: ['SPY-001'],
    sources: [fractureiser, attack('T1565.002', 'Transmitted Data Manipulation')],
  },
  {
    id: 'SPY-006',
    added: '2026-12-23',
    severity: 'medium',
    title: 'Uses the camera',
    looksFor:
      'Calls that open a camera with the libraries webcam-capture, OpenCV or JavaCV. The libraries themselves do not count.',
    why: 'Watching people through their camera is among what WeedHack sells to its customers.',
    legitimateUses:
      'Mods that show the faces of players or move the head of a character with yours.',
    evidence: ['call'],
    sources: [weedhack, attack('T1125', 'Video Capture')],
  },
  {
    id: 'MINE-001',
    added: '2026-12-23',
    severity: 'high',
    title: 'Names a program or server for mining cryptocurrency',
    looksFor:
      'The program XMRig, addresses that start with stratum+tcp or stratum+ssl, or the names of well-known mining pools such as supportxmr.com and nanopool.org, also when hidden.',
    why: 'Mining takes all the power of the computer and pays somebody else. The plugin Blurry from 2023 brought XMRig to servers.',
    legitimateUses: `${none} Plugins that look for such programs name them too.`,
    evidence: ['text'],
    sources: [blurry, attack('T1496.001', 'Compute Hijacking')],
  },
  {
    id: 'PERSIST-001',
    severity: 'high',
    title: 'Starts with Windows: registry or scheduled task',
    looksFor:
      'The registry key CurrentVersion\\Run or RunOnce, the command schtasks, or Register-ScheduledTask and New-ScheduledTask of PowerShell.',
    why: 'An entry there starts a program each time you sign in, also after the mod was removed.',
    legitimateUses: none,
    evidence: ['text'],
    sources: [
      fractureiser,
      weedhack,
      {
        title: 'Microsoft: Run and RunOnce registry keys',
        url: 'https://learn.microsoft.com/en-us/windows/win32/setupapi/run-and-runonce-registry-keys',
      },
    ],
  },
  {
    id: 'PERSIST-002',
    severity: 'high',
    title: 'Starts with Windows: Startup folder',
    looksFor: 'The path Start Menu\\Programs\\Startup or shell:startup.',
    why: 'Windows opens everything in this folder when you sign in, also after the mod was removed.',
    legitimateUses: none,
    evidence: ['text'],
    sources: [fractureiser, attack('T1547.001', 'Registry Run Keys / Startup Folder')],
  },
  {
    id: 'PERSIST-003',
    severity: 'high',
    title: 'Starts with Linux: systemd, cron or shell profile',
    looksFor:
      '/etc/systemd/system, .config/systemd/user, systemctl enable, crontab, .config/autostart or .bashrc.',
    why: 'An entry there starts a program with the system or at each sign-in, also after the mod or plugin was removed.',
    legitimateUses:
      'Server tools that set themselves up as a service. A mod or plugin has no reason to.',
    evidence: ['text'],
    sources: [fractureiser, attack('T1543.002', 'Systemd Service'), attack('T1053.003', 'Cron')],
  },
  {
    id: 'PERSIST-004',
    severity: 'high',
    title: 'Starts with macOS: launch agent',
    looksFor:
      'Library/LaunchAgents, Library/LaunchDaemons or launchctl. The folders of the same name in /System do not count: only macOS itself can write there.',
    why: 'An entry there starts a program with the system or at each sign-in, also after the mod was removed.',
    legitimateUses: none,
    evidence: ['text'],
    sources: [attack('T1543.001', 'Launch Agent')],
  },
  {
    id: 'PERSIST-005',
    severity: 'high',
    title: 'Names the part of the Discord app that starts with it',
    looksFor: 'The text discord_desktop_core, also when hidden.',
    why: 'Code that is put there runs each time Discord starts, sees your password when you change it, and stays after the mod was removed.',
    legitimateUses: `${none} Tools that change the look of Discord do this, but they are no mods.`,
    evidence: ['text'],
    sources: [
      {
        title: 'Trend Micro: info stealer that changes the Discord app (2023)',
        url: 'https://www.trendmicro.com/en_gb/research/23/e/info-stealer-abusing-codespaces-puts-discord-users-at-risk.html',
      },
      attack('T1554', 'Compromise Host Software Binary'),
    ],
  },
  {
    id: 'PERSIST-006',
    severity: 'medium',
    title: 'Can change how a launcher starts the game',
    looksFor:
      'In one class, the settings file of a launcher (instance.cfg, prismlauncher.cfg, multimc.cfg or launcher_profiles.json) together with -javaagent: or one of the settings PreLaunchCommand, WrapperCommand and PostExitCommand.',
    why: 'What is written there runs before every start of the game, also after the mod was removed.',
    legitimateUses: 'Installers and tools that set up a launcher profile.',
    evidence: ['text'],
    sources: [
      {
        title: 'Prism Launcher: names of the settings',
        url: 'https://github.com/PrismLauncher/PrismLauncher/blob/develop/launcher/BaseInstance.cpp',
      },
      javadoc('java.instrument/java/lang/instrument/package-summary', 'java.lang.instrument'),
      attack('T1546', 'Event Triggered Execution'),
    ],
  },
  {
    id: 'DEF-001',
    severity: 'high',
    title: 'Changes the protection of Windows',
    looksFor:
      'The commands Add-MpPreference, Set-MpPreference, netsh advfirewall or netsh firewall, options such as -ExclusionPath, the registry key Windows Defender\\Exclusions, DisableRealtimeMonitoring or DisableAntiSpyware.',
    why: 'They tell Microsoft Defender to skip files or open the firewall. Attacks run them before they unpack the next stage.',
    legitimateUses: none,
    evidence: ['text'],
    sources: [
      weedhack,
      {
        title: 'Microsoft: Add-MpPreference',
        url: 'https://learn.microsoft.com/en-us/powershell/module/defender/add-mppreference',
      },
    ],
  },
  {
    id: 'DEF-002',
    severity: 'high',
    title: 'Looks for analysis tools or a test environment',
    looksFor:
      'The program names of Wireshark, HTTP Debugger, TCPView and the guest tools of VirtualBox, VMware and Parallels, or WDAGUtilityAccount, the user of the Windows Sandbox.',
    why: 'Code that behaves differently when it is being watched has something to hide.',
    legitimateUses: `${none} Libraries that read hardware details name the makers of virtual machines, but not these programs.`,
    evidence: ['text'],
    sources: [
      stargazers,
      fractureiser,
      attack('T1497.001', 'Virtualization/Sandbox Evasion: System Checks'),
    ],
  },
  {
    id: 'DEF-003',
    added: '2026-12-23',
    severity: 'medium',
    title: 'Hides files with a command of Windows',
    looksFor:
      'The command attrib with +h, in one text or in pieces. The file attribute dos:hidden, with which Java itself can hide a file, does not count: several ordinary mods use it.',
    why: 'You do not see the file in its folder, unless the file manager shows hidden ones. fractureiser hid the next part it had downloaded.',
    legitimateUses:
      'Rare. A mod that wants to hide its own settings does not need a command for it.',
    evidence: ['text'],
    sources: [fractureiser, attack('T1564.001', 'Hidden Files and Directories')],
  },
  {
    id: 'DEF-004',
    added: '2026-12-23',
    severity: 'high',
    title: 'Can get administrator rights without asking you',
    looksFor:
      'cmstp with the option /au, the programs fodhelper, computerdefaults and sdclt, the registry key ms-settings\\shell\\open, or the settings EnableLUA and ConsentPromptBehaviorAdmin.',
    why: 'Windows asks before a program may change the system. These are known ways past the question or to switch it off. WeedHack uses cmstp.',
    legitimateUses: none,
    evidence: ['text'],
    sources: [weedhack, attack('T1548.002', 'Bypass User Account Control')],
  },
] as const satisfies readonly Indicator[];
